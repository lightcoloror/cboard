import { isChoiceLink, isClausePause } from './receiverSource';
import {
  buildExpressionClarificationChoices,
  buildLocalActionSequence,
  buildPartnerExpressionChoices,
  collectNonNegationObjectSpans,
  enforceNegationPolarityGuard,
  generateCommunicationCandidateSentences,
  hasNegationPolarityText,
  isNegationExpressionLabel,
  isVerblessSubjectObjectPair,
  preservesExpressionMeaning
} from './phraseSuggestions';
import { normalizeExpressionCandidates } from './candidateFeedback';
import { findChineseCommunicationEntry } from './chineseLexicon';
import {
  EXPRESSION_CLARIFICATION_FOLLOWUP,
  buildExpressionOutputSignature,
  normalizeExpressionOutput,
  resolveSupplementedExpressionChoices
} from './clarificationFollowups';

import { HIGH_RISK_FIELDS } from './explicitConfirmationStateMachine';

export {
  EXPRESSION_CLARIFICATION_FOLLOWUP,
  buildExpressionOutputSignature,
  isVerblessSubjectObjectPair
};

export const EXPRESSION_PIPELINE_CONTRACT_VERSION = 1;
export const DEFAULT_EXPRESSION_CANDIDATE_COUNT = 3;
export const EXPRESSION_NEGATION_REVIEW = 'visual-negation-clarification';

const NEGATION_REVIEW_LABELS = {
  喝水: ['我', '喝', '水'],
  喝牛奶: ['我', '喝', '牛奶'],
  想吃饭: ['我', '想', '吃饭'],
  吃饭: ['我', '吃饭']
};

function normalizeSelectedIndex(candidateSentences, selectedIndex) {
  if (
    Number.isInteger(selectedIndex) &&
    selectedIndex >= 0 &&
    selectedIndex < candidateSentences.length
  ) {
    return selectedIndex;
  }

  return null;
}

function normalizeCandidateCount(value) {
  return Number.isInteger(value) && value > 0
    ? value
    : DEFAULT_EXPRESSION_CANDIDATE_COUNT;
}

function assertContractVersion(value) {
  const version =
    value === undefined || value === null
      ? EXPRESSION_PIPELINE_CONTRACT_VERSION
      : value;

  if (version !== EXPRESSION_PIPELINE_CONTRACT_VERSION) {
    throw new TypeError('Unsupported expression pipeline version: ' + version);
  }

  return version;
}

export function removeExpressionOutputItem(output, index) {
  const items = Array.isArray(output) ? output : [];
  if (!Number.isInteger(index) || index < 0 || index >= items.length) {
    return items;
  }
  return items.filter((item, itemIndex) => itemIndex !== index);
}

export function moveExpressionOutputItem(output, index, offset) {
  const items = Array.isArray(output) ? output : [];
  const normalizedOffset = Number(offset);
  if (
    !Number.isInteger(index) ||
    !Number.isInteger(normalizedOffset) ||
    normalizedOffset === 0
  ) {
    return items;
  }
  const targetIndex = index + normalizedOffset;
  if (
    index < 0 ||
    index >= items.length ||
    targetIndex < 0 ||
    targetIndex >= items.length
  ) {
    return items;
  }
  const nextItems = [...items];
  const [movedItem] = nextItems.splice(index, 1);
  nextItems.splice(targetIndex, 0, movedItem);
  return nextItems;
}

export function createExpressionPipelineInput(
  output,
  candidateCount = DEFAULT_EXPRESSION_CANDIDATE_COUNT
) {
  return {
    contractVersion: EXPRESSION_PIPELINE_CONTRACT_VERSION,
    output: normalizeExpressionOutput(output),
    candidateCount: normalizeCandidateCount(candidateCount)
  };
}

export function runExpressionPipeline(input = {}) {
  const contractVersion = assertContractVersion(input.contractVersion);
  const outputSnapshot = normalizeExpressionOutput(input.output);
  const labels = outputSnapshot.map(item => item.label);
  const candidateCount = normalizeCandidateCount(input.candidateCount);

  return {
    contractVersion,
    outputSignature: buildExpressionOutputSignature(outputSnapshot),
    outputSnapshot,
    candidateSentences: labels.length
      ? generateCommunicationCandidateSentences(labels, candidateCount)
      : [],
    selectedIndex: null
  };
}

export function buildExpressionLoopState(
  output,
  candidateCount = DEFAULT_EXPRESSION_CANDIDATE_COUNT
) {
  return runExpressionPipeline(
    createExpressionPipelineInput(output, candidateCount)
  );
}

export function buildPartnerExpressionLoopState(
  output,
  { localOnly = false } = {}
) {
  const state = buildExpressionLoopState(output, 1);
  const cards = state.outputSnapshot;
  if (
    cards.length === 2 &&
    cards[0].label === '我' &&
    /^(手机|手機|智能手机|智能手機|iPhone)$/iu.test(cards[1].label) &&
    cards.every(card => card.image && !card.textOnly)
  ) {
    const action = (id, label, image) => ({
      id,
      label,
      vocalization: label,
      image
    });
    const hold = action(
      'tyj-phone-hold',
      '拿',
      '/symbols/tuyujia/hold-phone.svg'
    );
    const call = action(
      'tyj-phone-call',
      '打电话',
      '/symbols/mulberry/telephone_mobile_,_to.svg'
    );
    const candidateSentences = ['我拿手机。', '我打电话。'];
    return {
      ...state,
      originalSentence: cards.map(card => card.label).join('、'),
      candidateSentences,
      selectedIndex: null,
      needsPartnerChoice: true,
      partnerSelected: false,
      candidateProvider: EXPRESSION_CLARIFICATION_FOLLOWUP,
      reviewedOutputsBySentence: {
        [candidateSentences[0]]: [cards[0], hold, cards[1]],
        [candidateSentences[1]]: [cards[0], call, cards[1]]
      }
    };
  }

  const supplemented = resolveSupplementedExpressionChoices(
    state.outputSnapshot
  );
  const labels = state.outputSnapshot.map(item => item.label);
  const {
    localSentence,
    candidates,
    needsPartnerChoice,
    keepLocalChoices
  } = enforceNegationPolarityGuard(
    labels,
    supplemented ||
      buildPartnerExpressionChoices(
        state.outputSnapshot,
        findChineseCommunicationEntry
      )
  );
  return {
    ...state,
    originalSentence: localSentence,
    candidateSentences: keepLocalChoices
      ? [localSentence, ...candidates]
      : localOnly && localSentence
      ? [localSentence]
      : candidates,
    ...(needsPartnerChoice
      ? { needsPartnerChoice, partnerSelected: false }
      : {})
  };
}

export function buildExpressionNegationReview(output, conversationContext) {
  const turns = conversationContext?.turns;
  const latest = Array.isArray(turns) ? turns[turns.length - 1] : null;
  if (latest?.direction !== 'receive' || typeof latest.text !== 'string')
    return null;

  const question = /^你刚(?:才)?(?:摇头)?说不(喝水|喝牛奶|想吃饭|吃饭)[，,]\s*(?:是|对)吗[？?]?$/u.exec(
    latest.text.trim()
  );
  if (!question) return null;
  const action = question[1];
  const state = buildExpressionLoopState(output, 1);
  const labels = NEGATION_REVIEW_LABELS[action];
  if (
    state.outputSnapshot.length !== labels.length ||
    labels.some((label, index) => state.outputSnapshot[index].label !== label)
  )
    return null;

  return {
    ...state,
    candidateSentences: [`我${action}。`, `我不${action}。`],
    needsPartnerChoice: true,
    partnerSelected: false,
    candidateProvider: EXPRESSION_NEGATION_REVIEW
  };
}

export function buildExpressionLoopStateFromSavedPhrase(
  entry,
  candidateCount = DEFAULT_EXPRESSION_CANDIDATE_COUNT,
  { localOnly = false } = {}
) {
  assertContractVersion(entry && entry.contractVersion);
  const normalizedCandidateCount = normalizeCandidateCount(candidateCount);
  const state = buildExpressionLoopState(
    entry && entry.output,
    normalizedCandidateCount
  );
  const sentence = String((entry && entry.sentence) || '').trim();
  if (localOnly) {
    if (sentence)
      return {
        ...state,
        originalSentence: sentence,
        candidateSentences: [sentence],
        candidateProvider: 'saved-phrase'
      };
    return buildPartnerExpressionLoopState(entry && entry.output, {
      localOnly: true
    });
  }

  if (!sentence) {
    return state;
  }

  return {
    ...state,
    originalSentence: sentence,
    candidateSentences: [
      sentence,
      ...state.candidateSentences.filter(candidate => candidate !== sentence)
    ].slice(0, normalizedCandidateCount)
  };
}

export function selectExpressionCandidate(
  state,
  selectedIndex,
  reviewedPictures
) {
  assertContractVersion(state && state.contractVersion);
  const candidateSentences = state.candidateSentences || [];
  const index = normalizeSelectedIndex(candidateSentences, selectedIndex);
  const { confirmedPictures, ...previous } = state;
  const pictures =
    reviewedPictures === undefined && index === state.selectedIndex
      ? confirmedPictures
      : reviewedPictures;

  return {
    ...previous,
    contractVersion: EXPRESSION_PIPELINE_CONTRACT_VERSION,
    selectedIndex: index,
    ...(pictures ? { confirmedPictures: pictures } : {}),
    ...(state.needsPartnerChoice ? { partnerSelected: true } : {})
  };
}

export function getSelectedExpressionSentence(state) {
  assertContractVersion(state && state.contractVersion);
  const candidateSentences = state.candidateSentences || [];

  if (!candidateSentences.length) {
    return '';
  }

  return (
    candidateSentences[
      normalizeSelectedIndex(candidateSentences, state.selectedIndex)
    ] || ''
  );
}

/**
 * Returns a safe display sentence that never promotes an unconfirmed
 * affirmative guess (such as C02/C04/C07 verbless [我, 名词] candidates)
 * before explicit partner/patient selection.
 */
export function resolveNeutralExpressionDisplaySentence(state) {
  assertContractVersion(state && state.contractVersion);
  if (state.needsPartnerChoice && !state.partnerSelected) {
    const neutral = String(state.originalSentence || '').trim();
    if (neutral) return neutral;
    return (state.outputSnapshot || [])
      .map(item => String(item?.label || '').trim())
      .filter(Boolean)
      .join('、');
  }
  return (
    getSelectedExpressionSentence(state) ||
    (state.candidateSentences && state.candidateSentences[0]) ||
    String(state.originalSentence || '').trim()
  );
}

export function buildExpressionSavedPhraseEntry(state) {
  const sentence = getSelectedExpressionSentence(state);
  const output = normalizeExpressionOutput(state.outputSnapshot);

  if (!sentence) {
    return null;
  }

  return {
    contractVersion: EXPRESSION_PIPELINE_CONTRACT_VERSION,
    sentence,
    output
  };
}

export function buildExpressionHistoryEntry(state, candidates) {
  const savedPhrase = buildExpressionSavedPhraseEntry(state);

  if (!savedPhrase) {
    return null;
  }

  const normalizedCandidates = normalizeExpressionCandidates(
    candidates,
    state.candidateSentences
  );

  return {
    contractVersion: EXPRESSION_PIPELINE_CONTRACT_VERSION,
    direction: 'express',
    sentence: savedPhrase.sentence,
    labels: savedPhrase.output.map(item => item.label),
    output: savedPhrase.output,
    ...(state.partnerSelected && state.confirmedPictures
      ? { confirmedPictures: state.confirmedPictures }
      : {}),
    candidateSentences: normalizedCandidates.map(
      candidate => candidate.sentence
    ),
    candidates: normalizedCandidates
  };
}

export function persistExpressionHistoryEntry(entry, persist) {
  if (!entry || typeof persist !== 'function') {
    return null;
  }

  try {
    return persist(entry) || null;
  } catch (error) {
    return null;
  }
}

export function buildExpressionConfirmationSnapshot(state) {
  const output = state.outputSnapshot;
  const originalSentence =
    state.originalSentence ||
    (!output.length && state.candidateSentences.length === 1
      ? state.candidateSentences[0]
      : null);
  const reviewedChoices = buildExpressionClarificationChoices(
    output.map(item => item.label)
  );
  const labels = output.length
    ? output.map(item => item.label)
    : originalSentence
    ? [originalSentence]
    : [];
  const actionSequence = buildLocalActionSequence(labels);
  const localActionChoices =
    actionSequence?.choices ||
    (actionSequence ? [actionSequence.sentence + '。'] : []);
  return {
    output,
    originalSentence,
    pictures: state.confirmedPictures,
    reviewedOutputsBySentence: state.reviewedOutputsBySentence,
    requiredFields: HIGH_RISK_FIELDS,
    candidates: state.candidateSentences.map((text, index) => ({
      id: index,
      text,
      presentedFields:
        preservesExpressionMeaning(labels, text) ||
        (state.needsPartnerChoice && reviewedChoices.includes(text)) ||
        (localActionChoices.includes(text) &&
          (!actionSequence.choices || state.needsPartnerChoice)) ||
        preservesExpressionMeaning(
          state.reviewedOutputsBySentence?.[text]?.map(item => item.label),
          text
        ) ||
        (state.selectedIndex === index &&
          state.partnerSelected &&
          // A locally entered proposal is its own text source. The panel
          // requires a separate final confirmation of this exact wording.
          ((state.candidateProvider === 'partner' &&
            state.originalSentence === text) ||
            (state.candidateProvider === EXPRESSION_NEGATION_REVIEW &&
              state.confirmedPictures?.length) ||
            state.candidateProvider === 'clarification-reply' ||
            state.candidateProvider === EXPRESSION_CLARIFICATION_FOLLOWUP))
          ? HIGH_RISK_FIELDS
          : []
    }))
  };
}

const COMPLETE_NEGATED_VERB_RE = /^(?:不要|不想|不需要|不用|没有|不是|不喜欢|我不喜欢|唔要|唔想|冇|找不到|找不到了|不见了|听不清|听不懂|看不清|看不懂|睡不着|说不出|说不出话|说不出来|表达不了|拿不动|走不动|吃不下|喝不下|起不来|站不稳|搵唔到|瞓唔[着著])$/u;
const EXTRA_PREDICATE_OR_STATE_LABEL_RE = /^(?:吃.+|喝.+|去.+|上厕所|我想上厕所|出门|洗澡|穿衣服|换衣服|看电视|听音乐|打电话|视频通话|发消息|量血压|测血压|坐起来|走走|画画|吃饱|我痛|这里疼|我这里疼|我背痛|后腰痛|后背痛|腰痛|腰背痛|我饿了|我不舒服|请叫.+|叫.+|大声喊叫|喊叫|呼喊|呼叫|请叫|叫|找.+|洒了|洒|洒出来|掉了|掉|掉下来|掉落|不好意思|没关系|不客气|不用谢|不用客气|没问题|没有问题|没错|没事|没事儿|不错|不要紧|不碍事|不得不|对不起|对唔住|對唔住|唔好意思|唔该|唔該|唔该晒|唔該晒|唔该你|唔該你|唔使客气|唔使客氣|唔驶客气|唔駛客氣|唔紧要|唔緊要|冇问题|冇問題|冇事|冇嘢|冇相干|是不是|係唔係|系唔系|要不要|要唔要|好不好|可不可以|想不想|想唔想|痛不痛|痛唔痛|渴不渴|渴唔渴|饿不饿|饿唔饿|冷不冷|热不热|好的|好|可以|行|是|对|有|谢谢|谢谢你|谢谢您|你好|再见|早上好|晚上好|请等一下|稍等一下|等一下|等一等|请稍等|请稍等一下|请等一等|帮帮我|请帮帮我|请帮我|请帮忙|帮忙)$/u;
const POTENTIAL_COMPLEMENT_VERB_RE = /^(?:找|听|看|睡|说|拿|走|站|坐|起|吃|喝|穿|脱|记|想|打|开)$/u;
const POTENTIAL_RESULT_COMPLEMENT_RE = /^(?:到|见|清|清楚|懂|明白|着|出|出来|动|下|了|开|起|起来|稳|好|上|进|过)$/u;

function isClarificationSubjectLabel(label) {
  const normalized = String(label || '').trim();
  if (!normalized) return false;
  if (
    /^(?:我|你|您|他|她|它|咱|我们|你们|他们|她们|咱们|家人|家里人)$/u.test(
      normalized
    )
  ) {
    return true;
  }
  return findChineseCommunicationEntry(normalized)?.category === 'people';
}

function isClarificationPredicateOrStateLabel(label) {
  const normalized = String(label || '').trim();
  if (!normalized) return false;
  const entry = findChineseCommunicationEntry(normalized);
  if (entry && ['actions', 'emotions', 'medical'].includes(entry.category)) {
    return true;
  }
  if (
    entry &&
    ['objects', 'food', 'people', 'places'].includes(entry.category)
  ) {
    return false;
  }
  return EXTRA_PREDICATE_OR_STATE_LABEL_RE.test(normalized);
}

function isCleanPotentialComplementNegation(labels, negIndices) {
  if (negIndices.length !== 1) return false;
  const negIdx = negIndices[0];
  if (labels[negIdx] !== '不') return false;
  const hasLeadingSubject =
    negIdx === 2 && isClarificationSubjectLabel(labels[0]);
  if (!hasLeadingSubject && negIdx !== 1) return false;
  const verb = labels[negIdx - 1];
  if (!POTENTIAL_COMPLEMENT_VERB_RE.test(verb)) return false;
  const tail = labels.slice(negIdx + 1);
  if (!tail.length || tail.length > 2) return false;
  if (tail.length === 1) {
    if (POTENTIAL_RESULT_COMPLEMENT_RE.test(tail[0])) return true;
    return verb === '找' && !isClarificationPredicateOrStateLabel(tail[0]);
  }
  return (
    /^(?:到|见|清|懂|下|动|出|开|起|上)$/u.test(tail[0]) &&
    !isClarificationPredicateOrStateLabel(tail[1])
  );
}

export function evaluateClarificationHighlightSignal(
  output,
  candidateSentences = []
) {
  const normalized = normalizeExpressionOutput(output);
  if (normalized.some(item => item.unresolvedMeaning)) {
    return { shouldHighlight: true, reason: 'polarity-conflict', hintText: '原话还有词没配图，请一起核对意思' };
  }
  const labels = normalized.map(item => item.label);
  const sentence = labels.join('');
  const hasStop = Array.from(sentence.matchAll(/[，,、\r\n]+/gu)).some(
    pause => pause.index + pause[0].length < sentence.length &&
      isClausePause(sentence.slice(0, pause.index))
  );
  if (hasStop || (/[不别唔]/u.test(sentence) && isChoiceLink(sentence)) ||
      /不要把.+当成|不能代表|掉了.*还是.*找不到|不是.+对吗/u.test(sentence)) {
    return { shouldHighlight: true, reason: 'polarity-conflict', hintText: '请分别核对前后两部分的意思' };
  }
  if (labels.length < 2) {
    return { shouldHighlight: false, reason: null, hintText: '' };
  }

  const hasNegCard = labels.some(isNegationExpressionLabel);
  const nonNegationSpans = collectNonNegationObjectSpans(labels);
  const candidates = (Array.isArray(candidateSentences)
    ? candidateSentences
    : []
  )
    .map(text => String(text || '').trim())
    .filter(Boolean);

  // 1. Polarity conflict (high priority):
  // (a) selected cards contain negation while any candidate drops negation;
  // (b) conflicting refusal + affirmative desire in the same utterance;
  // (c) bare negation sandwiched around nouns or displaced mid-clause (e.g. E05 [我,米饭,不,吃饭] / C03 [我,不,药]).
  const candidateDroppedNeg =
    hasNegCard &&
    candidates.some(text => !hasNegationPolarityText(text, nonNegationSpans));
  const hasDesireCard = labels.some(label =>
    /^(?:要|想|想要|需要)$/u.test(label)
  );
  const negIndices = labels.reduce((acc, label, idx) => {
    if (isNegationExpressionLabel(label)) acc.push(idx);
    return acc;
  }, []);
  const negIdx = negIndices.length ? negIndices[0] : -1;
  const isCleanSubjectNegatedPredicate =
    negIndices.length === 1 &&
    negIdx === 1 &&
    isClarificationSubjectLabel(labels[0]) &&
    (COMPLETE_NEGATED_VERB_RE.test(labels[1]) ||
      isClarificationPredicateOrStateLabel(labels[2]) ||
      /^(?:要|想|想要|需要|能|可以|会|敢|去|来|在|有|是)$/u.test(labels[2]));
  const doubleNegation =
    negIndices.length >= 2 &&
    negIndices.some(
      (idx, pos) => pos > 0 && labels[idx] !== labels[negIndices[pos - 1]]
    );
  const sandwichedNeg =
    hasNegCard &&
    labels.length >= 3 &&
    negIdx > 0 &&
    negIdx < labels.length - 1 &&
    !isCleanSubjectNegatedPredicate &&
    !isCleanPotentialComplementNegation(labels, negIndices);

  if (
    candidateDroppedNeg ||
    (hasNegCard && hasDesireCard && labels.some(l => l === '不要')) ||
    doubleNegation ||
    sandwichedNeg
  ) {
    return {
      shouldHighlight: true,
      reason: 'polarity-conflict',
      hintText: '图卡含否定，建议先一起澄清核对意思'
    };
  }

  // 2. Verbless double-noun pair (C01/C02/C04/C07 or any 2-card non-predicate/non-state pair).
  const isGenericDoubleNoun =
    labels.length === 2 &&
    !hasNegCard &&
    labels.every(label => !isClarificationPredicateOrStateLabel(label));
  if (isVerblessSubjectObjectPair(labels) || isGenericDoubleNoun) {
    return {
      shouldHighlight: true,
      reason: 'verbless-pair',
      hintText: '只有人物和物品，建议点「一起澄清」确认动作'
    };
  }

  return { shouldHighlight: false, reason: null, hintText: '' };
}
