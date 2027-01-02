import {
  DEVICE_PRIVATE_PICTOGRAM_PROVIDER,
  getPictogramAttribution
} from './pictogramAttribution';
import {
  findChineseCommunicationEntry,
  isAutomaticCommunicationCandidateAllowed
} from './chineseLexicon';
import {
  getBundledAliasCandidateLinks,
  getLocalPictogramCandidates
} from './pictogramSemantics';
import { isPrivatePerson } from './personalPeople';
import { getCommunicationMatchingVocalization } from './resolvers';

const PERSONAL_REAL_OBJECT_PATTERN = /(?:水杯|保温杯|杯子|茶杯|眼镜|眼镜盒|老花镜|手机|枕头|被子|毯子|拖鞋|拐杖|轮椅|助听器|药盒|遥控器|外套|帽子|衣服|鞋|饭碗|碗|筷子|勺子|水壶|瓶子|书|照片|空调|包子|馒头|豆浆|家门|钥匙|钱包|毛巾|牙刷|轮椅)/u;

function normalizeText(value) {
  return String(value || '')
    .trim()
    .toLocaleLowerCase();
}

function normalizeImageKey(value) {
  return String(value || '').trim();
}

export function isPersonalRealObjectToken(token) {
  const clean = String(token || '').trim();
  if (!clean) return false;
  return PERSONAL_REAL_OBJECT_PATTERN.test(clean);
}

function collectTokenSearchForms(token) {
  const clean = String(token || '').trim();
  if (!clean) return [];
  const forms = new Set([clean]);
  const entry = findChineseCommunicationEntry(clean);
  if (entry) {
    if (entry.zh) forms.add(entry.zh);
    (entry.synonyms || []).forEach(item => {
      if (item) forms.add(item);
    });
    (entry.automaticLabels || []).forEach(item => {
      if (item) forms.add(item);
    });
    (entry.relatedTerms || []).forEach(item => {
      if (item) forms.add(item);
    });
  }
  return Array.from(forms).map(normalizeText).filter(Boolean);
}

function isPersonalCatalogItem(item) {
  if (!item) return false;
  const attribution = getPictogramAttribution(item);
  if (
    attribution &&
    attribution.provider === DEVICE_PRIVATE_PICTOGRAM_PROVIDER
  ) {
    return true;
  }
  const image = String(item.tile?.image || '');
  return /^data:image\/(?:png|jpe?g|gif|webp);base64,/i.test(image);
}

function computeTextMatchScore(normalizedToken, searchForms, terms) {
  let best = 0;
  for (let i = 0; i < terms.length; i += 1) {
    const term = normalizeText(terms[i]);
    if (!term) continue;
    if (term === normalizedToken) {
      best = Math.max(best, 100);
      continue;
    }
    if (searchForms.includes(term)) {
      best = Math.max(best, 88);
      continue;
    }
    if (
      term.length >= 2 &&
      normalizedToken.length >= 2 &&
      (term.includes(normalizedToken) || normalizedToken.includes(term))
    ) {
      const overlap =
        Math.min(term.length, normalizedToken.length) /
        Math.max(term.length, normalizedToken.length);
      best = Math.max(best, Math.round(52 + overlap * 24));
    } else if (
      term.length >= 1 &&
      normalizedToken.length >= 2 &&
      searchForms.some(
        form =>
          form.length >= 2 &&
          (term.includes(form) || (term.length >= 2 && form.includes(term)))
      )
    ) {
      best = Math.max(best, 48);
    }
  }
  return best;
}

function buildPersonalCatalogItemFromPreference(preference, tileCatalog) {
  if (!preference || !preference.image) return null;
  const linked = (tileCatalog || []).find(
    item =>
      item &&
      item.tile &&
      item.tile.id === preference.tileId &&
      (!preference.boardId || item.boardId === preference.boardId)
  );
  const label =
    String(
      preference.label ||
        linked?.displayLabel ||
        linked?.tile?.label ||
        preference.tileId ||
        ''
    ).trim() || '个人图片';
  const tile = {
    ...(linked?.tile || {}),
    id: preference.tileId || `personal-${label}`,
    label,
    image: preference.image,
    pictogramAttribution: {
      provider: DEVICE_PRIVATE_PICTOGRAM_PROVIDER,
      sourceUrl: `device-private://personal-image/${preference.boardId || 'local'}/${preference.tileId || label}`
    }
  };
  return {
    id: tile.id,
    tile,
    boardId: preference.boardId || linked?.boardId || '',
    boardName: linked?.boardName || '个人私有图库',
    displayLabel: label,
    labels: [label, ...(linked?.labels || [])].filter(Boolean),
    synonyms: linked?.synonyms || [],
    excludeTokens: linked?.excludeTokens || [],
    semanticDomain: linked?.semanticDomain || null
  };
}

function buildCatalogItemFromResolvedRecord(record) {
  const pictogram = record?.resolvedPictogram;
  if (!record || record.status !== 'resolved' || !pictogram?.image) return null;
  const label = String(pictogram.label || record.normalizedToken || '').trim();
  if (!label) return null;
  const isPersonal =
    record.source === 'device-private' ||
    pictogram.source?.provider === DEVICE_PRIVATE_PICTOGRAM_PROVIDER ||
    /^data:image\//i.test(String(pictogram.image));
  const tile = {
    id: pictogram.id || `resolved-${record.id}`,
    label,
    vocalization: label,
    image: pictogram.image,
    ...(pictogram.backgroundColor
      ? { backgroundColor: pictogram.backgroundColor }
      : {}),
    ...(pictogram.source ? { source: pictogram.source } : {})
  };
  return {
    isPersonal,
    item: {
      id: tile.id,
      tile,
      boardId: '',
      boardName: isPersonal ? '个人私有图库' : '历史补图库',
      displayLabel: label,
      labels: [label, record.normalizedToken].filter(Boolean),
      synonyms: [],
      excludeTokens: [],
      semanticDomain: null
    }
  };
}

/**
 * Search personal private library + public catalog for reusable existing images
 * before prompting the caregiver to take a new photo or trigger AI generation.
 */
export function findExistingImageSuggestions(
  token,
  {
    tileCatalog = [],
    fallbackCatalog = [],
    personalImagePreferences = [],
    missingTokenRecords = [],
    limit = 3
  } = {}
) {
  const cleanToken = String(token || '').trim();
  const normalizedToken = normalizeText(cleanToken);
  const preferPhoto = isPersonalRealObjectToken(cleanToken);
  if (!normalizedToken || limit <= 0) {
    return { suggestions: [], preferPhoto };
  }

  const searchForms = collectTokenSearchForms(cleanToken);
  const ranked = [];

  // 1. Personal private preferences (explicit family photos / custom overrides)
  (Array.isArray(personalImagePreferences)
    ? personalImagePreferences
    : []
  ).forEach(pref => {
    const item = buildPersonalCatalogItemFromPreference(pref, tileCatalog);
    if (!item || !item.tile?.image || isPrivatePerson(item)) return;
    const score = computeTextMatchScore(normalizedToken, searchForms, [
      item.displayLabel,
      ...(item.labels || []),
      ...(item.synonyms || [])
    ]);
    if (score > 0) {
      ranked.push({
        id: `personal-pref:${item.id}`,
        item,
        image: item.tile.image,
        label: item.displayLabel,
        sourceScope: 'personal',
        sourceBadge: '个人私图',
        reason: '个人私有图库已有相似旧图',
        score: score + 25
      });
    }
  });

  // 2. Previously resolved missing-token pictograms (private or cached public)
  (Array.isArray(missingTokenRecords) ? missingTokenRecords : []).forEach(
    record => {
      const built = buildCatalogItemFromResolvedRecord(record);
      if (!built || isPrivatePerson(built.item)) return;
      const score = computeTextMatchScore(normalizedToken, searchForms, [
        built.item.displayLabel,
        ...(built.item.labels || [])
      ]);
      if (score > 0) {
        ranked.push({
          id: `resolved-missing:${record.id}`,
          item: built.item,
          image: built.item.tile.image,
          label: built.item.displayLabel,
          sourceScope: built.isPersonal ? 'personal' : 'public',
          sourceBadge: built.isPersonal ? '个人私图' : '公有图库',
          reason: built.isPersonal
            ? '个人私图历史补图复用'
            : '公有图库历史补图复用',
          score: score + (built.isPersonal ? 22 : 10)
        });
      }
    }
  );

  // 3. Curated local semantic/Cantonese candidate links (public library)
  const localLinks = getLocalPictogramCandidates(
    cleanToken,
    tileCatalog,
    fallbackCatalog
  );
  const bundledLinks = getBundledAliasCandidateLinks(cleanToken);
  [...localLinks, ...bundledLinks].forEach(candidate => {
      const image = candidate?.item?.tile?.image;
      if (!image) return;
      const relationBonus =
        candidate.relation === 'equivalent'
          ? 96
          : candidate.relation === 'narrower' ||
            candidate.relation === 'broader'
          ? 78
          : 64;
      ranked.push({
        id: `semantic-link:${candidate.sourceId}`,
        item: candidate.item,
        image,
        label: candidate.item.displayLabel || candidate.item.tile.label,
        sourceScope: 'public',
        sourceBadge: '公有图库',
        reason: candidate.hint || '公有图库同义旧图',
        score: relationBonus
      });
    }
  );

  // 4. Direct scan across personal & public tiles in tileCatalog + fallbackCatalog
  const combinedCatalog = [
    ...(Array.isArray(tileCatalog) ? tileCatalog : []),
    ...(Array.isArray(fallbackCatalog) ? fallbackCatalog : [])
  ];
  combinedCatalog.forEach(item => {
    const tile = item && item.tile;
    if (!tile || !tile.image || isPrivatePerson(item)) return;
    const excludeTokens = (item.excludeTokens || []).map(normalizeText);
    if (excludeTokens.includes(normalizedToken)) return;
    const personal = isPersonalCatalogItem(item);
    if (
      !personal &&
      !isAutomaticCommunicationCandidateAllowed(
        cleanToken,
        item.displayLabel || tile.label,
        getCommunicationMatchingVocalization(tile) ||
          item.displayLabel ||
          tile.label,
        tile
      )
    ) {
      return;
    }
    const terms = [
      item.displayLabel,
      tile.label,
      getCommunicationMatchingVocalization(tile),
      ...(item.labels || []),
      ...(item.synonyms || [])
    ].filter(Boolean);
    const score = computeTextMatchScore(normalizedToken, searchForms, terms);
    if (score > 0) {
      ranked.push({
        id: `${personal ? 'personal-tile' : 'public-tile'}:${tile.id}`,
        item,
        image: tile.image,
        label: item.displayLabel || tile.label || cleanToken,
        sourceScope: personal ? 'personal' : 'public',
        sourceBadge: personal ? '个人私图' : '公有图库',
        reason: personal ? '个人私有图库已有旧图' : '公有图库相似旧图',
        score: score + (personal ? 20 : 0)
      });
    }
  });

  // Sort by highest score (personal wins ties), deduplicate by image URL.
  ranked.sort((left, right) => {
    if (right.score !== left.score) return right.score - left.score;
    if (left.sourceScope !== right.sourceScope) {
      return left.sourceScope === 'personal' ? -1 : 1;
    }
    return String(left.label).localeCompare(String(right.label));
  });

  const seenImages = new Set();
  const suggestions = [];
  for (let i = 0; i < ranked.length && suggestions.length < limit; i += 1) {
    const entry = ranked[i];
    const imageKey = normalizeImageKey(entry.image);
    if (!imageKey || seenImages.has(imageKey)) continue;
    seenImages.add(imageKey);
    suggestions.push(entry);
  }

  return { suggestions, preferPhoto };
}
