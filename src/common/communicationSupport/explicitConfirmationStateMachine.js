import { preservesMedicationScope } from './medicationScope';
import { sha256 } from '@noble/hashes/sha256';
import { bytesToHex } from '@noble/hashes/utils';

export const CONFIRMATION_STATUS = Object.freeze({
  unconfirmed: 'unconfirmed',
  explicitlyConfirmed: 'explicitly_confirmed',
  rejected: 'rejected',
  abstain: 'abstain'
});

export const HIGH_RISK_FIELDS = Object.freeze(['negation', 'medication', 'quantity']);

function computeSnapshotHash(snapshot) {
  const serialized = JSON.stringify(snapshot);
  const bytes = new Uint8Array(serialized.length * 2);
  const view = new DataView(bytes.buffer);
  for (let index = 0; index < serialized.length; index++) {
    view.setUint16(index * 2, serialized.charCodeAt(index), true);
  }
  return bytesToHex(sha256(bytes));
}

function snapshotData(snapshot) {
  const candidates = (snapshot.candidates || []).map(candidate => Object.freeze({
    id: candidate.id,
    text: candidate.text,
    presentedFields: Object.freeze([...(candidate.presentedFields || [])])
  }));
  return {
    originalSentence: snapshot.originalSentence || (typeof snapshot.words === 'string' ? snapshot.words : ''),
    candidates: Object.freeze(candidates),
    requiredFields: Object.freeze([...(snapshot.requiredFields || [])]),
    snapshotHash: computeSnapshotHash({ ...snapshot, candidates })
  };
}

export function createExplicitConfirmationState({ turnId, snapshot = {}, clarificationLimit = 2 }) {
  return Object.freeze({
    turnId,
    revision: 0,
    status: CONFIRMATION_STATUS.unconfirmed,
    selectedCandidateId: null,
    focusedCandidateId: null,
    confirmation: null,
    withdrawn: false,
    clarificationLimit,
    clarificationRounds: 0,
    processedEventIds: Object.freeze([]),
    ...snapshotData(snapshot)
  });
}

export function migrateLegacyConfirmationDraft(draft = {}) {
  return { ...draft, selectedIndex: null, status: CONFIRMATION_STATUS.unconfirmed,
    selectedCandidateId: null, focusedCandidateId: null, confirmation: null };
}

function clearConfirmation(status) {
  return { status, selectedCandidateId: null, focusedCandidateId: null,
    confirmation: null, withdrawn: false };
}

export function reduceExplicitConfirmation(state, event) {
  const { type, eventId, turnId, revision, candidateId } = event;
  if (!eventId || turnId !== state.turnId || revision !== state.revision ||
      state.processedEventIds.includes(eventId)) return state;

  const candidate = state.candidates.find(item => item.id === candidateId);
  let change;
  switch (type) {
    case 'FOCUS_CANDIDATE':
      if (!candidate) return state;
      change = { focusedCandidateId: candidateId };
      break;
    case 'EXPLICIT_CONFIRM':
      if (!candidate || state.focusedCandidateId !== candidateId ||
          state.status !== CONFIRMATION_STATUS.unconfirmed ||
          !Number.isFinite(event.confirmedAt)) return state;
      change = {
        status: CONFIRMATION_STATUS.explicitlyConfirmed,
        selectedCandidateId: candidateId,
        withdrawn: false,
        confirmation: Object.freeze({
          turnId, revision, candidateId, snapshotHash: state.snapshotHash,
          confirmedAt: event.confirmedAt, eventId
        })
      };
      break;
    case 'REJECT_ALL':
      change = { ...clearConfirmation(CONFIRMATION_STATUS.rejected), revision: revision + 1 };
      break;
    case 'ABSTAIN_OR_SKIP':
    case 'CLARIFICATION_BUDGET_EXHAUSTED':
      change = { ...clearConfirmation(CONFIRMATION_STATUS.abstain), revision: revision + 1 };
      break;
    case 'WITHDRAW_CONFIRMATION':
      if (!state.confirmation) return state;
      change = { ...clearConfirmation(CONFIRMATION_STATUS.unconfirmed),
        revision: revision + 1, withdrawn: true };
      break;
    case 'UPDATE_INPUT_OR_CANDIDATES': {
      const clarificationRounds = (event.resetClarification ? 0 : state.clarificationRounds) +
        (event.clarification ? 1 : 0);
      const exhausted = clarificationRounds >= state.clarificationLimit;
      change = {
        ...clearConfirmation(exhausted ? CONFIRMATION_STATUS.abstain : CONFIRMATION_STATUS.unconfirmed),
        ...snapshotData(event.snapshot.originalSentence === undefined &&
          typeof event.snapshot.words !== 'string'
          ? { ...event.snapshot, originalSentence: state.originalSentence }
          : event.snapshot),
        revision: revision + 1,
        clarificationRounds
      };
      break;
    }
    default:
      return state;
  }

  return Object.freeze({ ...state, ...change,
    processedEventIds: Object.freeze([...state.processedEventIds, eventId])
  });
}

export function assertCanExecuteConfirmedOutput(state, request = {}) {
  const deny = reason => ({ allowed: false, reason });
  if (request.turnId !== state.turnId || request.revision !== state.revision ||
      request.snapshotHash !== state.snapshotHash) return deny('stale_confirmation');
  if (state.status === CONFIRMATION_STATUS.rejected) return deny('rejected');
  if (state.status === CONFIRMATION_STATUS.abstain) return deny('abstain');
  if (!state.confirmation) return deny(state.withdrawn ? 'withdrawn' : 'unconfirmed');
  if (request.eventId !== state.confirmation.eventId ||
      request.candidateId !== state.selectedCandidateId) return deny('confirmation_mismatch');
  if (request.trigger !== 'explicit') return deny('automatic_output_blocked');
  const candidate = state.candidates.find(item => item.id === request.candidateId);
  if (!candidate || !preservesMedicationScope(state.originalSentence, candidate.text) ||
      state.requiredFields.some(field => !candidate.presentedFields.includes(field))) {
    return deny('high_risk_fields_incomplete');
  }
  return { allowed: true };
}


// A labeled, user-initiated replay of an already visible source uses its own
// short-lived confirmation. It cannot authorize a different turn or output.
export function confirmDirectOutput(snapshot) {
  const candidateId = snapshot.candidates[0]?.id;
  const initial = createExplicitConfirmationState({ turnId: Symbol('direct-output'), snapshot: { ...snapshot, requiredFields: HIGH_RISK_FIELDS } });
  const base = { turnId: initial.turnId, revision: initial.revision, candidateId };
  const focused = reduceExplicitConfirmation(initial, { ...base, type: 'FOCUS_CANDIDATE', eventId: 1 });
  return reduceExplicitConfirmation(focused, {
    ...base, type: 'EXPLICIT_CONFIRM', eventId: 2, confirmedAt: Date.now()
  });
}
