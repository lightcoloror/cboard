import { CLOCK_RE, DOSE_RE } from './medicationScope';
import {
  CONFIRMATION_STATUS,
  HIGH_RISK_FIELDS,
  assertCanExecuteConfirmedOutput,
  createExplicitConfirmationState,
  reduceExplicitConfirmation
} from './explicitConfirmationStateMachine';
import { parseLocalClauseIr } from './clauseIr';
import { receiverQualifierPicture } from './receiverQualifiers';
import { getPersonalPeople, isPrivatePerson } from './personalPeople';
import {
  PERSONAL_IMAGE_PREFERENCE_SCOPE,
  getPersonalImagePreferencesForIdentity
} from './personalImagePreferences';
import {
  DEVICE_PRIVATE_PICTOGRAM_PROVIDER,
  getPictogramAttribution
} from './pictogramAttribution';

export const EXPLANATION_MODE_IDS = Object.freeze({
  sequenceStrip: 'sequence_strip',
  calendarPicker: 'calendar_picker',
  personalPhoto: 'personal_photo',
  relationCard: 'relation_card',
  objectDemoCue: 'object_demo_cue'
});

export const EXPLANATION_MODES = Object.freeze([
  Object.freeze({
    id: EXPLANATION_MODE_IDS.sequenceStrip,
    label: '分段图序',
    shortHint: '拆成短段，保留已懂部分'
  }),
  Object.freeze({
    id: EXPLANATION_MODE_IDS.calendarPicker,
    label: '日历指认',
    shortHint: '不默认选今天，对比今明差异'
  }),
  Object.freeze({
    id: EXPLANATION_MODE_IDS.personalPhoto,
    label: '熟悉私图',
    shortHint: '仅本机同档案熟悉图'
  }),
  Object.freeze({
    id: EXPLANATION_MODE_IDS.relationCard,
    label: '人物关系',
    shortHint: '中性头像对比是谁陪你'
  }),
  Object.freeze({
    id: EXPLANATION_MODE_IDS.objectDemoCue,
    label: '实物演示提示',
    shortHint: '离线无声动作指引'
  })
]);

export const CALENDAR_RELATIVE_DAYS = Object.freeze([
  Object.freeze({ value: '昨天', offsetDays: -1, subLabel: '昨天（-1 天）' }),
  Object.freeze({ value: '今天', offsetDays: 0, subLabel: '今天（当日）' }),
  Object.freeze({ value: '明天', offsetDays: 1, subLabel: '明天（+1 天）' }),
  Object.freeze({ value: '后天', offsetDays: 2, subLabel: '后天（+2 天）' })
]);

export const CALENDAR_PERIODS = Object.freeze(['上午', '下午', '晚上']);

export const DEFAULT_RELATION_OPTIONS = Object.freeze([
  Object.freeze({
    value: '女儿',
    avatarKind: 'daughter',
    roleNote: '家人称谓'
  }),
  Object.freeze({ value: '儿子', avatarKind: 'son', roleNote: '家人称谓' }),
  Object.freeze({ value: '老伴', avatarKind: 'spouse', roleNote: '家人称谓' }),
  Object.freeze({
    value: '护工',
    avatarKind: 'caregiver',
    roleNote: '照护协助'
  }),
  Object.freeze({ value: '其他', avatarKind: 'other', roleNote: '都不是' })
]);

export const CLARIFICATION_HIGH_RISK_FIELDS = Object.freeze([
  ...HIGH_RISK_FIELDS,
  'temporal'
]);

const VALID_MODE_ID_SET = new Set(EXPLANATION_MODES.map(mode => mode.id));

const COMPOUND_TEMPORAL_RE = /(明天早上|今天早上|后天早上|昨天早上|明天上午|今天上午|后天上午|昨天上午|明天中午|今天中午|后天中午|昨天中午|明天下午|今天下午|后天下午|昨天下午|明天晚上|今天晚上|后天晚上|昨天晚上|明早|今早|明晚|今晚|昨天|今天|明天|后天|早上|上午|中午|下午|傍晚|晚上|睡前|饭前|饭后|现在|等一下|一会儿)/u;
const PURE_DAY_RE = /^(?:昨天|今天|明天|后天)$/u;
const PURE_PERIOD_RE = /^(?:早上|上午|中午|下午|傍晚|晚上)$/u;
const TOMORROW_RE = /(?:明天|明早|明晚)/u;
const TODAY_RE = /(?:今天|今早|今晚)/u;

const BENIGN_NEGATION_RE = /(?:没关系|没事|没问题|没有问题|不客气|不用谢|不用客气|不好意思|唔好意思|唔该|冇问题|冇事|没错|不错)/gu;
const NEGATION_TOKEN_RE = /(不要再|不想|不要|不能|不可以|不是|不对|没有|不用|别|勿|停药|停服|停用(?=.*药)|暂停|停止|禁止|唔要|唔|冇|没|不)/u;
const MEDICATION_RE = /(?:停服|吃药|服药|药片|药盒|药水|胶囊|胰岛素|降压药|止痛药|药)/u;
const QUANTITY_RE = /(?:[零一二两三四五六七八九十百千半0-9]+\s*(?:个|杯|块|片|粒|丸|碗|口|次|只|张|瓶|份|双|滴|勺|毫升|天))/u;

const RELATION_TERM_RE = /(女儿|儿子|老伴|护工|爸爸|爸|父亲|妈妈|妈|母亲|哥哥|哥|姐姐|姐|弟弟|弟|妹妹|妹|老公|老婆|丈夫|妻子|伴侣|媳妇|儿媳|女婿|爷爷|奶奶|外公|外婆|公公|婆婆|姥姥|姥爷|叔叔|伯伯|舅舅|阿姨|姑姑|姨妈|孙子|孙女|外孙|外孙女|保姆|护士|医生|家人)/u;
const DESTINATION_OR_EVENT_RE = /(医院复查|去医院复查|医院|复查|门诊|药房|挂号|急诊|洗手间|厕所|卫生间|房间|卧室|客厅|厨房|回家|家里)/u;
const EXTERNAL_URL_RE = /^https?:\/\//i;

function normalizeText(value) {
  return value === undefined || value === null ? '' : String(value).trim();
}

function stripBenignNegations(text) {
  return normalizeText(text).replace(BENIGN_NEGATION_RE, '');
}

export function hasActiveNegationText(text) {
  const cleaned = stripBenignNegations(text);
  return Boolean(cleaned && NEGATION_TOKEN_RE.test(cleaned));
}

export function extractNegationMarkersFromText(text) {
  const cleaned = stripBenignNegations(text);
  if (!cleaned) return [];
  const matches = cleaned.match(new RegExp(NEGATION_TOKEN_RE.source, 'gu'));
  return matches ? Array.from(new Set(matches)) : [];
}

export function isNegationSlotLabel(label) {
  const clean = normalizeText(label);
  if (!clean) return false;
  const stripped = stripBenignNegations(clean);
  if (!stripped) return false;
  return /^(?:不要再|不想|不要|不能|不可以|不是|不对|没有|不用|别|勿|暂停|停止|禁止|唔要|唔|冇|没|不)$/u.test(
    stripped
  );
}

export function detectClarificationHighRiskFields(text, items = []) {
  const joinedItems = (Array.isArray(items) ? items : [])
    .map(item => normalizeText(item && (item.label || item.text)))
    .filter(Boolean)
    .join('');
  const combined = `${normalizeText(text)} ${joinedItems}`.trim();
  const fields = [];
  if (hasActiveNegationText(combined)) {
    fields.push('negation');
  }
  if (MEDICATION_RE.test(combined)) {
    fields.push('medication');
  }
  if (QUANTITY_RE.test(combined) || DOSE_RE.test(combined)) {
    fields.push('quantity');
  }
  if (COMPOUND_TEMPORAL_RE.test(combined) || CLOCK_RE.test(combined)) {
    fields.push('temporal');
  }
  return fields;
}

function classifySlotRole(label) {
  const text = normalizeText(label);
  if (!text) return 'other';
  if (isNegationSlotLabel(text)) return 'negation';
  if (COMPOUND_TEMPORAL_RE.test(text) && text.length <= 6) return 'time';
  if (RELATION_TERM_RE.test(text) && text.length <= 6) return 'person';
  if (DESTINATION_OR_EVENT_RE.test(text)) return 'place';
  return 'action';
}

function roleDisplayTitle(role) {
  switch (role) {
    case 'time':
      return '时间';
    case 'person':
      return '谁';
    case 'negation':
      return '否定';
    case 'place':
      return '去哪 / 做什么';
    case 'action':
    default:
      return '做什么';
  }
}

export function deriveItemsFromSentence(originalSentence) {
  const sentence = normalizeText(originalSentence);
  if (!sentence) return [];

  const tokenRegex = new RegExp(
    [
      COMPOUND_TEMPORAL_RE.source,
      '(?:不要再|不想|不要|不能|不可以|不是|没有|不用|别|勿|暂停|停止|禁止|唔要)',
      RELATION_TERM_RE.source,
      '(?:陪我去|带我去|送我去|帮我去|陪我|带我)',
      '(?:医院复查|去医院|医院|复查)'
    ].join('|'),
    'gu'
  );

  const pieces = [];
  let cursor = 0;
  let match;
  while ((match = tokenRegex.exec(sentence)) !== null) {
    if (match.index > cursor) {
      const pre = sentence.slice(cursor, match.index).trim();
      if (pre) pieces.push(pre);
    }
    const hit = match[0].trim();
    if (hit) pieces.push(hit);
    cursor = match.index + match[0].length;
  }
  if (cursor < sentence.length) {
    const rest = sentence.slice(cursor).trim();
    if (rest) pieces.push(rest);
  }

  const rawList = pieces.length > 0 ? pieces : [sentence];
  return rawList.map((label, idx) => ({
    id: `derived-slot-${idx}`,
    sourceIndex: idx,
    label,
    image: '',
    textOnly: true,
    derived: true
  }));
}

function normalizeEffectiveItems(originalItems, originalSentence) {
  const normalized = (Array.isArray(originalItems) ? originalItems : [])
    .map((item, idx) => ({
      ...item,
      sourceIndex:
        typeof item?.sourceIndex === 'number' ? item.sourceIndex : idx,
      id: item?.id || `orig-${idx}`,
      label: normalizeText(item?.label),
      image: item?.textOnly ? '' : normalizeText(item?.image)
    }))
    .filter(item => item.label);

  if (normalized.length > 0) {
    return normalized;
  }
  return deriveItemsFromSentence(originalSentence);
}

function joinItemsMatchingOriginalStyle(originalSentence, items) {
  const labels = (Array.isArray(items) ? items : [])
    .map(item => normalizeText(item?.label))
    .filter(Boolean);
  if (labels.length === 0) return '';
  const hasInterWordSpaces = /[\u4e00-\u9fff]\s+[\u4e00-\u9fff]/u.test(
    normalizeText(originalSentence)
  );
  return labels.join(hasInterWordSpaces ? ' ' : '');
}

function buildFourSegments(effectiveItems, stuckIndex) {
  if (!Array.isArray(effectiveItems) || effectiveItems.length === 0) {
    return [];
  }

  // Merge adjacent non-stuck, non-negation items of identical role first, then cap at <= 4 segments
  // while keeping the stuck item and any negation item isolated and clearly visible.
  const initialGroups = [];
  effectiveItems.forEach(item => {
    const isStuck = item.sourceIndex === stuckIndex;
    const role = classifySlotRole(item.label);
    const hasNeg = hasActiveNegationText(item.label);
    const prev = initialGroups[initialGroups.length - 1];

    const canMergeWithPrev =
      prev &&
      !isStuck &&
      !prev.isStuck &&
      !hasNeg &&
      !prev.isNegation &&
      (prev.role === role ||
        (prev.role === 'time' &&
          PURE_DAY_RE.test(prev.text) &&
          PURE_PERIOD_RE.test(item.label)) ||
        (prev.role === 'place' && role === 'place'));

    if (canMergeWithPrev) {
      prev.items.push(item);
      prev.sourceIndices.push(item.sourceIndex);
      prev.text = `${prev.text}${item.label}`;
    } else {
      initialGroups.push({
        role,
        isStuck,
        isNegation: role === 'negation' || hasNeg,
        items: [item],
        sourceIndices: [item.sourceIndex],
        text: item.label
      });
    }
  });

  // Cap at <= 4 cards by merging trailing adjacent understood non-negation groups if > 4.
  const compactGroups = initialGroups.slice();
  while (compactGroups.length > 4) {
    let mergeIdx = -1;
    for (let i = compactGroups.length - 2; i >= 0; i -= 1) {
      const left = compactGroups[i];
      const right = compactGroups[i + 1];
      if (
        !left.isStuck &&
        !right.isStuck &&
        !left.isNegation &&
        !right.isNegation
      ) {
        mergeIdx = i;
        break;
      }
    }
    if (mergeIdx === -1) {
      // Fallback: merge last two non-stuck groups even if roles differ, keeping negation text intact
      for (let i = compactGroups.length - 2; i >= 0; i -= 1) {
        if (!compactGroups[i].isStuck && !compactGroups[i + 1].isStuck) {
          mergeIdx = i;
          break;
        }
      }
    }
    if (mergeIdx === -1) break;
    const left = compactGroups[mergeIdx];
    const right = compactGroups[mergeIdx + 1];
    compactGroups.splice(mergeIdx, 2, {
      role: left.isNegation ? 'negation' : right.role || left.role,
      isStuck: left.isStuck || right.isStuck,
      isNegation: left.isNegation || right.isNegation,
      items: [...left.items, ...right.items],
      sourceIndices: [...left.sourceIndices, ...right.sourceIndices],
      text: `${left.text}${right.text}`
    });
  }

  return compactGroups.map((group, idx) =>
    Object.freeze({
      id: `seq-seg-${idx}`,
      order: idx + 1,
      role: group.role,
      roleTitle: roleDisplayTitle(group.role),
      text: group.text,
      primarySourceIndex: group.sourceIndices[0],
      sourceIndices: Object.freeze(group.sourceIndices.slice()),
      items: Object.freeze(group.items.slice()),
      isStuck: Boolean(group.isStuck),
      isNegation: Boolean(group.isNegation),
      isUnderstood: !group.isStuck,
      locked: !group.isStuck || Boolean(group.isNegation),
      badge: group.isStuck
        ? '？ 没明白'
        : group.isNegation
        ? '否定保留'
        : '已明白'
    })
  );
}

export function decomposeSentenceForClarification({
  originalSentence = '',
  originalItems = [],
  stuckIndex = null
} = {}) {
  const effectiveItems = normalizeEffectiveItems(
    originalItems,
    originalSentence
  );
  const resolvedSentence =
    normalizeText(originalSentence) ||
    joinItemsMatchingOriginalStyle(originalSentence, effectiveItems);

  let clauseIr;
  try {
    clauseIr = parseLocalClauseIr(resolvedSentence, effectiveItems);
  } catch (_) {
    clauseIr = null;
  }

  if (
    !clauseIr ||
    !Array.isArray(clauseIr.clauses) ||
    clauseIr.clauses.length === 0
  ) {
    const negMarkers = extractNegationMarkersFromText(resolvedSentence);
    clauseIr = {
      version: 'clause-ir.v1',
      sourceText: resolvedSentence,
      clauses: resolvedSentence
        ? [
            {
              id: 'c1',
              order: 1,
              text: resolvedSentence,
              polarity: negMarkers.length > 0 ? 'negated' : 'affirmed',
              negationScope: negMarkers.length > 0 ? 'clause' : null,
              negationMarkers: negMarkers,
              temporal: null,
              agent: null,
              action: {
                lemma: resolvedSentence,
                visualQuery: resolvedSentence,
                span: [0, resolvedSentence.length]
              },
              object: null,
              recipient: null,
              modifiers: [],
              tokens: effectiveItems.map(item => item.label),
              sourceSpan: [0, resolvedSentence.length]
            }
          ]
        : []
    };
  }

  const resolvedStuckIndex =
    stuckIndex !== null &&
    stuckIndex !== undefined &&
    effectiveItems.some(item => item.sourceIndex === stuckIndex)
      ? stuckIndex
      : null;

  const stuckItem =
    resolvedStuckIndex !== null
      ? effectiveItems.find(item => item.sourceIndex === resolvedStuckIndex) ||
        null
      : null;

  const segments = buildFourSegments(effectiveItems, resolvedStuckIndex);

  return {
    resolvedSentence,
    effectiveItems,
    clauseIr,
    segments,
    stuckIndex: resolvedStuckIndex,
    stuckItem,
    stuckLabel: stuckItem ? stuckItem.label : '',
    stuckRole: stuckItem ? classifySlotRole(stuckItem.label) : 'other'
  };
}

function resolveSlotVisualImage({
  replacementImage = '',
  safeReplacementLabel = '',
  originalSentence = '',
  currentItem = null,
  currentLabel = '',
  effectiveItems = null,
  stuckIndex = null,
  catalog = null,
  boards = null
} = {}) {
  const explicitImg = normalizeText(replacementImage);
  if (explicitImg) return explicitImg;

  if (safeReplacementLabel && safeReplacementLabel === currentLabel) {
    if (
      currentItem &&
      !currentItem.textOnly &&
      normalizeText(currentItem.image)
    ) {
      return normalizeText(currentItem.image);
    }
    if (Array.isArray(effectiveItems)) {
      const effHit = effectiveItems.find(
        it =>
          it &&
          (it.sourceIndex === stuckIndex ||
            normalizeText(it.label) === safeReplacementLabel) &&
          !it.textOnly &&
          normalizeText(it.image)
      );
      if (effHit) return normalizeText(effHit.image);
    }
  }

  if (Array.isArray(effectiveItems)) {
    const sameLabelHit = effectiveItems.find(
      it =>
        it &&
        normalizeText(it.label) === safeReplacementLabel &&
        !it.textOnly &&
        normalizeText(it.image)
    );
    if (sameLabelHit) return normalizeText(sameLabelHit.image);
  }

  const qualifierVisual = receiverQualifierPicture(
    safeReplacementLabel,
    normalizeText(originalSentence) || safeReplacementLabel
  );
  const qualifierImg = normalizeText(qualifierVisual?.tile?.image);
  if (qualifierImg) return qualifierImg;

  if (safeReplacementLabel && !hasActiveNegationText(safeReplacementLabel)) {
    if (Array.isArray(catalog) && catalog.length > 0) {
      const direct = catalog.find(
        item =>
          item &&
          !item.textOnly &&
          normalizeText(item?.tile?.image) &&
          !EXTERNAL_URL_RE.test(normalizeText(item.tile.image)) &&
          (normalizeText(item.displayLabel) === safeReplacementLabel ||
            (Array.isArray(item.labels) &&
              item.labels.includes(safeReplacementLabel)) ||
            (Array.isArray(item.synonyms) &&
              item.synonyms.includes(safeReplacementLabel)))
      );
      if (direct) return normalizeText(direct.tile.image);
    }
    if (Array.isArray(boards) && boards.length > 0) {
      for (const board of boards) {
        const tiles = Array.isArray(board?.tiles) ? board.tiles : [];
        const hit = tiles.find(
          tile =>
            tile &&
            !tile.loadBoard &&
            !tile.textOnly &&
            normalizeText(tile.image) &&
            !EXTERNAL_URL_RE.test(normalizeText(tile.image)) &&
            normalizeText(tile.label) === safeReplacementLabel
        );
        if (hit) return normalizeText(hit.image);
      }
    }
  }

  return '';
}

export function applyStuckSlotReplacement({
  originalSentence = '',
  originalItems = [],
  effectiveItems = null,
  stuckIndex = null,
  replacementLabel = '',
  replacementImage = '',
  replacementId = '',
  catalog = null,
  boards = null
} = {}) {
  const cleanLabel = normalizeText(replacementLabel);
  const rawBaseItems =
    Array.isArray(originalItems) && originalItems.length > 0
      ? originalItems
      : Array.isArray(effectiveItems)
      ? effectiveItems
      : deriveItemsFromSentence(originalSentence);

  if (
    stuckIndex === null ||
    stuckIndex === undefined ||
    !cleanLabel ||
    rawBaseItems.length === 0
  ) {
    const unchanged = rawBaseItems.slice();
    return {
      output: unchanged,
      sentence:
        normalizeText(originalSentence) ||
        joinItemsMatchingOriginalStyle(originalSentence, unchanged)
    };
  }

  const targetIdx = rawBaseItems.findIndex((item, idx) => {
    const sIdx = typeof item?.sourceIndex === 'number' ? item.sourceIndex : idx;
    return sIdx === stuckIndex;
  });

  if (targetIdx === -1) {
    const unchanged = rawBaseItems.slice();
    return {
      output: unchanged,
      sentence:
        normalizeText(originalSentence) ||
        joinItemsMatchingOriginalStyle(originalSentence, unchanged)
    };
  }

  const currentItem = rawBaseItems[targetIdx];
  const currentLabel = normalizeText(currentItem?.label);
  const replacingPureNegationSlot = isNegationSlotLabel(currentLabel);

  // Protect negation markers inside a compound stuck token so negation is never dropped.
  let safeReplacementLabel = cleanLabel;
  const currentNegations = replacingPureNegationSlot
    ? []
    : extractNegationMarkersFromText(currentLabel);
  if (
    currentNegations.length > 0 &&
    !hasActiveNegationText(safeReplacementLabel)
  ) {
    safeReplacementLabel = `${safeReplacementLabel}${currentNegations[0]}`;
  }

  const resolvedImg = resolveSlotVisualImage({
    replacementImage,
    safeReplacementLabel,
    originalSentence,
    currentItem,
    currentLabel,
    effectiveItems,
    stuckIndex,
    catalog,
    boards
  });

  const replacementItem = {
    id: replacementId || `clarify-mode-${stuckIndex}-${safeReplacementLabel}`,
    label: safeReplacementLabel,
    vocalization: safeReplacementLabel,
    image: resolvedImg,
    textOnly: !resolvedImg
  };

  // If originalItems split day ("明天") and period ("下午") into two adjacent tokens
  // and replacement already includes that trailing period ("后天下午"), absorb the duplicate period token
  // ONLY if the adjacent token is a pure period and NEVER a negation token.
  const nextItem = rawBaseItems[targetIdx + 1];
  const nextLabel = normalizeText(nextItem?.label);
  const shouldMergeAdjacentPeriod =
    Boolean(nextItem) &&
    PURE_DAY_RE.test(currentLabel) &&
    PURE_PERIOD_RE.test(nextLabel) &&
    !hasActiveNegationText(nextLabel) &&
    safeReplacementLabel.endsWith(nextLabel) &&
    safeReplacementLabel.length > nextLabel.length;

  const output = [];
  for (let i = 0; i < rawBaseItems.length; i += 1) {
    if (i === targetIdx) {
      output.push(replacementItem);
    } else if (shouldMergeAdjacentPeriod && i === targetIdx + 1) {
      // Merged into compound temporal replacementItem
    } else {
      output.push(rawBaseItems[i]);
    }
  }

  // Final safety check: if non-stuck items / originalSentence had active negation (e.g., "不要"), ensure output retains it.
  const nonStuckText = rawBaseItems
    .filter((_, idx) => idx !== targetIdx)
    .map(it => normalizeText(it?.label))
    .join('');
  const origNegMarkers = extractNegationMarkersFromText(
    replacingPureNegationSlot
      ? nonStuckText
      : `${normalizeText(originalSentence)} ${nonStuckText}`
  );
  const nextCombined = output
    .map(it => normalizeText(it?.label))
    .filter(Boolean)
    .join('');
  if (origNegMarkers.length > 0 && !hasActiveNegationText(nextCombined)) {
    const marker = origNegMarkers[0];
    output.splice(Math.min(targetIdx + 1, output.length), 0, {
      id: `negation-guard-${marker}`,
      label: marker,
      vocalization: marker,
      image: '',
      textOnly: true
    });
  }

  const nonEmptyOutput = output.filter(item => normalizeText(item?.label));
  return {
    output,
    sentence: joinItemsMatchingOriginalStyle(originalSentence, nonEmptyOutput)
  };
}

export function resolveScopedPersonalPhotos({
  personalImagePreferences = [],
  identity = null,
  boards = [],
  originalItems = [],
  stuckItem = null,
  stuckLabel = ''
} = {}) {
  const patientId = normalizeText(identity && identity.patientId);
  const workspaceId = normalizeText(identity && identity.workspaceId);

  if (!patientId || !workspaceId) {
    return {
      photos: [],
      fallbackMessage: '暂无熟悉照片，可改用其他方式'
    };
  }

  const scopedPrefs = getPersonalImagePreferencesForIdentity(
    personalImagePreferences,
    { patientId, workspaceId }
  );

  const collected = [];
  const seenKeys = new Set();

  function addPhotoCandidate({ id, label, image, tileId }) {
    const cleanImg = normalizeText(image);
    const cleanLabel = normalizeText(label) || normalizeText(stuckLabel);
    if (!cleanImg || !cleanLabel || EXTERNAL_URL_RE.test(cleanImg)) {
      return;
    }
    const key = `${tileId || id}:${cleanImg}`;
    if (seenKeys.has(key)) return;
    seenKeys.add(key);
    const exactMatch =
      (stuckItem && tileId && normalizeText(stuckItem.id) === tileId) ||
      (stuckLabel && cleanLabel === normalizeText(stuckLabel));
    collected.push({
      id: id || `private-photo-${collected.length}`,
      tileId: normalizeText(tileId),
      label: cleanLabel,
      image: cleanImg,
      scope: PERSONAL_IMAGE_PREFERENCE_SCOPE,
      exactMatch: Boolean(exactMatch)
    });
  }

  scopedPrefs.forEach((pref, idx) => {
    addPhotoCandidate({
      id: `pref-photo-${pref.tileId}-${idx}`,
      tileId: pref.tileId,
      label: pref.labelSnapshot || stuckLabel,
      image: pref.image
    });
  });

  // Also check explicit device-private tiles in originalItems / boards ONLY when explicitly bound to the exact same patientId + workspaceId.
  const candidateTiles = [
    ...(Array.isArray(originalItems) ? originalItems : []),
    ...(Array.isArray(boards)
      ? boards.flatMap(board =>
          Array.isArray(board && board.tiles) ? board.tiles : []
        )
      : [])
  ];

  candidateTiles.forEach((tile, idx) => {
    if (!tile || typeof tile !== 'object') return;
    const tilePatientId = normalizeText(tile.patientId);
    const tileWorkspaceId = normalizeText(tile.workspaceId);
    if (tilePatientId !== patientId || tileWorkspaceId !== workspaceId) {
      return;
    }
    const attribution = getPictogramAttribution(tile);
    const isDevicePrivate =
      tile.source === PERSONAL_IMAGE_PREFERENCE_SCOPE ||
      tile.scope === PERSONAL_IMAGE_PREFERENCE_SCOPE ||
      Boolean(
        attribution &&
          attribution.provider === DEVICE_PRIVATE_PICTOGRAM_PROVIDER
      );
    if (!isDevicePrivate) return;
    addPhotoCandidate({
      id: `tile-photo-${tile.id || idx}`,
      tileId: tile.id,
      label: tile.label,
      image: tile.image
    });
  });

  const exactMatches = collected.filter(photo => photo.exactMatch);
  const selectedPhotos = exactMatches.length > 0 ? exactMatches : collected;

  return {
    photos: selectedPhotos,
    fallbackMessage:
      selectedPhotos.length > 0 ? '' : '暂无熟悉照片，可改用其他方式'
  };
}

export function buildRelationCandidates({
  stuckLabel = '',
  originalSentence = '',
  effectiveItems = [],
  catalog = [],
  identity = null,
  partnerGuesses = []
} = {}) {
  const patientId = normalizeText(identity && identity.patientId);
  const workspaceId = normalizeText(identity && identity.workspaceId);
  const guessSet = new Set(
    (Array.isArray(partnerGuesses) ? partnerGuesses : [])
      .map(normalizeText)
      .filter(Boolean)
  );

  const sentenceContext = `${normalizeText(originalSentence)} ${(
    effectiveItems || []
  )
    .map(it => normalizeText(it?.label))
    .join(' ')}`;

  const mentionedRelations = new Set();
  const relMatches = sentenceContext.match(
    new RegExp(RELATION_TERM_RE.source, 'gu')
  );
  if (relMatches) {
    relMatches.forEach(term => mentionedRelations.add(term));
  }
  if (stuckLabel && RELATION_TERM_RE.test(stuckLabel)) {
    mentionedRelations.add(normalizeText(stuckLabel));
  }

  const options = [];
  const seenValues = new Set();

  function pushRelation(value, avatarKind, roleNote) {
    const cleanVal = normalizeText(value);
    if (!cleanVal || seenValues.has(cleanVal)) return;
    seenValues.add(cleanVal);
    options.push({
      value: cleanVal,
      avatarKind: avatarKind || 'person',
      roleNote: roleNote || '关系核对',
      isOriginalMention: mentionedRelations.has(cleanVal),
      isPartnerGuess: guessSet.has(cleanVal),
      image: ''
    });
  }

  DEFAULT_RELATION_OPTIONS.forEach(opt => {
    if (opt.value !== '其他') {
      pushRelation(opt.value, opt.avatarKind, opt.roleNote);
    }
  });

  mentionedRelations.forEach(term => {
    pushRelation(term, 'person', '原话提到');
  });

  guessSet.forEach(term => {
    if (RELATION_TERM_RE.test(term) && term.length <= 6) {
      pushRelation(term, 'person', '伙伴猜测');
    }
  });

  // Check same-scope private people cards without auto-binding or exposing cross-profile entries.
  let hasAmbiguousKinship = false;
  if (patientId && workspaceId) {
    const scopedPeople = getPersonalPeople(catalog).filter(item => {
      if (!isPrivatePerson(item)) return false;
      const tile = item.tile || {};
      if (!tile.patientId || !tile.workspaceId) return false;
      return tile.patientId === patientId && tile.workspaceId === workspaceId;
    });
    if (scopedPeople.length > 1) {
      hasAmbiguousKinship = true;
    }
    scopedPeople.forEach(person => {
      const label = normalizeText(person?.tile?.label || person?.displayLabel);
      if (label) {
        pushRelation(label, 'person', '本档案家人');
      }
    });
  }

  pushRelation('其他', 'other', '都不是');

  return {
    relations: options,
    hasAmbiguousKinship
  };
}

export function buildObjectDemoSteps({
  stuckRole = 'other',
  stuckLabel = ''
} = {}) {
  const cleanStuck = normalizeText(stuckLabel);
  if (stuckRole === 'time') {
    return Object.freeze([
      `拿起病历本、挂号单或台历展示，指清楚「${cleanStuck ||
        '这个时间'}」和今天的差别。`,
      '用手势示意出发时段，不播放声音、不连着催问。',
      '停下来让 TA 自己点头、摇头，或亲手点下方卡片确认。'
    ]);
  }
  if (stuckRole === 'person') {
    return Object.freeze([
      `指向身边对应家人或日常备注，慢一点核对是不是「${cleanStuck ||
        '这位家人'}」。`,
      '一次只问一位，不要连续猜好几个名字。',
      '停下来让 TA 自己点头、摇头，或亲手点下方卡片确认。'
    ]);
  }
  return Object.freeze([
    `拿起手边与「${cleanStuck ||
      '这件事'}」有关的实物（如药盒、病历本或水杯）展示。`,
    '指一下门外或用简单手势示意动作，保持安静不催促。',
    '停下来让 TA 自己点头、摇头，或亲手点下方卡片确认。'
  ]);
}

function buildTemporalComparison({
  originalSentence = '',
  stuckLabel = '',
  selectedDay = null
} = {}) {
  const reference = `${normalizeText(stuckLabel)} ${normalizeText(
    originalSentence
  )}`;
  const mentionsTomorrow = TOMORROW_RE.test(reference);
  const mentionsToday = !mentionsTomorrow && TODAY_RE.test(reference);
  const originalTemporalMatch = reference.match(COMPOUND_TEMPORAL_RE);
  const originalTemporal = originalTemporalMatch
    ? originalTemporalMatch[0]
    : '';

  const isTodayVsTomorrowWarning =
    Boolean(mentionsTomorrow && selectedDay === '今天') ||
    Boolean(mentionsToday && selectedDay === '明天');

  let hint =
    '日期对比：今天（当日） vs 明天（+1 天，比今天晚 1 天）· 不会默认选中「今天」。';
  if (mentionsTomorrow && selectedDay === '今天') {
    hint = `核对提醒：原话是「${originalTemporal ||
      '明天'}」（+1 天），与当前点选的「今天」（当日）相差 1 天；若不对请点「不对」。`;
  } else if (selectedDay === '明天') {
    hint =
      '已点选「明天」（+1 天，比今天晚 1 天），当前仍未确认，请再点「就是这个」。';
  } else if (selectedDay) {
    hint = `已点选「${selectedDay}」，当前仍未确认，请再点「就是这个」。`;
  }

  return Object.freeze({
    originalTemporal,
    mentionsTomorrow,
    selectedDay,
    isTodayVsTomorrowWarning,
    hint
  });
}

function buildModeCandidates({
  mode,
  decomposition,
  originalSentence,
  originalItems,
  personalPhotos,
  relationInfo,
  selectedDay,
  selectedPeriod,
  catalog = null,
  boards = null
}) {
  const { effectiveItems, stuckIndex, stuckLabel } = decomposition;

  function makeCandidate({ id, label, displayTitle, image = '', meta = {} }) {
    const replaced = applyStuckSlotReplacement({
      originalSentence,
      originalItems,
      effectiveItems,
      stuckIndex,
      replacementLabel: label,
      replacementImage: image,
      replacementId: id,
      catalog,
      boards
    });
    const presentedFields = detectClarificationHighRiskFields(
      replaced.sentence,
      replaced.output
    );
    return Object.freeze({
      id,
      label,
      displayTitle: displayTitle || label,
      text: replaced.sentence || label,
      sentence: replaced.sentence || label,
      output: Object.freeze(replaced.output.slice()),
      image,
      presentedFields: Object.freeze(presentedFields),
      ...meta
    });
  }

  if (mode === EXPLANATION_MODE_IDS.sequenceStrip) {
    if (!stuckLabel) return [];
    return [
      makeCandidate({
        id: `mode-seq-${stuckIndex ?? 'all'}`,
        label: stuckLabel,
        displayTitle: `看分段图序明白了：「${stuckLabel}」`
      })
    ];
  }

  if (mode === EXPLANATION_MODE_IDS.calendarPicker) {
    const list = [];
    CALENDAR_RELATIVE_DAYS.forEach(dayObj => {
      list.push(
        makeCandidate({
          id: `mode-cal-${dayObj.value}`,
          label: dayObj.value,
          displayTitle: dayObj.subLabel,
          meta: { day: dayObj.value, period: null }
        })
      );
      CALENDAR_PERIODS.forEach(period => {
        const compound = `${dayObj.value}${period}`;
        list.push(
          makeCandidate({
            id: `mode-cal-${compound}`,
            label: compound,
            displayTitle: `${dayObj.value} · ${period}`,
            meta: { day: dayObj.value, period }
          })
        );
      });
    });
    // Ensure dynamically selected day+period always resolves to a candidate ID.
    if (selectedDay) {
      const targetLabel = selectedPeriod
        ? `${selectedDay}${selectedPeriod}`
        : selectedDay;
      const expectedId = `mode-cal-${targetLabel}`;
      if (!list.some(item => item.id === expectedId)) {
        list.push(
          makeCandidate({
            id: expectedId,
            label: targetLabel,
            displayTitle: targetLabel,
            meta: { day: selectedDay, period: selectedPeriod }
          })
        );
      }
    }
    return list;
  }

  if (mode === EXPLANATION_MODE_IDS.personalPhoto) {
    if (!Array.isArray(personalPhotos) || personalPhotos.length === 0) {
      return [];
    }
    return personalPhotos.map((photo, idx) =>
      makeCandidate({
        id: `mode-photo-${photo.id || idx}`,
        label: photo.label || stuckLabel,
        displayTitle: `熟悉照片：「${photo.label || stuckLabel}」`,
        image: photo.image,
        meta: { tileId: photo.tileId }
      })
    );
  }

  if (mode === EXPLANATION_MODE_IDS.relationCard) {
    return (relationInfo?.relations || []).map(rel =>
      makeCandidate({
        id: `mode-rel-${rel.value}`,
        label: rel.value,
        displayTitle: rel.value,
        meta: {
          avatarKind: rel.avatarKind,
          roleNote: rel.roleNote,
          isOriginalMention: rel.isOriginalMention,
          isPartnerGuess: rel.isPartnerGuess
        }
      })
    );
  }

  if (mode === EXPLANATION_MODE_IDS.objectDemoCue) {
    if (!stuckLabel) return [];
    return [
      makeCandidate({
        id: `mode-demo-${stuckIndex ?? 'all'}`,
        label: stuckLabel,
        displayTitle: `看实物演示明白了：「${stuckLabel}」`
      })
    ];
  }

  return [];
}

function createGateSnapshot(mode, decomposition, candidates, requiredFields) {
  return {
    mode,
    originalSentence: decomposition.resolvedSentence,
    stuckIndex: decomposition.stuckIndex,
    stuckLabel: decomposition.stuckLabel,
    requiredFields,
    candidates: candidates.map(candidate => ({
      id: candidate.id,
      text: candidate.text,
      presentedFields: candidate.presentedFields
    }))
  };
}

export function createClarificationModeSession({
  turnId = 'clarify-turn-1',
  initialMode = EXPLANATION_MODE_IDS.sequenceStrip,
  originalSentence = '',
  originalItems = [],
  stuckIndex = null,
  boards = [],
  catalog = [],
  personalImagePreferences = [],
  identity = null,
  partnerGuesses = []
} = {}) {
  const mode = VALID_MODE_ID_SET.has(initialMode)
    ? initialMode
    : EXPLANATION_MODE_IDS.sequenceStrip;

  const decomposition = decomposeSentenceForClarification({
    originalSentence,
    originalItems,
    stuckIndex
  });

  const requiredFields = Object.freeze(
    detectClarificationHighRiskFields(
      decomposition.resolvedSentence,
      decomposition.effectiveItems
    )
  );

  const photoResult = resolveScopedPersonalPhotos({
    personalImagePreferences,
    identity,
    boards,
    originalItems: decomposition.effectiveItems,
    stuckItem: decomposition.stuckItem,
    stuckLabel: decomposition.stuckLabel
  });

  const normalizedGuesses = Object.freeze(
    (Array.isArray(partnerGuesses) ? partnerGuesses : [])
      .map(normalizeText)
      .filter(Boolean)
  );

  const relationInfo = buildRelationCandidates({
    stuckLabel: decomposition.stuckLabel,
    originalSentence: decomposition.resolvedSentence,
    effectiveItems: decomposition.effectiveItems,
    catalog,
    identity,
    partnerGuesses: normalizedGuesses
  });

  const candidates = Object.freeze(
    buildModeCandidates({
      mode,
      decomposition,
      originalSentence,
      originalItems,
      personalPhotos: photoResult.photos,
      relationInfo,
      selectedDay: null,
      selectedPeriod: null,
      catalog,
      boards
    })
  );

  const snapshot = createGateSnapshot(
    mode,
    decomposition,
    candidates,
    requiredFields
  );

  const confirmationGate = createExplicitConfirmationState({
    turnId,
    clarificationLimit: Number.MAX_SAFE_INTEGER,
    snapshot
  });

  return Object.freeze({
    turnId,
    eventSeq: 0,
    mode,
    uiStatus: 'waiting',
    originalSentence: String(originalSentence || ''),
    resolvedSentence: decomposition.resolvedSentence,
    originalItems: Object.freeze(
      Array.isArray(originalItems) ? originalItems.slice() : []
    ),
    effectiveItems: Object.freeze(decomposition.effectiveItems.slice()),
    stuckIndex: decomposition.stuckIndex,
    stuckLabel: decomposition.stuckLabel,
    stuckRole: decomposition.stuckRole,
    segments: Object.freeze(decomposition.segments.slice()),
    clauseIr: decomposition.clauseIr,
    requiredFields,
    selectedDay: null,
    selectedPeriod: null,
    selectedRelation: null,
    partnerGuesses: normalizedGuesses,
    flipped: false,
    timedOut: false,
    timeoutMessage: '',
    unclearRounds: 0,
    modeSwitchCount: 0,
    candidates,
    personalPhotos: Object.freeze(photoResult.photos.slice()),
    personalPhotoFallback: photoResult.fallbackMessage,
    relations: Object.freeze(relationInfo.relations.slice()),
    hasAmbiguousKinship: relationInfo.hasAmbiguousKinship,
    demoSteps: buildObjectDemoSteps({
      stuckRole: decomposition.stuckRole,
      stuckLabel: decomposition.stuckLabel
    }),
    temporalComparison: buildTemporalComparison({
      originalSentence: decomposition.resolvedSentence,
      stuckLabel: decomposition.stuckLabel,
      selectedDay: null
    }),
    confirmationGate,
    lastConfirmReceipt: null,
    revokedReason: null,
    contextRef: Object.freeze({
      boards,
      catalog,
      personalImagePreferences,
      identity
    })
  });
}

function nextNextModeId(currentModeId, hasPersonalPhoto) {
  const ids = EXPLANATION_MODES.map(item => item.id);
  const startIdx = ids.indexOf(currentModeId);
  for (let offset = 1; offset <= ids.length; offset += 1) {
    const candidateMode = ids[(startIdx + offset) % ids.length];
    if (
      candidateMode === EXPLANATION_MODE_IDS.personalPhoto &&
      !hasPersonalPhoto
    ) {
      continue;
    }
    return candidateMode;
  }
  return EXPLANATION_MODE_IDS.sequenceStrip;
}

export function reduceClarificationModeSession(session, action = {}) {
  if (!session || typeof action !== 'object') return session;

  let nextSeq = session.eventSeq;
  const nextEventId = tag => `${session.turnId}-ev-${++nextSeq}-${tag}`;
  const wasConfirmed =
    session.uiStatus === 'confirmed' ||
    session.confirmationGate.status === CONFIRMATION_STATUS.explicitlyConfirmed;

  const rebuildForMode = (
    targetMode,
    {
      partnerGuesses = session.partnerGuesses,
      revokedReason = null,
      unclearRounds = session.unclearRounds,
      modeSwitchCount = session.modeSwitchCount
    } = {}
  ) => {
    const decomposition = {
      resolvedSentence: session.resolvedSentence,
      effectiveItems: session.effectiveItems,
      clauseIr: session.clauseIr,
      segments: session.segments,
      stuckIndex: session.stuckIndex,
      stuckItem:
        session.effectiveItems.find(
          it => it.sourceIndex === session.stuckIndex
        ) || null,
      stuckLabel: session.stuckLabel,
      stuckRole: session.stuckRole
    };

    const relationInfo = buildRelationCandidates({
      stuckLabel: session.stuckLabel,
      originalSentence: session.resolvedSentence,
      effectiveItems: session.effectiveItems,
      catalog: session.contextRef.catalog,
      identity: session.contextRef.identity,
      partnerGuesses
    });

    const candidates = Object.freeze(
      buildModeCandidates({
        mode: targetMode,
        decomposition,
        originalSentence: session.originalSentence,
        originalItems: session.originalItems,
        personalPhotos: session.personalPhotos,
        relationInfo,
        selectedDay: null,
        selectedPeriod: null,
        catalog: session.contextRef.catalog,
        boards: session.contextRef.boards
      })
    );

    let gate = session.confirmationGate;
    if (gate.confirmation) {
      gate = reduceExplicitConfirmation(gate, {
        type: 'WITHDRAW_CONFIRMATION',
        turnId: gate.turnId,
        revision: gate.revision,
        eventId: nextEventId('revoke-before-switch')
      });
    }
    const snapshot = createGateSnapshot(
      targetMode,
      decomposition,
      candidates,
      session.requiredFields
    );
    gate = reduceExplicitConfirmation(gate, {
      type: 'UPDATE_INPUT_OR_CANDIDATES',
      turnId: gate.turnId,
      revision: gate.revision,
      eventId: nextEventId('update-mode'),
      snapshot
    });

    return Object.freeze({
      ...session,
      eventSeq: nextSeq,
      mode: targetMode,
      uiStatus: 'waiting',
      selectedDay: null,
      selectedPeriod: null,
      selectedRelation: null,
      partnerGuesses: Object.freeze([...partnerGuesses]),
      timedOut: false,
      timeoutMessage: '',
      unclearRounds,
      modeSwitchCount,
      candidates,
      relations: Object.freeze(relationInfo.relations.slice()),
      hasAmbiguousKinship: relationInfo.hasAmbiguousKinship,
      temporalComparison: buildTemporalComparison({
        originalSentence: session.resolvedSentence,
        stuckLabel: session.stuckLabel,
        selectedDay: null
      }),
      confirmationGate: gate,
      lastConfirmReceipt: null,
      revokedReason
    });
  };

  switch (action.type) {
    case 'SWITCH_EXPLANATION_MODE': {
      const targetMode = action.modeId;
      if (!VALID_MODE_ID_SET.has(targetMode)) return session;
      return rebuildForMode(targetMode, {
        revokedReason: wasConfirmed ? 'mode_switch' : null,
        modeSwitchCount: session.modeSwitchCount + 1
      });
    }

    case 'STILL_UNCLEAR': {
      const requestedMode = VALID_MODE_ID_SET.has(action.nextModeId)
        ? action.nextModeId
        : nextNextModeId(session.mode, session.personalPhotos.length > 0);
      return rebuildForMode(requestedMode, {
        partnerGuesses: [],
        revokedReason: wasConfirmed ? 'still_unclear' : null,
        unclearRounds: session.unclearRounds + 1,
        modeSwitchCount:
          requestedMode !== session.mode
            ? session.modeSwitchCount + 1
            : session.modeSwitchCount
      });
    }

    case 'SELECT_CALENDAR_PART': {
      if (session.mode !== EXPLANATION_MODE_IDS.calendarPicker) return session;
      const nextDay =
        action.day !== undefined
          ? normalizeText(action.day) || null
          : session.selectedDay;
      const nextPeriod =
        action.period !== undefined
          ? normalizeText(action.period) || null
          : session.selectedPeriod;

      let gate = session.confirmationGate;
      let revokedReason = null;
      if (wasConfirmed && gate.confirmation) {
        gate = reduceExplicitConfirmation(gate, {
          type: 'WITHDRAW_CONFIRMATION',
          turnId: gate.turnId,
          revision: gate.revision,
          eventId: nextEventId('cal-withdraw')
        });
        revokedReason = 'reselect';
      } else if (gate.status !== CONFIRMATION_STATUS.unconfirmed) {
        const snapshot = createGateSnapshot(
          session.mode,
          {
            resolvedSentence: session.resolvedSentence,
            stuckIndex: session.stuckIndex,
            stuckLabel: session.stuckLabel
          },
          session.candidates,
          session.requiredFields
        );
        gate = reduceExplicitConfirmation(gate, {
          type: 'UPDATE_INPUT_OR_CANDIDATES',
          turnId: gate.turnId,
          revision: gate.revision,
          eventId: nextEventId('cal-reset'),
          snapshot
        });
      }

      // Never default to '今天': without an explicit day pick, stay waiting & unfocused.
      if (!nextDay) {
        const snapshot = createGateSnapshot(
          session.mode,
          {
            resolvedSentence: session.resolvedSentence,
            stuckIndex: session.stuckIndex,
            stuckLabel: session.stuckLabel
          },
          session.candidates,
          session.requiredFields
        );
        gate = reduceExplicitConfirmation(gate, {
          type: 'UPDATE_INPUT_OR_CANDIDATES',
          turnId: gate.turnId,
          revision: gate.revision,
          eventId: nextEventId('cal-period-only'),
          snapshot
        });
        return Object.freeze({
          ...session,
          eventSeq: nextSeq,
          uiStatus: 'waiting',
          selectedDay: null,
          selectedPeriod: nextPeriod,
          timedOut: false,
          timeoutMessage: '',
          temporalComparison: buildTemporalComparison({
            originalSentence: session.resolvedSentence,
            stuckLabel: session.stuckLabel,
            selectedDay: null
          }),
          confirmationGate: gate,
          lastConfirmReceipt: null,
          revokedReason
        });
      }

      const targetLabel = nextPeriod ? `${nextDay}${nextPeriod}` : nextDay;
      const candidateId = `mode-cal-${targetLabel}`;
      gate = reduceExplicitConfirmation(gate, {
        type: 'FOCUS_CANDIDATE',
        turnId: gate.turnId,
        revision: gate.revision,
        eventId: nextEventId('cal-focus'),
        candidateId
      });

      return Object.freeze({
        ...session,
        eventSeq: nextSeq,
        uiStatus:
          gate.focusedCandidateId === candidateId ? 'focused' : 'waiting',
        selectedDay: nextDay,
        selectedPeriod: nextPeriod,
        timedOut: false,
        timeoutMessage: '',
        temporalComparison: buildTemporalComparison({
          originalSentence: session.resolvedSentence,
          stuckLabel: session.stuckLabel,
          selectedDay: nextDay
        }),
        confirmationGate: gate,
        lastConfirmReceipt: null,
        revokedReason
      });
    }

    case 'FOCUS_MODE_CANDIDATE': {
      const candidateId = normalizeText(action.candidateId);
      const target = session.candidates.find(item => item.id === candidateId);
      if (!target) return session;

      let gate = session.confirmationGate;
      let revokedReason = null;
      if (wasConfirmed && gate.confirmation) {
        gate = reduceExplicitConfirmation(gate, {
          type: 'WITHDRAW_CONFIRMATION',
          turnId: gate.turnId,
          revision: gate.revision,
          eventId: nextEventId('focus-withdraw')
        });
        revokedReason = 'reselect';
      } else if (gate.status !== CONFIRMATION_STATUS.unconfirmed) {
        const snapshot = createGateSnapshot(
          session.mode,
          {
            resolvedSentence: session.resolvedSentence,
            stuckIndex: session.stuckIndex,
            stuckLabel: session.stuckLabel
          },
          session.candidates,
          session.requiredFields
        );
        gate = reduceExplicitConfirmation(gate, {
          type: 'UPDATE_INPUT_OR_CANDIDATES',
          turnId: gate.turnId,
          revision: gate.revision,
          eventId: nextEventId('focus-reset'),
          snapshot
        });
      }

      gate = reduceExplicitConfirmation(gate, {
        type: 'FOCUS_CANDIDATE',
        turnId: gate.turnId,
        revision: gate.revision,
        eventId: nextEventId('focus'),
        candidateId
      });

      return Object.freeze({
        ...session,
        eventSeq: nextSeq,
        uiStatus:
          gate.focusedCandidateId === candidateId ? 'focused' : 'waiting',
        selectedRelation:
          session.mode === EXPLANATION_MODE_IDS.relationCard
            ? target.label
            : session.selectedRelation,
        timedOut: false,
        timeoutMessage: '',
        confirmationGate: gate,
        lastConfirmReceipt: null,
        revokedReason
      });
    }

    case 'CLEAR_MODE_FOCUS': {
      if (wasConfirmed || !session.confirmationGate.focusedCandidateId) {
        return session;
      }
      const snapshot = createGateSnapshot(
        session.mode,
        {
          resolvedSentence: session.resolvedSentence,
          stuckIndex: session.stuckIndex,
          stuckLabel: session.stuckLabel
        },
        session.candidates,
        session.requiredFields
      );
      const gate = reduceExplicitConfirmation(session.confirmationGate, {
        type: 'UPDATE_INPUT_OR_CANDIDATES',
        turnId: session.confirmationGate.turnId,
        revision: session.confirmationGate.revision,
        eventId: nextEventId('clear-focus'),
        snapshot
      });
      return Object.freeze({
        ...session,
        eventSeq: nextSeq,
        uiStatus: 'waiting',
        selectedDay: null,
        selectedPeriod: null,
        selectedRelation: null,
        confirmationGate: gate,
        revokedReason: null
      });
    }

    case 'EXPLICIT_CONFIRM_MODE': {
      // Hard gate: non-explicit triggers (timer, partner_guess, flip, swap) are strictly blocked.
      if (action.trigger !== 'explicit') {
        return Object.freeze({
          ...session,
          revokedReason: null
        });
      }
      const gate = session.confirmationGate;
      const focusedId = gate.focusedCandidateId;
      if (!focusedId || gate.status !== CONFIRMATION_STATUS.unconfirmed) {
        return session;
      }
      const confirmedAt = Number.isFinite(action.confirmedAt)
        ? action.confirmedAt
        : Date.now();
      const confirmEventId = nextEventId('explicit-confirm');
      const nextGate = reduceExplicitConfirmation(gate, {
        type: 'EXPLICIT_CONFIRM',
        turnId: gate.turnId,
        revision: gate.revision,
        eventId: confirmEventId,
        candidateId: focusedId,
        confirmedAt
      });

      const gateCheck = assertCanExecuteConfirmedOutput(nextGate, {
        ...(nextGate.confirmation || {}),
        trigger: 'explicit'
      });
      if (!gateCheck.allowed) {
        return session;
      }

      const confirmedCandidate =
        session.candidates.find(item => item.id === focusedId) || null;

      return Object.freeze({
        ...session,
        eventSeq: nextSeq,
        uiStatus: 'confirmed',
        timedOut: false,
        timeoutMessage: '',
        confirmationGate: nextGate,
        lastConfirmReceipt: Object.freeze({
          ...nextGate.confirmation,
          trigger: 'explicit',
          mode: session.mode,
          candidate: confirmedCandidate
        }),
        revokedReason: null
      });
    }

    case 'REJECT_EXPLANATION': {
      const gate = reduceExplicitConfirmation(session.confirmationGate, {
        type: 'REJECT_ALL',
        turnId: session.confirmationGate.turnId,
        revision: session.confirmationGate.revision,
        eventId: nextEventId('reject')
      });
      return Object.freeze({
        ...session,
        eventSeq: nextSeq,
        uiStatus: 'rejected',
        selectedDay: null,
        selectedPeriod: null,
        selectedRelation: null,
        partnerGuesses: Object.freeze([]),
        timedOut: false,
        timeoutMessage: '',
        confirmationGate: gate,
        lastConfirmReceipt: null,
        revokedReason: wasConfirmed ? 'rejected' : null
      });
    }

    case 'OVERTURN_CONFIRMATION': {
      if (!session.confirmationGate.confirmation) return session;
      const gate = reduceExplicitConfirmation(session.confirmationGate, {
        type: 'WITHDRAW_CONFIRMATION',
        turnId: session.confirmationGate.turnId,
        revision: session.confirmationGate.revision,
        eventId: nextEventId('overturn')
      });
      return Object.freeze({
        ...session,
        eventSeq: nextSeq,
        uiStatus: 'waiting',
        selectedDay: null,
        selectedPeriod: null,
        selectedRelation: null,
        timedOut: false,
        timeoutMessage: '',
        confirmationGate: gate,
        lastConfirmReceipt: null,
        revokedReason: 'overturn'
      });
    }

    case 'RECORD_PARTNER_GUESS': {
      // Partner guesses NEVER focus or confirm on the patient's behalf.
      if (wasConfirmed) return session;
      const guesses = (Array.isArray(action.terms) ? action.terms : [])
        .map(normalizeText)
        .filter(Boolean);
      return rebuildForMode(session.mode, {
        partnerGuesses: guesses,
        revokedReason: null,
        modeSwitchCount: session.modeSwitchCount
      });
    }

    case 'SWAP_OTHER': {
      return rebuildForMode(session.mode, {
        partnerGuesses: [],
        revokedReason: wasConfirmed ? 'swap_other' : null,
        modeSwitchCount: session.modeSwitchCount
      });
    }

    case 'TOGGLE_FLIP': {
      // Screen flip NEVER confirms or alters confirmationGate.
      return Object.freeze({
        ...session,
        flipped: !session.flipped,
        revokedReason: null
      });
    }

    case 'TIMEOUT_ELAPSED': {
      // Idle timeout NEVER confirms or alters confirmationGate.
      return Object.freeze({
        ...session,
        timedOut: true,
        timeoutMessage:
          session.uiStatus === 'confirmed'
            ? ''
            : '还没想好没关系，可以换一种方式或先停一下。',
        revokedReason: null
      });
    }

    default:
      return session;
  }
}

export function getFocusedModeCandidate(session) {
  if (!session || !session.confirmationGate) return null;
  const focusedId = session.confirmationGate.focusedCandidateId;
  if (!focusedId) return null;
  return session.candidates.find(item => item.id === focusedId) || null;
}

export function canExecuteClarificationConfirmation(
  session,
  requestOverrides = {}
) {
  if (!session || !session.confirmationGate) {
    return { allowed: false, reason: 'unconfirmed' };
  }
  const gateState = session.confirmationGate;
  const activeConfirmation = gateState.confirmation || {};
  return assertCanExecuteConfirmedOutput(gateState, {
    turnId: gateState.turnId,
    revision: gateState.revision,
    snapshotHash: gateState.snapshotHash,
    eventId: activeConfirmation.eventId,
    candidateId:
      activeConfirmation.candidateId || gateState.focusedCandidateId || null,
    trigger: 'explicit',
    ...requestOverrides
  });
}
