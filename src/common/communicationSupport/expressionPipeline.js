import {
  buildExpressionClarificationChoices,
  buildLocalActionSequence,
  buildPartnerExpressionChoices,
  enforceNegationPolarityGuard,
  generateCommunicationCandidateSentences,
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
