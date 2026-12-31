import API from '../../../api';
import { API_URL } from '../../../constants';
import { LOGIN_SUCCESS, LOGOUT } from './Login.constants';
import {
  changeVoice,
  changePitch,
  changeRate,
  changeElevenLabsApiKey,
  getVoices
} from '../../../providers/SpeechProvider/SpeechProvider.actions';
import {
  disableTour,
  setUnloggedUserLocation,
  updateUnloggedUserLocation,
  enableAllTours,
  updateNavigationSettings
} from '../../App/App.actions';
import { getVoiceURI } from '../../../i18n';
import { isCordova, isElectron } from '../../../cordova-util';
import tts from '../../../providers/SpeechProvider/tts';
import { appInsights } from '../../../appInsights';
import { legacyServicesEnabled } from '../../../legacyServices';
import { FULL, OFFLINE, readRuntimeTier } from '../../../common/communicationSupport/runtimeTier';

export function loginSuccess(payload) {
  return dispatch => {
    dispatch({
      type: LOGIN_SUCCESS,
      payload
    });
    if (payload.isFirstLogin) firstLoginActions(dispatch, payload);

    if (isCordova() && !isElectron()) {
      try {
        window.FirebasePlugin?.setUserId?.(payload.id);
      } catch (err) {
        console.error(err);
      }
    }
    if (legacyServicesEnabled && !isCordova() && typeof window?.gtag === 'function')
      window.gtag('set', { user_id: payload.id });

    if (legacyServicesEnabled) {
      try {
        appInsights.setAuthenticatedUserContext(payload.id);
      } catch (err) {
        console.error(err);
      }
    }
  };
}

async function firstLoginActions(dispatch, payload) {
  try {
    await API.updateUser({ id: payload.id, isFirstLogin: false });
  } catch (err) {
    console.error(err);
  }
  dispatch(enableAllTours());
}

export function logout() {
  if (isCordova() && !isElectron())
    try {
      window.FirebasePlugin?.setUserId?.(undefined);
    } catch (err) {
      console.error(err);
    }

  if (legacyServicesEnabled && !isCordova() && typeof window?.gtag === 'function') {
    window.gtag('set', { user_id: null });
  }

  if (legacyServicesEnabled) {
    try {
      appInsights.clearAuthenticatedUserContext();
    } catch (err) {
      console.error(err);
    }
  }

  return async (dispatch, getState) => {
    const user = getState?.().app?.userData;
    const token = user?.authToken;
    const stillCurrent = () => {
      const current = getState?.().app?.userData;
      return current?.authToken === token && current?.id === user?.id;
    };
    if (token) {
      const abort = typeof AbortController === 'function' ? new AbortController() : null;
      let timeout;
      try {
        if (readRuntimeTier() === OFFLINE) throw new Error('Device offline');
        const request = fetch(
          API_URL.replace(/\/$/, '') + '/user/logout',
          {
            method: 'POST',
            ...(abort ? { signal: abort.signal } : {}),
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${token}`
            },
            body: '{}'
          }
        );
        const deadline = new Promise((_, reject) => {
          timeout = setTimeout(() => {
            reject(new Error('Session revocation timed out'));
            abort?.abort();
          }, 10000);
        });
        const response = await Promise.race([request, deadline]);
        if (!response.ok && response.status !== 401)
          throw new Error('Session revocation failed');
      } catch (_) {
        if (!stillCurrent()) return;
        window.alert(
          '本机将退出，但暂时无法确认云端会话已撤销。联网后可在设备管理中撤销该设备。'
        );
      } finally {
        clearTimeout(timeout);
      }
    }
    // LOGOUT resets the board slice. Never apply an old session's response
    // to another login that completed while revocation was in flight.
    if (!stillCurrent()) return;
    dispatch(updateNavigationSettings({ improvePhraseActive: false }));
    dispatch(setUnloggedUserLocation(null));
    if (legacyServicesEnabled && readRuntimeTier() === FULL)
      dispatch(updateUnloggedUserLocation());
    dispatch(logoutSuccess());
  };
}

function logoutSuccess() {
  return {
    type: LOGOUT
  };
}

export function login(
  { email, password, phone, phoneVerificationToken, activatedData },
  type = 'local'
) {
  const setAVoice = async ({ loginData, dispatch, getState }) => {
    const elevenLabsApiKey = loginData?.settings?.speech?.elevenLabsApiKey;

    if (elevenLabsApiKey) {
      dispatch(changeElevenLabsApiKey(elevenLabsApiKey));
      tts.initElevenLabsInstance(elevenLabsApiKey);
      await dispatch(getVoices());
    }

    const {
      language: { lang: appLang },
      speech: {
        voices,
        options: { lang: deviceVoiceLang, voiceURI: deviceVoiceUri }
      }
    } = getState(); //ATENTION speech options on DB is under Speech directly. on state is under options
    const emptyVoiceString = 'empty voices';
    const appLanguageCode = appLang?.substring(0, 2);
    const deviceVoiceLanguageCode = deviceVoiceLang?.substring(0, 2);

    if (voices.length) {
      const uris = voices.map(v => {
        return v.voiceURI;
      });

      if (loginData.settings?.speech) {
        const userVoiceUri = loginData.settings.speech.voiceURI; //ATENTION speech options on DB is under Speech directly. on state is under options

        const userVoiceLanguage = voices.filter(
          voice => voice.voiceURI === userVoiceUri
        )[0]?.lang;

        const userVoiceLanguageCode = userVoiceLanguage?.substring(0, 2);

        if (
          userVoiceUri &&
          appLanguageCode === userVoiceLanguageCode &&
          uris.includes(userVoiceUri)
        ) {
          if (userVoiceUri !== deviceVoiceUri) {
            dispatch(changeVoice(userVoiceUri, userVoiceLanguage));
          }
          if (loginData.settings.speech.pitch) {
            dispatch(changePitch(loginData.settings.speech.pitch));
          }
          if (loginData.settings.speech.rate) {
            dispatch(changeRate(loginData.settings.speech.rate));
          }
          return;
        }
      }

      if (
        deviceVoiceUri &&
        deviceVoiceLanguageCode === appLanguageCode &&
        uris.includes(deviceVoiceUri)
      ) {
        return;
      }

      const defaultVoiceUri = getVoiceURI(appLang, voices);

      if (defaultVoiceUri === emptyVoiceString) {
        dispatch(changeVoice(emptyVoiceString, ''));
        return;
      }
      //if the api stored voice is unavailable. Set default voice
      const defaultVoiceLanguage = voices.filter(
        voice => voice.voiceURI === defaultVoiceUri
      )[0]?.lang;
      dispatch(changeVoice(defaultVoiceUri, defaultVoiceLanguage));
      return;
    }
    if (deviceVoiceLang === null) {
      dispatch(changeVoice(emptyVoiceString, ''));
      return;
    }
  };

  return async (dispatch, getState) => {
    try {
      const apiMethod = type === 'local' ? 'login' : 'oAuthLogin';
      const loginData = activatedData
        ? activatedData
        : type === 'phone'
        ? await API.loginWithPhone(phone, phoneVerificationToken)
        : await API[apiMethod](email, password);

      const hasRemoteCommunicators =
        loginData.communicators && loginData.communicators.length > 0;
      const discardLocalChanges = hasRemoteCommunicators;

      if (type === 'local' || type === 'phone') {
        dispatch(
          disableTour({
            isRootBoardTourEnabled: false,
            isUnlockedTourEnabled: false,
            isSettingsTourEnabled: false,
            isAnalyticsTourEnabled: false,
            isSymbolSearchTourEnabled: false
          })
        );
      }
      dispatch(loginSuccess({ ...loginData, discardLocalChanges }));
      await setAVoice({ loginData, dispatch, getState });
    } catch (e) {
      console.error(e);
      if (e.response != null) {
        return Promise.reject(e.response.data);
      }
      var disonnected = {
        message: 'Unable to contact server. Try in a moment'
      };
      return Promise.reject(disonnected);
    }
  };
}

export function loginWithPhone({ phone, phoneVerificationToken }) {
  return login({ phone, phoneVerificationToken }, 'phone');
}
