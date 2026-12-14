import {
  findChineseCommunicationEntry,
  isAutomaticCommunicationCandidateAllowed
} from './chineseLexicon';
import {
  getLocalPictogramCandidates,
  isPictogramSemanticMatchAllowed
} from './pictogramSemantics';
import { isPrivatePerson } from './personalPeople';
import { getReviewedLookupToken } from './reviewedArasaac';
import { getPredicateGapEvidence } from './linguisticSupport';
import {
  hasClauseCondition,
  locateClauseItems,
  parseLocalClauseIr
} from './clauseIr';

export const RECEIVER_PIPELINE_CONTRACT_VERSION = 2;
export const RECEIVER_LOW_CONFIDENCE_THRESHOLD = 0.6;

// Presentation guidance, not a comprehension score. Unknown words stay visible.
export function isReceiverPunctuation(token) {
  return /^[\s，。！？、；：,.!?;:"'…“”‘’「」『』（）()【】\[\]{}《》<>—\-]+$/u.test(
    String(token || '')
  );
}

function meaningRole(item) {
  const word = String(item.token || '');
  if (
    item.personalReference ||
    (item.tile && item.tile.tile && item.tile.tile.personId)
  )
    return '人物';
  if (/要不要|是不是|能不能|有没有|冷不冷|还是|吗|么|[?？]/u.test(word))
    return '疑问或选择';
  if (/^(不|不要|不能|没|没有|别|不是)/u.test(word)) return '否定';
  if (/^(了|过|再|已经|还|又)$/u.test(word)) return '完成、持续或重复';
  if (/^(太|很|更|最|一点|有点)$/u.test(word)) return '程度';
  if (/今|明|昨|早|晚|点|分钟|时候/u.test(word)) return '时间';
  if (
    /[0-9一二三四五六七八九十两半].*(个|碗|杯|次|份)|^[0-9一二三四五六七八九十两半]+$/u.test(
      word
    )
  )
    return '数量';
  if (
    /^(吃饭|喝水|回家|喝|吃|炒|加热|热一下|热一热|出门|洗手|刷牙)$/.test(word)
  )
    return '动作';
  if (/^(水|饭|米饭|鸡蛋|西红柿|汤|粥)$/.test(word)) return '对象';
  return '原意';
}

export function hasEquivalentReceiverPicture(token, picture) {
  if (!picture || picture.textOnly || !token) return false;
  const tile = picture.tile || {};
  if (tile.personId || isPrivatePerson(picture)) return tile.label === token;
  const reviewed = getLocalPictogramCandidates(token, [picture])[0];
  if (reviewed) return reviewed.relation === 'equivalent';
  if (isPictogramSemanticMatchAllowed(token, tile.pictogramSemantics))
    return true;

  const label = picture.displayLabel || tile.label || tile.vocalization;
  if (
    !isAutomaticCommunicationCandidateAllowed(
      token,
      label,
      tile.vocalization || label,
      tile
    )
  )
    return false;
  const labels = picture.labels || (label ? [label] : []);
  const lexicon = findChineseCommunicationEntry(token);
  const lookup = getReviewedLookupToken(token);
  const approvedLabels = lexicon ? lexicon.automaticLabels || [lexicon.zh] : [];
  return (
    !picture.excludeTokens?.includes(token) &&
    (labels.includes(lookup) ||
      labels.includes(token) ||
      picture.synonyms?.includes(token) ||
      labels.some(value => approvedLabels.includes(value)))
  );
}

export function isUnverifiedManualReceiverPicture(item) {
  return Boolean(
    item?.tile &&
      !item.tile.textOnly &&
      (item.matchType === 'manual' ||
        ['manual', 'corrected'].includes(item.source)) &&
      !hasEquivalentReceiverPicture(item.token, item.tile)
  );
}

export function receiverReviewMatchesSource(inputText, items) {
  const compact = text =>
    Array.from(String(text || ''))
      .filter(char => !isReceiverPunctuation(char))
      .join('');
  return compact(items.map(item => item.token).join('')) === compact(inputText);
}

function pictureOf(item) {
  if (
    !item?.tile ||
    item.tile.textOnly ||
    item.matchType === 'partial' ||
    item.correctionDecision?.status === 'pending-confirmation' ||
    !hasEquivalentReceiverPicture(item.token, item.tile)
  )
    return '';
  return String(item.tile.tile?.image || '').trim();
}

export function buildReceiverMeaningAssessment(inputText, reviewItems = []) {
  const items = Array.isArray(reviewItems) ? reviewItems : [];
  const meaningful = items.filter(item => !isReceiverPunctuation(item.token));
  const gaps = meaningful
    .filter(
      item => !item.tile || item.tile.textOnly || item.matchType === 'partial'
    )
    .map(item => ({
      itemId: item.id,
      token: item.token,
      role: meaningRole(item),
      reason: !item.tile
        ? 'missing-picture'
        : item.tile.textOnly
        ? 'text-reference'
        : 'partial-meaning',
      sourceSpan: item.sourceSpan || null
    }));
  for (const item of meaningful) {
    if (!item.tile || item.tile.textOnly || item.matchType === 'partial')
      continue;
    const candidate = getLocalPictogramCandidates(item.token, [item.tile])[0];
    if (candidate && candidate.relation !== 'equivalent') {
      gaps.push({
        itemId: item.id,
        token: item.token,
        role: meaningRole(item),
        reason: 'candidate-partial-meaning',
        explanation: candidate.hint,
        sourceSpan: item.sourceSpan || null
      });
    } else if (!candidate && isUnverifiedManualReceiverPicture(item)) {
      gaps.push({
        itemId: item.id,
        token: item.token,
        role: meaningRole(item),
        reason: 'manual-picture-unverified',
        explanation: '所选图卡尚未核对为等义，请换图或保留原词',
        sourceSpan: item.sourceSpan || null
      });
    }
  }
  for (const item of meaningful) {
    if (item.correctionDecision?.status === 'pending-confirmation') {
      gaps.push({
        itemId: item.id,
        token: item.token,
        role: meaningRole(item),
        reason:
          item.correctionDecision.reason || 'correction-needs-confirmation',
        explanation:
          item.correctionDecision.explanation ||
          '换图规则缺少语境条件或存在冲突，已保留原词待确认',
        sourceSpan: item.sourceSpan || null
      });
    }
  }
  // Deleted/resegmented rows must not silently remove meaning from the original.
  const sequenceMatchesOriginal = receiverReviewMatchesSource(inputText, items);
  if (!sequenceMatchesOriginal) {
    gaps.push({
      itemId: null,
      token: String(inputText || ''),
      role: '完整原句',
      reason: 'original-sequence-needs-review',
      sourceSpan: null
    });
  }
  const rawText = String(inputText || '');
  if (hasClauseCondition(rawText)) {
    gaps.push({
      itemId: null,
      token: rawText,
      role: '条件',
      reason: 'condition-needs-confirmation',
      explanation: '请核对动作成立的条件，保留原句',
      sourceSpan: null
    });
  }
  if (
    sequenceMatchesOriginal &&
    /[给給畀俾]|递来|饭前|饭后|睡前|药.*再[吃服食]/u.test(rawText)
  ) {
    const locations = locateClauseItems(rawText, items);
    const { clauses } = parseLocalClauseIr(
      rawText,
      items.map(i => i.tile?.tile)
    );
    for (const clause of clauses) {
      const [start, end] = clause.sourceSpan;
      const local = locations.filter(
        row => row.start >= start && row.end <= end
      );
      const time = clause.temporal?.text;
      if (
        time &&
        /^(饭前|饭后|睡前)$/u.test(time) &&
        !local.some(row => row.token === time && pictureOf(row.item))
      ) {
        gaps.push({
          itemId: null,
          token: time,
          role: '时间',
          reason: 'time-condition-needs-confirmation',
          explanation: '请核对完整的时间条件，保留原词',
          sourceSpan: null
        });
      }
      if (clause.action?.inheritedFrom && clause.object?.lemma === '药') {
        // A generic food picture for the second 吃 would hide its object.
        const bare = local.find(row => /^(吃|食|服)$/u.test(row.token));
        if (bare && pictureOf(bare.item)) {
          gaps.push({
            itemId: bare.item.id,
            token: bare.token,
            role: '动作',
            reason: 'partial-meaning',
            explanation: '原句省略了对象，请核对后半句的动作和时间',
            sourceSpan: bare.item.sourceSpan || null
          });
        }
      }
      if (clause.action?.lemma !== '递给') continue;
      const action = local.find(row =>
        /^(递给|拿给|交给|递来|给|給|畀|俾)$/u.test(row.token)
      );
      const sender = local
        .filter(
          row => row.token === clause.agent?.label && row.end <= action?.start
        )
        .pop();
      const recipient = local.find(
        row => row.token === clause.recipient?.label && row.start >= action?.end
      );
      const object = local.find(row => row.token === clause.object?.lemma);
      const pictures = [sender, object, action, recipient].map(row =>
        pictureOf(row?.item)
      );
      if (
        !pictures.every(Boolean) ||
        new Set(pictures).size !== pictures.length ||
        clause.agent?.localRef === clause.recipient?.localRef
      ) {
        gaps.push({
          itemId: action?.item.id || null,
          token: '递给方向',
          role: '动作角色',
          reason: 'transfer-direction-needs-confirmation',
          explanation: '请核对谁把什么递给谁，保留原词待确认',
          sourceSpan: action?.item.sourceSpan || null
        });
      }
    }
  }
  // A question mark is not an image, but the question must not become a statement.
  if (
    /[?？]/u.test(inputText || '') &&
    !items.some(item =>
      /要不要|是不是|能不能|有没有|冷不冷|还是|吗|么/u.test(item.token)
    )
  ) {
    gaps.push({
      itemId: null,
      token: '原句的询问语气',
      role: '疑问或选择',
      reason: 'question-context',
      sourceSpan: null
    });
  }
  // Lexical evidence may flag a missing predicate or an unclear action.
  // It keeps original review boundaries and never fills in what was meant.
  // A changed sequence has its own gap above and cannot supply aligned evidence.
  if (sequenceMatchesOriginal) {
    try {
      const linguisticGaps = getPredicateGapEvidence(
        inputText,
        meaningful.map(item => ({ ...item, role: meaningRole(item) }))
      );
      if (Array.isArray(linguisticGaps)) {
        gaps.push(...linguisticGaps);
      } else {
        // Never silently claim "no gap" when the evidence module misbehaves.
        gaps.push({
          itemId: null,
          token: String(inputText || ''),
          role: '完整原句',
          reason: 'linguistic-support-unavailable',
          sourceSpan: null
        });
      }
    } catch (error) {
      // A dependency/analysis failure stays explicit as uncertain / needs review
      // instead of being presented as a completed analysis.
      gaps.push({
        itemId: null,
        token: String(inputText || ''),
        role: '完整原句',
        reason: 'linguistic-support-unavailable',
        sourceSpan: null
      });
    }
  }
  return {
    pictureCount: meaningful.filter(item => item.tile && !item.tile.textOnly)
      .length,
    meaningfulCount: meaningful.length,
    textReferenceCount: meaningful.filter(
      item => item.tile && item.tile.textOnly
    ).length,
    unresolvedMeaningItems: gaps,
    requiresAssistance: gaps.length > 0
  };
}

const RECEIVER_MATCH_CONFIDENCE = {
  exact: 1,
  synonym: 0.9,
  lexicon: 0.8,
  partial: 0.6,
  online: 0.75,
  ai: 0.65,
  manual: 1,
  missing: 0
};

export function normalizeReceiverMatchType(matchType) {
  if (matchType === 'lexicon-synonym') {
    return 'lexicon';
  }

  if (!matchType || matchType === 'none') {
    return 'missing';
  }

  return Object.prototype.hasOwnProperty.call(
    RECEIVER_MATCH_CONFIDENCE,
    matchType
  )
    ? matchType
    : 'missing';
}

export function getReceiverMatchConfidence(matchType) {
  return RECEIVER_MATCH_CONFIDENCE[normalizeReceiverMatchType(matchType)];
}

export function buildReceiverMatchQuality(
  reviewItems,
  threshold = RECEIVER_LOW_CONFIDENCE_THRESHOLD
) {
  const items = Array.isArray(reviewItems) ? reviewItems : [];
  const totalCount = items.length;
  const matchedCount = items.filter(item => item && item.tile).length;
  // Keep matchedCount as output readiness for existing callers. Explicit text
  // fallback makes an item usable, but must never inflate pictogram coverage.
  const textOnlyCount = items.filter(
    item => item && item.tile && item.tile.textOnly
  ).length;
  const imageCount = matchedCount - textOnlyCount;
  const missingCount = totalCount - matchedCount;
  const partialCount = items.filter(
    item => normalizeReceiverMatchType(item && item.matchType) === 'partial'
  ).length;
  const matchRate = totalCount ? matchedCount / totalCount : 0;
  const safeThreshold =
    typeof threshold === 'number' && Number.isFinite(threshold)
      ? threshold
      : RECEIVER_LOW_CONFIDENCE_THRESHOLD;

  return {
    totalCount,
    ...buildReceiverMeaningAssessment(
      items.map(item => item.token || '').join(''),
      items
    ),
    matchedCount,
    imageCount,
    textOnlyCount,
    missingCount,
    partialCount,
    matchRate,
    needsReview:
      totalCount > 0 &&
      (missingCount > 0 || partialCount > 0 || matchRate < safeThreshold)
  };
}
