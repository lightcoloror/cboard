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

export const RECEIVER_PIPELINE_CONTRACT_VERSION = 2;
export const RECEIVER_LOW_CONFIDENCE_THRESHOLD = 0.6;

// Presentation guidance, not a comprehension score. Unknown words stay visible.
export function isReceiverPunctuation(token) {
  return /^[\s，。！？、；：,.!?;:"'…“”‘’「」『』（）()【】\[\]{}《》<>—\-]+$/u.test(String(token || ''));
}

const GRAMMATICAL_FUNCTION_WORDS = /^(把|我把|着|吗|呢|了|的|地|得|一点|有点|吧|啊|呀)$/u;
export function isGrammaticalFunctionWord(token) {
  return GRAMMATICAL_FUNCTION_WORDS.test(String(token || '').trim());
}

function meaningRole(item) {
  const word = String(item.token || '');
  if (item.personalReference || (item.tile && item.tile.tile && item.tile.tile.personId)) return '人物';
  if (/要不要|是不是|能不能|有没有|还是|吗|么|[?？]/u.test(word)) return '疑问或选择';
  if (/^(不|不要|不能|没|没有|别|不是)/u.test(word)) return '否定';
  if (/^(先|然后|随后)$/u.test(word) || item.tile?.id === 'tuyujia-builtin-sequence-next') return '先后顺序';
  if (/^(了|过|再|已经|还|又)$/u.test(word)) return '完成、持续或重复';
  if (/^(太|很|更|最|一点|有点)$/u.test(word)) return '程度';
  if (/今|明|昨|早|晚|点|分钟|时候/u.test(word)) return '时间';
  if (/[0-9一二三四五六七八九十两半].*(个|碗|杯|次|份)|^[0-9一二三四五六七八九十两半]+$/u.test(word)) return '数量';
  if (/^(吃饭|回家|喝|吃|炒|加热|热一下|热一热|出门|洗手|刷牙|洒了|洒|倒水|掉了|掉|找不到|不见了)$/.test(word)) return '动作';
  if (/^(水|冷水|热水|饭|米饭|鸡蛋|西红柿|汤|粥|杯子|眼镜|手机|钥匙|毛巾)$/.test(word)) return '对象';
  return '原意';
}

const SEQUENCE_NEXT_ID = 'tuyujia-builtin-sequence-next';
const REPEAT_ACTION_ID = 'tuyujia-builtin-repeat-action';
const MODIFIER_SENTENCE_BREAK_RE = /[。！？；.!?;\r\n]|但是|可是|不过|而是/u;
const MODIFIER_CLAUSE_BREAK_RE = /[，、,。！？；.!?;\r\n]|但是|可是|不过|而是/u;
const getModifierToken = item => String(item?.token || '');

export function getReceiverAgainPictureId(items = [], index = -1) {
  if (items[index]?.token !== '再') return null;
  const following = items.slice(index + 1).map(getModifierToken).join('')
    .split(MODIFIER_CLAUSE_BREAK_RE, 1)[0].trim();
  if (!following || /^(?:也|这么|那么)|^不.+就/u.test(following)) return null;
  // An explicit count of attempts qualifies repetition. An amount of the
  // object (e.g. 再喝一口 or 再吃一点) does not say when the action starts.
  const attemptCountAtEnd = /(?<![第零〇一二三四五六七八九十百千万两几\d])(?:[零〇一二三四五六七八九十百千万两几\d]+[次遍]|一回)(?:了|吧|吗|呢|啊)?$/u;
  const actionCountBeforeObject = /^(?:喝|吃|看|听|读|写|做|试|查|练|洗|刷|量)[零〇一二三四五六七八九十百千万两几\d]+[次遍][\p{Script=Han}]{1,8}$/u;
  if (attemptCountAtEnd.test(following) || actionCountBeforeObject.test(following)) {
    return REPEAT_ACTION_ID;
  }
  const prefix = [];
  let commaCount = 0;
  for (let previous = index - 1; previous >= 0; previous -= 1) {
    const token = getModifierToken(items[previous]);
    if (MODIFIER_SENTENCE_BREAK_RE.test(token)) break;
    if (/^[，、,]$/u.test(token) && ++commaCount > 1) break;
    prefix.unshift(token);
  }
  if (prefix.includes('先')) return SEQUENCE_NEXT_ID;
  const preceding = prefix.join('').replace(/[\s，,]+$/u, '');
  const lastClause = preceding.split(/[，,]/u).pop();
  return /(?:以后|之后|过后)$/u.test(lastClause) ||
    /(?:吃|喝|洗|刷|写|读|做|说|看|打|用|穿|收拾|检查|休息|工作)完[\p{Script=Han}]{0,12}$/u.test(lastClause)
    ? SEQUENCE_NEXT_ID
    : null;
}

export function isReceiverCorrectiveNegation(items = [], index = -1) {
  if (items[index]?.token !== '不是') return true;
  const preceding = items.slice(0, index).map(getModifierToken).join('');
  return !/(?:^|[^不])是$/u.test(preceding);
}

export const DROP_ACTION_TOKEN_RE = /^(?:掉了|掉|掉下来|掉落)$/u;
const CUP_SUBJECT_RE = /(?:杯子|(?:水|茶|咖啡|玻璃|保温|马克|塑料|纸|空)杯)$/u;
const NON_CUP_DROP_OBJECT_RE = /(?:眼镜|手机|电话|钥匙|毛巾|碗|盘子|勺子|筷子|刀|叉|书|本子|笔|药|药片|帽子|衣服|外套|裤子|鞋|鞋子|袜子|包|钱包|手表|耳机|遥控器|纸巾|枕头|被子|玩具|东西|物件|物品|水果|苹果|香蕉|面包|饼干|伞|卡片|电脑|平板|鼠标|充电器|筷|勺)$/u;
const DROP_PERSON_SUBJECT_RE = /^(?:我|你|您|他|她|自己|妈妈|爸爸|奶奶|爷爷|外婆|外公|人|大家|别人|医生|护士|老师|朋友)$/u;
const DROP_CLAUSE_BOUNDARY_RE = /[，。！？；,.!?;\n]|还是|但是|可是|不过|但|时候|时|后|之后|的时候/u;
const DROP_LOCATIVE_PREPOSITION_RE = /^(?:从|在|到|往|向)$/u;
const DROP_LOCATIVE_POSTPOSITION_RE = /^(?:上|下|里|中|边|旁|旁边|上面|下面|里面)$/u;
const DROP_CONJUNCTION_RE = /^(?:和|跟|与|以及)$/u;

function getPictureImagePath(picture) {
  const tile = picture?.tile || picture || {};
  return String(tile.image || picture?.image || '').split(/[?#]/)[0];
}

function getPictureIdValue(picture) {
  const tile = picture?.tile || picture || {};
  return String(tile.id || picture?.id || '');
}

export function isCupDropPicture(picture) {
  const image = getPictureImagePath(picture);
  const id = getPictureIdValue(picture);
  return /(?:^|\/)cup_drop\.svg$/u.test(image) || id === 'tuyujia-builtin-cup-drop';
}

export function isGenericDropPicture(picture) {
  const image = getPictureImagePath(picture);
  const id = getPictureIdValue(picture);
  return /(?:^|\/)object_drop\.svg$/u.test(image) || id === 'tuyujia-builtin-drop';
}

function getItemToken(item) {
  return String(item?.token ?? item?.originalToken ?? item?.label ?? '').trim();
}

function isConcreteSubjectAfterDe(clauseItems, pos) {
  for (let i = pos + 1; i < clauseItems.length; i += 1) {
    const nextToken = getItemToken(clauseItems[i]);
    if (!nextToken || isReceiverPunctuation(nextToken) || /^(?:的|了)$/u.test(nextToken)) {
      continue;
    }
    if (DROP_ACTION_TOKEN_RE.test(nextToken)) return false;
    return true;
  }
  return false;
}

export function classifyDropSubjectFromItems(items, dropIndex, personalTerms = []) {
  if (!Array.isArray(items) || dropIndex < 0 || dropIndex >= items.length) {
    return 'unknown';
  }
  let clauseStart = 0;
  for (let i = dropIndex - 1; i >= 0; i -= 1) {
    const tok = getItemToken(items[i]);
    if (DROP_CLAUSE_BOUNDARY_RE.test(tok)) {
      clauseStart = i + 1;
      break;
    }
  }
  const clauseItems = items.slice(clauseStart, dropIndex);
  let lastSubject = 'unknown';
  let hasNonCupObject = false;
  let hasConjunction = false;

  for (let i = 0; i < clauseItems.length; i += 1) {
    const item = clauseItems[i];
    const token = getItemToken(item);
    if (!token || isReceiverPunctuation(token)) continue;
    if (DROP_CONJUNCTION_RE.test(token)) {
      hasConjunction = true;
      continue;
    }
    const prevToken = i > 0 ? getItemToken(clauseItems[i - 1]) : '';
    const nextToken = i + 1 < clauseItems.length ? getItemToken(clauseItems[i + 1]) : '';

    // Skip locative phrases such as "从桌子上" or modifiers followed by "的" before a different head noun ("杯子的盖子").
    const isLocativeSource =
      DROP_LOCATIVE_PREPOSITION_RE.test(prevToken) ||
      DROP_LOCATIVE_POSTPOSITION_RE.test(nextToken);
    if (isLocativeSource && !CUP_SUBJECT_RE.test(token) && !NON_CUP_DROP_OBJECT_RE.test(token)) {
      continue;
    }
    if (isLocativeSource && (prevToken === '从' || prevToken === '在') && DROP_LOCATIVE_POSTPOSITION_RE.test(nextToken)) {
      continue;
    }

    const tileWrap = item?.tile || {};
    const innerTile = tileWrap.tile || tileWrap;
    const isPerson =
      Boolean(item?.personalReference || tileWrap.semanticDomain === 'people' || innerTile?.personId) ||
      personalTerms.includes(token) ||
      DROP_PERSON_SUBJECT_RE.test(token);
    if (isPerson) {
      // Ignore first-person / possessor pronouns before 的 (e.g. "我的杯子掉了").
      if (nextToken === '的' || nextToken.startsWith('的')) {
        continue;
      }
      lastSubject = 'person';
      continue;
    }

    if (CUP_SUBJECT_RE.test(token)) {
      // Measure/container before another noun or locative modifier ("一杯水", "杯子旁边的眼镜", "杯子的盖子").
      if (/^(?:水|茶|奶|汤|酒|咖啡|饮料)$/u.test(nextToken) || DROP_LOCATIVE_POSTPOSITION_RE.test(nextToken)) {
        continue;
      }
      if ((nextToken === '的' || nextToken === '上' || nextToken === '里') && isConcreteSubjectAfterDe(clauseItems, i + 1)) {
        continue;
      }
      lastSubject = 'cup';
      continue;
    }

    const semanticDomain = tileWrap.semanticDomain || innerTile?.semanticDomain || '';
    const category = innerTile?.communicationCategory || '';
    const isGenericObjectTile =
      NON_CUP_DROP_OBJECT_RE.test(token) ||
      (semanticDomain === 'objects' && !CUP_SUBJECT_RE.test(token)) ||
      (category === 'food' && !/^(?:水|冷水|热水)$/u.test(token) && !CUP_SUBJECT_RE.test(token));
    if (isGenericObjectTile) {
      if ((nextToken === '的' || DROP_LOCATIVE_POSTPOSITION_RE.test(nextToken)) && isConcreteSubjectAfterDe(clauseItems, i + 1)) {
        continue;
      }
      hasNonCupObject = true;
      lastSubject = 'object';
    }
  }

  if (lastSubject === 'cup' && hasConjunction && hasNonCupObject) {
    return 'object';
  }
  return lastSubject;
}

function resolveDropSubjectFromContext(context) {
  if (!context) return 'unknown';
  if (typeof context.dropSubject === 'string') return context.dropSubject;
  const list = context.reviewItems || context.items;
  if (Array.isArray(list) && Number.isInteger(context.itemIndex)) {
    return classifyDropSubjectFromItems(list, context.itemIndex, context.personalTerms || []);
  }
  return 'unknown';
}

export function hasEquivalentReceiverPicture(token, picture, context = null) {
  if (!picture || picture.textOnly || !token) return false;
  const tile = picture.tile || {};
  if (tile.personId || isPrivatePerson(picture)) return tile.label === token;
  if (token === '再') {
    const expectedId = getReceiverAgainPictureId(context?.reviewItems, context?.itemIndex);
    return Boolean(expectedId && getPictureIdValue(picture) === expectedId);
  }
  if (token === '不是' && !isReceiverCorrectiveNegation(context?.reviewItems, context?.itemIndex)) return false;
  if (
    DROP_ACTION_TOKEN_RE.test(token) &&
    (isCupDropPicture(picture) || isGenericDropPicture(picture))
  ) {
    const dropSubject = resolveDropSubjectFromContext(context);
    if (isCupDropPicture(picture)) return dropSubject === 'cup';
    return dropSubject === 'object' || dropSubject === 'cup';
  }
  const reviewed = getLocalPictogramCandidates(token, [picture])[0];
  if (reviewed) return reviewed.relation === 'equivalent';
  if (isPictogramSemanticMatchAllowed(token, tile.pictogramSemantics)) return true;

  const label = picture.displayLabel || tile.label || tile.vocalization;
  if (!isAutomaticCommunicationCandidateAllowed(token, label, tile.vocalization || label, tile)) return false;
  const labels = picture.labels || (label ? [label] : []);
  const lexicon = findChineseCommunicationEntry(token);
  const lookup = getReviewedLookupToken(token);
  const approvedLabels = lexicon ? lexicon.automaticLabels || [lexicon.zh] : [];
  return !picture.excludeTokens?.includes(token) && (labels.includes(lookup) || labels.includes(token) ||
    picture.synonyms?.includes(token) || labels.some(value => approvedLabels.includes(value)));
}

export function isUnverifiedManualReceiverPicture(item, context = null) {
  return Boolean(item?.tile && !item.tile.textOnly &&
    (item.matchType === 'manual' || ['manual', 'corrected'].includes(item.source)) &&
    !hasEquivalentReceiverPicture(item.token, item.tile, context));
}

export function receiverReviewMatchesSource(inputText, items) {
  const compact = text => Array.from(String(text || '')).filter(char => !isReceiverPunctuation(char)).join('');
  return compact(items.map(item => item.token).join('')) === compact(inputText);
}

export function buildReceiverMeaningAssessment(inputText, reviewItems = []) {
  const items = Array.isArray(reviewItems) ? reviewItems : [];
  const meaningful = items.filter(item => !isReceiverPunctuation(item.token));
  const gaps = meaningful.filter(item => !item.tile || item.tile.textOnly || item.matchType === 'partial')
    .map(item => ({ itemId: item.id, token: item.token, role: meaningRole(item),
      reason: !item.tile ? 'missing-picture' : item.tile.textOnly ? 'text-reference' : 'partial-meaning',
      sourceSpan: item.sourceSpan || null }));
  items.forEach((item, index) => {
    if (isReceiverPunctuation(item.token)) return;
    if (!item.tile || item.tile.textOnly || item.matchType === 'partial') return;
    if (
      DROP_ACTION_TOKEN_RE.test(item.token) &&
      (isCupDropPicture(item.tile) || isGenericDropPicture(item.tile))
    ) {
      const dropSubject = classifyDropSubjectFromItems(items, index);
      if (isCupDropPicture(item.tile)) {
        if (dropSubject !== 'cup') {
          gaps.push({
            itemId: item.id,
            token: item.token,
            role: meaningRole(item),
            reason: 'candidate-partial-meaning',
            explanation: '杯子掉落专用图仅适用于杯子，当前掉落主体不是杯子或未明确',
            sourceSpan: item.sourceSpan || null
          });
        }
        return;
      }
      if (dropSubject === 'unknown' || dropSubject === 'person') {
        gaps.push({
          itemId: item.id,
          token: item.token,
          role: meaningRole(item),
          reason: 'candidate-partial-meaning',
          explanation: '当前未明确掉落的具体物件，仅通用掉落图无法确认所掉物体',
          sourceSpan: item.sourceSpan || null
        });
      }
      return;
    }
    const candidate = getLocalPictogramCandidates(item.token, [item.tile])[0];
    if (candidate && candidate.relation !== 'equivalent') {
      gaps.push({ itemId: item.id, token: item.token, role: meaningRole(item),
        reason: 'candidate-partial-meaning', explanation: candidate.hint,
        sourceSpan: item.sourceSpan || null });
    } else if (!candidate && isUnverifiedManualReceiverPicture(item, { reviewItems: items, itemIndex: index })) {
      gaps.push({ itemId: item.id, token: item.token, role: meaningRole(item),
        reason: 'manual-picture-unverified', explanation: '所选图卡尚未核对为等义，请换图或保留原词',
        sourceSpan: item.sourceSpan || null });
    }
  });
  // Deleted/resegmented rows must not silently remove meaning from the original.
  const sequenceMatchesOriginal = receiverReviewMatchesSource(inputText, items);
  if (!sequenceMatchesOriginal) {
    gaps.push({ itemId: null, token: String(inputText || ''), role: '完整原句',
      reason: 'original-sequence-needs-review', sourceSpan: null });
  }
  // A question mark is not an image, but the question must not become a statement.
  if (/[?？]/u.test(inputText || '') && !items.some(item =>
    /要不要|是不是|能不能|有没有|还是|吗|么/u.test(item.token))) {
    gaps.push({ itemId: null, token: '原句的询问语气', role: '疑问或选择', reason: 'question-context', sourceSpan: null });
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
        gaps.push({ itemId: null, token: String(inputText || ''), role: '完整原句',
          reason: 'linguistic-support-unavailable', sourceSpan: null });
      }
    } catch (error) {
      // A dependency/analysis failure stays explicit as uncertain / needs review
      // instead of being presented as a completed analysis.
      gaps.push({ itemId: null, token: String(inputText || ''), role: '完整原句',
        reason: 'linguistic-support-unavailable', sourceSpan: null });
    }
  }
  return {
    pictureCount: meaningful.filter(item => item.tile && !item.tile.textOnly).length,
    meaningfulCount: meaningful.length,
    textReferenceCount: meaningful.filter(item => item.tile && item.tile.textOnly).length,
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
    ...buildReceiverMeaningAssessment(items.map(item => item.token || '').join(''), items),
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
