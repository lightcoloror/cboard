import React, { useState } from 'react';
import { mount } from 'enzyme';
import { act } from 'react-dom/test-utils';
import ExpressionLoopPanel from './ExpressionLoopPanel.component';
import PatientActionButton from './PatientActionButton.component';
import { PATIENT_ACTION_IDS } from '../../../common/communicationSupport/patientActionLanguage';
import { createCommunicationRepository } from '../../../common/communicationSupport/repository';
import { createScopedCommunicationStorage } from '../../../common/communicationSupport/scopedCommunicationStorage';
import {
  createExpressionDraftService, EXPRESSION_DRAFT_STORAGE_KEY,
  getExpressionDraftRequestContext
} from '../../../common/communicationSupport/expressionDraft';
import { buildExpressionLoopStateFromSavedPhrase } from '../../../common/communicationSupport/expressionPipeline';

const person = id => ({
  id: 'repeated-card-id', label: '合成林安', personId: id,
  boardId: 'synthetic-private',
  image: `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg"><circle r="5"/></svg>')}`,
  attribution: { provider: 'device-private', useScope: 'device-private' }
});
const orderedPeople = [person('person-a'), person('person-b'), person('person-a')];
const defaultSentence = orderedPeople.map(item => item.label).join('');
const clarificationOutput = [{ id: 'me', label: '我' }, { id: 'water', label: '水' }];
function fixture({ sentence = defaultSentence, output = orderedPeople, rejected = false, scoped = false } = {}) {
  const data = new Map();
  let fail = false;
  let profileId = 'profile-a';
  const storage = {
    getItem: key => data.get(key) || null,
    setItem: (key, value) => {
      if (fail && key.endsWith(EXPRESSION_DRAFT_STORAGE_KEY)) {
        if (fail === 'silent') return true;
        throw new DOMException('synthetic disk full', 'QuotaExceededError');
      }
      data.set(key, value);
      return true;
    }
  };
  const port = scoped ? createScopedCommunicationStorage(storage, () => ({
    accountId: 'synthetic-account', familyId: 'synthetic-family', profileId
  })) : storage;
  const repository = createCommunicationRepository({ storage: port });
  const getScopeKey = () => port.getScopeKey?.() || 'synthetic-scope';
  const service = () => createExpressionDraftService({ repository, getScopeKey });
  const pipeline = buildExpressionLoopStateFromSavedPhrase({ sentence, output });
  pipeline.candidateSentences = [sentence, '请看这些图卡'];
  pipeline.selectedIndex = 0;
  service().save({ pipeline, rejected, candidateFeedbackEntries: [] });
  return { repository, service, data, pipeline, getScopeKey,
    setProfile: value => { profileId = value; },
    setFailure: value => { fail = value; } };
}

function action(wrapper, name) {
  return wrapper.find(PatientActionButton).filterWhere(node => node.prop('action') === name).first();
}
function confirmWithSource(wrapper, basis = 'self') {
  act(() => { action(wrapper, PATIENT_ACTION_IDS.confirm).prop('onClick')(); });
  wrapper.update();
  const sourceBtn = wrapper.find(`button[data-confirm-source="${basis}"]`).first();
  if (sourceBtn.exists()) {
    act(() => { sourceBtn.simulate('click'); });
    wrapper.update();
  }
}
function resume(wrapper) {
  act(() => { wrapper.find('button#expression-draft-continue-button').simulate('click'); });
  wrapper.update();
}
function controlled(props) {
  function Host(runtimeProps) {
    const [output, setOutput] = useState(props.initialOutput || []);
    return <ExpressionLoopPanel
      boards={[]} savedPhrases={[]} pictogramOrdering={{}} onPictogramUsed={() => {}}
      onSavePhrase={jest.fn()} onAppendHistory={jest.fn()} conversationSessionId="synthetic-session"
      onSpeak={props.onSpeak || jest.fn()} onCancelSpeech={props.onCancelSpeech || jest.fn()}
      candidateAutoplayDelaySeconds={5} allowLegacyOutput={false}
      {...props} {...runtimeProps} output={output} onApplyOutput={setOutput}
    />;
  }
  let wrapper;
  act(() => { wrapper = mount(<Host />); });
  wrapper.update();
  return wrapper;
}

afterEach(() => jest.useRealTimers());

test('management reuse persists the full saved sentence instead of rebuilding it from labels', () => {
  const f = fixture();
  f.data.clear();
  const onUseSavedPhrase = jest.fn(), onGenerateAiSentences = jest.fn();
  const wrapper = controlled({
    expressionDraftService: f.service(), onUseSavedPhrase, onGenerateAiSentences,
    candidateAutoplayDelaySeconds: 0
  });
  const sentence = '合成林安告诉合成林安，我今晚七点半不回家吃饭。';
  const output = [person('person-a'), person('person-b'),
    { id: 'synthetic-time', label: '七点半' }, { id: 'synthetic-home', label: '回家' }];
  act(() => {
    wrapper.setProps({
      savedPhraseRequest: {
        requestId: 'management-reuse', mode: 'reuse',
        item: { id: 'saved-synthetic', sentence, output }
      }
    });
  });
  wrapper.update();
  expect(wrapper.find('button.CommunicationSupportPanel__candidate').first().text()).toBe(sentence);
  const draft = f.service().load();
  expect(draft.snapshot.pipeline.candidateSentences[0]).toBe(sentence);
  expect(draft.snapshot.pipeline.selectedIndex).toBeNull();
  expect(draft.snapshot.pipeline.outputSnapshot.map(item => item.personId || null))
    .toEqual(['person-a', 'person-b', null, null]);
  expect(onUseSavedPhrase).toHaveBeenCalledTimes(1);
  expect(onGenerateAiSentences).not.toHaveBeenCalled();
  wrapper.unmount();
  const reopened = controlled({ expressionDraftService: f.service(), candidateAutoplayDelaySeconds: 0 });
  resume(reopened);
  expect(reopened.find('button.CommunicationSupportPanel__candidate').first().text()).toBe(sentence);
  reopened.unmount();
});

test('cold restore asks first, retains repeated identities and selected text, and never autoplays', () => {
  jest.useFakeTimers();
  const f = fixture(), onSpeak = jest.fn(), onGenerateAiSentences = jest.fn();
  const wrapper = controlled({ expressionDraftService: f.service(), onSpeak, onGenerateAiSentences });
  expect(wrapper.text()).toContain('继续上次表达');
  expect(wrapper.find('ExpressionLoopPanel').prop('output')).toEqual([]);
  const before = f.data.get(EXPRESSION_DRAFT_STORAGE_KEY);
  act(() => { wrapper.find('button#expression-draft-defer-button').simulate('click'); });
  wrapper.update();
  expect(f.data.get(EXPRESSION_DRAFT_STORAGE_KEY)).toBe(before);
  act(() => { wrapper.find('button').filterWhere(node => node.text() === '查看待恢复表达').simulate('click'); });
  wrapper.update();
  resume(wrapper);
  expect(wrapper.find('ExpressionLoopPanel').prop('output').map(item => item.personId))
    .toEqual(['person-a', 'person-b', 'person-a']);
  expect(wrapper.find('button.CommunicationSupportPanel__candidate').first().text()).toBe(defaultSentence);
  expect(wrapper.find('button.CommunicationSupportPanel__candidate')).toHaveLength(1);
  act(() => jest.advanceTimersByTime(60000));
  expect(onSpeak).not.toHaveBeenCalled();
  expect(onGenerateAiSentences).not.toHaveBeenCalled();
  expect(f.repository.loadCommunicationHistory()).toEqual([]);
  wrapper.unmount();
});

test('explicit start-new requires confirmation and leaves old favorites/history unchanged', () => {
  const f = fixture(), previousHistory = f.repository.loadCommunicationHistory();
  const wrapper = controlled({ expressionDraftService: f.service() });
  act(() => { wrapper.find('button#expression-draft-new-button').simulate('click'); });
  wrapper.update();
  expect(f.service().load().status).toBe('draft');
  expect(wrapper.text()).toContain('丢弃不代表取消已提交的 AI 执行或退款');
  act(() => { wrapper.find('button#expression-draft-confirm-new-button').simulate('click'); });
  wrapper.update();
  expect(f.service().load().status).toBe('cleared');
  expect(f.repository.loadCommunicationHistory()).toEqual(previousHistory);
  expect(f.repository.loadCommunicationSavedPhrases()).toEqual([]);
  expect(wrapper.find('ExpressionLoopPanel').prop('output')).toEqual([]);
  wrapper.unmount();
});

test('confirmed marker prevents legacy Redux output from resurfacing after restart', () => {
  const f = fixture();
  const first = controlled({ expressionDraftService: f.service() });
  resume(first);
  first
    .find('button.CommunicationSupportPanel__candidate')
    .first()
    .simulate('click');
  confirmWithSource(first);
  act(() => {
    action(first, PATIENT_ACTION_IDS.confirm).prop('onClick')();
  });
  first.update();
  expect(f.repository.loadCommunicationHistory()).toHaveLength(1);
  expect(first.find('[role="alert"]').map(n => n.text())).toEqual([]);
  expect(f.service().load().status).toBe('confirmed');
  first.unmount();
  const reopened = controlled({ expressionDraftService: f.service(), initialOutput: orderedPeople });
  expect(reopened.find('ExpressionLoopPanel').prop('output')).toEqual([]);
  expect(reopened.text()).not.toContain('继续上次表达');
  expect(f.service().load().status).toBe('confirmed');
  reopened.unmount();
});

test('failed draft writes preserve current UI and prior valid saved contents; retry persists', () => {
  const f = fixture();
  const wrapper = controlled({ expressionDraftService: f.service() });
  resume(wrapper);
  const original = f.service().load();
  f.setFailure(true);
  act(() => action(wrapper, PATIENT_ACTION_IDS.moveRight).prop('onClick')());
  wrapper.update();
  expect(wrapper.find('ExpressionLoopPanel').prop('output').map(item => item.personId))
    .toEqual(['person-b', 'person-a', 'person-a']);
  expect(wrapper.text()).toContain('本次修改尚未保存');
  expect(f.service().load()).toEqual(original);
  f.setFailure(false);
  act(() => { wrapper.find('button').filterWhere(node => node.text() === '重试保存表达').simulate('click'); });
  expect(f.service().load().snapshot.pipeline.outputSnapshot.map(item => item.personId))
    .toEqual(['person-b', 'person-a', 'person-a']);
  wrapper.unmount();
});

test('clear after resume persists an empty marker rather than resurrecting the old sequence', () => {
  const f = fixture();
  const wrapper = controlled({ expressionDraftService: f.service() });
  resume(wrapper);
  act(() => wrapper.find('ExpressionLoopPanel').prop('onApplyOutput')([]));
  expect(f.service().load().status).toBe('cleared');
  wrapper.unmount();
  const reopened = controlled({ expressionDraftService: f.service(), initialOutput: orderedPeople });
  expect(reopened.find('ExpressionLoopPanel').prop('output')).toEqual([]);
  expect(reopened.text()).not.toContain('继续上次表达');
  reopened.unmount();
});

test('pure text resumes and confirms the exact original sentence without inventing cards', () => {
  const f = fixture({ sentence: '我今晚不回家吃饭', output: [] });
  const wrapper = controlled({ expressionDraftService: f.service() });
  resume(wrapper);
  expect(wrapper.find('ExpressionLoopPanel').prop('output')).toEqual([]);
  expect(action(wrapper, PATIENT_ACTION_IDS.replay).prop('disabled')).toBe(
    true
  );
  wrapper
    .find('button.CommunicationSupportPanel__candidate')
    .first()
    .simulate('click');
  confirmWithSource(wrapper);
  expect(f.repository.loadCommunicationHistory()[0]).toEqual(expect.objectContaining({
    sentence: '我今晚不回家吃饭'
  }));
  wrapper.unmount();
});

test('refused draft resumes stopped and undo does not generate or restart the countdown', () => {
  jest.useFakeTimers();
  const f = fixture({ rejected: true }), onSpeak = jest.fn(), onGenerateAiSentences = jest.fn();
  const wrapper = controlled({ expressionDraftService: f.service(), onSpeak, onGenerateAiSentences });
  resume(wrapper);
  expect(wrapper.text()).toContain('已停止这组候选');
  act(() => action(wrapper, PATIENT_ACTION_IDS.undo).prop('onClick')());
  act(() => jest.advanceTimersByTime(60000));
  expect(onSpeak).not.toHaveBeenCalled();
  expect(onGenerateAiSentences).not.toHaveBeenCalled();
  expect(f.service().load().snapshot.rejected).toBe(false);
  wrapper.unmount();
});

test('AI cannot dispatch when the input snapshot cannot be durably saved', async () => {
  const f = fixture(), onGenerateAiSentences = jest.fn();
  const wrapper = controlled({ expressionDraftService: f.service(), aiAvailable: true, onGenerateAiSentences });
  resume(wrapper);
  f.setFailure(true);
  act(() => wrapper.find('ExpressionLoopPanel').prop('onApplyOutput')([...orderedPeople, { id: 'water', label: '水' }]));
  await act(async () => { await action(wrapper, PATIENT_ACTION_IDS.improve).prop('onClick')(); });
  expect(onGenerateAiSentences).not.toHaveBeenCalled();
  expect(wrapper.text()).toContain('本次修改尚未保存');
  wrapper.unmount();
});

test('unknown AI result remains explicitly recoverable after remount, without implicit requests', async () => {
  const f = fixture({ sentence: '我水。', output: clarificationOutput });
  const onGenerateAiSentences = jest.fn(request => {
    getExpressionDraftRequestContext(request).beforeDispatch({
      requestId: 'synthetic-request', fingerprint: 'synthetic-fingerprint',
      scope: { origin: 'synthetic-api', accountId: 'a', familyId: 'f', profileId: 'p', fundingId: 'fund' },
      body: JSON.parse(JSON.stringify(request))
    });
    return Promise.reject(Object.assign(new Error('synthetic response lost'), { code: 'AI_REQUEST_RESULT_UNKNOWN' }));
  });
  const first = controlled({ expressionDraftService: f.service(), conversationContext: { turns: [{ direction: 'receive', text: '你想喝什么？' }] }, aiAvailable: true, onGenerateAiSentences });
  resume(first);
  await act(async () => { await action(first, PATIENT_ACTION_IDS.improve).prop('onClick')(); });
  first.update();
  expect(first.text()).toContain('核对上次结果');
  expect(f.service().load().snapshot.pendingAi.requestId).toBe('synthetic-request');
  first.unmount();
  const second = controlled({ expressionDraftService: f.service(), aiAvailable: true, onGenerateAiSentences });
  resume(second);
  expect(onGenerateAiSentences).toHaveBeenCalledTimes(1);
  expect(second.text()).toContain('核对上次结果');
  await act(async () => { await action(second, PATIENT_ACTION_IDS.improve).prop('onClick')(); });
  expect(onGenerateAiSentences).toHaveBeenCalledTimes(2);
  expect(f.service().load().snapshot.pendingAi.requestId).toBe('synthetic-request');
  second.unmount();
});

test('unavailable image preserves the person identity and reports missing instead of searching', () => {
  const f = fixture(), onGenerateAiSentences = jest.fn();
  const wrapper = controlled({ expressionDraftService: f.service(), onGenerateAiSentences });
  resume(wrapper);
  const image = wrapper.find('img.CommunicationSupportPanel__sequenceImage').first();
  const element = image.getDOMNode();
  act(() => { image.simulate('error', { currentTarget: element }); });
  expect(element.nextElementSibling.hidden).toBe(false);
  expect(element.nextElementSibling.textContent).toBe('图片不可用，保留文字');
  expect(f.service().load().snapshot.pipeline.outputSnapshot).toEqual(orderedPeople);
  expect(onGenerateAiSentences).not.toHaveBeenCalled();
  wrapper.unmount();
});

test('leaving the panel and expiring the conversation retain candidates without scheduling speech', () => {
  jest.useFakeTimers();
  const f = fixture(), onSpeak = jest.fn(), onGenerateAiSentences = jest.fn();
  const wrapper = controlled({ expressionDraftService: f.service(), onSpeak, onGenerateAiSentences });
  resume(wrapper);
  act(() => { wrapper.setProps({ active: false }); });
  act(() => { wrapper.setProps({ active: true, conversationSessionId: 'after-31-minute-idle' }); });
  act(() => jest.advanceTimersByTime(31 * 60 * 1000));
  expect(wrapper.find('button.CommunicationSupportPanel__candidate').first().text()).toBe(defaultSentence);
  expect(f.service().load().snapshot.pipeline.outputSnapshot).toEqual(orderedPeople);
  expect(onSpeak).not.toHaveBeenCalled();
  expect(onGenerateAiSentences).not.toHaveBeenCalled();
  wrapper.unmount();
});

test('confirmed history survives failed draft cleanup and retry never creates another history record', () => {
  const f = fixture();
  const wrapper = controlled({ expressionDraftService: f.service() });
  resume(wrapper);
  f.setFailure(true);
  wrapper
    .find('button.CommunicationSupportPanel__candidate')
    .first()
    .simulate('click');
  confirmWithSource(wrapper);
  expect(wrapper.text()).toContain('表达未能保存');
  const history = f.repository.loadCommunicationHistory();
  expect(history).toHaveLength(1);
  expect(f.service().load().status).toBe('confirmed');
  f.setFailure(false);
  wrapper
    .find('button.CommunicationSupportPanel__candidate')
    .first()
    .simulate('click');
  confirmWithSource(wrapper);
  act(() => {
    action(wrapper, PATIENT_ACTION_IDS.confirm).prop('onClick')();
  });
  expect(f.service().load().status).toBe('confirmed');
  expect(f.repository.loadCommunicationHistory()).toEqual(history);
  wrapper.unmount();
});

test('silent storage failure is reported by readback and blocks implicit success', () => {
  const f = fixture();
  const wrapper = controlled({ expressionDraftService: f.service() });
  resume(wrapper);
  const before = f.service().load();
  f.setFailure('silent');
  act(() => action(wrapper, PATIENT_ACTION_IDS.remove).prop('onClick')());
  wrapper.update();
  expect(wrapper.text()).toContain('本次修改尚未保存');
  expect(f.service().load()).toEqual(before);
  expect(wrapper.find('ExpressionLoopPanel').prop('output')).toHaveLength(2);
  wrapper.unmount();
});

test('late response after panel exit stays in the journal and cannot replace restored candidates', async () => {
  const f = fixture({ sentence: '我水。', output: clarificationOutput });
  let complete;
  const onGenerateAiSentences = jest.fn(request => new Promise(resolve => {
    const ticket = {
      requestId: 'synthetic-late-request', fingerprint: 'synthetic-late-fingerprint',
      scope: { origin: 'synthetic-api', accountId: 'a', familyId: 'f', profileId: 'p', fundingId: 'fund' },
      body: JSON.parse(JSON.stringify(request))
    };
    const context = getExpressionDraftRequestContext(request);
    context.beforeDispatch(ticket);
    complete = () => {
      context.afterResponse(ticket, true);
      resolve({ candidates: ['请把水递给我。'] });
    };
  }));
  const wrapper = controlled({ expressionDraftService: f.service(), conversationContext: { turns: [{ direction: 'receive', text: '你想喝什么？' }] }, aiAvailable: true, onGenerateAiSentences });
  resume(wrapper);
  let task;
  await act(async () => { task = action(wrapper, PATIENT_ACTION_IDS.improve).prop('onClick')(); });
  act(() => { wrapper.setProps({ active: false }); });
  await act(async () => { complete(); await task; });
  act(() => { wrapper.setProps({ active: true }); });
  wrapper.update();
  expect(wrapper.find('button.CommunicationSupportPanel__candidate').length).toBe(0);
  expect(wrapper.text()).toContain('我水。原图词 · 待澄清');
  expect(wrapper.text()).toContain('核对上次结果');
  expect(onGenerateAiSentences).toHaveBeenCalledTimes(1);
  expect(f.service().load().snapshot.pendingAi.requestId).toBe('synthetic-late-request');
  wrapper.unmount();
});

function reuseSaved(wrapper, item, requestId, via = 'management') {
  if (via === 'quick') {
    wrapper.find('ForwardRef(Button)').filterWhere(node => node.text() === '重用')
      .first().simulate('click');
  } else {
    wrapper.setProps({ savedPhraseRequest: { requestId, mode: 'reuse', item } });
  }
}

test.each([
  ['management', orderedPeople], ['quick', orderedPeople],
  ['management', []], ['quick', []]
])(
  'confirmed %s reuse creates one fresh draft and preserves exact history/identity (output %j)',
  async (via, output) => {
    const f = fixture();
    f.data.clear();
    const item = { id: 'synthetic-saved', sentence: defaultSentence, output };
    const service = f.service();
    const onUseSavedPhrase = jest.fn(), onGenerateAiSentences = jest.fn(), onSpeak = jest.fn();
    const wrapper = controlled({
    expressionDraftService: service, savedPhrases: [item],
    onUseSavedPhrase, onGenerateAiSentences, onSpeak, candidateAutoplayDelaySeconds: 0
  });
    await act(async () => { reuseSaved(wrapper, item, 'first', via); });
    wrapper.update();
    // Local synthetic journal fixture only: a new expression must not inherit
    // the ended expression's recovery identity, even when all cards match.
    service.prepareAi({ requestId: 'synthetic-old-request', fingerprint: 'synthetic-fingerprint',
    scope: { accountId: 'synthetic-account', profileId: 'synthetic-profile', fundingId: 'synthetic-fund' } });
    wrapper.find('button.CommunicationSupportPanel__candidate').first()
      .simulate('click');
    confirmWithSource(wrapper);
    const original = f.service().load(), history = f.repository.loadCommunicationHistory();
    expect(original.status).toBe('confirmed');
    expect(original.snapshot.pendingAi.requestId).toBe('synthetic-old-request');
    expect(history).toHaveLength(1);
    await act(async () => {
    reuseSaved(wrapper, item, 'second', via);
    reuseSaved(wrapper, item, 'second', via);
  });
    wrapper.update();
    const next = f.service().load();
    expect(next.status).toBe('draft');
    expect(next.id).not.toBe(original.id);
    expect(next.snapshot.pipeline.candidateSentences).toEqual(original.snapshot.pipeline.candidateSentences);
    expect(next.snapshot.pipeline.candidateSentences[0]).toBe(defaultSentence);
    expect(next.snapshot.pipeline.outputSnapshot).toEqual(output);
    expect(next.snapshot.rejected).toBe(false);
    expect(next.snapshot.pendingAi).toBeUndefined();
    expect(action(wrapper, PATIENT_ACTION_IDS.confirm).prop('disabled')).toBe(
      true
    );
    expect(f.repository.loadCommunicationHistory()).toEqual(history);
    expect(onUseSavedPhrase).toHaveBeenCalledTimes(2);
    await act(async () => { reuseSaved(wrapper, item, 'duplicate-after-render', via); });
    expect(f.service().load()).toEqual(next);
    expect(onUseSavedPhrase).toHaveBeenCalledTimes(2);
    wrapper.find('button.CommunicationSupportPanel__candidate').first()
      .simulate('click');
    confirmWithSource(wrapper);
    act(() => {
      action(wrapper, PATIENT_ACTION_IDS.confirm).prop('onClick')();
    });
    const finalHistory = f.repository.loadCommunicationHistory();
    expect(finalHistory).toHaveLength(2);
    expect(finalHistory.find(entry => entry.id === history[0].id)).toEqual(history[0]);
    expect(finalHistory.every(entry => entry.sentence === defaultSentence)).toBe(true);
    expect(finalHistory.every(entry => JSON.stringify(entry.output) === JSON.stringify(history[0].output))).toBe(true);
    expect(onGenerateAiSentences).not.toHaveBeenCalled();
    expect(onSpeak).not.toHaveBeenCalled();
    wrapper.unmount();
  }
);

test('failed start-new persistence keeps confirmed UI and retries the same saved phrase safely', async () => {
  const f = fixture();
  f.data.clear();
  const item = { id: 'synthetic-saved', sentence: defaultSentence, output: orderedPeople };
  const onUseSavedPhrase = jest.fn(), onGenerateAiSentences = jest.fn();
  const wrapper = controlled({ expressionDraftService: f.service(), savedPhrases: [item],
    onUseSavedPhrase, onGenerateAiSentences, candidateAutoplayDelaySeconds: 0 });
  await act(async () => { reuseSaved(wrapper, item, 'first'); });
  wrapper.update();
  wrapper
    .find('button.CommunicationSupportPanel__candidate')
    .first()
    .simulate('click');
  confirmWithSource(wrapper);
  const original = f.service().load(), history = f.repository.loadCommunicationHistory();
  f.setFailure(true);
  await act(async () => { reuseSaved(wrapper, item, 'failed-new'); });
  wrapper.update();
  expect(wrapper.text()).toContain('新表达暂时未能保存到本机');
  expect(f.service().load()).toEqual(original);
  expect(action(wrapper, PATIENT_ACTION_IDS.confirm).prop('disabled')).toBe(true);
  expect(onUseSavedPhrase).toHaveBeenCalledTimes(1);
  expect(f.repository.loadCommunicationHistory()).toEqual(history);
  f.setFailure(false);
  await act(async () => { reuseSaved(wrapper, item, 'retry-new'); });
  wrapper.update();
  expect(f.service().load().status).toBe('draft');
  expect(f.service().load().id).not.toBe(original.id);
  expect(action(wrapper, PATIENT_ACTION_IDS.confirm).prop('disabled')).toBe(true);
  expect(onUseSavedPhrase).toHaveBeenCalledTimes(2);
  expect(onGenerateAiSentences).not.toHaveBeenCalled();
  wrapper.unmount();
});

test('reuse during failed confirmation cleanup does not bypass its stable history identity', async () => {
  const f = fixture();
  f.data.clear();
  const item = { id: 'synthetic-saved', sentence: defaultSentence, output: orderedPeople };
  const onUseSavedPhrase = jest.fn();
  const wrapper = controlled({ expressionDraftService: f.service(), savedPhrases: [item],
    onUseSavedPhrase, candidateAutoplayDelaySeconds: 0 });
  await act(async () => { reuseSaved(wrapper, item, 'first'); });
  wrapper.update();
  const original = f.service().load();
  f.setFailure(true);
  wrapper
    .find('button.CommunicationSupportPanel__candidate')
    .first()
    .simulate('click');
  confirmWithSource(wrapper);
  const history = f.repository.loadCommunicationHistory();
  expect(history).toHaveLength(1);
  await act(async () => { reuseSaved(wrapper, item, 'before-cleanup-retry'); });
  expect(f.service().load().id).toBe(original.id);
  expect(f.repository.loadCommunicationHistory()).toEqual(history);
  expect(onUseSavedPhrase).toHaveBeenCalledTimes(1);
  f.setFailure(false);
  wrapper
    .find('button.CommunicationSupportPanel__candidate')
    .first()
    .simulate('click');
  confirmWithSource(wrapper);
  expect(f.service().load().status).toBe('confirmed');
  await act(async () => { reuseSaved(wrapper, item, 'after-cleanup-retry'); });
  expect(f.service().load().status).toBe('draft');
  expect(f.service().load().id).not.toBe(original.id);
  expect(f.repository.loadCommunicationHistory()).toEqual(history);
  wrapper.unmount();
});

test('the fresh identical draft survives reopening and resumes without playback or AI', async () => {
  const f = fixture();
  f.data.clear();
  const item = { id: 'synthetic-saved', sentence: defaultSentence, output: orderedPeople };
  const wrapper = controlled({ expressionDraftService: f.service(), savedPhrases: [item],
    candidateAutoplayDelaySeconds: 0 });
  await act(async () => { reuseSaved(wrapper, item, 'first'); });
  wrapper.update();
  wrapper
    .find('button.CommunicationSupportPanel__candidate')
    .first()
    .simulate('click');
  confirmWithSource(wrapper);
  await act(async () => { reuseSaved(wrapper, item, 'second'); });
  const draft = f.service().load(), history = f.repository.loadCommunicationHistory();
  expect(draft.status).toBe('draft');
  wrapper.unmount();
  jest.useFakeTimers();
  const onSpeak = jest.fn(), onGenerateAiSentences = jest.fn();
  const reopened = controlled({ expressionDraftService: f.service(), onSpeak, onGenerateAiSentences });
  expect(reopened.text()).toContain('继续上次表达');
  resume(reopened);
  act(() => jest.advanceTimersByTime(60000));
  expect(reopened.find('ExpressionLoopPanel').prop('output')).toEqual(orderedPeople);
  expect(reopened.find('button.CommunicationSupportPanel__candidate').first().text()).toBe(defaultSentence);
  expect(f.service().load()).toEqual(draft);
  expect(f.repository.loadCommunicationHistory()).toEqual(history);
  expect(onSpeak).not.toHaveBeenCalled();
  expect(onGenerateAiSentences).not.toHaveBeenCalled();
  reopened.unmount();
});

test('saved reuse cannot bypass an explicit rejection of the same ordered expression', async () => {
  const f = fixture({ rejected: true }), onUseSavedPhrase = jest.fn(), onSpeak = jest.fn();
  const item = { id: 'synthetic-saved', sentence: defaultSentence, output: orderedPeople };
  const wrapper = controlled({ expressionDraftService: f.service(), savedPhrases: [item],
    onUseSavedPhrase, onSpeak, candidateAutoplayDelaySeconds: 0 });
  resume(wrapper);
  const original = f.service().load();
  await act(async () => { reuseSaved(wrapper, item, 'same-rejected'); });
  wrapper.update();
  expect(f.service().load()).toEqual(original);
  expect(wrapper.text()).toContain('已停止这组候选');
  expect(onUseSavedPhrase).not.toHaveBeenCalled();
  expect(onSpeak).not.toHaveBeenCalled();
  expect(f.repository.loadCommunicationHistory()).toEqual([]);
  wrapper.unmount();
});

test('management playback waits for the restored draft decision', async () => {
  const f = fixture();
  const onSpeak = jest.fn((_sentence, done) => done());
  const handled = jest.fn();
  const item = { id: 'saved', sentence: '想水', output: [{ id: 'water', label: '想水' }] };
  const wrapper = controlled({ expressionDraftService: f.service(), onSpeak,
    onSavedPhraseRequestHandled: handled });
  await act(async () => wrapper.setProps({ savedPhraseRequest: { requestId: 'play', item, mode: 'play' } }));
  expect(onSpeak).not.toHaveBeenCalled();
  expect(handled).not.toHaveBeenCalled();
  await act(async () => resume(wrapper));
  expect(onSpeak).toHaveBeenCalledWith('想水', expect.any(Function), item.output);
  expect(handled).toHaveBeenCalledWith('play');
  wrapper.unmount();
});

test('N48: cold reopen suppresses an expression whose history committed before draft cleanup', () => {
  const f = fixture();
  const onSpeak = jest.fn();
  const first = controlled({ expressionDraftService: f.service() });
  resume(first);
  f.setFailure(true);
  first.find('button.CommunicationSupportPanel__candidate').first().simulate('click');
  confirmWithSource(first);
  const history = f.repository.loadCommunicationHistory();
  expect(history).toHaveLength(1);
  first.unmount();

  const reopened = controlled({
    expressionDraftService: f.service(), initialOutput: orderedPeople, onSpeak,
    candidateAutoplayDelaySeconds: 0
  });
  try {
    expect(reopened.find('button#expression-draft-continue-button')).toHaveLength(0);
    expect(reopened.find('button.CommunicationSupportPanel__candidate')).toHaveLength(0);
    expect(onSpeak).not.toHaveBeenCalled();
    expect(f.repository.loadCommunicationHistory()).toEqual(history);
  } finally {
    reopened.unmount();
  }
});

test('N48: an already-open recovery prompt cannot restore a draft rejected on another page', () => {
  const f = fixture();
  const onSpeak = jest.fn();
  const first = controlled({ expressionDraftService: f.service(), onSpeak });
  try {
    f.service().save({ pipeline: f.pipeline, rejected: true });
    resume(first);
    expect(first.find('button.CommunicationSupportPanel__candidate')).toHaveLength(0);
    expect(first.find('button#expression-draft-continue-button')).toHaveLength(1);
    resume(first);
    expect(first.find('button.CommunicationSupportPanel__candidate')).toHaveLength(0);
    expect(action(first, PATIENT_ACTION_IDS.confirm)).toHaveLength(0);
    expect(onSpeak).not.toHaveBeenCalled();
    expect(f.repository.loadCommunicationHistory()).toEqual([]);
  } finally {
    first.unmount();
  }
});

test('N48: invalid draft JSON reports a recoverable error without adopting legacy output', () => {
  const f = fixture();
  const onSpeak = jest.fn();
  f.data.set(EXPRESSION_DRAFT_STORAGE_KEY, '{broken');
  const wrapper = controlled({ expressionDraftService: f.service(), initialOutput: orderedPeople, onSpeak });
  try {
    expect(wrapper.find('#expression-draft-save-status').text()).toContain('无法读取');
    expect(wrapper.find('button#expression-draft-continue-button').prop('disabled')).toBe(true);
    expect(wrapper.find('button.CommunicationSupportPanel__candidate')).toHaveLength(0);
    expect(onSpeak).not.toHaveBeenCalled();
    expect(f.data.get(EXPRESSION_DRAFT_STORAGE_KEY)).toBe('{broken');
  } finally {
    wrapper.unmount();
  }
});

test.each(['disconnected', 'timed out'])('N48: unfinished ordered input survives a request that %s', async outcome => {
  const output = clarificationOutput;
  const f = fixture({ sentence: '我水。', output });
  const onSpeak = jest.fn();
  const onGenerateAiSentences = jest.fn(async () => { throw new Error(outcome); });
  const first = controlled({
    expressionDraftService: f.service(), aiAvailable: true, onSpeak, onGenerateAiSentences,
    conversationContext: { turns: [{ direction: 'receive', text: '你想喝什么？' }] }
  });
  try {
    resume(first);
    await act(async () => { await action(first, PATIENT_ACTION_IDS.improve).prop('onClick')(); });
    expect(onGenerateAiSentences).toHaveBeenCalledTimes(1);
  } finally {
    first.unmount();
  }

  const reopened = controlled({ expressionDraftService: f.service(), onSpeak, onGenerateAiSentences });
  try {
    resume(reopened);
    expect(reopened.find('ExpressionLoopPanel').prop('output')).toEqual(output);
    expect(onGenerateAiSentences).toHaveBeenCalledTimes(1);
    expect(onSpeak).not.toHaveBeenCalled();
    expect(f.repository.loadCommunicationHistory()).toEqual([]);
  } finally {
    reopened.unmount();
  }
});

test('N48: profile B cannot recover profile A input or receive its delayed response', async () => {
  const f = fixture({ scoped: true, sentence: '我水。', output: clarificationOutput });
  let complete;
  let request;
  const onSpeak = jest.fn();
  const onGenerateAiSentences = jest.fn(() => new Promise(resolve => { complete = resolve; }));
  const first = controlled({
    expressionDraftService: f.service(), getAiContextKey: f.getScopeKey,
    aiAvailable: true, onSpeak, onGenerateAiSentences,
    conversationContext: { turns: [{ direction: 'receive', text: '你想喝什么？' }] }
  });
  try {
    resume(first);
    await act(async () => { request = action(first, PATIENT_ACTION_IDS.improve).prop('onClick')(); });
    f.setProfile('profile-b');
    await act(async () => { complete({ candidates: ['请把水递给我。'] }); await request; });
    first.update();
    expect(first.text()).not.toContain('请把水递给我。');
    expect(f.service().load()).toBeNull();
    expect(f.repository.loadCommunicationHistory()).toEqual([]);
  } finally {
    first.unmount();
  }

  const reopened = controlled({ expressionDraftService: f.service(), initialOutput: clarificationOutput, onSpeak });
  try {
    expect(reopened.find('button#expression-draft-continue-button').prop('disabled')).toBe(true);
    expect(reopened.find('ExpressionLoopPanel').prop('output')).toEqual([]);
    expect(reopened.text()).not.toContain('请把水递给我。');
    expect(onSpeak).not.toHaveBeenCalled();
  } finally {
    reopened.unmount();
  }
  f.setProfile('profile-a');
  expect(f.service().load().snapshot.pipeline.outputSnapshot).toEqual(clarificationOutput);
});

test('N48: quota failure during undo keeps a rejected candidate stopped after reopening', () => {
  const f = fixture({ rejected: true });
  const onSpeak = jest.fn();
  const first = controlled({ expressionDraftService: f.service(), onSpeak });
  try {
    resume(first);
    f.setFailure(true);
    act(() => action(first, PATIENT_ACTION_IDS.undo).prop('onClick')());
    expect(first.text()).toContain('候选仍保持停止');
    expect(first.find('button.CommunicationSupportPanel__candidate')).toHaveLength(0);
  } finally {
    first.unmount();
  }
  const reopened = controlled({ expressionDraftService: f.service(), onSpeak });
  try {
    resume(reopened);
    expect(reopened.find('button.CommunicationSupportPanel__candidate')).toHaveLength(0);
    expect(f.service().load().snapshot.rejected).toBe(true);
    expect(onSpeak).not.toHaveBeenCalled();
  } finally {
    reopened.unmount();
  }
});

test('N48: rejecting during an online request keeps the saved ordered cards stopped after re-open', async () => {
  const f = fixture({ sentence: '我水。', output: clarificationOutput });
  const onSpeak = jest.fn();
  let respond;
  let request;
  const onGenerateAiSentences = jest.fn(() => new Promise(resolve => { respond = resolve; }));
  const first = controlled({
    expressionDraftService: f.service(), aiAvailable: true, onSpeak, onGenerateAiSentences,
    conversationContext: { turns: [{ direction: 'receive', text: '你想喝什么？' }] }
  });
  try {
    resume(first);
    await act(async () => { request = action(first, PATIENT_ACTION_IDS.improve).prop('onClick')(); });
    act(() => first.find(PatientActionButton).filterWhere(node => node.prop('label') === '都不对').first().prop('onClick')());
    await act(async () => { respond({ candidates: ['请把水递给我。'] }); await request; });
    expect(f.service().load().snapshot.rejected).toBe(true);
    expect(first.text()).not.toContain('请把水递给我。');
  } finally {
    first.unmount();
  }
  const reopened = controlled({ expressionDraftService: f.service(), onSpeak, onGenerateAiSentences });
  try {
    expect(reopened.text()).toContain('上次候选已拒绝');
    expect(reopened.text()).not.toContain('我水。');
    resume(reopened);
    expect(reopened.find('ExpressionLoopPanel').prop('output')).toEqual(clarificationOutput);
    expect(reopened.find('button.CommunicationSupportPanel__candidate')).toHaveLength(0);
    expect(onGenerateAiSentences).toHaveBeenCalledTimes(1);
    expect(onSpeak).not.toHaveBeenCalled();
    expect(f.repository.loadCommunicationHistory()).toEqual([]);
  } finally {
    reopened.unmount();
  }
});

test('N39: three view switchbacks keep history unique at 1, show 上句已确认 with confirm disabled, and 改口 opens a fresh repair draft', () => {
  const f = fixture();
  f.data.clear();
  const saltOutput = [
    { id: 'take', label: '拿', image: '/symbols/take.svg' },
    { id: 'salt', label: '盐', image: '/symbols/salt.svg' }
  ];
  const onSpeak = jest.fn();
  const service = f.service();
  let setHostOutput;
  function Host(runtimeProps) {
    const [output, setOutput] = useState([]);
    setHostOutput = setOutput;
    const [latestConfirmed, setLatestConfirmed] = useState(null);
    return (
      <ExpressionLoopPanel
        boards={[]}
        savedPhrases={[]}
        pictogramOrdering={{}}
        onPictogramUsed={() => {}}
        onSavePhrase={jest.fn()}
        onAppendHistory={jest.fn()}
        conversationSessionId="synthetic-session"
        onSpeak={onSpeak}
        onCancelSpeech={jest.fn()}
        candidateAutoplayDelaySeconds={0}
        allowLegacyOutput={false}
        expressionDraftService={service}
        latestConfirmedExpression={latestConfirmed}
        onDraftConfirmed={record => setLatestConfirmed(record)}
        {...runtimeProps}
        output={output}
        onApplyOutput={setOutput}
      />
    );
  }
  let wrapper;
  act(() => {
    wrapper = mount(<Host active />);
  });
  act(() => {
    setHostOutput(saltOutput);
  });
  wrapper.update();
  try {
    act(() => {
      action(wrapper, PATIENT_ACTION_IDS.confirm).prop('onClick')();
    });
    wrapper.update();
    expect(wrapper.find('.ExpressionSources button').map(button => button.prop('data-confirm-source')))
      .toEqual(['self', 'unsure', 'pointing', 'gesture']);
    expect(wrapper.find('.ExpressionSources button').everyWhere(button => button.find('svg').exists())).toBe(true);
    const staleSelfConfirm = wrapper
      .find('button[data-confirm-source="self"]')
      .first()
      .prop('onClick');
    act(() => {
      wrapper.find('button[data-confirm-source="self"]').first().simulate('click');
    });
    wrapper.update();

    const signedHistory = f.repository.loadCommunicationHistory();
    expect(signedHistory).toHaveLength(1);
    expect(signedHistory[0].sentence).toBe('拿盐。');
    expect(signedHistory[0].confirmationEvidence).toEqual({
      operator: 'self',
      basis: 'self',
      proposal: 'local',
      identityVerified: false
    });
    const signedDraft = f.service().load();
    expect(signedDraft.status).toBe('confirmed');

    const repairButton = () => wrapper.find('button')
      .filterWhere(node => node.text() === '改口，更正上一条表达');
    expect(repairButton()).toHaveLength(1);
    expect(repairButton().prop('type')).toBe('button');
    expect(repairButton().hasClass('CommunicationSupportPanel__repairAction')).toBe(true);
    expect(repairButton().hasClass('MuiButton-containedPrimary')).toBe(true);
    expect(repairButton().parents('[hidden=true]')).toHaveLength(0);

    for (let i = 0; i < 3; i += 1) {
      act(() => {
        wrapper.setProps({ active: false });
      });
      wrapper.update();
      act(() => {
        wrapper.setProps({ active: true });
      });
      wrapper.update();

      expect(wrapper.text()).toContain('上句已确认');
      expect(
        wrapper.find('.CommunicationSupportPanel__expressionCandidates').prop('hidden')
      ).toBe(true);
      expect(action(wrapper, PATIENT_ACTION_IDS.confirm).prop('disabled')).toBe(true);
      expect(action(wrapper, PATIENT_ACTION_IDS.replay).prop('disabled')).toBe(true);
      expect(action(wrapper, PATIENT_ACTION_IDS.save).prop('disabled')).toBe(true);
      expect(action(wrapper, PATIENT_ACTION_IDS.share).prop('disabled')).toBe(true);

      // Attempting a stale confirmation callback after switching back must be a no-op.
      act(() => {
        staleSelfConfirm({ preventDefault() {} });
      });
      wrapper.update();
      expect(f.repository.loadCommunicationHistory()).toEqual(signedHistory);
      expect(f.service().load()).toEqual(signedDraft);
    }

    // Clicking "改口" starts a fresh repair draft linked to the original confirmed record.
    expect(repairButton()).toHaveLength(1);
    act(() => {
      repairButton().simulate('click');
    });
    wrapper.update();

    const repairDraft = f.service().load();
    expect(repairDraft.status).toBe('draft');
    expect(repairDraft.id).not.toBe(signedDraft.id);
    expect(repairDraft.snapshot.repairSource).toEqual({
      id: signedHistory[0].id,
      sessionId: 'synthetic-session',
      sentence: '拿盐。'
    });
    expect(f.repository.loadCommunicationHistory()).toEqual(signedHistory);

    // Propose revised partner wording and confirm via gesture attribution.
    act(() => {
      wrapper
        .find('#expression-partner-wording')
        .simulate('change', { target: { value: '拿醋。' } });
    });
    wrapper.update();
    act(() => {
      wrapper
        .find('form')
        .filterWhere(form => form.find('#expression-partner-wording').exists())
        .simulate('submit', { preventDefault() {} });
    });
    wrapper.update();
    confirmWithSource(wrapper, 'gesture');

    const finalHistory = f.repository.loadCommunicationHistory();
    expect(finalHistory).toHaveLength(2);
    const repaired = finalHistory.find(item => item.sentence === '拿醋。');
    expect(repaired).toMatchObject({
      sentence: '拿醋。',
      repairOfRecordId: signedHistory[0].id,
      repairSourceSessionId: 'synthetic-session',
      confirmationEvidence: {
        operator: 'partner',
        basis: 'gesture',
        proposal: 'partner',
        identityVerified: false
      }
    });
    expect(onSpeak).not.toHaveBeenCalled();
  } finally {
    wrapper.unmount();
  }
});
