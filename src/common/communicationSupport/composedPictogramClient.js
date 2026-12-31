import {
  buildAiGeneratedRuntimePictogram,
  normalizeRuntimePictogram
} from './runtimePictogram';
import { resolveRuntimeTilePastelHex } from './pastelColorGate';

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
  const cleanGenId = toAsciiSlug(generationId || `${cleanRecordId}_${Date.now()}`, 'gen');
  const tier = normalizeText(response.tier);

  if (tier === 'tier1_composed' || tier === 'tier1_mulberry') {
    const sourcePartIds = Array.isArray(response.recipe && response.recipe.sourceParts)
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
      backgroundColor: resolveRuntimeTilePastelHex(
        { label },
        { resolvedLabel: label }
      ),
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

async function requestJson(fetchImpl, url, { method = 'GET', body, token } = {}) {
  if (typeof fetchImpl !== 'function') {
    const err = new Error('Fetch implementation is required');
    err.code = 'FETCH_UNAVAILABLE';
    throw err;
  }

  const headers = {
    Accept: 'application/json'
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
  fetchImpl = typeof fetch === 'function' ? fetch : null,
  getAuthToken = null
} = {}) {
  const cleanBase = normalizeText(baseUrl).replace(/\/+$/, '') || COMPOSED_PICTOGRAM_BASE_PATH;

  async function resolveToken() {
    if (typeof getAuthToken !== 'function') return '';
    return Promise.resolve(getAuthToken());
  }

  return {
    async compose(payload) {
      const token = await resolveToken();
      return requestJson(fetchImpl, `${cleanBase}/compose`, {
        method: 'POST',
        body: payload,
        token
      });
    },

    async resolve(payload) {
      const token = await resolveToken();
      return requestJson(fetchImpl, `${cleanBase}/resolve`, {
        method: 'POST',
        body: payload,
        token
      });
    },

    async confirm(payload) {
      const token = await resolveToken();
      return requestJson(fetchImpl, `${cleanBase}/confirm`, {
        method: 'POST',
        body: payload,
        token
      });
    },

    async listConfirmed() {
      const token = await resolveToken();
      return requestJson(fetchImpl, `${cleanBase}/confirmed`, {
        method: 'GET',
        token
      });
    },

    async deleteConfirmed(label) {
      const token = await resolveToken();
      return requestJson(
        fetchImpl,
        `${cleanBase}/confirmed/${encodeURIComponent(normalizeText(label))}`,
        {
          method: 'DELETE',
          token
        }
      );
    },

    async searchParts(query, limit = 8) {
      const token = await resolveToken();
      const params = new URLSearchParams({
        q: normalizeText(query),
        limit: String(limit)
      });
      return requestJson(fetchImpl, `${cleanBase}/parts/search?${params.toString()}`, {
        method: 'GET',
        token
      });
    }
  };
}
