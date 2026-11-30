import {
  buildPartnerExpressionChoices,
  generateCommunicationCandidateSentences
} from './phraseSuggestions';
import { normalizeExpressionCandidates } from './candidateFeedback';
import { findChineseCommunicationEntry } from './chineseLexicon';
import { getOrderedExpressionPictureChoices } from './expressionPictureChoices';

export const EXPRESSION_PIPELINE_CONTRACT_VERSION = 1;
export const DEFAULT_EXPRESSION_CANDIDATE_COUNT = 3;

function normalizeExpressionOutput(output) {
  return (Array.isArray(output) ? output : [])
    .filter(item => item && String(item.label || '').trim())
    .map(item => ({
      ...item,
      label: String(item.label).trim()
    }));
}

function normalizeSelectedIndex(candidateSentences, selectedIndex) {
  if (
    Number.isInteger(selectedIndex) &&
    selectedIndex >= 0 &&
    selectedIndex < candidateSentences.length
  ) {
    return selectedIndex;
  }

  return 0;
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

export function buildExpressionOutputSignature(output) {
  return JSON.stringify(
    normalizeExpressionOutput(output).map(item => [
      String(item.id || item.keyPath || ''),
      item.label
    ])
  );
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
    selectedIndex: 0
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
  const {
    localSentence,
    candidates,
    needsPartnerChoice
  } = buildPartnerExpressionChoices(
    state.outputSnapshot,
    findChineseCommunicationEntry
  );
  return {
    ...state,
    candidateSentences:
      localOnly && localSentence ? [localSentence] : candidates,
    ...(needsPartnerChoice
      ? { needsPartnerChoice, partnerSelected: false }
      : {})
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
    if (sentence) return { ...state, candidateSentences: [sentence] };
    return buildPartnerExpressionLoopState(entry && entry.output, {
      localOnly: true
    });
  }

  if (!sentence) {
    return state;
  }

  return {
    ...state,
    candidateSentences: [
      sentence,
      ...state.candidateSentences.filter(candidate => candidate !== sentence)
    ].slice(0, normalizedCandidateCount)
  };
}

export function selectExpressionCandidate(state, selectedIndex) {
  assertContractVersion(state && state.contractVersion);
  const candidateSentences = state.candidateSentences || [];

  return {
    ...state,
    contractVersion: EXPRESSION_PIPELINE_CONTRACT_VERSION,
    selectedIndex: normalizeSelectedIndex(candidateSentences, selectedIndex),
    ...(state.needsPartnerChoice ? { partnerSelected: true } : {})
  };
}

export function getSelectedExpressionSentence(state) {
  assertContractVersion(state && state.contractVersion);
  const candidateSentences = state.candidateSentences || [];

  if (!candidateSentences.length) {
    return '';
  }

  return candidateSentences[
    normalizeSelectedIndex(candidateSentences, state.selectedIndex)
  ];
}

export function buildExpressionSavedPhraseEntry(state) {
  const sentence = getSelectedExpressionSentence(state);
  if (!sentence) {
    return null;
  }
  const picture =
    state.needsPartnerChoice && state.partnerSelected
      ? getOrderedExpressionPictureChoices(state).find(
          choice => choice.sentence === sentence
        )
      : null;

  return {
    contractVersion: EXPRESSION_PIPELINE_CONTRACT_VERSION,
    sentence,
    output: normalizeExpressionOutput(picture?.output || state.outputSnapshot)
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
