import axios from 'axios';
import { mediaUploadLimitMessage } from '../common/accountMedia';
import { OFFLINE, ECONOMY, readRuntimeTier } from '../common/communicationSupport/runtimeTier';
import { browserTurnInterruptCoordinator } from '../common/communicationSupport/turnInterruptCoordinator';
import history from '../history';
import { alpha2ToAlpha3T } from '@cospired/i18n-iso-languages';
import {
  API_URL,
  ARASAAC_BASE_PATH_API,
  GLOBALSYMBOLS_BASE_PATH_API,
  AZURE_VOICES_BASE_PATH_API,
  AZURE_SPEECH_SUBSCR_KEY
} from '../constants';
import { getStore } from '../store';
import {
  dataURLtoBlob,
  tileSoundFileExtension,
  isDataURL,
  isLocalFileURL
} from '../helpers';
import { logout } from '../components/Account/Login/Login.actions.js';
import { cvaFileToBlob, isAndroid } from '../cordova-util';
import { buildConfirmedReceiverSyncPayload } from '../common/communicationSupport/receiverSync';
import { isUnreleasedPictogramSearchResult, revalidatePublicPictogramSearchResult } from '../common/communicationSupport/pictogramSemantics';
import { getExpressionDraftRequestContext } from '../common/communicationSupport/expressionDraft';
import { createCareAiRequestJournal } from '../common/communicationSupport/careAiRequestJournal';
import {
  getPrivatePersonRequestIdentity,
  restorePrivatePersonAiResponse
} from '../common/communicationSupport/privatePersonAi';
import {
  COMMUNICATION_AI_SOFT_TIMEOUT_MS,
  MAX_CLARIFICATION_CONTEXT_LENGTH,
  MAX_CLARIFICATION_CONTEXT_SENTENCES,
  MAX_RECOMMEND_CANDIDATE_TILES,
  MAX_RECOMMEND_RETURN_TILES,
  isSafeRecommendTileId,
  isSafeRecommendTileLabel,
  raceWithCommunicationRequestTimeout,
  resolveCommunicationRequestTimeout,
  truncateCodePoints
} from '../common/communicationSupport/communicationAi';
import {
  buildCommunicationSavedPhraseSyncPayload,
  normalizeSavedPhraseTombstones
} from '../common/communicationSupport/savedPhraseSync';

const BASE_URL = API_URL;
const LOCAL_COMMUNICATOR_ID = 'cboard_default';

const FILE_NOT_FOUND_ERR = 1;
const FILE_ENCODING_ERR = 5;
const isUnrecoverableFileError = error =>
  !!error &&
  (error.code === FILE_NOT_FOUND_ERR || error.code === FILE_ENCODING_ERR);

const TRUSTED_PUBLIC_PICTOGRAM_MEDIA_PATH = /\/pictograms\/(arasaac\/[0-9]+|curated\/[a-z0-9_-]{1,64}|(?:opensymbols|globalsymbols)\/[a-zA-Z0-9_-]+\.[a-f0-9]{32})\/image$/;

export const resolveTrustedApiMediaUrl = value => {
  try {
    const apiUrl = new URL(BASE_URL, window.location.href);
    const raw = String(value || '').trim();
    if (!raw) return '';
    // Pictogram paths are relative to the API mount, not the website root.
    // Keep /api/ when using the same-origin production gateway.
    const mediaUrl = new URL(raw, apiUrl);
    if (
      mediaUrl.origin === apiUrl.origin &&
      mediaUrl.pathname.startsWith('/pictograms/')
    ) {
      mediaUrl.pathname =
        apiUrl.pathname.replace(/\/$/, '') + mediaUrl.pathname;
    }
    return mediaUrl.origin === apiUrl.origin ? mediaUrl.href : '';
  } catch (error) {
    return '';
  }
};
export const isPrivatePictureLibraryUnavailableError = error =>
  Boolean(error && error.response && Number(error.response.status) === 503);
export const isPrivatePictureLibraryReencryptionRequiredError = error =>
  Boolean(
    error &&
      error.response &&
      (Number(error.response.status) === 409 ||
        (error.response.data &&
          error.response.data.code ===
            'PRIVATE_PICTURE_LIBRARY_REENCRYPTION_REQUIRED'))
  );
export const isPrivateDeviceDataReencryptionRequiredError = error =>
  Boolean(
    error &&
      error.response &&
      (Number(error.response.status) === 409 ||
        (error.response.data &&
          error.response.data.code ===
            'PRIVATE_DEVICE_DATA_REENCRYPTION_REQUIRED'))
  );
export let improvePhraseAbortController;

const getUserData = () => {
  const store = getStore();
  const {
    app: { userData }
  } = store.getState();

  return userData;
};

const getSubscriberId = () => {
  const store = getStore();
  const {
    subscription: { subscriberId }
  } = store.getState();
  return subscriberId;
};

const getAuthToken = () => {
  const userData = getUserData() || {};
  return userData.authToken || null;
};

const careAiFailure = code => Object.assign(new Error(code), { code });
const careAiJournal = () =>
  createCareAiRequestJournal({ storage: window.localStorage });
const careAiTargetUrl = config =>
  new URL(axios.getUri(config), window.location.href).href;

function currentCareAiScope() {
  const user = getUserData();
  const accountId = user && (user.id || user._id);
  if (!accountId || !user.authToken) throw careAiFailure('LOGIN_REQUIRED');
  let selected;
  try {
    selected = JSON.parse(
      localStorage.getItem(`care-selection-v1:${accountId}`) || 'null'
    );
  } catch (_) {
    throw careAiFailure('AI_REQUEST_STORAGE_UNAVAILABLE');
  }
  const profileId = selected && selected.id;
  const fundingId =
    profileId &&
    localStorage.getItem(`care-funding-v1:${accountId}:${profileId}`);
  if (!profileId || !fundingId)
    throw careAiFailure('EXPLICIT_FUNDING_REQUIRED');
  if (selected.locked) throw careAiFailure('PROFILE_ACCESS_DENIED');
  return {
    origin: new URL(BASE_URL, window.location.href).href.replace(/\/+$/, ''),
    accountId: String(accountId),
    familyId: String(selected.familyId || ''),
    profileId: String(profileId),
    fundingId: String(fundingId)
  };
}

const getQueryParameters = (obj = {}) => {
  return Object.keys(obj)
    .map(k => `${encodeURIComponent(k)}=${encodeURIComponent(obj[k])}`)
    .join('&');
};

export function applyCommunicationTurnHeaders(request, configuredBaseUrl = BASE_URL) {
  const { turnId, generation } = browserTurnInterruptCoordinator.playbackToken();
  if (!turnId || !Number.isSafeInteger(generation)) return request;
  const trustedBase = new URL(configuredBaseUrl, window.location.href);
  const requestBase = new URL(request.baseURL || configuredBaseUrl, window.location.href);
  const target = new URL(request.url, requestBase);
  if (target.origin !== trustedBase.origin || !/\/gpt\/communication(?:\/|$)/.test(target.pathname)) return request;
  request.headers = {
    ...request.headers,
    'X-Turn-Id': turnId,
    'X-Turn-Generation': String(generation)
  };
  return request;
}

export const applyCareRequestHeaders = (
  request,
  configuredBaseUrl = BASE_URL
) => {
  if (request.assertRequestCurrent) {
    request.assertRequestCurrent();
    delete request.assertRequestCurrent;
  }
  if (request.assertClarificationCurrent) {
    request.assertClarificationCurrent();
    delete request.assertClarificationCurrent;
  }
  if (request.accountClosure) return request;
  if (request.careAiRequestScope) {
    const frozen = request.careAiRequestScope;
    const expectedUrl = careAiTargetUrl({
      ...request,
      baseURL: request.baseURL || configuredBaseUrl
    });
    let current;
    try {
      current = currentCareAiScope();
    } catch (_) {
      throw careAiFailure('AI_REQUEST_CONTEXT_CHANGED');
    }
    if (
      process.env.REACT_APP_CARE_COLLABORATION !== 'true' ||
      JSON.stringify(current) !== JSON.stringify(frozen.scope) ||
      getAuthToken() !== frozen.token ||
      expectedUrl !== frozen.target ||
      request.headers?.['Idempotency-Key'] !== frozen.requestId
    ) {
      throw careAiFailure('AI_REQUEST_CONTEXT_CHANGED');
    }
    // Fixed scope is verified here, immediately before transport. Do not let
    // the generic interceptor silently move an old intent to another family.
    request.headers = {
      ...request.headers,
      'X-Care-Profile-Id': current.profileId,
      'X-Care-Funding-Id': current.fundingId
    };
    delete request.careAiRequestScope;
    return request;
  }
  if (process.env.REACT_APP_CARE_COLLABORATION !== 'true') return request;
  const user = getUserData();
  const id = user && (user.id || user._id);
  if (!id) return request;
  const apiBase = new URL(
    request.baseURL || configuredBaseUrl,
    window.location.href
  );
  const trustedApiOrigin = new URL(configuredBaseUrl, window.location.href)
    .origin;
  const target = new URL(request.url, apiBase);
  if (target.origin !== trustedApiOrigin) return request;
  let selected;
  try {
    selected = JSON.parse(
      localStorage.getItem(`care-selection-v1:${id}`) || 'null'
    );
  } catch (_) {
    return request;
  }
  const fundingId =
    selected && localStorage.getItem(`care-funding-v1:${id}:${selected.id}`);
  if (fundingId) {
    request.headers = {
      ...request.headers,
      'X-Care-Profile-Id': selected.id,
      'X-Care-Funding-Id': fundingId,
      'Idempotency-Key':
        request.headers?.['Idempotency-Key'] ||
        Array.from(crypto.getRandomValues(new Uint8Array(16)), b =>
          b.toString(16).padStart(2, '0')
        ).join('')
    };
  }
  return request;
};

function assertNativeMediaCurrent(options) {
  if (options?.guard && !options.guard()) {
    throw Object.assign(new Error('Board media upload was superseded'), { code: 'BOARD_SAVE_CANCELLED' });
  }
}

class API {
  constructor(config = {}) {
    this.axiosInstance = axios.create({
      baseURL: BASE_URL,
      ...config
    });
    this.axiosInstance.interceptors.request.use(applyCareRequestHeaders);
    this.axiosInstance.interceptors.request.use(applyCommunicationTurnHeaders);
    this.axiosInstance.interceptors.request.use(request => {
      if (readRuntimeTier() === OFFLINE)
        throw Object.assign(new Error('Device is offline'), { code: 'OFFLINE' });
      return request;
    });
    this.axiosInstance.interceptors.response.use(
      response => response,
      error => {
        const failedAuthorization =
          error.config?.headers?.Authorization ||
          error.config?.headers?.authorization;
        const currentToken = getAuthToken();
        if (
          error.response?.status === 401 &&
          !error.config?.accountClosure &&
          error.config?.baseURL === BASE_URL &&
          currentToken &&
          failedAuthorization === `Bearer ${currentToken}`
        ) {
          // An expired response from an older account/login must not log out
          // the newer session that is now using this same Axios instance.
          if (isAndroid()) {
            window.FirebasePlugin?.unregister?.();
            window.facebookConnectPlugin.logout(
              function(msg) {
                console.log('disconnect facebook msg' + msg);
              },
              function(msg) {
                console.log('error facebook disconnect msg' + msg);
              }
            );
          }
          getStore().dispatch(logout());
          history.push('/login-signup/');
        }
        return Promise.reject(error);
      }
    );
  }

  async getLanguage(lang) {
    try {
      const { status, data } = await this.axiosInstance.get(
        `/languages/${lang}`
      );
      if (status === 200) return data;
      return null;
    } catch (err) {
      return null;
    }
  }

  async getAzureVoices() {
    if (!AZURE_SPEECH_SUBSCR_KEY) return [];
    const azureVoicesListPath = `${AZURE_VOICES_BASE_PATH_API}list`;
    const headers = {
      'Ocp-Apim-Subscription-Key': AZURE_SPEECH_SUBSCR_KEY
    };
    try {
      const { status, data } = await this.axiosInstance.get(
        azureVoicesListPath,
        { headers }
      );
      if (status === 200) return data;
      return [];
    } catch (err) {
      console.error(err.message);
      return [];
    }
  }

  async arasaacPictogramsSearch(locale, searchText) {
    const pictogSearchTextPath = `${ARASAAC_BASE_PATH_API}pictograms/${locale}/search/${searchText}`;
    try {
      const { status, data } = await this.axiosInstance.get(
        pictogSearchTextPath
      );
      if (status === 200) return data;
      return [];
    } catch (err) {
      return [];
    }
  }
  async arasaacPictogramsGetImageUrl(pictogGetTextPath) {
    try {
      const { status, data } = await this.axiosInstance.get(pictogGetTextPath);
      if (status === 200) return data.image;
      return '';
    } catch (err) {
      return '';
    }
  }

  async globalsymbolsPictogramsSearch(locale, searchText) {
    let language = 'eng';
    if (locale.length === 3) {
      language = locale;
    }
    if (locale.length === 2) {
      language = alpha2ToAlpha3T(locale);
    }
    try {
      const { status, data } = await this.axiosInstance.post(
        '/pictograms/globalsymbols/search',
        { query: searchText, language, limit: 20 }
      );
      if (status === 200 && Array.isArray(data && data.results)) {
        return data.results
          .map(result => {
            const imageUrl = resolveTrustedApiMediaUrl(
              result && result.picto && result.picto.image_url
            );
            return imageUrl
              ? {
                  ...result,
                  picto: { ...result.picto, image_url: imageUrl }
                }
              : null;
          })
          .filter(Boolean);
      }
    } catch (err) {
      // Older cboard-api deployments do not expose the v2 proxy yet.
    }

    const legacyPath = `${GLOBALSYMBOLS_BASE_PATH_API}labels/search/?query=${searchText}&language=${language}&language_iso_format=639-3&limit=20`;
    try {
      const { status, data } = await this.axiosInstance.get(legacyPath);
      return status === 200 && Array.isArray(data) ? data : [];
    } catch (err) {
      return [];
    }
  }

  async login(email, password) {
    const { data } = await this.axiosInstance.post('/user/login', {
      email,
      password
    });

    return data;
  }

  async loginWithPhone(phone, phoneVerificationToken) {
    const { data } = await this.axiosInstance.post('/user/login/phone', {
      phone,
      phoneVerificationToken
    });

    return data;
  }

  async forgot(email) {
    const { data } = await this.axiosInstance.post('/user/forgot', {
      email
    });

    return data;
  }

  async storePassword(userid, password, url) {
    const { data } = await this.axiosInstance.post('/user/store-password', {
      userid: userid,
      token: url,
      password: password
    });

    return data;
  }

  async resetPasswordWithPhone(phone, phoneVerificationToken, password) {
    const { data } = await this.axiosInstance.post(
      '/user/store-password/phone',
      {
        phone,
        phoneVerificationToken,
        password
      }
    );

    return data;
  }

  async oAuthLogin(type, query) {
    if (type === 'apple' || type === 'apple-web') {
      const authCode = query?.substring(1);
      const { data } = await this.axiosInstance.post(
        `/login/${type}/callback`,
        {
          state: 'cordova',
          code: authCode
        }
      );
      return data;
    }
    const { data } = await this.axiosInstance.get(
      `/login/${type}/callback${query}`
    );
    return data;
  }

  async getUserData(userId) {
    const authToken = getAuthToken();
    const headers = {
      Authorization: `Bearer ${authToken}`
    };

    const { data } = await this.axiosInstance.get(`/user/${userId}`, {
      headers
    });
    return data;
  }

  async getBoards({
    page = 1,
    limit = 10,
    offset = 0,
    sort = '-_id',
    search = ''
  } = {}) {
    const query = getQueryParameters({ page, limit, offset, sort, search });
    const url = `/board?${query}`;
    const { data } = await this.axiosInstance.get(url);
    return data;
  }

  async getPublicBoards({
    page = 1,
    limit = 10,
    offset = 0,
    sort = '-_id',
    search = ''
  } = {}) {
    const query = getQueryParameters({ page, limit, offset, sort, search });
    const url = `/board/public?${query}`;
    const { data } = await this.axiosInstance.get(url);
    return data;
  }

  async getMyBoards({
    page = 1,
    limit = 10,
    offset = 0,
    sort = '-_id',
    search = ''
  } = {}) {
    const authToken = getAuthToken();
    if (!(authToken && authToken.length)) {
      throw new Error('Need to be authenticated to perform this request');
    }

    const { email } = getUserData();
    const headers = {
      Authorization: `Bearer ${authToken}`
    };

    const query = getQueryParameters({ page, limit, offset, sort, search });
    const url = `/board/byemail/${email}?${query}`;

    const { data } = await this.axiosInstance.get(url, { headers });
    return data;
  }

  // Fetch the full bodies of a specific set of boards in a single request.
  // POST (not GET) because the id list can be large enough to blow past URL
  // length limits on a fresh-device sync.
  async getBoardsByIds(ids = []) {
    const authToken = getAuthToken();
    if (!(authToken && authToken.length)) {
      throw new Error('Need to be authenticated to perform this request');
    }

    const headers = {
      Authorization: `Bearer ${authToken}`
    };

    const { data } = await this.axiosInstance.post(
      `/board/byids`,
      { ids },
      { headers, timeout: readRuntimeTier() === ECONOMY ? 12000 : 30000 }
    );
    return data;
  }

  async getBoardsSync() {
    const authToken = getAuthToken();
    if (!(authToken && authToken.length)) {
      throw new Error('Need to be authenticated to perform this request');
    }

    const { email } = getUserData();
    const headers = {
      Authorization: `Bearer ${authToken}`
    };

    const { data } = await this.axiosInstance.get(`/board/sync/${email}`, {
      headers, timeout: readRuntimeTier() === ECONOMY ? 6000 : 20000
    });
    return data;
  }

  async getCommunicators({
    page = 1,
    limit = 10,
    offset = 0,
    sort = '-_id',
    search = ''
  } = {}) {
    const authToken = getAuthToken();
    if (!(authToken && authToken.length)) {
      throw new Error('Need to be authenticated to perform this request');
    }

    const { email } = getUserData();
    const headers = {
      Authorization: `Bearer ${authToken}`
    };

    const query = getQueryParameters({ page, limit, offset, sort, search });
    const url = `/communicator/byemail/${email}?${query}`;

    const { data } = await this.axiosInstance.get(url, { headers });
    return data;
  }

  async getBoard(id) {
    const { data } = await this.axiosInstance.get(`/board/${id}`);
    return data;
  }

  async getCbuilderBoard(id) {
    const authToken = getAuthToken();
    if (!(authToken && authToken.length)) {
      throw new Error('Need to be authenticated to perform this request', {
        cause: 401
      });
    }
    const headers = {
      Authorization: `Bearer ${authToken}`
    };
    const { data } = await this.axiosInstance.get(`/board/cbuilder/${id}`, {
      headers
    });
    return data;
  }

  async getSettings() {
    const authToken = getAuthToken();
    if (!(authToken && authToken.length)) {
      throw new Error('Need to be authenticated to perform this request');
    }

    const headers = {
      Authorization: `Bearer ${authToken}`
    };

    const { data } = await this.axiosInstance.get(`/settings`, { headers });
    return data;
  }

  async updateSettings(newSettings = {}) {
    const authToken = getAuthToken();
    if (!(authToken && authToken.length)) {
      throw new Error('Need to be authenticated to perform this request');
    }

    const headers = {
      Authorization: `Bearer ${authToken}`
    };

    const { data } = await this.axiosInstance.post(`/settings`, newSettings, {
      headers
    });

    return data;
  }

  async requestCareTextAi(path, operation, request, options = {}) {
    const originalRequest = request;
    const draftContext = getExpressionDraftRequestContext(request);
    const localIdentity = getPrivatePersonRequestIdentity(request);
    // The hash and wire payload must describe the same immutable submission.
    request = JSON.parse(JSON.stringify(request));
    const authToken = getAuthToken();
    if (!(authToken && authToken.length)) {
      throw new Error('Need to be authenticated to perform this request');
    }

    const requestConfig = {
      headers: { Authorization: `Bearer ${authToken}` }
    };
    const boundedTimeout = resolveCommunicationRequestTimeout(
      options.timeout,
      0
    );
    if (boundedTimeout > 0) {
      requestConfig.timeout = boundedTimeout;
    }
    const externalSignal = options.signal;
    const useAbortController =
      typeof AbortController === 'function' &&
      (boundedTimeout > 0 || Boolean(externalSignal));
    const controller = useAbortController ? new AbortController() : null;
    const onExternalAbort = () => {
      try {
        controller?.abort();
      } catch (_) {
        // Ignore abort propagation errors.
      }
    };
    if (externalSignal) {
      if (externalSignal.aborted) {
        const abortError = new Error('Communication AI request aborted');
        abortError.name = 'AbortError';
        abortError.code = 'ERR_CANCELED';
        throw abortError;
      }
      externalSignal.addEventListener?.('abort', onExternalAbort, {
        once: true
      });
    }
    if (controller) {
      requestConfig.signal = controller.signal;
    } else if (externalSignal) {
      requestConfig.signal = externalSignal;
    }
    const clarification =
      operation === 'communication-sentences' &&
      request.candidateMode === 'clarification';
    const allowClarificationContext =
      clarification && options.allowClarificationContext === true;
    const hasCurrentGuard =
      clarification || typeof options.isCurrent === 'function';
    const assertCurrent = () => {
      if (!hasCurrentGuard) return;
      try {
        if (getAuthToken() === authToken && options.isCurrent?.() === true) {
          return;
        }
      } catch (_) {
        // An unavailable scope cannot authorize dispatch or restoration.
      }
      throw careAiFailure('AI_REQUEST_CONTEXT_CHANGED');
    };
    if (clarification) {
      // Draft recovery can restore a pre-fix body. Never rewrite it under
      // its old request identity or retry it with a new identity.
      const context = request.context;
      const history = context?.recentSentences;
      const feedback = context?.candidateFeedback;
      const hasValidHistory = allowClarificationContext
        ? Array.isArray(history) &&
          history.length <= MAX_CLARIFICATION_CONTEXT_SENTENCES &&
          history.every(
            item =>
              typeof item === 'string' &&
              item.trim().length > 0 &&
              Array.from(item).length <= MAX_CLARIFICATION_CONTEXT_LENGTH &&
              !Array.from(item).some(ch => {
                const code = ch.charCodeAt(0);
                return code <= 0x1f || code === 0x7f;
              })
          )
        : Array.isArray(history) && history.length === 0;
      if (
        !context ||
        typeof context !== 'object' ||
        Array.isArray(context) ||
        !hasValidHistory ||
        Object.keys(context).some(
          key => !['recentSentences', 'candidateFeedback', 'scene'].includes(key)
        ) ||
        !Array.isArray(feedback) ||
        feedback.length !== 0
      ) {
        throw careAiFailure('AI_REQUEST_CONTEXT_CHANGED');
      }
    }
    if (hasCurrentGuard) {
      assertCurrent();
      requestConfig.assertRequestCurrent = assertCurrent;
    }
    let ticket;
    let journal;
    if (process.env.REACT_APP_CARE_COLLABORATION === 'true') {
      const scope = currentCareAiScope();
      journal = careAiJournal();
      ticket = journal.prepare({
        ...scope,
        operation,
        body: request,
        localIdentity
      });
      if (draftContext) draftContext.beforeDispatch({ ...ticket, body: request });
      requestConfig.headers['Idempotency-Key'] = ticket.requestId;
      requestConfig.careAiRequestScope = {
        scope,
        token: authToken,
        requestId: ticket.requestId,
        target: careAiTargetUrl({ baseURL: BASE_URL, url: path })
      };
    }
    try {
      const response = await raceWithCommunicationRequestTimeout(
        this.axiosInstance.post(path, request, requestConfig),
        boundedTimeout,
        {
          onTimeout: () => {
            try {
              controller?.abort();
            } catch (_) {
              // Ignore abort cleanup failures on timeout.
            }
          }
        }
      );
      if (ticket) {
        try {
          journal.observe(ticket, { status: response.status || 200 });
          if (draftContext) draftContext.afterResponse(ticket, true);
        } catch (_) {
          /* Identity was durably written before send. */
        }
        // Drop responses delivered after changing identity; the server receipt
        // remains available under the original account and request identity.
        let unchanged = false;
        try {
          unchanged =
            getAuthToken() === authToken &&
            JSON.stringify(currentCareAiScope()) ===
              JSON.stringify(ticket.scope);
        } catch (_) {
          /* Context became unavailable. */
        }
        if (!unchanged) throw careAiFailure('AI_REQUEST_CONTEXT_CHANGED');
      }
      assertCurrent();
      return restorePrivatePersonAiResponse(
        originalRequest,
        response.data,
        operation
      );
    } catch (error) {
      if (ticket) {
        const code =
          error?.response?.data?.code ||
          error?.response?.data?.error?.code ||
          error?.code;
        try {
          journal.observe(ticket, { status: error?.response?.status, code });
          if (draftContext) draftContext.afterResponse(ticket, false);
        } catch (_) {
          /* Keep original pending identity. */
        }
        if (
          !error.response &&
          ![
            'AI_REQUEST_CONTEXT_CHANGED',
            'LOGIN_REQUIRED',
            'PROFILE_ACCESS_DENIED',
            'AI_REQUEST_STORAGE_UNAVAILABLE',
            'AI_PERSON_REFERENCE_MISMATCH'
          ].includes(code)
        ) {
          error.code = 'AI_REQUEST_RESULT_UNKNOWN';
        }
      }
      assertCurrent();
      throw error;
    } finally {
      if (
        externalSignal &&
        typeof externalSignal.removeEventListener === 'function'
      ) {
        externalSignal.removeEventListener('abort', onExternalAbort);
      }
    }
  }

  async generateCommunicationSentences(request = {}, options = {}) {
    return this.requestCareTextAi(
      '/gpt/communication/sentences',
      'communication-sentences',
      request,
      options
    );
  }

  async generateCommunicationPictogram(request = {}, options = {}) {
    const authToken = getAuthToken();
    if (!(authToken && authToken.length)) {
      throw new Error('Need to be authenticated to perform this request');
    }

    const requestConfig = {
      headers: { Authorization: `Bearer ${authToken}` }
    };
    const timeout = Number(options.timeout);
    if (Number.isFinite(timeout) && timeout > 0) {
      requestConfig.timeout = Math.min(Math.round(timeout), 180000);
    }
    if (options.signal) {
      requestConfig.signal = options.signal;
    }

    const { data } = await this.axiosInstance.post(
      '/gpt/communication/pictogram-generation',
      request,
      requestConfig
    );
    const imageBase64 = String((data && data.imageBase64) || '');
    const provider = String((data && data.provider) || '').trim();
    const model = String((data && data.model) || '').trim();
    const generationId = String((data && data.generationId) || '').trim();
    if (
      !/^[A-Za-z0-9+/]+={0,2}$/.test(imageBase64) ||
      imageBase64.length > 2796208 ||
      !data ||
      data.mimeType !== 'image/png' ||
      !provider ||
      provider.length > 80 ||
      !model ||
      model.length > 160 ||
      !generationId ||
      generationId.length > 128 ||
      data.useScope !== 'device-private' ||
      data.sourceStored !== false ||
      data.publicLicenseDeclared !== false ||
      data.providerTermsApply !== true
    ) {
      throw new Error('Invalid pictogram generation response');
    }

    const blob = dataURLtoBlob(`data:image/png;base64,${imageBase64}`);
    if (!blob.size || blob.size > 2 * 1024 * 1024) {
      throw new Error('Invalid generated pictogram image size');
    }
    return {
      ...data,
      blob,
      fileName: `generated-pictogram-${generationId}.png`
    };
  }

  async getCommunicationAiHealth({ signal, timeout } = {}) {
    const authToken = getAuthToken();
    if (typeof authToken !== 'string' || !authToken.trim()) {
      throw new Error('Need to be authenticated to perform this request');
    }

    const config = { headers: { Authorization: `Bearer ${authToken}` } };
    if (signal) config.signal = signal;
    if (timeout) config.timeout = resolveCommunicationRequestTimeout(timeout, 6000);
    const request = this.axiosInstance.get('/gpt/communication/health', config);
    const { data } = config.timeout
      ? await raceWithCommunicationRequestTimeout(request, config.timeout)
      : await request;
    return data;
  }

  async synthesizeCommunicationSpeech(request = {}, options = {}) {
    const authToken = getAuthToken();
    if (typeof authToken !== 'string' || !authToken.trim()) {
      throw new Error('Need to be authenticated to perform this request');
    }

    const rawText = String((request && request.text) || '').trim();
    if (!rawText) {
      throw new Error('Need text to perform this request');
    }
    const payload = {
      text: rawText.slice(0, 300)
    };
    const rate = Number(request && request.rate);
    if (Number.isFinite(rate)) {
      payload.rate = Math.round(Math.max(0.5, Math.min(2, rate)) * 10) / 10;
    }
    const voice =
      typeof (request && request.voice) === 'string'
        ? request.voice.trim().slice(0, 80)
        : '';
    if (voice) {
      payload.voice = voice;
    }

    const boundedTimeout = resolveCommunicationRequestTimeout(
      options.timeout,
      6000
    );
    const controller =
      typeof AbortController === 'function' ? new AbortController() : null;
    const externalSignal = options.signal;
    const onExternalAbort = () => {
      try {
        controller?.abort();
      } catch (_) {
        // Ignore abort propagation failures.
      }
    };
    if (externalSignal) {
      if (externalSignal.aborted) {
        const abortError = new Error('Communication speech request aborted');
        abortError.name = 'AbortError';
        abortError.code = 'ERR_CANCELED';
        throw abortError;
      }
      externalSignal.addEventListener?.('abort', onExternalAbort, {
        once: true
      });
    }

    const requestConfig = {
      headers: {
        Authorization: `Bearer ${authToken}`,
        Accept: 'audio/mpeg'
      },
      responseType: 'blob',
      timeout: boundedTimeout,
      assertRequestCurrent: () => {
        if (getAuthToken() !== authToken || options.isCurrent?.() === false) {
          throw Object.assign(new Error('Communication speech request superseded'), {
            name: 'AbortError',
            code: 'ERR_CANCELED'
          });
        }
      }
    };
    if (controller) {
      requestConfig.signal = controller.signal;
    } else if (externalSignal) {
      requestConfig.signal = externalSignal;
    }

    try {
      const response = await raceWithCommunicationRequestTimeout(
        this.axiosInstance.post(
          '/gpt/communication/speech',
          payload,
          requestConfig
        ),
        boundedTimeout,
        {
          onTimeout: () => {
            try {
              controller?.abort();
            } catch (_) {
              // Ignore abort cleanup failures on timeout.
            }
          }
        }
      );
      const data = response && response.data;
      const blob =
        data instanceof Blob
          ? data
          : data instanceof ArrayBuffer || ArrayBuffer.isView(data)
            ? new Blob([data], { type: 'audio/mpeg' })
            : null;
      if (!blob || blob.type !== 'audio/mpeg' || !blob.size || blob.size > 8 * 1024 * 1024) {
        throw new Error('Invalid communication speech audio response');
      }
      return blob;
    } finally {
      if (
        externalSignal &&
        typeof externalSignal.removeEventListener === 'function'
      ) {
        externalSignal.removeEventListener('abort', onExternalAbort);
      }
    }
  }

  async getCommunicationAiUsage() {
    const authToken = getAuthToken();
    if (!(authToken && authToken.length)) {
      throw new Error('Need to be authenticated to perform this request');
    }

    const { data } = await this.axiosInstance.get('/gpt/communication/usage', {
      headers: { Authorization: `Bearer ${authToken}` }
    });
    return data;
  }

  async getCommunicationServiceHealth() {
    const { data } = await this.axiosInstance.get('/health', {
      validateStatus: status => status === 200 || status === 503
    });
    return data;
  }

  async resegmentCommunicationText(request = {}, options = {}) {
    return this.requestCareTextAi(
      '/gpt/communication/resegment',
      'communication-resegment',
      request,
      options
    );
  }

  async recommendCommunicationTiles(request = {}, options = {}) {
    const authToken = getAuthToken();
    if (!(authToken && authToken.length)) {
      throw new Error('Need to be authenticated to perform this request');
    }
    const selectedTileIds = Array.from(
      new Set(
        (Array.isArray(request?.selectedTileIds) ? request.selectedTileIds : [])
          .filter(isSafeRecommendTileId)
          .map(id => truncateCodePoints(String(id || '').trim(), 64))
          .filter(Boolean)
      )
    ).slice(0, 12);
    const selectedTileIdSet = new Set(selectedTileIds);
    const candidates = (Array.isArray(request?.candidates) ? request.candidates : [])
      .filter(
        item =>
          isSafeRecommendTileId(item?.id) &&
          isSafeRecommendTileLabel(item?.label)
      )
      .map(item => ({
        id: truncateCodePoints(String(item?.id || '').trim(), 64),
        label: truncateCodePoints(
          String(item?.label || '')
            .trim()
            .replace(/\s+/g, ' '),
          24
        ),
        ...(typeof item?.role === 'string' && item.role.trim()
          ? { role: truncateCodePoints(item.role.trim(), 24) }
          : {})
      }))
      .filter(item => item.id && item.label && !selectedTileIdSet.has(item.id))
      .slice(0, MAX_RECOMMEND_CANDIDATE_TILES);
    const allowedIds = new Set(candidates.map(item => item.id));
    if (options.allowedTileIds) {
      const explicitIds = new Set(
        Array.from(options.allowedTileIds)
          .map(id => String(id || '').trim())
          .filter(Boolean)
      );
      for (const id of Array.from(allowedIds)) {
        if (!explicitIds.has(id)) allowedIds.delete(id);
      }
    }
    const limit = Math.max(
      1,
      Math.min(
        MAX_RECOMMEND_RETURN_TILES,
        Number(request?.limit) || MAX_RECOMMEND_RETURN_TILES
      )
    );
    const rawScene =
      typeof request?.context?.scene === 'string'
        ? request.context.scene
        : typeof request?.scene === 'string'
        ? request.scene
        : '';
    const scene = rawScene.trim().slice(0, 32);
    const recentSentences = (Array.isArray(request?.context?.recentSentences)
      ? request.context.recentSentences
      : []
    )
      .map(item =>
        Array.from(String(item || ''))
          .map(ch => {
            const code = ch.charCodeAt(0);
            return code <= 0x1f || code === 0x7f ? ' ' : ch;
          })
          .join('')
          .replace(/\s+/g, ' ')
          .trim()
      )
      .map(item => Array.from(item).slice(0, MAX_CLARIFICATION_CONTEXT_LENGTH).join('').trim())
      .filter(Boolean)
      .slice(-MAX_CLARIFICATION_CONTEXT_SENTENCES);
    const contextPayload = {
      ...(scene ? { scene } : {}),
      ...(recentSentences.length ? { recentSentences } : {})
    };
    const payload = {
      contractVersion: Number(request?.contractVersion) || 1,
      selectedLabels: (Array.isArray(request?.selectedLabels)
        ? request.selectedLabels
        : []
      )
        .filter(isSafeRecommendTileLabel)
        .map(label =>
          truncateCodePoints(
            String(label || '')
              .trim()
              .replace(/\s+/g, ' '),
            24
          )
        )
        .filter(Boolean)
        .slice(0, 12),
      selectedTileIds,
      candidates: candidates.filter(item => allowedIds.has(item.id)),
      limit,
      ...(Object.keys(contextPayload).length ? { context: contextPayload } : {})
    };
    const boundedTimeout = resolveCommunicationRequestTimeout(
      options.timeout,
      COMMUNICATION_AI_SOFT_TIMEOUT_MS
    );
    const controller =
      typeof AbortController === 'function' ? new AbortController() : null;
    const externalSignal = options.signal;
    const onExternalAbort = () => {
      try {
        controller?.abort();
      } catch (_) {
        // Ignore abort propagation failures.
      }
    };
    if (externalSignal) {
      if (externalSignal.aborted) {
        const abortError = new Error('Communication tile recommend aborted');
        abortError.name = 'AbortError';
        abortError.code = 'ERR_CANCELED';
        throw abortError;
      }
      externalSignal.addEventListener?.('abort', onExternalAbort, {
        once: true
      });
    }
    const hasCurrentGuard = typeof options.isCurrent === 'function';
    const assertCurrent = () => {
      if (!hasCurrentGuard) return;
      try {
        if (getAuthToken() === authToken && options.isCurrent() === true) {
          return;
        }
      } catch (_) {
        // Unavailable scope cannot authorize delivery.
      }
      throw careAiFailure('AI_REQUEST_CONTEXT_CHANGED');
    };
    const requestConfig = {
      headers: { Authorization: `Bearer ${authToken}` },
      timeout: boundedTimeout
    };
    if (controller) {
      requestConfig.signal = controller.signal;
    } else if (externalSignal) {
      requestConfig.signal = externalSignal;
    }
    if (hasCurrentGuard) {
      assertCurrent();
      requestConfig.assertRequestCurrent = assertCurrent;
    }
    try {
      const response = await raceWithCommunicationRequestTimeout(
        this.axiosInstance.post(
          '/gpt/communication/recommend-tiles',
          payload,
          requestConfig
        ),
        boundedTimeout,
        {
          onTimeout: () => {
            try {
              controller?.abort();
            } catch (_) {
              // Ignore abort cleanup failures on timeout.
            }
          }
        }
      );
      assertCurrent();
      const data = response?.data;
      const seen = new Set();
      const tileIds = (Array.isArray(data?.tileIds) ? data.tileIds : [])
        .filter(id => typeof id === 'string')
        .map(id => id.trim())
        .filter(id => {
          if (!id || seen.has(id) || !allowedIds.has(id)) return false;
          seen.add(id);
          return true;
        })
        .slice(0, limit);
      return {
        tileIds,
        provider: String(data?.provider || 'cboard-api-ai')
      };
    } catch (error) {
      assertCurrent();
      throw error;
    } finally {
      if (
        externalSignal &&
        typeof externalSignal.removeEventListener === 'function'
      ) {
        externalSignal.removeEventListener('abort', onExternalAbort);
      }
    }
  }

  async postGuardedCommunicationRequest(path, body, headers, options = {}) {
    const authToken = getAuthToken();
    if (!(authToken && authToken.length)) {
      throw new Error('Need to be authenticated to perform this request');
    }
    const requestConfig = {
      headers: {
        Authorization: `Bearer ${authToken}`,
        ...headers
      }
    };
    const boundedTimeout = resolveCommunicationRequestTimeout(
      options.timeout,
      0
    );
    if (boundedTimeout > 0) {
      requestConfig.timeout = boundedTimeout;
    }
    const hasCurrentGuard = typeof options.isCurrent === 'function';
    const assertCurrent = () => {
      if (!hasCurrentGuard) return;
      try {
        if (getAuthToken() === authToken && options.isCurrent() === true) {
          return;
        }
      } catch (_) {
        // An unavailable scope cannot authorize dispatch or delivery.
      }
      throw careAiFailure('AI_REQUEST_CONTEXT_CHANGED');
    };
    if (hasCurrentGuard) {
      assertCurrent();
      requestConfig.assertRequestCurrent = assertCurrent;
    }
    try {
      const { data } = await raceWithCommunicationRequestTimeout(
        this.axiosInstance.post(path, body, requestConfig),
        boundedTimeout
      );
      assertCurrent();
      return data;
    } catch (error) {
      assertCurrent();
      throw error;
    }
  }

  async normalizeCommunicationDialectText(request = {}, options = {}) {
    return this.postGuardedCommunicationRequest(
      '/gpt/communication/dialect-normalization',
      request,
      {},
      options
    );
  }

  async recognizeCommunicationDialectAudio(file, options = {}) {
    const authToken = getAuthToken();
    if (!(authToken && authToken.length)) {
      throw new Error('Need to be authenticated to perform this request');
    }
    if (!file) {
      throw new Error('Need audio to perform this request');
    }

    const formData = new FormData();
    formData.append(
      'audio',
      file,
      file.name || 'communication-cantonese-audio'
    );
    return this.postGuardedCommunicationRequest(
      '/gpt/communication/dialect-asr',
      formData,
      { 'Content-Type': 'multipart/form-data' },
      options
    );
  }

  async recognizeCommunicationImageText(file, options = {}) {
    const authToken = getAuthToken();
    if (!(authToken && authToken.length)) {
      throw new Error('Need to be authenticated to perform this request');
    }
    if (!file) {
      throw new Error('Need an image to perform this request');
    }

    const formData = new FormData();
    formData.append('image', file, file.name || 'communication-ocr-image');
    return this.postGuardedCommunicationRequest(
      '/gpt/communication/ocr',
      formData,
      { 'Content-Type': 'multipart/form-data' },
      options
    );
  }

  async suggestCommunicationPictogramMetadata(file) {
    const authToken = getAuthToken();
    if (!(authToken && authToken.length)) {
      throw new Error('Need to be authenticated to perform this request');
    }
    if (!file) {
      throw new Error('Need an image to perform this request');
    }

    const formData = new FormData();
    formData.append(
      'image',
      file,
      file.name || 'communication-pictogram-image'
    );
    const { data } = await this.axiosInstance.post(
      '/gpt/communication/pictogram-metadata',
      formData,
      {
        headers: {
          Authorization: `Bearer ${authToken}`,
          'Content-Type': 'multipart/form-data'
        }
      }
    );
    return data;
  }

  async removeCommunicationImageBackground(file) {
    const authToken = getAuthToken();
    if (!(authToken && authToken.length)) {
      throw new Error('Need to be authenticated to perform this request');
    }
    if (!file) {
      throw new Error('Need an image to perform this request');
    }

    const formData = new FormData();
    formData.append(
      'image',
      file,
      file.name || 'communication-background-removal-image'
    );
    const { data } = await this.axiosInstance.post(
      '/gpt/communication/background-removal',
      formData,
      {
        headers: {
          Authorization: `Bearer ${authToken}`,
          'Content-Type': 'multipart/form-data'
        }
      }
    );
    const imageBase64 = String((data && data.imageBase64) || '');
    const width = Number(data && data.width);
    const height = Number(data && data.height);
    if (
      !/^[A-Za-z0-9+/]+={0,2}$/.test(imageBase64) ||
      imageBase64.length > 5592408 ||
      !data ||
      data.mimeType !== 'image/png' ||
      data.sourceStored !== false ||
      data.originalRetained !== true ||
      !Number.isInteger(width) ||
      !Number.isInteger(height) ||
      width < 1 ||
      height < 1 ||
      width > 8192 ||
      height > 8192
    ) {
      throw new Error('Invalid background removal response');
    }

    const blob = dataURLtoBlob(`data:image/png;base64,${imageBase64}`);
    if (!blob.size || blob.size > 4 * 1024 * 1024) {
      throw new Error('Invalid background removal image size');
    }
    return {
      ...data,
      blob,
      fileName: 'pictogram-no-background.png'
    };
  }

  async searchCommunicationPictograms(tokens = [], { compareLibraries = false, pages = [] } = {}) {
    const normalizedTokens = Array.from(
      new Set(
        (Array.isArray(tokens) ? tokens : [])
          .map(token => String(token || '').trim())
          .filter(token => token && token.length <= 24)
      )
    ).slice(0, 12);

    if (!normalizedTokens.length) return compareLibraries ? { results: [], completedTokens: [] } : [];

    const { data } = await this.axiosInstance.post('/pictograms/search', {
      ...(compareLibraries ? { compareLibraries: true } : {}),
      ...(compareLibraries && pages.length ? { pages: pages.slice(0, normalizedTokens.length) } : {}),
      tokens: normalizedTokens
    });
    const results = data && Array.isArray(data.results) ? data.results : [];

    const composition = data?.composition;
    if (composition?.decision === 'abstain') {
      return compareLibraries ? { results: [], completedTokens: [], composition } : [];
    }
    const valid = results
      .map(result => {
        const pictogram = result && result.pictogram;
        if (isUnreleasedPictogramSearchResult(result)) return null;
        const imageUrl = resolveTrustedApiMediaUrl(
          pictogram && (pictogram.imageUrl || pictogram.image)
        );
        if (
          !result ||
          !result.token ||
          !pictogram ||
          !imageUrl ||
          !TRUSTED_PUBLIC_PICTOGRAM_MEDIA_PATH.test(new URL(imageUrl).pathname)
        )
          return null;
        const token = String(result.token).trim();
        if (!normalizedTokens.includes(token)) return null;
        const candidate = revalidatePublicPictogramSearchResult(token, {
          ...pictogram, image: imageUrl, imageUrl
        });
        return candidate ? { token, pictogram: candidate } : null;
      })
      .filter(Boolean);
    if (!compareLibraries) return valid;
    const completedTokens = normalizedTokens.filter(token =>
      Array.isArray(data?.completedTokens) && data.completedTokens.includes(token) &&
      results.filter(row => row?.token === token).length === valid.filter(row => row.token === token).length
    );
    const moreTokens = normalizedTokens.filter(token => Array.isArray(data?.moreTokens) &&
      data.moreTokens.includes(token) && !completedTokens.includes(token));
    return { results: valid, completedTokens, ...(moreTokens.length ? { moreTokens } : {}),
      ...(composition ? { composition } : {}) };
  }

  async downloadCommunicationPictogram(pictogram) {
    const url = resolveTrustedApiMediaUrl(pictogram && pictogram.image);
    if (!url || !TRUSTED_PUBLIC_PICTOGRAM_MEDIA_PATH.test(new URL(url).pathname)) {
      throw new Error('Invalid public pictogram media URL');
    }
    const { data } = await this.axiosInstance.get(url, {
      responseType: 'blob',
      timeout: 15000
    });
    if (
      !data ||
      !data.size ||
      data.size > 1024 * 1024 ||
      !/^image\/(png|jpeg|gif|webp)$/.test(data.type)
    ) {
      throw new Error('Invalid pictogram image or image exceeds 1 MiB');
    }
    return data;
  }

  async getPrivatePictureLibraryMetadata() {
    const authToken = getAuthToken();
    if (!(authToken && authToken.length)) {
      throw new Error('Need to be authenticated to perform this request');
    }
    const { data } = await this.axiosInstance.get(
      '/communication/private-library',
      { headers: { Authorization: `Bearer ${authToken}` } }
    );
    return data;
  }

  async convertCommunicationAacFile(file, format, locale = 'zh-CN') {
    const authToken = getAuthToken();
    if (!(authToken && authToken.length)) {
      throw new Error('Need to be authenticated to perform this request');
    }
    const normalizedFormat = String(format || '').toLowerCase();
    if (!['snap', 'touchchat'].includes(normalizedFormat)) {
      throw new Error('AAC import format must be snap or touchchat');
    }
    if (
      !file ||
      !Number.isFinite(file.size) ||
      file.size <= 0 ||
      file.size > 20 * 1024 * 1024
    ) {
      throw new Error('AAC import file must be no larger than 20 MiB');
    }

    const formData = new FormData();
    formData.append('file', file, file.name || `imported.${normalizedFormat}`);
    const { data } = await this.axiosInstance.post(
      '/communication/aac-import/convert',
      formData,
      {
        headers: {
          Authorization: `Bearer ${authToken}`,
          'Content-Type': 'multipart/form-data'
        },
        params: {
          format: normalizedFormat,
          locale: String(locale || 'zh-CN')
        }
      }
    );
    if (
      !data ||
      data.format !== 'picinterpreter-aac-conversion' ||
      data.contractVersion !== 1 ||
      !Array.isArray(data.documents) ||
      !data.documents.length
    ) {
      throw new Error('Invalid AAC import conversion response');
    }
    return data;
  }

  async uploadPrivatePictureLibrary(archive) {
    const authToken = getAuthToken();
    if (!(authToken && authToken.length)) {
      throw new Error('Need to be authenticated to perform this request');
    }
    if (
      !archive ||
      !Number.isFinite(archive.size) ||
      archive.size <= 0 ||
      archive.size > 20 * 1024 * 1024
    ) {
      throw new Error(
        'Private picture library must be an encrypted backup up to 20 MiB'
      );
    }

    const formData = new FormData();
    formData.append(
      'file',
      archive,
      'picinterpreter-private-picture-library.pijenc'
    );
    const { data } = await this.axiosInstance.post(
      '/communication/private-library',
      formData,
      {
        headers: {
          Authorization: `Bearer ${authToken}`,
          'Content-Type': 'multipart/form-data'
        }
      }
    );
    return data;
  }

  async downloadPrivatePictureLibrary() {
    const authToken = getAuthToken();
    if (!(authToken && authToken.length)) {
      throw new Error('Need to be authenticated to perform this request');
    }
    const { data } = await this.axiosInstance.get(
      '/communication/private-library/download',
      {
        headers: { Authorization: `Bearer ${authToken}` },
        responseType: 'blob'
      }
    );
    if (
      !data ||
      !Number.isFinite(data.size) ||
      data.size <= 0 ||
      data.size > 20 * 1024 * 1024
    ) {
      throw new Error('Invalid private picture library download');
    }
    return data;
  }

  async deletePrivatePictureLibrary() {
    const authToken = getAuthToken();
    if (!(authToken && authToken.length)) {
      throw new Error('Need to be authenticated to perform this request');
    }
    const { data } = await this.axiosInstance.delete(
      '/communication/private-library',
      { headers: { Authorization: `Bearer ${authToken}` } }
    );
    return data;
  }

  async getPrivateDeviceDataMetadata() {
    const authToken = getAuthToken();
    if (!(authToken && authToken.length)) {
      throw new Error('Need to be authenticated to perform this request');
    }
    const { data } = await this.axiosInstance.get(
      '/communication/private-device-data',
      { headers: { Authorization: `Bearer ${authToken}` } }
    );
    return data;
  }

  async uploadPrivateDeviceData(archive) {
    const authToken = getAuthToken();
    if (!(authToken && authToken.length)) {
      throw new Error('Need to be authenticated to perform this request');
    }
    if (
      !archive ||
      !Number.isFinite(archive.size) ||
      archive.size <= 0 ||
      archive.size > 20 * 1024 * 1024
    ) {
      throw new Error(
        'Private device data must be an encrypted backup up to 20 MiB'
      );
    }

    const formData = new FormData();
    formData.append(
      'file',
      archive,
      'picinterpreter-private-device-data.pijenc'
    );
    const { data } = await this.axiosInstance.post(
      '/communication/private-device-data',
      formData,
      {
        headers: {
          Authorization: `Bearer ${authToken}`,
          'Content-Type': 'multipart/form-data'
        }
      }
    );
    return data;
  }

  async downloadPrivateDeviceData() {
    const authToken = getAuthToken();
    if (!(authToken && authToken.length)) {
      throw new Error('Need to be authenticated to perform this request');
    }
    const { data } = await this.axiosInstance.get(
      '/communication/private-device-data/download',
      {
        headers: { Authorization: `Bearer ${authToken}` },
        responseType: 'blob'
      }
    );
    if (
      !data ||
      !Number.isFinite(data.size) ||
      data.size <= 0 ||
      data.size > 20 * 1024 * 1024
    ) {
      throw new Error('Invalid private device-data download');
    }
    return data;
  }

  async deletePrivateDeviceData() {
    const authToken = getAuthToken();
    if (!(authToken && authToken.length)) {
      throw new Error('Need to be authenticated to perform this request');
    }
    const { data } = await this.axiosInstance.delete(
      '/communication/private-device-data',
      { headers: { Authorization: `Bearer ${authToken}` } }
    );
    return data;
  }

  async syncConfirmedReceiverRecords(records = []) {
    if (!buildConfirmedReceiverSyncPayload(records).length) {
      return {
        acceptedCount: 0,
        conflictCount: 0,
        conflictedRecordIds: [],
        records: [],
        deletedRecordIds: [],
        deletedRecords: [],
        localOnly: true
      };
    }
    const authToken = getAuthToken();
    if (!(authToken && authToken.length)) {
      throw new Error('Need to be authenticated to perform this request');
    }

    const { data } = await this.axiosInstance.post(
      '/communication/receiver-records/sync',
      { records: buildConfirmedReceiverSyncPayload(records) },
      { headers: { Authorization: `Bearer ${authToken}` } }
    );
    const deletedRecords =
      data && Array.isArray(data.deletedRecords)
        ? data.deletedRecords
            .map(record => ({
              id: String((record && record.id) || '').trim(),
              deletedAt: Number(record && record.deletedAt) || 0,
              deletedBy: String((record && record.deletedBy) || '').trim(),
              serverVersion: Number(record && record.serverVersion) || 1
            }))
            .filter(record => record.id && record.deletedAt && record.deletedBy)
        : [];
    const deletedRecordIds = Array.from(
      new Set([
        ...(data && Array.isArray(data.deletedRecordIds)
          ? data.deletedRecordIds
          : []),
        ...deletedRecords.map(record => record.id)
      ])
    )
      .map(value => String(value || '').trim())
      .filter(Boolean);
    return {
      acceptedCount: Number(data && data.acceptedCount) || 0,
      conflictCount: Number(data && data.conflictCount) || 0,
      conflictedRecordIds:
        data && Array.isArray(data.conflictedRecordIds)
          ? data.conflictedRecordIds
              .map(value => String(value || '').trim())
              .filter(Boolean)
          : [],
      records: data && Array.isArray(data.records) ? data.records : [],
      deletedRecordIds,
      deletedRecords
    };
  }

  async deleteConfirmedReceiverRecords(recordIds = []) {
    // Ordinary history belongs to this device. Never mutate legacy cloud history.
    const ids = Array.from(
      new Set(
        (Array.isArray(recordIds) ? recordIds : [])
          .map(value => String(value || '').trim())
          .filter(Boolean)
      )
    );
    return {
      deletedCount: ids.length,
      deletedRecordIds: ids,
      deletedRecords: []
    };
  }

  async syncCommunicationSavedPhrases(phrases = []) {
    const authToken = getAuthToken();
    if (!(authToken && authToken.length)) {
      throw new Error('Need to be authenticated to perform this request');
    }

    const { data } = await this.axiosInstance.post(
      '/communication/saved-phrases/sync',
      {
        phrases: buildCommunicationSavedPhraseSyncPayload(phrases)
      },
      { headers: { Authorization: `Bearer ${authToken}` } }
    );
    const deletedPhrases = normalizeSavedPhraseTombstones(
      data && data.deletedPhrases
    );
    const deletedPhraseIds = Array.from(
      new Set([
        ...(data && Array.isArray(data.deletedPhraseIds)
          ? data.deletedPhraseIds
          : []),
        ...deletedPhrases.map(phrase => phrase.id)
      ])
    )
      .map(value => String(value || '').trim())
      .filter(Boolean);

    return {
      acceptedCount: Number(data && data.acceptedCount) || 0,
      conflictCount: Number(data && data.conflictCount) || 0,
      conflictedPhraseIds:
        data && Array.isArray(data.conflictedPhraseIds)
          ? data.conflictedPhraseIds
              .map(value => String(value || '').trim())
              .filter(Boolean)
          : [],
      phrases: data && Array.isArray(data.phrases) ? data.phrases : [],
      deletedPhraseIds,
      deletedPhrases
    };
  }

  async deleteCommunicationSavedPhrases(phraseIds = [], options = {}) {
    const authToken = getAuthToken();
    if (!(authToken && authToken.length)) {
      throw new Error('Need to be authenticated to perform this request');
    }

    const normalizedIds = Array.from(
      new Set(
        (Array.isArray(phraseIds) ? phraseIds : [])
          .map(value => String(value || '').trim())
          .filter(Boolean)
      )
    ).slice(0, 100);
    const data = options.deleteAll
      ? { deleteAll: true }
      : { phraseIds: normalizedIds };
    if (!options.deleteAll && !normalizedIds.length) {
      return {
        deletedCount: 0,
        deletedPhraseIds: [],
        deletedPhrases: []
      };
    }

    const response = await this.axiosInstance.delete(
      '/communication/saved-phrases',
      {
        data,
        headers: { Authorization: `Bearer ${authToken}` }
      }
    );
    const deletedPhrases = normalizeSavedPhraseTombstones(
      response.data && response.data.deletedPhrases
    );
    return {
      deletedCount: Number(response.data && response.data.deletedCount) || 0,
      deletedPhraseIds: Array.from(
        new Set([
          ...(response.data && Array.isArray(response.data.deletedPhraseIds)
            ? response.data.deletedPhraseIds
            : normalizedIds),
          ...deletedPhrases.map(phrase => phrase.id)
        ])
      )
        .map(value => String(value || '').trim())
        .filter(Boolean),
      deletedPhrases
    };
  }

  async updateUser(user) {
    const authToken = getAuthToken();
    if (!(authToken && authToken.length)) {
      throw new Error('Need to be authenticated to perform this request');
    }

    const headers = {
      Authorization: `Bearer ${authToken}`
    };

    const { data } = await this.axiosInstance.put(`/user/${user.id}`, user, {
      headers
    });

    return data;
  }

  async getPublicBoardBundle(id) {
    const { data } = await this.axiosInstance.get(`/board/public/${id}/bundle`);
    return data;
  }

  async createBoard(board) {
    const authToken = getAuthToken();
    if (!(authToken && authToken.length)) {
      throw new Error('Need to be authenticated to perform this request');
    }
    const headers = {
      Authorization: `Bearer ${authToken}`
    };

    const { data } = await this.axiosInstance.post(`/board`, board, {
      headers
    });
    return data;
  }

  async updateBoard(board) {
    const authToken = getAuthToken();
    if (!(authToken && authToken.length)) {
      throw new Error('Need to be authenticated to perform this request');
    }

    const headers = {
      Authorization: `Bearer ${authToken}`
    };

    const { data } = await this.axiosInstance.put(`/board/${board.id}`, board, {
      headers
    });

    return data;
  }

  async deleteBoard(boardId) {
    const authToken = getAuthToken();
    if (!(authToken && authToken.length)) {
      throw new Error('Need to be authenticated to perform this request');
    }

    const headers = {
      Authorization: `Bearer ${authToken}`
    };

    const { data } = await this.axiosInstance.delete(`/board/${boardId}`, {
      headers
    });

    return data;
  }

  async boardReport(reportedBoardData) {
    const authToken = getAuthToken();
    if (!(authToken && authToken.length)) {
      throw new Error('Need to be authenticated to perform this request');
    }

    const headers = {
      Authorization: `Bearer ${authToken}`
    };

    const { data } = await this.axiosInstance.post(
      `/board/report`,
      reportedBoardData,
      { headers }
    );
    return data;
  }

  async tryUploadDataURL(dataURL, filename, checkExtension = false, options) {
    assertNativeMediaCurrent(options);
    let blob;
    try {
      blob = dataURLtoBlob(dataURL);
    } catch (e) {
      return { url: null, unrecoverable: true };
    }
    let name = filename;
    if (checkExtension) {
      const extension = blob.type === 'image/svg+xml' ? 'svg' : (blob.type.split('/')[1] || 'png').toLowerCase();
      name = `${filename}.${extension}`;
    }
    try {
      const url = await this.uploadFile(blob, name);
      assertNativeMediaCurrent(options);
      return { url, unrecoverable: false };
    } catch (e) {
      if (e.code === 'BOARD_SAVE_CANCELLED') throw e;
      const limit = mediaUploadLimitMessage(e);
      return { url: null, unrecoverable: false, ...(limit ? { limit } : {}) };
    }
  }

  async uploadFromDataURL(dataURL, filename, checkExtension = false) {
    const { url } = await this.tryUploadDataURL(
      dataURL,
      filename,
      checkExtension
    );
    return url;
  }

  async uploadTileImageMedia(tile, options) {
    assertNativeMediaCurrent(options);
    if (isDataURL(tile.image)) {
      const result = await this.tryUploadDataURL(
        tile.image,
        tile.id,
        true,
        ...(options ? [options] : [])
      );
      return { attempted: true, ...result };
    }

    if (isLocalFileURL(tile.image) && isAndroid()) {
      const resolved = await new Promise(resolve => {
        window.resolveLocalFileSystemURL(
          tile.image,
          fileEntry => {
            fileEntry.file(
              file => resolve({ file }),
              error => resolve({ error })
            );
          },
          error => resolve({ error })
        );
      });
      assertNativeMediaCurrent(options);
      if (!resolved.file) {
        return {
          attempted: true,
          url: null,
          unrecoverable: isUnrecoverableFileError(resolved.error)
        };
      }

      let realBlob;
      try {
        realBlob = await cvaFileToBlob(resolved.file, 'image/png');
      } catch (e) {
        return { attempted: true, url: null, unrecoverable: true };
      }

      assertNativeMediaCurrent(options);

      try {
        const segments = tile.image.split('/');
        const name = segments[segments.length - 1] || tile.id;
        const url = await this.uploadFile(realBlob, name);
        assertNativeMediaCurrent(options);
        return { attempted: true, url, unrecoverable: false };
      } catch (e) {
        if (e.code === 'BOARD_SAVE_CANCELLED') throw e;
        const limit = mediaUploadLimitMessage(e);
        return { attempted: true, url: null, unrecoverable: false, ...(limit ? { limit } : {}) };
      }
    }

    return { attempted: false, url: null, unrecoverable: false };
  }

  async uploadTileSoundMedia(tile, options) {
    assertNativeMediaCurrent(options);
    if (isDataURL(tile.sound)) {
      const result = await this.tryUploadDataURL(
        tile.sound,
        `${tile.id}.${tileSoundFileExtension(tile.sound)}`,
        ...(options ? [false, options] : [])
      );
      return { attempted: true, ...result };
    }

    return { attempted: false, url: null, unrecoverable: false };
  }

  async uploadBoardCaptionMedia(board, options) {
    assertNativeMediaCurrent(options);
    if (isDataURL(board?.caption)) {
      const result = await this.tryUploadDataURL(
        board.caption,
        board.id,
        true,
        ...(options ? [options] : [])
      );
      return { attempted: true, ...result };
    }

    return { attempted: false, url: null, unrecoverable: false };
  }

  async uploadBoardLocalMedia(board, options) {
    assertNativeMediaCurrent(options);
    const tiles = board?.tiles || [];
    const targets = tiles.filter(
      tile =>
        isDataURL(tile?.image) ||
        isLocalFileURL(tile?.image) ||
        isDataURL(tile?.sound)
    );

    const captionIsTarget = isDataURL(board?.caption);

    if (!targets.length && !captionIsTarget) {
      return { board, hadFailure: false };
    }
    if (readRuntimeTier() === OFFLINE) return { board, hadFailure: true };

    const tileUpdates = {};
    let hadFailure = false;
    let uploadLimitMessage = '';

    const applyMedia = (result, apply) => {
      if (!result.attempted) return;
      if (result.url) apply(result.url);
      else if (result.unrecoverable) apply('');
      else {
        hadFailure = true;
        uploadLimitMessage ||= result.limit || '';
      }
    };

    const captionPromise = captionIsTarget
      ? this.uploadBoardCaptionMedia(board, ...(options ? [options] : []))
          .then(value => ({ value }), error => ({ error }))
      : null;
    if (captionPromise && readRuntimeTier() === ECONOMY) await captionPromise;

    const uploadTarget = async tile => {
      try {
        assertNativeMediaCurrent(options);
        const imageUpload = this.uploadTileImageMedia(tile, ...(options ? [options] : []));
        if (readRuntimeTier() === ECONOMY) {
          await imageUpload;
          assertNativeMediaCurrent(options);
          if (readRuntimeTier() === OFFLINE) {
            hadFailure = true;
            return;
          }
        }
        const [image, sound] = await Promise.all([
          imageUpload,
          this.uploadTileSoundMedia(tile, ...(options ? [options] : []))
        ]);
        assertNativeMediaCurrent(options);

        const update = {};
        applyMedia(image, url => (update.image = url));
        applyMedia(sound, url => (update.sound = url));

        if (Object.keys(update).length) {
          tileUpdates[tile.id] = update;
        }
      } catch (e) {
        if (e.code === 'BOARD_SAVE_CANCELLED') throw e;
        hadFailure = true;
      }
    };

    for (let i = 0; i < targets.length;) {
      assertNativeMediaCurrent(options);
      const tier = readRuntimeTier();
      if (tier === OFFLINE) {
        hadFailure = true;
        break;
      }
      const concurrency = tier === ECONOMY ? 1 : 5;
      await Promise.all(targets.slice(i, i + concurrency).map(uploadTarget));
      i += concurrency;
      assertNativeMediaCurrent(options);
    }

    const sanitizedBoard = {
      ...board,
      tiles: tiles.map(tile => {
        const update = tileUpdates[(tile?.id)];
        return update ? { ...tile, ...update } : tile;
      })
    };

    if (captionPromise) {
      const caption = await captionPromise;
      if (caption.error) throw caption.error;
      applyMedia(caption.value, url => (sanitizedBoard.caption = url));
    }

    assertNativeMediaCurrent(options);
    return {
      board: sanitizedBoard,
      hadFailure,
      ...(uploadLimitMessage ? { uploadLimitMessage } : {})
    };
  }

  async uploadFile(file, filename) {
    const authToken = getAuthToken();
    if (!(authToken && authToken.length)) {
      throw new Error('Need to be authenticated to perform this request');
    }

    const headers = {
      Authorization: `Bearer ${authToken}`,
      'Content-Type': 'multipart/form-data'
    };

    const formData = new FormData();
    formData.append('file', file, filename);
    const response = await this.axiosInstance.post('media', formData, {
      headers
    });

    return response.data.url;
  }

  async createCommunicator(communicator) {
    const authToken = getAuthToken();
    if (!(authToken && authToken.length)) {
      throw new Error('Need to be authenticated to perform this request');
    }

    let data = {};
    let response = {};
    const headers = {
      Authorization: `Bearer ${authToken}`
    };

    const clientCreationKey = communicator && communicator.id;
    if (
      typeof clientCreationKey === 'string' &&
      clientCreationKey.length < 15 &&
      /^[A-Za-z0-9_-]+$/.test(clientCreationKey)
    ) {
      headers['Idempotency-Key'] = clientCreationKey;
    }

    const communicatorToPost = { ...communicator };
    delete communicatorToPost.id;
    const { name, email } = getUserData();
    communicatorToPost.email = email;
    communicatorToPost.author = name;
    response = await this.axiosInstance.post(
      `/communicator`,
      communicatorToPost,
      { headers }
    );
    data = response.data.communicator;
    return data;
  }

  async updateCommunicator(communicator) {
    const authToken = getAuthToken();
    if (!(authToken && authToken.length)) {
      throw new Error('Need to be authenticated to perform this request');
    }

    let data = {};
    let response = {};
    const headers = {
      Authorization: `Bearer ${authToken}`
    };

    const isLocalCommunicator =
      communicator.id && communicator.id === LOCAL_COMMUNICATOR_ID;

    if (isLocalCommunicator) {
      return this.createCommunicator(communicator);
    } else {
      response = await this.axiosInstance.put(
        `/communicator/${communicator.id}`,
        communicator,
        { headers }
      );
      data = response.data;
    }

    return data;
  }

  async analyticsReport(report) {
    const authToken = getAuthToken();
    if (!(authToken && authToken.length)) {
      throw new Error('Need to be authenticated to perform this request');
    }
    const headers = {
      Authorization: `Bearer ${authToken}`
    };

    const { data } = await this.axiosInstance.post(
      `/analytics/batchGet`,
      report,
      {
        headers
      }
    );
    return data;
  }

  async getUserLocation() {
    const { data } = await this.axiosInstance.get(`/location`);
    return data;
  }

  async getSubscriber(userId = getUserData().id, requestOrigin = 'unknown') {
    const authToken = getAuthToken();
    if (!(authToken && authToken.length)) {
      throw new Error('Need to be authenticated to perform this request');
    }
    const headers = {
      Authorization: `Bearer ${authToken}`,
      requestOrigin,
      purchaseVersion: '1.0.0'
    };
    const { data } = await this.axiosInstance.get(`/subscriber/${userId}`, {
      headers
    });

    if (data && !data.success) {
      throw data;
    }

    return data;
  }

  async createSubscriber(subscriber = {}) {
    const authToken = getAuthToken();
    if (!(authToken && authToken.length)) {
      throw new Error('Need to be authenticated to perform this request');
    }

    const headers = {
      Authorization: `Bearer ${authToken}`
    };
    const { data } = await this.axiosInstance.post(`/subscriber`, subscriber, {
      headers
    });
    return data;
  }

  async cancelPlan(subscriptionId = '') {
    const authToken = getAuthToken();
    if (!(authToken && authToken.length)) {
      throw new Error('Need to be authenticated to perform this request');
    }
    const data = { reason: 'User cancelled the subscription' };

    const headers = {
      Authorization: `Bearer ${authToken}`
    };
    const res = await this.axiosInstance.post(
      `/subscriber/cancel/${subscriptionId}`,
      { data },
      { headers }
    );
    return res;
  }

  async postTransaction(transaction = {}) {
    const authToken = getAuthToken();
    if (!(authToken && authToken.length)) {
      throw new Error('Need to be authenticated to perform this request');
    }

    const headers = {
      Authorization: `Bearer ${authToken}`
    };
    const subscriberId = getSubscriberId();
    if (!subscriberId) throw new Error('No subscriber id supplied');

    const { data } = await this.axiosInstance.post(
      `/subscriber/${subscriberId}/transaction`,
      transaction,
      {
        headers
      }
    );
    return data;
  }

  async updateSubscriber(subscriber = {}) {
    const authToken = getAuthToken();
    if (!(authToken && authToken.length)) {
      throw new Error('Need to be authenticated to perform this request');
    }

    const headers = {
      Authorization: `Bearer ${authToken}`
    };
    const subscriberId = getSubscriberId();
    if (!subscriberId) throw new Error('No subscriber id supplied');

    const { data } = await this.axiosInstance.patch(
      `/subscriber/${subscriberId}`,
      subscriber,
      {
        headers
      }
    );
    return data;
  }

  async listSubscriptions() {
    const { data } = await this.axiosInstance.get(`/subscription/list`);
    return data;
  }

  async accountClosureRequest(path, body, anonymous = false) {
    const token = anonymous ? null : getAuthToken();
    if (!anonymous && !token)
      throw Object.assign(new Error('Login required'), {
        code: 'LOGIN_REQUIRED'
      });
    const config = {
      accountClosure: true,
      timeout: 20000,
      headers: token ? { Authorization: `Bearer ${token}` } : {}
    };
    try {
      const response =
        body === undefined
          ? await this.axiosInstance.get(`/care/account/${path}`, config)
          : await this.axiosInstance.post(
              `/care/account/${path}`,
              body,
              config
            );
      return response.data;
    } catch (error) {
      const data = error.response && error.response.data;
      // Do not propagate an Axios error containing the receipt secret in config.
      throw Object.assign(new Error('Account closure request failed'), {
        status: error.response && error.response.status,
        code:
          (data && (data.code || (data.error && data.error.code))) ||
          'CLOSURE_UNAVAILABLE'
      });
    }
  }

  previewAccountClosure() {
    return this.accountClosureRequest('closure-preview');
  }
  prepareAccountClosure() {
    return this.accountClosureRequest('closure-receipt', {});
  }
  confirmAccountClosure(body) {
    return this.accountClosureRequest('closure-confirm', body);
  }
  getAccountClosureStatus(body) {
    return this.accountClosureRequest('closure-status', body, true);
  }

  async deleteAccount(closeFamilyIds = []) {
    const userId = getUserData().id;
    if (userId) {
      const authToken = getAuthToken();
      if (!(authToken && authToken.length)) {
        throw new Error('Need to be authenticated to perform this request');
      }

      const headers = {
        Authorization: `Bearer ${authToken}`
      };
      const request = { headers };
      if (Array.isArray(closeFamilyIds) && closeFamilyIds.length) {
        request.data = { closeFamilyIds };
      }
      const { data } = await this.axiosInstance.delete(
        `/account/${userId}`,
        request
      );
      return data;
    }
  }

  async improvePhrase({ phrase, language }) {
    const authToken = getAuthToken();
    if (!(authToken && authToken.length)) {
      throw new Error('Need to be authenticated to perform this request');
    }

    try {
      const headers = {
        Authorization: `Bearer ${authToken}`
      };
      improvePhraseAbortController = new AbortController();
      const { data } = await this.axiosInstance.post(
        `/gpt/edit`,
        { phrase, language },
        {
          headers,
          signal: improvePhraseAbortController.signal
        }
      );
      return data;
    } catch (error) {
      if (error.message !== 'canceled') console.error(error);
      return { phrase: '' };
    }
  }
}

const API_INSTANCE = new API({});

export default API_INSTANCE;
