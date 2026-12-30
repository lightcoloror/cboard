import {
  assertCanExecuteConfirmedOutput as gate,
  createExplicitConfirmationState as initialize,
  HIGH_RISK_FIELDS,
  confirmDirectOutput,
  migrateLegacyConfirmationDraft,
  reduceExplicitConfirmation as reduce
} from './explicitConfirmationStateMachine';

const candidateId = 'candidate-one';
const snapshot = {
  words: '不要吃两片药',
  images: ['original-card'],
  candidates: [{ id: candidateId, text: '不要吃两片药', presentedFields: HIGH_RISK_FIELDS }],
  requiredFields: HIGH_RISK_FIELDS
};
const initial = (overrides = {}) => initialize({ turnId: 'turn-a', snapshot, ...overrides });
function send(state, type, options = {}) {
  return reduce(state, {
    type, turnId: state.turnId, revision: state.revision, eventId: type, ...options
  });
}
const focus = state => send(state, 'FOCUS_CANDIDATE', { candidateId });
const confirm = state => send(state, 'EXPLICIT_CONFIRM', { candidateId, confirmedAt: 12 });
const request = state => ({ ...state.confirmation, trigger: 'explicit' });

test('candidate-only refresh retains the medication source after refocusing', () => {
  const candidates = [{ ...snapshot.candidates[0], text: '吃降压药了' }];
  const state = focus(initial({ snapshot: { originalSentence: '把降压药停了', candidates } }));
  const refreshed = send(state, 'UPDATE_INPUT_OR_CANDIDATES', { snapshot: { candidates } });
  expect(refreshed.originalSentence).toBe('把降压药停了');
  const result = confirm(send(refreshed, 'FOCUS_CANDIDATE', { candidateId, eventId: 'again' }));
  expect(gate(result, request(result)).allowed).toBe(false);
});

test.each([
  ...['给', '全', '全部', '今天', '彻底', '医生让'].map(word => ['把降压药' + word + '停了', '吃降压药了']),
  ...['今天不要', '我不要', '不想', '没有', '不可以', '唔要', '禁止', '唔', '冇']
    .map(word => ['药' + word + '吃', '吃药，' + word + '喝水']),
  ['药不要吃', '吃药不要吃饭'],
  ['药水不要喝', '喝药水，不要吃饭'],
  ['吃2片药', '吃1片药'], ['吃0.5片药', '吃1.5片药'], ['1天2次吃药', '1天1次吃药'],
  ['每天吃3粒药', '每天吃1粒药'], ['打10单位胰岛素', '打20单位胰岛素'],
  ['30分钟后吃药', '5分钟后吃药'], ['30分钟后吃药', '吃药'], ['2小时后吃药', '1小时后吃药'],
  ['明晚吃药', '今早吃药'], ['后天吃药', '一会儿吃药'],
  ...['明晚', '明夜', '今早', '昨晚', '后天', '一会儿', '等一下', '马上', '立刻', '刚才', '一刻钟']
    .map(word => [word + '吃药', '吃药']),
  ['不要吃药', '不要回家吃药'],
  ['不要吃药', '不喝水吃药'],
  ['不要吃降压药，吃止痛药', '不要吃止痛药，吃降压药'],
  ['不要停药', '停药'],
  ['八点吃药', '九点吃药'],
  ['吃5毫克药', '吃药喝一杯水']
])('field labels cannot authorize a change of scope from %s to %s', (words, text) => {
  const state = confirm(focus(initial({ snapshot: {
    ...snapshot, words, candidates: [{ ...snapshot.candidates[0], text }]
  } })));
  expect(gate(state, request(state)).allowed).toBe(false);
});

test('legacy restore and first focus do not select a candidate or grant output', () => {
  expect(migrateLegacyConfirmationDraft({ selectedIndex: 0, candidateSentences: ['原词'] }))
    .toMatchObject({ status: 'unconfirmed', selectedCandidateId: null, selectedIndex: null, confirmation: null });
  const state = initial();
  expect(confirm(state)).toBe(state);
  const focused = focus(state);
  expect(focused).toMatchObject({ focusedCandidateId: candidateId, selectedCandidateId: null });
  expect(gate(focused, { turnId: focused.turnId, revision: focused.revision, snapshotHash: focused.snapshotHash }))
    .toEqual({ allowed: false, reason: 'unconfirmed' });
});

test('explicit choice creates an immutable, version-bound receipt; automatic output is denied', () => {
  const state = confirm(focus(initial()));
  expect(state.status).toBe('explicitly_confirmed');
  expect(Object.isFrozen(state.confirmation)).toBe(true);
  expect(state.confirmation).toEqual({
    turnId: 'turn-a', revision: 0, candidateId, snapshotHash: state.snapshotHash,
    confirmedAt: 12, eventId: 'EXPLICIT_CONFIRM'
  });
  expect(gate(state, request(state))).toEqual({ allowed: true });
  expect(gate(state, { ...request(state), trigger: 'timer' }).reason).toBe('automatic_output_blocked');
  expect(gate(state, { ...request(state), candidateId: 'other' }).reason).toBe('confirmation_mismatch');
});

test.each(HIGH_RISK_FIELDS)('missing %s blocks even confirmed output', missing => {
  const state = confirm(focus(initial({ snapshot: { ...snapshot, candidates: [{
    ...snapshot.candidates[0], presentedFields: HIGH_RISK_FIELDS.filter(field => field !== missing)
  }] } })));
  expect(gate(state, request(state)).reason).toBe('high_risk_fields_incomplete');
});

test.each([
  ['REJECT_ALL', 'rejected'],
  ['ABSTAIN_OR_SKIP', 'abstain'],
  ['WITHDRAW_CONFIRMATION', 'unconfirmed'],
  ['CLARIFICATION_BUDGET_EXHAUSTED', 'abstain']
])('%s clears the old confirmation', (event, status) => {
  const state = confirm(focus(initial()));
  const next = send(state, event);
  expect(next).toMatchObject({ status, selectedCandidateId: null, confirmation: null, revision: 1 });
  expect(gate(next, request(state)).reason).toBe('stale_confirmation');
  const currentRequest = { turnId: next.turnId, revision: next.revision, snapshotHash: next.snapshotHash };
  expect(gate(next, currentRequest).reason).toBe(
    event === 'WITHDRAW_CONFIRMATION' ? 'withdrawn' : status
  );
});

test.each([
  { words: '不要吃三片药' }, { images: ['new-card'] },
  { negation: 'scope changed' }, { medication: 'new medication' }, { quantity: 3 }
])('snapshot change invalidates delayed confirmation and output (%j)', change => {
  const state = confirm(focus(initial()));
  const next = send(state, 'UPDATE_INPUT_OR_CANDIDATES', { snapshot: { ...snapshot, ...change } });
  expect(next.revision).toBe(1);
  expect(next.snapshotHash).not.toBe(state.snapshotHash);
  expect(gate(next, request(state)).reason).toBe('stale_confirmation');
  expect(send(next, 'EXPLICIT_CONFIRM', { eventId: 'late', revision: 0, candidateId })).toBe(next);
  expect(send(next, 'FOCUS_CANDIDATE', { turnId: 'old-turn', candidateId })).toBe(next);
});

test('two clarification rounds abstain, and duplicate ids have no effect', () => {
  const a = send(initial(), 'UPDATE_INPUT_OR_CANDIDATES', { eventId: 'round-1', snapshot, clarification: true });
  expect(a.clarificationRounds).toBe(1);
  expect(send(a, 'UPDATE_INPUT_OR_CANDIDATES', { eventId: 'round-1', snapshot, clarification: true })).toBe(a);
  const b = send(a, 'UPDATE_INPUT_OR_CANDIDATES', { eventId: 'round-2', snapshot, clarification: true });
  expect(b.status).toBe('abstain');
  expect(confirm(focus(b)).status).toBe('abstain');
});

test('direct confirmation always requires all high-risk fields', () => {
  const state = confirmDirectOutput({
    requiredFields: [],
    candidates: [{ id: 'direct', text: '不要服两片药', presentedFields: ['negation', 'medication'] }]
  });
  expect(gate(state, { ...state.confirmation, trigger: 'explicit' }))
    .toEqual({ allowed: false, reason: 'high_risk_fields_incomplete' });
});
