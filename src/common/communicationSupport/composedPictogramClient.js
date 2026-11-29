import {
  buildAiGeneratedRuntimePictogram,
  normalizeRuntimePictogram
} from './runtimePictogram';

export const COMPOSED_PICTOGRAM_BASE_PATH = '/pictograms/v2';
export const MULBERRY_COMPOSED_SOURCE_URL = 'https://mulberrysymbols.org/';
export const MULBERRY_COMPOSED_LICENSE = 'CC BY-SA 2.0';
export const MULBERRY_COMPOSED_LICENSE_URL =
  'https://creativecommons.org/licenses/by-sa/2.0/uk/';

const ALLOWED_DATA_URI_MIME_TYPES = new Set([
  'image/png',
  'image/gif',
  'image/webp',
  'image/jpeg'
]);

function normalizeText(value) {
  return String(value || '').trim();
}

function toAsciiSlug(value, fallback = 'item') {
  const clean = normalizeText(value);
  const ascii = clean.replace(/[^a-z0-9_-]+/gi, '_').replace(/^_+|_+$/g, '');
  if (ascii) return ascii;
  if (!clean) return fallback;
  let hash = 2166136261;
  for (let i = 0; i < clean.length; i += 1) {
    hash ^= clean.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `zh_${(hash >>> 0).toString(16)}`;
}

export function buildDataUriFromBase64(mimeType, base64) {
  const cleanMime = normalizeText(mimeType).toLowerCase();
  const cleanBase64 = normalizeText(base64).replace(/\s+/g, '');
  if (
    !ALLOWED_DATA_URI_MIME_TYPES.has(cleanMime) ||
    !cleanBase64 ||
    !/^[A-Za-z0-9+/=]+$/.test(cleanBase64)
  ) {
    return '';
  }
  return `data:${cleanMime};base64,${cleanBase64}`;
}

export function buildComposedRuntimePictogram({
  recordId,
  response,
  generationId
} = {}) {
  if (
    !response ||
    typeof response !== 'object' ||
    response.circuitBroken ||
    response.status === 'circuit_broken' ||
    response.blockedImageNotReturned
  ) {
    return null;
  }

  const label = normalizeText(response.label);
  if (!label) return null;

  const preferredMime =
    normalizeText(response.mimeType) ||
    (response.gifBase64 ? 'image/gif' : response.pngBase64 ? 'image/png' : '');
  const rawBase64 =
    response.imageBase64 || response.gifBase64 || response.pngBase64 || '';
  const dataUri = buildDataUriFromBase64(preferredMime, rawBase64);
  if (!dataUri) return null;

  const cleanRecordId = toAsciiSlug(recordId || label, 'missing');
  const cleanGenId = toAsciiSlug(
    generationId || `${cleanRecordId}_${Date.now()}`,
    'gen'
  );
  const tier = normalizeText(response.tier);

  if (tier === 'tier1_composed' || tier === 'tier1_mulberry') {
    const sourcePartIds = Array.isArray(
      response.recipe && response.recipe.sourceParts
    )
      ? response.recipe.sourceParts
          .map(p => (typeof p === 'string' ? p : p && p.partId))
          .filter(Boolean)
      : [];
    const originalId =
      sourcePartIds.length > 0
        ? `composed_${sourcePartIds.join('+')}`
        : `composed_${cleanRecordId}`;

    return normalizeRuntimePictogram({
      id: `mulberry_composed_${cleanRecordId}_${cleanGenId}`,
      label,
      vocalization: label,
      image: dataUri,
      backgroundColor: '#ffffff',
      source: {
        provider: 'mulberry',
        originalId,
        name: 'Mulberry 符号拼图',
        license: normalizeText(response.license) || MULBERRY_COMPOSED_LICENSE,
        licenseUrl: MULBERRY_COMPOSED_LICENSE_URL,
        author: 'Straight Street (Mulberry Symbols)',
        authorUrl: MULBERRY_COMPOSED_SOURCE_URL,
        sourceUrl: MULBERRY_COMPOSED_SOURCE_URL,
        repoKey: 'mulberry'
      }
    });
  }

  return buildAiGeneratedRuntimePictogram({
    recordId: cleanRecordId,
    generationId: cleanGenId,
    label,
    image: dataUri,
    provider:
      tier === 'cached_confirmed' ? '家庭已确认词图' : 'AI 基准融合图符',
    model: tier || 'tier2_regenerated'
  });
}

async function requestJson(
  fetchImpl,
  url,
  { method = 'GET', body, token, extraHeaders = {} } = {}
) {
  if (typeof fetchImpl !== 'function') {
    const err = new Error('Fetch implementation is required');
    err.code = 'FETCH_UNAVAILABLE';
    throw err;
  }

  const headers = {
    Accept: 'application/json',
    ...extraHeaders
  };
  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  const cleanToken = normalizeText(token);
  if (cleanToken) {
    headers.Authorization = /^Bearer\s+/i.test(cleanToken)
      ? cleanToken
      : `Bearer ${cleanToken}`;
  }

  const response = await fetchImpl(url, {
    method,
    headers,
    ...(body !== undefined ? { body: JSON.stringify(body) } : {})
  });

  let payload = null;
  try {
    payload = await response.json();
  } catch (_) {
    payload = null;
  }

  if (!response.ok) {
    const errInfo = payload && payload.error ? payload.error : {};
    const error = new Error(
      errInfo.message || `Request failed with status ${response.status}`
    );
    error.status = response.status;
    error.code = errInfo.code || 'PICTOGRAM_COMPOSITION_HTTP_ERROR';
    error.payload = payload;
    throw error;
  }

  return payload;
}

export function createComposedPictogramClient({
  baseUrl = COMPOSED_PICTOGRAM_BASE_PATH,
  mode = 'pictograms-v2',
  fetchImpl = typeof fetch === 'function' ? fetch : null,
  getAuthToken = null,
  getCareHeaders = null
} = {}) {
  const cleanBase =
    normalizeText(baseUrl).replace(/\/+$/, '') || COMPOSED_PICTOGRAM_BASE_PATH;
  const isCareApi = mode === 'care-api';

  async function resolveToken() {
    if (typeof getAuthToken !== 'function') return '';
    return Promise.resolve(getAuthToken());
  }

  async function resolveExtraHeaders() {
    if (typeof getCareHeaders !== 'function') return {};
    return (await Promise.resolve(getCareHeaders())) || {};
  }

  return {
    async compose(payload) {
      const token = await resolveToken();
      const extraHeaders = await resolveExtraHeaders();
      const path = isCareApi
        ? `${cleanBase}/pictogram-composition-draft`
        : `${cleanBase}/compose`;
      return requestJson(fetchImpl, path, {
        method: 'POST',
        body: payload,
        token,
        extraHeaders
      });
    },

    async resolve(payload) {
      const token = await resolveToken();
      const extraHeaders = await resolveExtraHeaders();
      const path = isCareApi
        ? `${cleanBase}/pictogram-composition-draft`
        : `${cleanBase}/resolve`;
      const wireBody = isCareApi
        ? {
            label: payload && payload.label,
            ...(payload && payload.forceRefinement ? { refine: true } : {}),
            ...(payload && payload.allowCloudEdit
              ? { allowCloudEdit: true }
              : {})
          }
        : payload;
      return requestJson(fetchImpl, path, {
        method: 'POST',
        body: wireBody,
        token,
        extraHeaders
      });
    },

    async confirm(payload) {
      const token = await resolveToken();
      const extraHeaders = await resolveExtraHeaders();
      const path = isCareApi
        ? `${cleanBase}/pictogram-composition-confirm`
        : `${cleanBase}/confirm`;
      return requestJson(fetchImpl, path, {
        method: 'POST',
        body: payload,
        token,
        extraHeaders
      });
    },

    async listConfirmed(label = '') {
      const token = await resolveToken();
      const extraHeaders = await resolveExtraHeaders();
      const cleanLabel = normalizeText(label);
      const path = isCareApi
        ? `${cleanBase}/pictogram-composition-confirmed${
            cleanLabel ? `?label=${encodeURIComponent(cleanLabel)}` : ''
          }`
        : `${cleanBase}/confirmed`;
      return requestJson(fetchImpl, path, {
        method: 'GET',
        token,
        extraHeaders
      });
    },

    async deleteConfirmed(label) {
      const token = await resolveToken();
      const extraHeaders = await resolveExtraHeaders();
      return requestJson(
        fetchImpl,
        `${cleanBase}/confirmed/${encodeURIComponent(normalizeText(label))}`,
        {
          method: 'DELETE',
          token,
          extraHeaders
        }
      );
    },

    async searchParts(query, limit = 8) {
      const token = await resolveToken();
      const extraHeaders = await resolveExtraHeaders();
      const params = new URLSearchParams({
        q: normalizeText(query),
        limit: String(limit)
      });
      return requestJson(
        fetchImpl,
        `${cleanBase}/parts/search?${params.toString()}`,
        {
          method: 'GET',
          token,
          extraHeaders
        }
      );
    }
  };
}
