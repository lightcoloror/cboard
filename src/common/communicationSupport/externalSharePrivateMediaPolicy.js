import { boardPreferenceStorage } from '../../demoMode';
import defaultGalleryV18 from './defaultGalleryV18.json';
import { getPictogramConcept } from './pictogramSemantics';
import {
  getPictogramAttribution,
  normalizePublicPictogramAttribution
} from './pictogramAttribution';
import { getReceiverShareImageKind } from './receiverSharePrivacy';

export const EXTERNAL_SHARE_PRIVATE_MEDIA_POLICY_STORAGE_KEY =
  'externalSharePrivateMediaPolicy';

export const EXTERNAL_SHARE_PRIVATE_MEDIA_POLICY_CHANGED_EVENT =
  'tuyujia-external-share-private-media-policy-changed';

export const EXTERNAL_SHARE_PRIVATE_MEDIA_POLICIES = Object.freeze({
  allowPrivate: 'allow-private',
  replaceWithPublic: 'replace-with-public',
  askEachTime: 'ask-each-time'
});

export const DEFAULT_EXTERNAL_SHARE_PRIVATE_MEDIA_POLICY =
  EXTERNAL_SHARE_PRIVATE_MEDIA_POLICIES.askEachTime;

export const EXTERNAL_SHARE_PRIVATE_MEDIA_POLICY_OPTIONS = Object.freeze([
  Object.freeze({
    value: EXTERNAL_SHARE_PRIVATE_MEDIA_POLICIES.askEachTime,
    label: '每次手动确认（默认安全）',
    shortLabel: '每次手动确认',
    description: '导出含本机私图时，在弹窗内逐张勾选保留私图或替换为公有图/文字卡'
  }),
  Object.freeze({
    value: EXTERNAL_SHARE_PRIVATE_MEDIA_POLICIES.allowPrivate,
    label: '默认允许分享私有图库内容',
    shortLabel: '允许私有图',
    description: '直接带私有图导出，不反复拦截询问'
  }),
  Object.freeze({
    value: EXTERNAL_SHARE_PRIVATE_MEDIA_POLICIES.replaceWithPublic,
    label: '默认用公有图库替换私有图卡',
    shortLabel: '换公有图/文字',
    description: '按词条与语义自动映射为公有图卡；无对应公有图时退化为清晰文字卡'
  })
]);

const VALID_POLICIES = new Set(
  Object.values(EXTERNAL_SHARE_PRIVATE_MEDIA_POLICIES)
);

const NEGATION_PREFIX_RE = /^(?:不|没|没有|别|勿|无|非|不要|不用|不想|不能|不会)/;

export function normalizeExternalSharePrivateMediaPolicy(value) {
  return VALID_POLICIES.has(value)
    ? value
    : DEFAULT_EXTERNAL_SHARE_PRIVATE_MEDIA_POLICY;
}

export function loadExternalSharePrivateMediaPolicy() {
  try {
    const raw = boardPreferenceStorage().getItem(
      EXTERNAL_SHARE_PRIVATE_MEDIA_POLICY_STORAGE_KEY
    );
    return normalizeExternalSharePrivateMediaPolicy(raw);
  } catch (_) {
    return DEFAULT_EXTERNAL_SHARE_PRIVATE_MEDIA_POLICY;
  }
}

export function saveExternalSharePrivateMediaPolicy(value) {
  const policy = normalizeExternalSharePrivateMediaPolicy(value);
  try {
    boardPreferenceStorage().setItem(
      EXTERNAL_SHARE_PRIVATE_MEDIA_POLICY_STORAGE_KEY,
      policy
    );
  } catch (_) {
    return { ok: false, policy };
  }
  if (
    typeof window !== 'undefined' &&
    typeof window.dispatchEvent === 'function' &&
    typeof window.CustomEvent === 'function'
  ) {
    window.dispatchEvent(
      new window.CustomEvent(EXTERNAL_SHARE_PRIVATE_MEDIA_POLICY_CHANGED_EVENT, {
        detail: { policy }
      })
    );
  }
  return { ok: true, policy };
}

function normalizeLookupText(value) {
  return String(value || '')
    .trim()
    .replace(/\s+/g, '')
    .toLowerCase();
}

function splitSynonyms(value) {
  if (Array.isArray(value)) {
    return value.map(normalizeLookupText).filter(Boolean);
  }
  return String(value || '')
    .split(/[,，、;；/|]+/)
    .map(normalizeLookupText)
    .filter(Boolean);
}

function extractPublicCandidate(entry) {
  const tile = entry && entry.tile ? entry.tile : entry;
  if (!tile || typeof tile !== 'object') return null;
  const image = typeof tile.image === 'string' ? tile.image.trim() : '';
  if (!image) return null;
  if (getReceiverShareImageKind(tile) !== 'public') return null;
  const label = String(tile.label || entry.displayLabel || '').trim();
  if (!label) return null;
  const rawAttribution = getPictogramAttribution(tile);
  const publicAttribution =
    normalizePublicPictogramAttribution(rawAttribution) || rawAttribution;
  return {
    label,
    normalizedLabel: normalizeLookupText(label),
    synonyms: splitSynonyms(tile.communicationSynonyms),
    image,
    pictogramAttribution: publicAttribution || null
  };
}

let cachedDefaultPublicCandidates = null;

function getDefaultPublicCandidates() {
  if (cachedDefaultPublicCandidates) return cachedDefaultPublicCandidates;
  const supplement = Array.isArray(defaultGalleryV18?.supplement)
    ? defaultGalleryV18.supplement
    : [];
  const seen = new Set();
  const list = [];
  for (const row of supplement) {
    const candidate = extractPublicCandidate(row);
    if (!candidate) continue;
    const key = `${candidate.normalizedLabel}\0${candidate.image}`;
    if (seen.has(key)) continue;
    seen.add(key);
    list.push(candidate);
  }
  cachedDefaultPublicCandidates = list;
  return list;
}

function findMatchingPublicCandidate(label, candidates) {
  const normalized = normalizeLookupText(label);
  if (!normalized || !candidates.length) return null;

  // 1. Exact label match
  const exactLabel = candidates.find(c => c.normalizedLabel === normalized);
  if (exactLabel) return exactLabel;

  // 2. Exact synonym match
  const exactSynonym = candidates.find(c => c.synonyms.includes(normalized));
  if (exactSynonym) return exactSynonym;

  // 3. Semantic concept match (reuse pictogramSemantics)
  const concept = getPictogramConcept(label);
  if (concept) {
    const conceptTerms = new Set(
      [concept.label, ...(Array.isArray(concept.terms) ? concept.terms : [])]
        .map(normalizeLookupText)
        .filter(Boolean)
    );
    const byConcept = candidates.find(
      c =>
        conceptTerms.has(c.normalizedLabel) ||
        c.synonyms.some(syn => conceptTerms.has(syn))
    );
    if (byConcept) return byConcept;
  }

  // 4. Safe non-negated substring fallback (never strip negation words per G02)
  if (!NEGATION_PREFIX_RE.test(normalized) && normalized.length >= 2) {
    const byContains = candidates.find(
      c =>
        c.normalizedLabel.length >= 2 &&
        !NEGATION_PREFIX_RE.test(c.normalizedLabel) &&
        (normalized.includes(c.normalizedLabel) ||
          c.synonyms.some(
            syn =>
              syn.length >= 2 &&
              !NEGATION_PREFIX_RE.test(syn) &&
              normalized.includes(syn)
          ))
    );
    if (byContains) return byContains;
  }

  return null;
}

export function resolvePublicReplacementForPrivateItem(
  item,
  { publicCatalog = null } = {}
) {
  if (!item || typeof item !== 'object') return item;
  const callerCandidates = Array.isArray(publicCatalog)
    ? publicCatalog.map(extractPublicCandidate).filter(Boolean)
    : [];
  const candidates = callerCandidates.length
    ? [...callerCandidates, ...getDefaultPublicCandidates()]
    : getDefaultPublicCandidates();

  const match = findMatchingPublicCandidate(item.label, candidates);
  if (match) {
    const replacement = {
      id: item.id,
      label: item.label,
      image: match.image,
      textOnly: false,
      replacedWithPublic: true
    };
    if (match.pictogramAttribution) {
      replacement.pictogramAttribution = match.pictogramAttribution;
    }
    return replacement;
  }
  return {
    id: item.id,
    label: item.label,
    image: '',
    textOnly: true,
    replacedWithTextFallback: true
  };
}

export function applyExternalSharePrivateMediaPolicy(items, options = {}) {
  const {
    policy = loadExternalSharePrivateMediaPolicy(),
    selectedPrivateIndices = [],
    publicCatalog = null
  } = options;
  const effectivePolicy = normalizeExternalSharePrivateMediaPolicy(policy);
  const selectedSet = new Set(
    Array.isArray(selectedPrivateIndices) ? selectedPrivateIndices : []
  );
  const stats = {
    privateCount: 0,
    includedPrivateCount: 0,
    replacedWithPublicCount: 0,
    fallbackTextCount: 0
  };
  if (!Array.isArray(items)) return { items: [], stats };

  const projected = items.map((item, index) => {
    if (!item || typeof item !== 'object') return item;
    const kind = getReceiverShareImageKind(item);
    if (kind !== 'private') return item;
    stats.privateCount += 1;

    const shouldKeepPrivate =
      effectivePolicy === EXTERNAL_SHARE_PRIVATE_MEDIA_POLICIES.allowPrivate ||
      (effectivePolicy === EXTERNAL_SHARE_PRIVATE_MEDIA_POLICIES.askEachTime &&
        selectedSet.has(index));

    if (shouldKeepPrivate) {
      stats.includedPrivateCount += 1;
      return item;
    }

    const replacement = resolvePublicReplacementForPrivateItem(item, {
      publicCatalog
    });
    if (replacement.replacedWithPublic) stats.replacedWithPublicCount += 1;
    else stats.fallbackTextCount += 1;
    return replacement;
  });

  return { items: projected, stats };
}
