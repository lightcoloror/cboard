import React from 'react';
import { mount } from 'enzyme';
import { act } from 'react-dom/test-utils';
import ExpressionLoopPanel from './ExpressionLoopPanel.component';
import { createBoardDTO } from '../../../common/communicationSupport/dto';
import { buildExpressionOutputSignature } from '../../../common/communicationSupport/expressionPipeline';
import { createCommunicationRepository } from '../../../common/communicationSupport/repository';
import { PATIENT_ACTION_IDS } from '../../../common/communicationSupport/patientActionLanguage';
import PatientActionButton from './PatientActionButton.component';

const output = [
  { id: 'want', label: '想', image: '/want.png' },
  { id: 'water', label: '水', image: '/water.png' }
];
const ambiguousOutput = [
  { id: 'me', label: '我', image: '/me.png' },
  { id: 'water', label: '水', image: '/water.png' }
];
const onlineChoices = ['我想喝水。', '请把水递给我。'];

async function finishSpeechRun(wrapper, speakMock, expectedCount) {
  for (let index = 0; index < expectedCount; index += 1) {
    expect(speakMock).toHaveBeenCalledTimes(index + 1);
    await act(async () => {
      speakMock.mock.calls[index][1]();
      await Promise.resolve();
    });
    wrapper.update();
  }
}

function findPatientAction(wrapper, action) {
  return wrapper
    .find(PatientActionButton)
    .filterWhere(node => node.prop('action') === action)
    .first();
}

function focusCandidate(wrapper, index = 0) {
  wrapper
    .find('button.CommunicationSupportPanel__candidate')
    .at(index)
    .simulate('click');
  wrapper.update();
}

function confirmCandidate(wrapper, index = 0, basis = 'self') {
  focusCandidate(wrapper, index);
  findPatientAction(wrapper, PATIENT_ACTION_IDS.confirm).simulate('click');
  wrapper.update();
  const sourceBtn = wrapper.find(`button[data-confirm-source="${basis}"]`).first();
  if (sourceBtn.exists()) {
    sourceBtn.simulate('click');
    wrapper.update();
  }
}

function replayConfirmed(wrapper) {
  findPatientAction(wrapper, PATIENT_ACTION_IDS.replay).simulate('click');
}

describe('ExpressionLoopPanel', () => {
  const onApplyOutput = jest.fn();
  const onPictogramUsed = jest.fn();
  const onSpeak = jest.fn();
  const onCancelSpeech = jest.fn();
  const onSavePhrase = jest.fn();
  const onAppendHistory = jest.fn(entry => ({
    ...entry,
    id: entry.id || 'history-1'
  }));
  const onSaveCandidateFeedbackDraft = jest.fn(entry => ({
    ...entry,
    id: entry.id || 'feedback-draft-1'
  }));
  const onDiscardCandidateFeedbackDraft = jest.fn();
  const onUseSavedPhrase = jest.fn();
  const onGenerateAiSentences = jest.fn();
  const onShareExpression = jest.fn();

  const props = {
    output,
    boards: [],
    activeBoardId: 'home',
    pictogramOrdering: {},
    savedPhrases: [],
    onApplyOutput,
    onPictogramUsed,
    onSpeak,
    onCancelSpeech,
    onSavePhrase,
    onAppendHistory,
    onSaveCandidateFeedbackDraft,
    onDiscardCandidateFeedbackDraft,
    candidateFeedbackDrafts: [],
    conversationSessionId: 'session-1',
    onUseSavedPhrase,
    onShareExpression,
    candidateAutoplayDelaySeconds: 0
  };

  test('N37 saves exact partner wording only after the person confirms it', () => {
    const original = [{ id: 'no', label: '不要' }, output[1]];
    const wrapper = mount(<ExpressionLoopPanel {...props} output={original} partnerClarification />);
    const sentence = '不要加水。';
    wrapper.find('button[aria-controls="expression-sentence-tools"]').simulate('click');
    wrapper.find('#expression-partner-wording').simulate('change', { target: { value: sentence } });
    wrapper.find('form').filterWhere(form => form.find('#expression-partner-wording').exists())
      .simulate('submit', { preventDefault() {} });
    focusCandidate(wrapper);
    findPatientAction(wrapper, PATIENT_ACTION_IDS.confirm).simulate('click');
    expect(onAppendHistory).not.toHaveBeenCalled();
    expect(wrapper.find('[role="group"][aria-label="确认当前这句的方式"]').text()).toContain(sentence);
    wrapper.find('button[data-confirm-source="self"]').simulate('click');
    expect(onAppendHistory).toHaveBeenCalledTimes(1);
    expect(onAppendHistory).toHaveBeenCalledWith(expect.objectContaining({
      sentence, labels: ['不要', '水'], recordStatus: 'confirmed',
      confirmationEvidence: {
        operator: 'self', basis: 'self', proposal: 'partner', identityVerified: false
      }
    }));
    expect(wrapper.find('button[data-confirm-source="self"]').exists()).toBe(false);
    expect(onSpeak).not.toHaveBeenCalled();
    wrapper.unmount();
  });

  test('waits for an adopted picture before generating or confirming the expression', () => {
    let setPreparing;
    const wrapper = mount(<ExpressionLoopPanel {...props}
      renderPictureSearch={(_add, onPreparingChange) => { setPreparing = onPreparingChange; return null; }} />);
    const generate = () => findPatientAction(wrapper, PATIENT_ACTION_IDS.improve);
    const confirm = () => findPatientAction(wrapper, PATIENT_ACTION_IDS.confirm);
    expect(generate().prop('disabled')).toBe(false);
    expect(confirm().prop('disabled')).toBe(false);
    act(() => setPreparing(true));
    wrapper.update();
    expect(generate().prop('disabled')).toBe(true);
    expect(confirm().prop('disabled')).toBe(true);
    act(() => setPreparing(false));
    wrapper.update();
    expect(generate().prop('disabled')).toBe(false);
    expect(confirm().prop('disabled')).toBe(false);
    wrapper.unmount();
  });

  test('favorite capacity and persistence errors stay visible without losing the expression, then retry succeeds', () => {
    const save = jest.fn().mockImplementationOnce(() => {
      const error = new Error('常用语已达到容量上限（100条），请先整理已有收藏。');
      error.code = 'SAVED_PHRASE_CAPACITY';
      throw error;
    }).mockImplementationOnce(() => { throw new Error('合成读回失败'); }).mockReturnValue(true);
    const wrapper = mount(<ExpressionLoopPanel {...props} onSavePhrase={save} />);
    confirmCandidate(wrapper);
    const click = () => act(() => findPatientAction(wrapper, PATIENT_ACTION_IDS.save).prop('onClick')());
    expect(click).not.toThrow();
    wrapper.update();
    expect(wrapper.find('[role="alert"]').text()).toContain('容量上限');
    expect(findPatientAction(wrapper, PATIENT_ACTION_IDS.save).prop('disabled')).toBe(false);
    expect(wrapper.text()).toContain('想水。');
    click();
    wrapper.update();
    expect(wrapper.find('[role="alert"]').text()).toContain('合成读回失败');
    click();
    wrapper.update();
    expect(findPatientAction(wrapper, PATIENT_ACTION_IDS.save).prop('label')).toBe('已收藏');
    expect(wrapper.text()).not.toContain('合成读回失败');
    expect(save).toHaveBeenCalledTimes(3);
    expect(save.mock.calls[0][0]).toEqual(save.mock.calls[2][0]);
    expect(onAppendHistory).toHaveBeenCalledTimes(1);
    expect(onSpeak).not.toHaveBeenCalled();
    expect(onApplyOutput).not.toHaveBeenCalled();
    wrapper.unmount();
  });

  test.each([99, 100, 101])(
    'direct favorite with %i existing items keeps old snapshots and permits a safe retry',
    count => {
      const values = new Map([['cboard_communication_saved_phrases', JSON.stringify(Array.from({ length: count }, (_, index) => ({
      id: `old-${index}`, sentence: `合成原句${index}`, createdAt: index + 1,
      output: [{ id: 'same', label: '合成林安', personId: `person-${index}`, image: '/synthetic.png' }]
    })))]]);
      const repository = createCommunicationRepository({ storage: { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) } });
      const before = repository.loadCommunicationSavedPhrases();
      const save = jest.fn(repository.saveCommunicationPhrase);
      const wrapper = mount(<ExpressionLoopPanel {...props} onSavePhrase={save} />);
      confirmCandidate(wrapper);
      const click = () => { act(() => findPatientAction(wrapper, PATIENT_ACTION_IDS.save).prop('onClick')()); wrapper.update(); };
      click();
      if (count >= 100) {
      expect(wrapper.find('[role="alert"]').text()).toContain('容量上限');
      expect(repository.loadCommunicationSavedPhrases()).toEqual(before);
      expect(wrapper.text()).toContain('想水。');
      while (repository.loadCommunicationSavedPhrases().length >= 100)
        repository.deleteCommunicationSavedPhrase(repository.loadCommunicationSavedPhrases().slice(-1)[0].id);
      click();
    }
      expect(repository.loadCommunicationSavedPhrases()).toHaveLength(100);
      expect(repository.loadCommunicationSavedPhrases().filter(item => item.sentence === '想水。')).toHaveLength(1);
      expect(repository.loadCommunicationSavedPhrases().find(item => item.sentence === '想水。').output).toEqual(output);
      repository.loadCommunicationSavedPhrases().filter(item => item.id.startsWith('old-')).forEach(item => expect(item).toEqual(before.find(old => old.id === item.id)));
      expect(findPatientAction(wrapper, PATIENT_ACTION_IDS.save).prop('disabled')).toBe(true);
      expect(onAppendHistory).toHaveBeenCalledTimes(1);
      expect(onSpeak).not.toHaveBeenCalled();
      expect(onApplyOutput).not.toHaveBeenCalled();
      wrapper.unmount();
    }
  );

  test('silent view preserves identities; replay counts once; late completion after close does not count', async () => {
    const item = { id:'synthetic-view', sentence:'合成林安合成林安', output:[
      {id:'same',label:'合成林安',personId:'a',image:'/synthetic-a.png'},
      {id:'same',label:'合成林安',personId:'b',image:'/synthetic-b.png'}] };
    const wrapper=mount(<ExpressionLoopPanel {...props} savedPhrases={[item]} />);
    const view=()=>act(()=>{wrapper.find('ForwardRef(Button)').filterWhere(n=>n.text()==='查看整句').first().simulate('click');});
    view(); wrapper.update();
    let dialog=wrapper.find('CommunicationPlaybackDialog').first();
    expect(dialog.prop('item').output).toEqual(item.output);
    expect(onSpeak).not.toHaveBeenCalled(); expect(onUseSavedPhrase).not.toHaveBeenCalled();
    expect(onApplyOutput).not.toHaveBeenCalled();
    wrapper.find('img.CommunicationSupportPanel__playbackImage').first().simulate('error');
    expect(wrapper.find('.CommunicationSupportPanel__playbackMissing').text()).toContain('图片不可用，保留文字');
    let task;
    await act(async()=>{task=dialog.prop('onReplay')(); dialog.prop('onReplay')(); await Promise.resolve();});
    expect(onSpeak).toHaveBeenCalledTimes(1); expect(onUseSavedPhrase).not.toHaveBeenCalled();
    await act(async()=>{onSpeak.mock.calls[0][1](); await task;}); wrapper.update();
    expect(onUseSavedPhrase).toHaveBeenCalledTimes(1);
    await act(async()=>{task=wrapper.find('CommunicationPlaybackDialog').first().prop('onReplay')(); await Promise.resolve();});
    await act(async()=>{onSpeak.mock.calls[1][1](); await task;});
    expect(onUseSavedPhrase).toHaveBeenCalledTimes(1);
    act(()=>wrapper.find('CommunicationPlaybackDialog').first().prop('onClose')()); wrapper.update();
    view(); wrapper.update();
    await act(async()=>{task=wrapper.find('CommunicationPlaybackDialog').first().prop('onReplay')(); await Promise.resolve();});
    act(()=>wrapper.find('CommunicationPlaybackDialog').first().prop('onClose')());
    await act(async()=>{onSpeak.mock.calls[2][1](); await task;});
    expect(onUseSavedPhrase).toHaveBeenCalledTimes(1);
    expect(onAppendHistory).not.toHaveBeenCalled(); expect(onGenerateAiSentences).not.toHaveBeenCalled();
    wrapper.unmount();
  });

  beforeEach(() => {
    onApplyOutput.mockClear();
    onPictogramUsed.mockClear();
    onSpeak.mockClear();
    onCancelSpeech.mockClear();
    onSavePhrase.mockClear();
    onAppendHistory.mockClear();
    onAppendHistory.mockImplementation(entry => ({
      ...entry,
      id: entry.id || 'history-1'
    }));
    onSaveCandidateFeedbackDraft.mockClear();
    onSaveCandidateFeedbackDraft.mockImplementation(entry => ({
      ...entry,
      id: entry.id || 'feedback-draft-1'
    }));
    onDiscardCandidateFeedbackDraft.mockClear();
    onDiscardCandidateFeedbackDraft.mockImplementation(() => true);
    onUseSavedPhrase.mockClear();
    onGenerateAiSentences.mockReset();
    onShareExpression.mockReset();
    onShareExpression.mockResolvedValue({
      ok: true,
      message: '分享面板已打开。'
    });
  });

  test('filters existing life contexts without model, playback or changing the output', () => {
    const wrapper = mount(<ExpressionLoopPanel {...props} onGenerateAiSentences={onGenerateAiSentences} aiAvailable savedPhrases={[
      { id: 'meal', sentence: '我今晚不回家吃饭', output, lifeContext: '吃饭' },
      { id: 'walk', sentence: '欧阳明澈陪我散步', output, lifeContext: '散步' }
    ]} />);
    const filter = wrapper.find('div[aria-label="生活情境筛选"]');
    filter.find('ForwardRef(Button)').filterWhere(node => node.text() === '散步').simulate('click');
    wrapper.update();
    expect(wrapper.find('.CommunicationSupportPanel__savedList').text()).toContain('欧阳明澈陪我散步');
    expect(wrapper.find('.CommunicationSupportPanel__savedList').text()).not.toContain('我今晚不回家吃饭');
    expect(onApplyOutput).not.toHaveBeenCalled();
    expect(onSpeak).not.toHaveBeenCalled();
    expect(onGenerateAiSentences).not.toHaveBeenCalled();
    wrapper.unmount();
  });

  test('does not reuse an older caregiver question after the patient has confirmed an answer', async () => {
    const wrapper = mount(<ExpressionLoopPanel {...props} output={ambiguousOutput}
      conversationContext={{ turns: [
        { direction: 'receive', text: '你要我把什么递给你？' },
        { direction: 'express', text: '我想喝水。' }
      ] }}
      aiAvailable onGenerateAiSentences={onGenerateAiSentences} />);
    await act(async () => {
      findPatientAction(wrapper, PATIENT_ACTION_IDS.improve).prop('onClick')();
    });
    wrapper.update();
    expect(onGenerateAiSentences).not.toHaveBeenCalled();
    expect(wrapper.find('button.CommunicationSupportPanel__candidate')).toHaveLength(2);
    wrapper.unmount();
  });

  test('reject all cancels countdown and late AI without deleting images; undo needs manual playback', async () => {
    jest.useFakeTimers();
    let resolveAi;
    onGenerateAiSentences.mockImplementation(() => new Promise(resolve => { resolveAi = resolve; }));
    const wrapper = mount(<ExpressionLoopPanel {...props} output={ambiguousOutput} conversationContext={{ turns: [{ direction: 'receive', text: '你想喝什么？' }] }} aiAvailable onGenerateAiSentences={onGenerateAiSentences} candidateAutoplayDelaySeconds={5} />);
    expect(wrapper.text()).not.toContain('5 秒无操作后自动播报');
    await act(async () => {
      findPatientAction(wrapper, PATIENT_ACTION_IDS.improve).prop('onClick')();
    });
    wrapper.update();
    expect(wrapper.text()).not.toContain('秒无操作后自动播报');
    act(() => { findPatientAction(wrapper, PATIENT_ACTION_IDS.notUnderstood).prop('onClick')(); });
    wrapper.update();
    expect(wrapper.find('button.CommunicationSupportPanel__candidate')).toHaveLength(0);
    expect(onApplyOutput).not.toHaveBeenCalled();
    expect(onSaveCandidateFeedbackDraft).toHaveBeenLastCalledWith(expect.objectContaining({ rejected: true, outputSignature: buildExpressionOutputSignature(ambiguousOutput) }));
    await act(async () => { resolveAi({ candidates: onlineChoices }); await Promise.resolve(); jest.advanceTimersByTime(10000); });
    wrapper.update();
    expect(onSpeak).not.toHaveBeenCalled();
    expect(onAppendHistory).not.toHaveBeenCalled();
    expect(onSavePhrase).not.toHaveBeenCalled();
    act(() => { findPatientAction(wrapper, PATIENT_ACTION_IDS.undo).prop('onClick')(); jest.advanceTimersByTime(10000); });
    wrapper.update();
    expect(wrapper.find('button.CommunicationSupportPanel__candidate')).toHaveLength(0);
    expect(wrapper.text()).toContain('原图词 · 待澄清');
    expect(wrapper.text()).not.toContain('秒无操作后自动播报');
    expect(wrapper.text()).toContain('请和患者核对意思，再由家属补充说法。');
    expect(onSpeak).not.toHaveBeenCalled();
    expect(onGenerateAiSentences).toHaveBeenCalledTimes(1);
    wrapper.find('#expression-partner-wording').simulate('change', { target: { value: onlineChoices[0] } });
    wrapper.find('form').filterWhere(form => form.find('#expression-partner-wording').length > 0)
      .simulate('submit', { preventDefault() {} });
    wrapper.update();
    expect(onSpeak).not.toHaveBeenCalled();
    findPatientAction(wrapper, PATIENT_ACTION_IDS.confirm).simulate('click');
    wrapper.update().find('button[data-confirm-source="self"]').simulate('click');
    wrapper.find('ForwardRef(Button)').filterWhere(node => node.text() === '播报已选句').first().simulate('click');
    expect(onSpeak).toHaveBeenCalledTimes(1);
    wrapper.unmount();
    jest.useRealTimers();
  });

  test('reject during confirmed playback invalidates its pending completion', async () => {
    const wrapper = mount(<ExpressionLoopPanel {...props} />);
    confirmCandidate(wrapper);
    replayConfirmed(wrapper);
    expect(onSpeak).toHaveBeenCalledTimes(1);
    act(() => { findPatientAction(wrapper, PATIENT_ACTION_IDS.notUnderstood).prop('onClick')(); });
    await act(async () => { onSpeak.mock.calls[0][1](); await Promise.resolve(); });
    expect(onSpeak).toHaveBeenCalledTimes(1);
    expect(onApplyOutput).not.toHaveBeenCalled();
    wrapper.unmount();
  });

  test('restored rejection blocks autoplay, confirmation and sharing; a failed undo remains blocked', async () => {
    jest.useFakeTimers();
    const draft = { contractVersion: 1, id: 'reject-1', sessionId: 'session-1', outputSignature: buildExpressionOutputSignature(output), rejected: true, candidates: [{ sentence: '想水。', feedback: null }], createdAt: 1, updatedAt: 2 };
    const wrapper = mount(<ExpressionLoopPanel {...props} candidateFeedbackDrafts={[draft]} candidateAutoplayDelaySeconds={5} />);
    act(() => { jest.advanceTimersByTime(10000); });
    expect(onSpeak).not.toHaveBeenCalled();
    expect(wrapper.find('button.CommunicationSupportPanel__candidate')).toHaveLength(0);
    expect(wrapper.find(PatientActionButton).filterWhere(node => node.prop('action') === PATIENT_ACTION_IDS.confirm)).toHaveLength(0);
    onDiscardCandidateFeedbackDraft.mockReturnValueOnce(false);
    act(() => { findPatientAction(wrapper, PATIENT_ACTION_IDS.undo).prop('onClick')(); });
    wrapper.update();
    expect(wrapper.text()).toContain('撤销未能保存');
    expect(wrapper.find('button.CommunicationSupportPanel__candidate')).toHaveLength(0);
    wrapper.setProps({ output: [{ id: 'person-b', label: '林知岚' }], candidateFeedbackDrafts: [draft] });
    wrapper.update();
    expect(wrapper.find('button.CommunicationSupportPanel__candidate')).toHaveLength(1);
    expect(onAppendHistory).not.toHaveBeenCalled();
    expect(onShareExpression).not.toHaveBeenCalled();
    wrapper.unmount();
    jest.useRealTimers();
  });

  test('storage failure still stops candidates and reports the persistence limit', () => {
    onSaveCandidateFeedbackDraft.mockReturnValueOnce(null);
    const wrapper = mount(<ExpressionLoopPanel {...props} />);
    act(() => { findPatientAction(wrapper, PATIENT_ACTION_IDS.notUnderstood).prop('onClick')(); });
    wrapper.update();
    expect(wrapper.text()).toContain('拒绝状态未能保存');
    expect(wrapper.find('button.CommunicationSupportPanel__candidate')).toHaveLength(0);
    expect(onApplyOutput).not.toHaveBeenCalled();
    wrapper.unmount();
  });

  test('reopens real stored rejection with the selected same-name identity, then undo leaves history unchanged', () => {
    jest.useFakeTimers();
    const values = new Map();
    const storage = {
      getItem: key => values.get(key) || null,
      setItem: (key, value) => values.set(key, value),
      removeItem: key => values.delete(key)
    };
    const repository = createCommunicationRepository({ storage });
    const chosenOutput = [{ id: 'synthetic-person-b', label: '林知岚', image: 'synthetic-private://person-b' }, { id: 'pain', label: '痛' }];
    const savedProps = {
      ...props, output: chosenOutput,
      conversationSessionId: repository.getActiveConversationSession().id,
      candidateAutoplayDelaySeconds: 5,
      onSaveCandidateFeedbackDraft: entry => repository.saveExpressionCandidateFeedbackDraft(entry),
      onDiscardCandidateFeedbackDraft: id => repository.removeExpressionCandidateFeedbackDraft(id)
    };
    let wrapper = mount(<ExpressionLoopPanel {...savedProps} />);
    act(() => { findPatientAction(wrapper, PATIENT_ACTION_IDS.notUnderstood).prop('onClick')(); });
    wrapper.unmount();
    const reopened = createCommunicationRepository({ storage });
    wrapper = mount(<ExpressionLoopPanel {...savedProps} candidateFeedbackDrafts={reopened.loadExpressionCandidateFeedbackDrafts()} />);
    act(() => {
      jest.advanceTimersByTime(10000);
    });
    expect(wrapper.text()).not.toContain('秒无操作后自动播报');
    expect(wrapper.find('button.CommunicationSupportPanel__candidate')).toHaveLength(0);
    expect(wrapper.find('img.CommunicationSupportPanel__sequenceImage').first().prop('src')).toBe('synthetic-private://person-b');
    expect(onSpeak).not.toHaveBeenCalled();
    expect(reopened.loadConversationContext().turns).toEqual([]);
    act(() => { findPatientAction(wrapper, PATIENT_ACTION_IDS.undo).prop('onClick')(); jest.advanceTimersByTime(10000); });
    wrapper.update();
    expect(wrapper.find('button.CommunicationSupportPanel__candidate')).toHaveLength(1);
    expect(reopened.loadExpressionCandidateFeedbackDrafts()).toEqual([]);
    expect(reopened.loadCommunicationHistory()).toEqual([]);
    expect(wrapper.text()).not.toContain('秒无操作后自动播报');
    expect(wrapper.text()).toContain('请选择并确认一句，再播报或分享。');
    expect(onApplyOutput).not.toHaveBeenCalled();
    expect(onSpeak).not.toHaveBeenCalled();
    wrapper.unmount();
    jest.useRealTimers();
  });

  test('rejecting an already confirmed expression never removes its history, even if draft save fails', () => {
    const wrapper = mount(<ExpressionLoopPanel {...props} />);
    confirmCandidate(wrapper);
    onSaveCandidateFeedbackDraft.mockReturnValueOnce(null);
    act(() => { findPatientAction(wrapper, PATIENT_ACTION_IDS.notUnderstood).prop('onClick')(); });
    wrapper.update();
    act(() => { findPatientAction(wrapper, PATIENT_ACTION_IDS.undo).prop('onClick')(); });
    wrapper.update();
    expect(wrapper.find('button.CommunicationSupportPanel__candidate')).toHaveLength(1);
    expect(onDiscardCandidateFeedbackDraft).not.toHaveBeenCalledWith('history-1');
    expect(onAppendHistory).toHaveBeenCalledTimes(1);
    wrapper.unmount();
  });

  test('persists candidate feedback without interrupting speech and supports replacement or cancellation', () => {
    const wrapper = mount(<ExpressionLoopPanel {...props} />);
    const findFeedback = label =>
      wrapper
        .find('button.CommunicationSupportPanel__candidateFeedback')
        .filterWhere(node => node.prop('aria-label') === label)
        .first();

    findFeedback('有帮助：想水。').simulate('click');
    wrapper.update();

    expect(onSpeak).not.toHaveBeenCalled();
    expect(onSaveCandidateFeedbackDraft).toHaveBeenLastCalledWith(
      expect.objectContaining({
        outputSignature: expect.any(String),
        candidates: expect.arrayContaining([
          { sentence: '想水。', feedback: 'up' }
        ])
      })
    );
    expect(findFeedback('有帮助：想水。').prop('aria-pressed')).toBe(true);

    findFeedback('不符合：想水。').simulate('click');
    wrapper.update();
    expect(onSaveCandidateFeedbackDraft).toHaveBeenLastCalledWith(
      expect.objectContaining({
        id: 'feedback-draft-1',
        candidates: expect.arrayContaining([
          { sentence: '想水。', feedback: 'down' }
        ])
      })
    );

    findFeedback('不符合：想水。').simulate('click');
    wrapper.update();
    expect(onDiscardCandidateFeedbackDraft).toHaveBeenCalledWith(
      'feedback-draft-1'
    );
    expect(wrapper.text()).toContain('已取消这条反馈');
  });

  test('restores a matching feedback draft and reuses its id', () => {
    const wrapper = mount(
      <ExpressionLoopPanel
        {...props}
        candidateFeedbackDrafts={[
          {
            contractVersion: 1,
            id: 'restored-feedback-draft',
            sessionId: 'session-1',
            outputSignature: buildExpressionOutputSignature(output),
            candidates: [
              { sentence: '想水。', feedback: 'up' },
              { sentence: '我的意思是：想水。', feedback: null }
            ],
            createdAt: 10,
            updatedAt: 20
          }
        ]}
      />
    );
    const helpful = wrapper
      .find('button.CommunicationSupportPanel__candidateFeedback')
      .filterWhere(node => node.prop('aria-label') === '有帮助：想水。')
      .first();

    expect(helpful.prop('aria-pressed')).toBe(true);
    helpful.simulate('click');
    wrapper.update();
    expect(onDiscardCandidateFeedbackDraft).toHaveBeenCalledWith(
      'restored-feedback-draft'
    );
  });

  test('generates candidates and uses Cboard speech for one selected sentence', async () => {
    const wrapper = mount(<ExpressionLoopPanel {...props} />);

    expect(wrapper.text()).toContain('想水。');

    focusCandidate(wrapper);
    expect(onSpeak).not.toHaveBeenCalled();
    findPatientAction(wrapper, PATIENT_ACTION_IDS.confirm).simulate('click');
    wrapper.update().find('button[data-confirm-source="self"]').simulate('click');
    wrapper.update();
    replayConfirmed(wrapper);
    await finishSpeechRun(wrapper, onSpeak, 1);

    expect(onSpeak).toHaveBeenCalledTimes(1);
    expect(onSpeak).toHaveBeenCalledWith(
      '想水。',
      expect.any(Function),
      output
    );

    findPatientAction(wrapper, PATIENT_ACTION_IDS.save).simulate('click');

    expect(onSavePhrase).toHaveBeenCalledWith({
      contractVersion: 1,
      sentence: '想水。',
      output
    });
    expect(onAppendHistory).toHaveBeenCalledWith(
      expect.objectContaining({
        contractVersion: 1,
        direction: 'express',
        sentence: '想水。',
        labels: ['想', '水'],
        output,
        candidateSentences: ['想水。']
      })
    );
  });

  test('shares only the selected sentence without speaking or clearing', async () => {
    const wrapper = mount(<ExpressionLoopPanel {...props} />);
    wrapper
      .find('button.CommunicationSupportPanel__candidate')
      .at(0)
      .simulate('click');
    expect(
      findPatientAction(wrapper, PATIENT_ACTION_IDS.share).prop('disabled')
    ).toBe(true);
    findPatientAction(wrapper, PATIENT_ACTION_IDS.confirm).simulate('click');
    wrapper.update().find('button[data-confirm-source="self"]').simulate('click');
    wrapper.update();

    await act(async () => {
      findPatientAction(wrapper, PATIENT_ACTION_IDS.share).prop('onClick')();
      await Promise.resolve();
    });
    wrapper.update();

    expect(onShareExpression).toHaveBeenCalledWith('想水。', {
      isCurrent: expect.any(Function)
    });
    expect(onSpeak).not.toHaveBeenCalled();
    expect(wrapper.text()).toContain('分享面板已打开');
    expect(
      wrapper.find('div.CommunicationSupportPanel__sequenceItem')
    ).toHaveLength(2);
  });

  test.each([
    { failure: 'returns no record', persist: () => null },
    {
      failure: 'throws a storage error',
      persist: () => {
        throw new Error('quota exceeded');
      }
    }
  ])(
    'keeps the expression visible and retryable when history persistence $failure',
    ({ persist }) => {
      onAppendHistory.mockImplementationOnce(persist);
      const wrapper = mount(<ExpressionLoopPanel {...props} />);
      const findConfirm = () =>
        findPatientAction(wrapper, PATIENT_ACTION_IDS.confirm);

      focusCandidate(wrapper);
      findConfirm().simulate('click');
      wrapper.update();
      wrapper.find('button[data-confirm-source="self"]').simulate('click');
      wrapper.update();

      expect(wrapper.text()).toContain(
        '表达未能保存，图片和候选句已保留，请重试。'
      );
      expect(
        wrapper.find('div.CommunicationSupportPanel__sequenceItem')
      ).toHaveLength(2);
      expect(
        wrapper.find('button.CommunicationSupportPanel__candidate')
      ).toHaveLength(1);
      expect(findConfirm().prop('disabled')).toBe(false);

      findConfirm().simulate('click');
      wrapper.update();
      wrapper.find('button[data-confirm-source="self"]').simulate('click');
      wrapper.update();

      expect(onAppendHistory).toHaveBeenCalledTimes(2);
      expect(wrapper.text()).not.toContain('表达未能保存');
      expect(findConfirm().prop('label')).toBe('已确认');
      expect(wrapper.text()).toContain('这句话已确认。');
      expect(wrapper.text()).not.toContain('请选择并确认一句，再播报或分享。');
    }
  );

  test('moves and removes any selected image before generating candidates', () => {
    const wrapper = mount(<ExpressionLoopPanel {...props} />);
    const rows = wrapper.find('div.CommunicationSupportPanel__sequenceItem');

    rows
      .at(0)
      .find(PatientActionButton)
      .filterWhere(node => node.prop('action') === PATIENT_ACTION_IDS.moveRight)
      .first()
      .simulate('click');
    expect(onApplyOutput).toHaveBeenLastCalledWith([output[1], output[0]]);

    rows
      .at(0)
      .find(PatientActionButton)
      .filterWhere(node => node.prop('action') === PATIENT_ACTION_IDS.remove)
      .first()
      .simulate('click');
    expect(onApplyOutput).toHaveBeenLastCalledWith([output[1]]);
    expect(onCancelSpeech).toHaveBeenCalled();
  });

  test('adds a same-category next pictogram through the shared usage contract', () => {
    const board = createBoardDTO({
      id: 'home',
      name: '首页',
      tiles: [
        { id: 'water', label: '水', tuyujiaCategory: 'drink' },
        { id: 'tea', label: '茶', tuyujiaCategory: 'drink' },
        { id: 'rice', label: '米饭', tuyujiaCategory: 'food' }
      ]
    });
    const selectedWater = board.tiles[0];
    const wrapper = mount(
      <ExpressionLoopPanel
        {...props}
        output={[selectedWater]}
        boards={[board]}
        pictogramOrdering={{
          usageByTileKey: {
            'home:tea': { count: 3, lastUsedAt: 100 }
          }
        }}
      />
    );

    expect(wrapper.text()).toContain('接下来可能需要');
    wrapper
      .find('button.CommunicationSupportPanel__pictogramSuggestion')
      .filterWhere(node => node.text() === '茶')
      .first()
      .simulate('click');

    expect(onPictogramUsed).toHaveBeenCalledWith('home', 'tea');
    expect(onApplyOutput).toHaveBeenCalledWith([selectedWater, board.tiles[1]]);
    expect(wrapper.text()).not.toContain('米饭');
  });

  test('keeps caregiver picture-library search out of patient expression', () => {
    const wrapper = mount(<ExpressionLoopPanel {...props} />);

    expect(wrapper.text()).not.toContain('跨分类找图');
    expect(
      wrapper.find('input#communication-expression-pictogram-search')
    ).toHaveLength(0);
  });

  test('asks a partner for an unexplained suggestion before adding its original word', () => {
    const board = createBoardDTO({
      id: 'home', name: '首页', tiles: [
        { id: 'water', label: '水', tuyujiaCategory: 'drink' },
        { id: 'cup', label: '家里的花杯', image: '/broken.svg', tuyujiaCategory: 'drink' }
      ]
    });
    const output = [board.tiles[0]];
    const wrapper = mount(<ExpressionLoopPanel {...props} output={output} boards={[board]} />);
    try {
      const suggestion = () => wrapper.find('button.CommunicationSupportPanel__pictogramSuggestion')
        .filterWhere(node => node.text() === '家里的花杯');
      suggestion().find('img').simulate('error');
      expect(suggestion().find('img[data-patient-icon="explain"]').exists()).toBe(true);
      suggestion().simulate('click');
      expect(onApplyOutput).not.toHaveBeenCalled();
      expect(onPictogramUsed).not.toHaveBeenCalled();
      wrapper.find('button[aria-label="本人确认加入原词"]').simulate('click');
      expect(onApplyOutput).toHaveBeenCalledWith([...output, board.tiles[1]]);
    } finally {
      wrapper.unmount();
    }
  });

  test('legacy delays never speak a high-risk candidate, including after focus', () => {
    jest.useFakeTimers();
    const wrapper = mount(
      <ExpressionLoopPanel
        {...props}
        output={[{ id: 'synthetic-medication', label: '不要吃两片药' }]}
        candidateAutoplayDelaySeconds={5}
      />
    );
    try {
      act(() => jest.advanceTimersByTime(5000));
      expect(onSpeak).not.toHaveBeenCalled();
      focusCandidate(wrapper);
      act(() => jest.advanceTimersByTime(30000));
      expect(onSpeak).not.toHaveBeenCalled();
      expect(
        findPatientAction(wrapper, PATIENT_ACTION_IDS.replay).prop('disabled')
      ).toBe(true);
      expect(
        findPatientAction(wrapper, PATIENT_ACTION_IDS.share).prop('disabled')
      ).toBe(true);
    } finally {
      wrapper.unmount();
      jest.useRealTimers();
    }
  });

  test('candidate activation cancels pending autoplay without pointer capture', async () => {
    jest.useFakeTimers();
    const wrapper = mount(
      <ExpressionLoopPanel {...props} candidateAutoplayDelaySeconds={5} />
    );

    try {
      wrapper
        .find('button.CommunicationSupportPanel__candidate')
        .at(0)
        .simulate('click');
      expect(onSpeak).not.toHaveBeenCalled();
      findPatientAction(wrapper, PATIENT_ACTION_IDS.confirm).simulate('click');
      wrapper.update().find('button[data-confirm-source="self"]').simulate('click');
      wrapper.update();
      replayConfirmed(wrapper);
      expect(onSpeak.mock.calls[0][0]).toBe('想水。');

      await act(async () => {
        jest.advanceTimersByTime(5000);
        await Promise.resolve();
      });
      expect(onSpeak).toHaveBeenCalledTimes(1);
    } finally {
      wrapper.unmount();
      jest.useRealTimers();
    }
  });

  test('abstention and input edits prevent delayed output', () => {
    jest.useFakeTimers();
    const wrapper = mount(<ExpressionLoopPanel {...props} />);
    try {
      focusCandidate(wrapper);
      wrapper
        .find('button')
        .filterWhere(node => node.text() === '跳过澄清')
        .simulate('click');
      expect(wrapper.text()).toContain('已结束澄清');
      wrapper.setProps({ output: [{ id: 'rest', label: '休息' }] });
      act(() => jest.advanceTimersByTime(30000));
      expect(
        findPatientAction(wrapper, PATIENT_ACTION_IDS.replay).prop('disabled')
      ).toBe(true);
      expect(onSpeak).not.toHaveBeenCalled();
      expect(wrapper.text()).toContain('休息。');
    } finally {
      wrapper.unmount();
      jest.useRealTimers();
    }
  });

  test('replaces stale candidates when the Cboard output changes', async () => {
    const wrapper = mount(<ExpressionLoopPanel {...props} />);

    confirmCandidate(wrapper);
    replayConfirmed(wrapper);
    wrapper.update();

    const staleOnEnd = onSpeak.mock.calls[0][1];
    await act(async () => {
      wrapper.setProps({
        output: [{ id: 'rest', label: '休息', image: '/rest.png' }]
      });
      staleOnEnd();
      await Promise.resolve();
    });
    wrapper.update();

    expect(wrapper.text()).not.toContain('想水。');
    expect(wrapper.find('[aria-label="已选图序"] .CommunicationSupportPanel__sequenceLabel').text()).toBe('休息');
    expect(
      findPatientAction(wrapper, PATIENT_ACTION_IDS.confirm).exists()
    ).toBe(true);
    expect(onCancelSpeech).toHaveBeenCalled();
  });

  test('keeps both interpretations and the original words when AI ranks only one', async () => {
    onGenerateAiSentences.mockResolvedValue({
      candidates: [onlineChoices[1], onlineChoices[1], '我的意思是：我水。'],
      provider: 'cboard-api-ai'
    });
    const wrapper = mount(
      <ExpressionLoopPanel
        {...props}
        output={ambiguousOutput}
        aiAvailable
        conversationContext={{
          scene: 'hospital',
          turns: [{ direction: 'receive', text: '你要我把什么递给你？' }]
        }}
        onGenerateAiSentences={onGenerateAiSentences}
      />
    );

    await act(async () => {
      findPatientAction(wrapper, PATIENT_ACTION_IDS.improve).simulate('click');
      await Promise.resolve();
    });
    wrapper.update();

    expect(onGenerateAiSentences).toHaveBeenCalledWith(
      expect.objectContaining({
        pictogramLabels: ['我', '水'],
        candidateCount: 2,
        candidateMode: 'clarification',
        context: expect.objectContaining({
          recentSentences: [],
          scene: 'hospital'
        })
      }),
      expect.objectContaining({
        isCurrent: expect.any(Function),
        timeout: expect.any(Number)
      })
    );
    expect(wrapper.find('button.CommunicationSupportPanel__candidate').map(node => node.text()))
      .toEqual([onlineChoices[1], onlineChoices[0]]);
    expect(findPatientAction(wrapper, PATIENT_ACTION_IDS.confirm).prop('disabled')).toBe(true);
    expect(wrapper.text()).toContain('原图词 · 待澄清');
    expect(wrapper.text()).toContain('已补充在线说法');
  });

  test('does not speak or save added pain degree/time from an older API response', async () => {
    onGenerateAiSentences.mockResolvedValue({
      candidates: ['我好痛。', '我现在很痛。']
    });
    const painOutput = [{ id: 'me', label: '我' }, { id: 'pain', label: '痛' }];
    const wrapper = mount(
      <ExpressionLoopPanel
        {...props}
        output={painOutput}
        aiAvailable
        onGenerateAiSentences={onGenerateAiSentences}
      />
    );
    await act(async () => {
      findPatientAction(wrapper, PATIENT_ACTION_IDS.improve).simulate('click');
    });
    wrapper.update();
    const candidates = wrapper
      .find('button.CommunicationSupportPanel__candidate')
      .map(node => node.text());
    expect(candidates).toEqual(['我痛。']);
    focusCandidate(wrapper);
    expect(onSpeak).not.toHaveBeenCalled();
    findPatientAction(wrapper, PATIENT_ACTION_IDS.confirm).simulate('click');
    wrapper.update().find('button[data-confirm-source="self"]').simulate('click');
    wrapper.update();
    replayConfirmed(wrapper);
    await finishSpeechRun(wrapper, onSpeak, 1);
    expect(onSpeak.mock.calls.map(call => call[0])).toEqual([candidates[0]]);
    findPatientAction(wrapper, PATIENT_ACTION_IDS.save).simulate('click');
    expect(onSavePhrase).toHaveBeenLastCalledWith(
      expect.objectContaining({ sentence: '我痛。' })
    );
    expect(onGenerateAiSentences).not.toHaveBeenCalled();
    wrapper.unmount();
  });

  test('keeps local order without a request and lets the user reject both choices', async () => {
    const onContinueClarification = jest.fn();
    const wrapper = mount(<ExpressionLoopPanel {...props}
      output={ambiguousOutput}
      aiAvailable
      onContinueClarification={onContinueClarification}
      onGenerateAiSentences={onGenerateAiSentences} />);
    await act(async () => { findPatientAction(wrapper, PATIENT_ACTION_IDS.improve).prop('onClick')(); });
    wrapper.update();
    expect(wrapper.find('button.CommunicationSupportPanel__candidate').map(node => node.text()))
      .toEqual(['我想喝水。', '请把水递给我。']);
    expect(onGenerateAiSentences).not.toHaveBeenCalled();
    wrapper.find('button').filterWhere(node => node.text() === '都不是／继续澄清').simulate('click');
    expect(onContinueClarification).toHaveBeenCalledTimes(1);
    expect(onAppendHistory).not.toHaveBeenCalled();
    expect(onSpeak).not.toHaveBeenCalled();
    expect(onApplyOutput).not.toHaveBeenCalled();
    wrapper.unmount();
  });

  test('keeps local candidates and explains a monthly AI quota', async () => {
    onGenerateAiSentences.mockRejectedValue({
      response: {
        status: 429,
        data: {
          error: { code: 'COMMUNICATION_MONTHLY_QUOTA_EXCEEDED' }
        }
      }
    });
    const wrapper = mount(
      <ExpressionLoopPanel
        {...props}
        output={ambiguousOutput}
        conversationContext={{ turns: [{ direction: 'receive', text: '你想喝什么？' }] }} aiAvailable
        onGenerateAiSentences={onGenerateAiSentences}
      />
    );

    await act(async () => {
      findPatientAction(wrapper, PATIENT_ACTION_IDS.improve).simulate('click');
      await Promise.resolve();
    });
    wrapper.update();

    expect(wrapper.text()).toContain('本月 AI 增强额度已用完');
    expect(wrapper.text()).toContain('我水。');
    expect(wrapper.text()).not.toContain(
      'COMMUNICATION_MONTHLY_QUOTA_EXCEEDED'
    );
  });

  test('previews a single local result without starting speech or confirming it', () => {
    const wrapper = mount(<ExpressionLoopPanel {...props}
      output={[{ id: 'drink', label: '我要喝水', image: '/drink.png' }]} />);
    wrapper.find('button').filterWhere(node => node.text() === '全屏查看').simulate('click');
    const preview = wrapper.find('CommunicationPlaybackDialog');
    expect(preview.prop('candidates')).toEqual([
      {
        text: '我要喝水。',
        label: undefined,
        literalPictures: [{ token: '我要喝水', image: '/drink.png' }]
      }
    ]);
    expect(preview.prop('open')).toBe(true);
    expect(onSpeak).not.toHaveBeenCalled();
    expect(onAppendHistory).not.toHaveBeenCalled();
    act(() => preview.prop('onClose')());
    wrapper.update();
    expect(wrapper.find('CommunicationPlaybackDialog').prop('open')).toBe(false);
    wrapper.unmount();
  });

  test('keeps the local sentence first and saves the explicitly reviewed online choice', async () => {
    const candidates = ['我水。', ...onlineChoices];
    onGenerateAiSentences.mockResolvedValue({
      candidates: onlineChoices,
      provider: 'synthetic-ai'
    });
    const wrapper = mount(
      <ExpressionLoopPanel
        {...props}
        output={ambiguousOutput}
        conversationContext={{ turns: [{ direction: 'receive', text: '你想喝什么？' }] }} aiAvailable
        onGenerateAiSentences={onGenerateAiSentences}
      />
    );
    await act(async () => {
      findPatientAction(wrapper, PATIENT_ACTION_IDS.improve).simulate('click');
    });
    wrapper.update();
    const readCandidates = () =>
      wrapper
        .find('button.CommunicationSupportPanel__candidate')
        .map(node => node.text());
    expect(readCandidates()).toEqual(onlineChoices);
    wrapper.find('button').filterWhere(node => node.text() === '全屏查看').simulate('click');
    const preview = wrapper.find('CommunicationPlaybackDialog');
    expect(preview.prop('referenceText')).toBe(candidates[0]);
    expect(preview.prop('candidates')).toMatchObject([
      ...onlineChoices.map(text => ({ text, label: 'AI 建议' }))
    ]);
    expect(preview.prop('candidates')[0].pictureOption).toMatchObject({ needsAssistance: true });
    expect(onSpeak).not.toHaveBeenCalled();
    expect(onAppendHistory).not.toHaveBeenCalled();
    act(() => preview.prop('onClose')());
    wrapper.update();
    expect(readCandidates()).toEqual(onlineChoices);
    expect(onGenerateAiSentences.mock.calls[0][0].candidateCount).toBe(2);
    expect(findPatientAction(wrapper, PATIENT_ACTION_IDS.playAll).prop('disabled')).toBe(true);
    expect(findPatientAction(wrapper, PATIENT_ACTION_IDS.confirm).prop('disabled')).toBe(true);
    expect(onSpeak).not.toHaveBeenCalled();
    wrapper
      .find('button.CommunicationSupportPanel__candidate')
      .at(0)
      .simulate('click');
    expect(onSpeak).not.toHaveBeenCalled();
    findPatientAction(wrapper, PATIENT_ACTION_IDS.confirm).simulate('click');
    wrapper.update().find('button[data-confirm-source="self"]').simulate('click');
    wrapper.update();
    wrapper.find('ForwardRef(Button)').filterWhere(node => node.text() === '播报已选句').first().simulate('click');
    await finishSpeechRun(wrapper, onSpeak, 1);
    expect(onSpeak.mock.calls[0][0]).toBe(onlineChoices[0]);
    findPatientAction(wrapper, PATIENT_ACTION_IDS.save).simulate('click');
    expect(onAppendHistory).toHaveBeenLastCalledWith(
      expect.objectContaining({
        sentence: candidates[1],
        candidateSentences: candidates,
        output: ambiguousOutput
      })
    );
    expect(onSavePhrase).toHaveBeenLastCalledWith(
      expect.objectContaining({ sentence: candidates[1], output: ambiguousOutput })
    );
    expect(onGenerateAiSentences).toHaveBeenCalledTimes(1);
    wrapper.unmount();
  });

  test('rejects duplicate clicks and never autoplays unresolved online choices', async () => {
    jest.useFakeTimers();
    let resolveAi;
    onGenerateAiSentences.mockImplementation(
      () =>
        new Promise(resolve => {
          resolveAi = resolve;
        })
    );
    const wrapper = mount(
      <ExpressionLoopPanel
        {...props}
        output={ambiguousOutput}
        conversationContext={{ turns: [{ direction: 'receive', text: '你想喝什么？' }] }} aiAvailable
        candidateAutoplayDelaySeconds={5}
        onGenerateAiSentences={onGenerateAiSentences}
      />
    );
    try {
      const generate = findPatientAction(
        wrapper,
        PATIENT_ACTION_IDS.improve
      ).prop('onClick');
      act(() => {
        generate();
        generate();
      });
      expect(onGenerateAiSentences).toHaveBeenCalledTimes(1);
      await act(async () => {
        jest.advanceTimersByTime(6000);
      });
      wrapper.update();
      expect(wrapper.text()).not.toContain('秒无操作后自动播报');
      expect(onSpeak).not.toHaveBeenCalled();
      await act(async () => {
        resolveAi({ candidates: onlineChoices });
      });
      wrapper.update();
      expect(wrapper.text()).not.toContain('5 秒无操作后自动播报');
      await act(async () => {
        jest.advanceTimersByTime(4999);
      });
      expect(onSpeak).not.toHaveBeenCalled();
      await act(async () => {
        jest.advanceTimersByTime(1);
      });
      expect(onSpeak).not.toHaveBeenCalled();
    } finally {
      wrapper.unmount();
      jest.useRealTimers();
    }
  });

  test('does not let a late AI result replace a manual choice, confirmation or favorite', async () => {
    let resolveAi;
    onGenerateAiSentences.mockImplementation(() => new Promise(resolve => { resolveAi = resolve; }));
    const wrapper = mount(
      <ExpressionLoopPanel
        {...props}
        output={ambiguousOutput}
        conversationContext={{ turns: [{ direction: 'receive', text: '你想喝什么？' }] }} aiAvailable
        onGenerateAiSentences={onGenerateAiSentences}
      />
    );
    act(() => {
      findPatientAction(wrapper, PATIENT_ACTION_IDS.improve).simulate('click');
    });
    expect(wrapper.text()).toContain('原图词 · 待澄清');
    expect(wrapper.find('button.CommunicationSupportPanel__candidate').length).toBe(0);
    expect(findPatientAction(wrapper, PATIENT_ACTION_IDS.confirm).prop('disabled')).toBe(true);
    expect(findPatientAction(wrapper, PATIENT_ACTION_IDS.save).prop('disabled')).toBe(true);
    wrapper.find('#expression-partner-wording').simulate('change', { target: { value: onlineChoices[0] } });
    wrapper.find('form').filterWhere(form => form.find('#expression-partner-wording').length > 0)
      .simulate('submit', { preventDefault() {} });
    wrapper.find('ForwardRef(Button)').filterWhere(node => node.text() === '播报已选句').first().simulate('click');
    expect(onSpeak).not.toHaveBeenCalled();
    findPatientAction(wrapper, PATIENT_ACTION_IDS.confirm).simulate('click');
    wrapper.update().find('button[data-confirm-source="self"]').simulate('click');
    findPatientAction(wrapper, PATIENT_ACTION_IDS.save).simulate('click');
    await act(async () => {
      resolveAi({ candidates: [onlineChoices[1]] });
    });
    wrapper.update();
    expect(wrapper.text()).not.toContain(onlineChoices[1]);
    expect(
      wrapper.find('button.CommunicationSupportPanel__candidate--active').text()
    ).toBe(onlineChoices[0]);
    expect(onSavePhrase).toHaveBeenLastCalledWith(
      expect.objectContaining({ sentence: onlineChoices[0] })
    );
    expect(onAppendHistory).toHaveBeenCalledTimes(1);
    wrapper.unmount();
  });

  test('shows one local sentence offline and cancels autoplay on keyboard confirmation', async () => {
    jest.useFakeTimers();
    const wrapper = mount(
      <ExpressionLoopPanel
        {...props}
        output={['我', '需要', '我的', '耳机'].map((label, index) => ({ id: String(index), label }))}
        candidateAutoplayDelaySeconds={5}
        onGenerateAiSentences={onGenerateAiSentences}
      />
    );
    try {
      expect(
        findPatientAction(wrapper, PATIENT_ACTION_IDS.improve).prop('label')
      ).toBe('整理成一句话');
      findPatientAction(wrapper, PATIENT_ACTION_IDS.improve).simulate('click');
      expect(
        wrapper.find('button.CommunicationSupportPanel__candidate').map(node => node.text())
      ).toEqual(['我需要我的耳机。']);
      expect(onGenerateAiSentences).not.toHaveBeenCalled();
      confirmCandidate(wrapper);
      await act(async () => {
        jest.advanceTimersByTime(5000);
      });
      expect(onSpeak).not.toHaveBeenCalled();
      expect(onAppendHistory).toHaveBeenLastCalledWith(
        expect.objectContaining({ sentence: '我需要我的耳机。' })
      );
    } finally {
      wrapper.unmount();
      jest.useRealTimers();
    }
  });

  test('recovers when the speech engine never reports completion', async () => {
    jest.useFakeTimers();
    const stalledSpeak = jest.fn();
    const wrapper = mount(
      <ExpressionLoopPanel {...props} onSpeak={stalledSpeak} />
    );

    try {
      confirmCandidate(wrapper);
      replayConfirmed(wrapper);

      expect(stalledSpeak).toHaveBeenCalledTimes(1);

      await act(async () => {
        jest.advanceTimersByTime(12000);
        await Promise.resolve();
        await Promise.resolve();
      });
      wrapper.update();

      expect(wrapper.text()).toContain(
        '暂时无法播放声音，可让身边的人看图'
      );
      expect(wrapper.find('a[href="/settings/speech"]').exists()).toBe(true);
      expect(stalledSpeak).toHaveBeenCalledTimes(1);
    } finally {
      wrapper.unmount();
      jest.useRealTimers();
    }
  });

  test('loads a saved sentence with a picture mismatch and blocks confirmation', () => {
    const savedPhrase = {
      sentence: '请帮我喝一点水。',
      output
    };
    const wrapper = mount(
      <ExpressionLoopPanel {...props} savedPhrases={[savedPhrase]} />
    );

    wrapper
      .find('ForwardRef(Button)')
      .filterWhere(node => node.text() === '重用')
      .first()
      .simulate('click');
    wrapper.update();

    expect(onApplyOutput).toHaveBeenCalledWith(output);
    expect(wrapper.text()).toContain('请帮我喝一点水。');

    confirmCandidate(wrapper);

    expect(onAppendHistory).not.toHaveBeenCalled();
    expect(onSpeak).not.toHaveBeenCalled();
  });

  test('plays a saved phrase in one tap without replacing the current output', async () => {
    const savedPhrase = {
      id: 'phrase-water',
      sentence: '想水。',
      output
    };
    const wrapper = mount(
      <ExpressionLoopPanel {...props} savedPhrases={[savedPhrase]} />
    );

    wrapper
      .find('ForwardRef(Button)')
      .filterWhere(node => node.text() === '一键播报')
      .first()
      .simulate('click');

    let playbackDialog = wrapper.find('CommunicationPlaybackDialog').first();
    expect(playbackDialog.prop('open')).toBe(true);
    expect(playbackDialog.prop('item')).toBe(savedPhrase);
    expect(
      wrapper.find('img.CommunicationSupportPanel__playbackImage')
    ).toHaveLength(2);
    await finishSpeechRun(wrapper, onSpeak, 1);

    expect(onUseSavedPhrase).toHaveBeenCalledWith(savedPhrase);
    expect(onApplyOutput).not.toHaveBeenCalled();
    expect(onSpeak).toHaveBeenCalledWith(
      '想水。',
      expect.any(Function),
      savedPhrase.output
    );

    let replayPromise;
    playbackDialog = wrapper.find('CommunicationPlaybackDialog').first();
    await act(async () => {
      replayPromise = playbackDialog.prop('onReplay')();
      await Promise.resolve();
    });
    expect(onSpeak).toHaveBeenCalledTimes(2);
    await act(async () => {
      onSpeak.mock.calls[1][1]();
      await replayPromise;
    });
    wrapper.update();

    act(() => {
      wrapper
        .find('CommunicationPlaybackDialog')
        .first()
        .prop('onClose')();
    });
    wrapper.update();

    expect(
      wrapper
        .find('CommunicationPlaybackDialog')
        .first()
        .prop('open')
    ).toBe(false);
    expect(onUseSavedPhrase).toHaveBeenCalledTimes(1);
    expect(onApplyOutput).not.toHaveBeenCalled();
  });

  test('N32: opening clarification, stale partner resubmit, stale confirm, and clarification replies never overwrite rejection', async () => {
    const onContinueClarification = jest.fn();
    const onClarificationAdoptedHandled = jest.fn();
    const wrapper = mount(
      <ExpressionLoopPanel
        {...props}
        output={ambiguousOutput}
        partnerClarification
        onContinueClarification={onContinueClarification}
        onClarificationAdoptedHandled={onClarificationAdoptedHandled}
      />
    );
    try {
      // Open sentence tools and propose a partner wording.
      wrapper.find('button[aria-controls="expression-sentence-tools"]').simulate('click');
      wrapper.find('#expression-partner-wording').simulate('change', { target: { value: '我想喝水。' } });
      const partnerForm = wrapper.find('form').filterWhere(form => form.find('#expression-partner-wording').exists());
      const staleFormSubmit = partnerForm.prop('onSubmit');
      partnerForm.simulate('submit', { preventDefault() {} });
      wrapper.update();

      // Open 4-button confirmation attribution and capture a stale self-confirm handler.
      findPatientAction(wrapper, PATIENT_ACTION_IDS.confirm).simulate('click');
      wrapper.update();
      const staleSelfConfirm = wrapper.find('button[data-confirm-source="self"]').prop('onClick');

      // Reject all candidates ("都不对").
      findPatientAction(wrapper, PATIENT_ACTION_IDS.notUnderstood).simulate('click');
      wrapper.update();
      expect(wrapper.text()).toContain('已停止这组候选');
      expect(wrapper.find('button.CommunicationSupportPanel__candidate')).toHaveLength(0);
      expect(wrapper.find('#expression-partner-wording').exists()).toBe(false);

      // Opening clarification must NOT auto-replace the rejected group.
      act(() => {
        wrapper.setProps({ clarificationActive: true });
      });
      wrapper.update();
      expect(wrapper.find('button.CommunicationSupportPanel__candidate')).toHaveLength(0);
      expect(wrapper.text()).toContain('已停止这组候选');

      // Stale partner form resubmit and stale confirmation handler must NOT clear rejection or write history.
      act(() => {
        staleFormSubmit({ preventDefault() {} });
        staleSelfConfirm({ preventDefault() {} });
      });
      wrapper.update();
      expect(wrapper.find('button.CommunicationSupportPanel__candidate')).toHaveLength(0);
      expect(onAppendHistory).not.toHaveBeenCalled();

      // Blocked clarification reply is consumed without overwriting rejection and will not replay after manual undo.
      act(() => {
        wrapper.setProps({
          clarificationAdoptedChoice: { requestId: 'blocked-reply-1', sentence: '水洒了。' }
        });
      });
      wrapper.update();
      expect(onClarificationAdoptedHandled).toHaveBeenCalledWith('blocked-reply-1');
      expect(wrapper.find('button.CommunicationSupportPanel__candidate')).toHaveLength(0);
      expect(onAppendHistory).not.toHaveBeenCalled();

      // Explicit manual undo restores only the prior candidate without replaying the blocked reply.
      findPatientAction(wrapper, PATIENT_ACTION_IDS.undo).simulate('click');
      wrapper.update();
      expect(wrapper.find('button.CommunicationSupportPanel__candidate').map(n => n.text())).toEqual(['我想喝水。']);
      expect(onAppendHistory).not.toHaveBeenCalled();
    } finally {
      wrapper.unmount();
    }
  });

  test('N33 & N36: four-button confirmation attribution records honest evidence, uses GroupIcon+CheckIcon (never PanTool), and renders literalPictures in single-sentence zoom', () => {
    const saltOutput = [
      { id: 'take', label: '拿', image: '/symbols/take.svg' },
      { id: 'salt', label: '盐', image: '/symbols/salt.svg' }
    ];
    const wrapper = mount(<ExpressionLoopPanel {...props} output={saltOutput} />);
    try {
      // N36: single-sentence fullscreen preview renders .CommunicationSupportPanel__literalPreview with both card images.
      wrapper.find('button').filterWhere(node => node.text() === '全屏查看').simulate('click');
      wrapper.update();
      const literalPreview = wrapper.find('.CommunicationSupportPanel__literalPreview');
      expect(literalPreview.exists()).toBe(true);
      expect(literalPreview.find('img').map(img => img.prop('src'))).toEqual([
        '/symbols/take.svg',
        '/symbols/salt.svg'
      ]);
      act(() => {
        wrapper.find('CommunicationPlaybackDialog').first().prop('onClose')();
      });
      wrapper.update();

      // N33: clicking confirm opens the 4-button .ExpressionSources group without writing history yet.
      findPatientAction(wrapper, PATIENT_ACTION_IDS.confirm).simulate('click');
      wrapper.update();
      const sources = wrapper.find('.ExpressionSources[role="group"]');
      expect(sources.exists()).toBe(true);
      expect(sources.find('button[data-confirm-source]').map(b => b.prop('data-confirm-source'))).toEqual([
        'self',
        'unsure',
        'pointing',
        'gesture'
      ]);
      expect(onAppendHistory).not.toHaveBeenCalled();

      // N36: gesture consent button uses GroupIcon + CheckIcon and NEVER PanTool.
      const gestureBtn = sources.find('button[data-confirm-source="gesture"]');
      expect(gestureBtn.text()).toContain('手势同意');
      expect(gestureBtn.find('svg')).toHaveLength(2);
      expect(gestureBtn.debug()).not.toContain('PanTool');

      // Clicking "unsure" ("再看看") dismisses attribution without confirming or logging history.
      sources.find('button[data-confirm-source="unsure"]').simulate('click');
      wrapper.update();
      expect(wrapper.find('.ExpressionSources').exists()).toBe(false);
      expect(onAppendHistory).not.toHaveBeenCalled();

      // Re-open and confirm via "gesture" -> partner-recorded gesture evidence, never impersonating self.
      findPatientAction(wrapper, PATIENT_ACTION_IDS.confirm).simulate('click');
      wrapper.update();
      wrapper.find('button[data-confirm-source="gesture"]').simulate('click');
      wrapper.update();

      expect(onAppendHistory).toHaveBeenCalledTimes(1);
      expect(onAppendHistory).toHaveBeenLastCalledWith(
        expect.objectContaining({
          sentence: '拿盐。',
          recordStatus: 'confirmed',
          confirmationEvidence: {
            operator: 'partner',
            basis: 'gesture',
            proposal: 'local',
            identityVerified: false
          }
        })
      );
    } finally {
      wrapper.unmount();
    }
  });
});

test('saved play and replay with an omitted negation never reach speech', async () => {
  const speak = jest.fn();
  const item = { id: 'mismatched', sentence: '不要喝水', output: [{ id: 'drink', label: '喝水' }] };
  const wrapper = mount(<ExpressionLoopPanel boards={[]} output={[]} savedPhrases={[item]}
    onApplyOutput={jest.fn()} onSpeak={speak} onCancelSpeech={jest.fn()} onPictogramUsed={jest.fn()}
    onSavePhrase={jest.fn()} onAppendHistory={jest.fn()} onUseSavedPhrase={jest.fn()} />);
  await act(async () => wrapper.find('ForwardRef(Button)').filterWhere(node => node.text() === '一键播报').first().prop('onClick')());
  wrapper.update();
  expect(wrapper.find('CommunicationPlaybackDialog').first().prop('statusLabel')).toContain('图片与原句未完整对应');
  await act(async () => wrapper.find('CommunicationPlaybackDialog').first().prop('onReplay')());
  expect(speak).not.toHaveBeenCalled();
  wrapper.unmount();
});

describe('H26 / S05 first-card suggestions and default-off timed auto-read', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.clearAllTimers();
    jest.useRealTimers();
  });

  function makeDrinkBoards() {
    return [
      createBoardDTO({
        id: 'core',
        name: '核心',
        tiles: [
          { id: 'dont-want', label: '不要', tuyujiaCategory: 'core' },
          { id: 'give-me', label: '递给我', image: '/symbols/tuyujia/hand-to-me.svg', tuyujiaCategory: 'action' }
        ]
      }),
      createBoardDTO({
        id: 'drinks',
        name: '饮品',
        tiles: [
          { id: 'drink', label: '喝', tuyujiaCategory: 'drink' },
          { id: 'water', label: '水', tuyujiaCategory: 'drink' },
          { id: 'tea', label: '茶', tuyujiaCategory: 'drink' },
          { id: 'milk', label: '牛奶', tuyujiaCategory: 'drink' },
          {
            id: 'i-want-1',
            label: '我想',
            labelKey: 'cboard.symbol.iWant',
            image: '/symbols/want.svg',
            tuyujiaCategory: 'drink'
          },
          {
            id: 'i-want-2',
            label: '我想',
            labelKey: 'cboard.symbol.iWant',
            image: '/symbols/want.svg',
            tuyujiaCategory: 'drink'
          }
        ]
      })
    ];
  }

  test('H26 shows collapsible cross-category suggestions on the first card without opening picture tools', () => {
    const boards = makeDrinkBoards();
    const drinkTile = boards[1].tiles[0];
    const onApplyOutput = jest.fn();
    const onPictogramUsed = jest.fn();
    const onSpeak = jest.fn();

    const wrapper = mount(
      <ExpressionLoopPanel
        output={[drinkTile]}
        boards={boards}
        activeBoardId="drinks"
        pictogramOrdering={{}}
        savedPhrases={[]}
        onApplyOutput={onApplyOutput}
        onPictogramUsed={onPictogramUsed}
        onSpeak={onSpeak}
        onCancelSpeech={jest.fn()}
        onSavePhrase={jest.fn()}
        onAppendHistory={jest.fn()}
        conversationSessionId="s-h26"
      />
    );

    // Picture tools stay closed by default, yet suggestions are directly visible.
    expect(wrapper.find('#expression-picture-tools').prop('hidden')).toBe(true);
    const suggestionStrip = wrapper.find(
      '[data-testid="expression-pictogram-suggestions"]'
    );
    expect(suggestionStrip.exists()).toBe(true);
    const labels = suggestionStrip
      .find('button.CommunicationSupportPanel__pictogramSuggestion')
      .map(node => node.text());
    expect(labels.slice(0, 3)).toEqual(['水', '茶', '牛奶']);
    expect(suggestionStrip.find('button.CommunicationSupportPanel__pictogramSuggestion').at(0)
      .find('img').prop('src')).toBe('/symbols/mulberry/water.svg');
    expect(suggestionStrip.find('button.CommunicationSupportPanel__suggestionToggle')
      .find('svg[data-patient-icon="chevronUp"]').exists()).toBe(true);
    expect(labels).not.toContain('不要');
    expect(labels).not.toContain('我想');

    // Displaying candidates never inserts, counts usage, or speaks.
    expect(onApplyOutput).not.toHaveBeenCalled();
    expect(onPictogramUsed).not.toHaveBeenCalled();
    expect(onSpeak).not.toHaveBeenCalled();

    // User can collapse and re-expand the fixed candidate strip.
    suggestionStrip
      .find('button.CommunicationSupportPanel__suggestionToggle')
      .simulate('click');
    wrapper.update();
    expect(
      wrapper.find('button.CommunicationSupportPanel__pictogramSuggestion')
    ).toHaveLength(0);
    expect(wrapper.find('button.CommunicationSupportPanel__suggestionToggle')
      .find('svg[data-patient-icon="chevronDown"]').exists()).toBe(true);
    wrapper
      .find('button.CommunicationSupportPanel__suggestionToggle')
      .simulate('click');
    wrapper.update();
    expect(
      wrapper.find('button.CommunicationSupportPanel__pictogramSuggestion')
    ).toHaveLength(labels.length);

    // Tapping a suggestion appends only that tile in exact order.
    const waterTile = boards[1].tiles[1];
    wrapper.setProps({ output: [waterTile] });
    wrapper.update();
    wrapper
      .find('button.CommunicationSupportPanel__pictogramSuggestion')
      .filterWhere(node => node.text() === '不要')
      .first()
      .simulate('click');
    expect(onPictogramUsed).toHaveBeenCalledWith('core', 'dont-want');
    expect(onApplyOutput).toHaveBeenCalledWith([waterTile, boards[0].tiles[0]]);
    wrapper.unmount();
  });

  test('keeps the mobile suggestion cards outside the scrollable expression workspace', () => {
    const boards = makeDrinkBoards();
    const water = boards[1].tiles[1];
    const dock = document.createElement('div');
    const onApplyOutput = jest.fn();
    const wrapper = mount(
      <ExpressionLoopPanel active suggestionDock={dock} output={[water]}
        boards={boards} activeBoardId="drinks" onApplyOutput={onApplyOutput} onPictogramUsed={jest.fn()}
        onSpeak={jest.fn()} onCancelSpeech={jest.fn()} onSavePhrase={jest.fn()}
        onAppendHistory={jest.fn()} />
    );
    try {
      const rail = dock.querySelector('.CommunicationSupportPanel__suggestionList');
      expect(rail.tabIndex).toBe(0);
      const choice = [...rail.querySelectorAll('button')].find(node => node.textContent === '递给我');
      expect(choice.querySelector('img').getAttribute('src')).toBe('/symbols/tuyujia/hand-to-me.svg');
      expect(wrapper.getDOMNode().contains(choice)).toBe(false);
      wrapper.find('button.CommunicationSupportPanel__pictogramSuggestion')
        .filterWhere(node => node.text() === '递给我').simulate('click');
      expect(onApplyOutput).toHaveBeenCalledWith([water, boards[0].tiles[1]]);
    } finally {
      wrapper.unmount();
    }
  });

  test('S05 auto-read stays off by default even with legacy candidateAutoplayDelaySeconds', () => {
    const boards = makeDrinkBoards();
    const onSpeak = jest.fn();
    const onAppendHistory = jest.fn();
    const wrapper = mount(
      <ExpressionLoopPanel
        output={[]}
        boards={boards}
        activeBoardId="drinks"
        pictogramOrdering={{}}
        savedPhrases={[]}
        onApplyOutput={jest.fn()}
        onPictogramUsed={jest.fn()}
        onSpeak={onSpeak}
        onCancelSpeech={jest.fn()}
        onSavePhrase={jest.fn()}
        onAppendHistory={onAppendHistory}
        conversationSessionId="s-s05-off"
        candidateAutoplayDelaySeconds={5}
      />
    );

    wrapper.setProps({ output: [{ id: 'me', label: '我' }] });
    wrapper.update();
    act(() => {
      jest.advanceTimersByTime(60000);
    });
    expect(onSpeak).not.toHaveBeenCalled();
    expect(onAppendHistory).not.toHaveBeenCalled();
    wrapper.unmount();
  });

  test('S05 when explicitly enabled resets on append and speaks selected tiles in order without confirming', async () => {
    const onSpeak = jest.fn((text, done) => {
      if (done) done();
    });
    const onAppendHistory = jest.fn();
    const onSavePhrase = jest.fn();
    const onShareExpression = jest.fn();
    const wrapper = mount(
      <ExpressionLoopPanel
        output={[]}
        boards={makeDrinkBoards()}
        activeBoardId="drinks"
        pictogramOrdering={{}}
        savedPhrases={[]}
        onApplyOutput={jest.fn()}
        onPictogramUsed={jest.fn()}
        onSpeak={onSpeak}
        onCancelSpeech={jest.fn()}
        onSavePhrase={onSavePhrase}
        onAppendHistory={onAppendHistory}
        onShareExpression={onShareExpression}
        conversationSessionId="s-s05-on"
        selectedTileAutoReadEnabled
        selectedTileAutoReadDelaySeconds={5}
      />
    );

    const me = { id: 'me', label: '我' };
    const water = { id: 'water', label: '水' };
    act(() => {
      wrapper.setProps({ output: [me] });
    });
    wrapper.update();
    expect(
      wrapper.find('[data-testid="selected-tile-auto-read-status"]').exists()
    ).toBe(true);

    act(() => {
      jest.advanceTimersByTime(3000);
    });
    expect(onSpeak).not.toHaveBeenCalled();

    // Appending a second tile resets the full 5s timer.
    act(() => {
      wrapper.setProps({ output: [me, water] });
    });
    wrapper.update();
    act(() => {
      jest.advanceTimersByTime(3000);
    });
    expect(onSpeak).not.toHaveBeenCalled();

    await act(async () => {
      jest.advanceTimersByTime(2000);
      await Promise.resolve();
    });
    await act(async () => {
      await Promise.resolve();
    });
    expect(onSpeak.mock.calls.map(call => call[0])).toEqual(['我', '水']);
    expect(onAppendHistory).not.toHaveBeenCalled();
    expect(onSavePhrase).not.toHaveBeenCalled();
    expect(onShareExpression).not.toHaveBeenCalled();
    wrapper.unmount();
  });

  test('S05 cancels cleanly on backspace, clear, board switch, emergency, manual cancel and unmount', () => {
    const onSpeak = jest.fn();
    const onCancelSpeech = jest.fn();
    const me = { id: 'me', label: '我' };
    const water = { id: 'water', label: '水' };
    const makeWrapper = sessionId =>
      mount(
        <ExpressionLoopPanel
          output={[]}
          boards={makeDrinkBoards()}
          activeBoardId="drinks"
          pictogramOrdering={{}}
          savedPhrases={[]}
          onApplyOutput={jest.fn()}
          onPictogramUsed={jest.fn()}
          onSpeak={onSpeak}
          onCancelSpeech={onCancelSpeech}
          onSavePhrase={jest.fn()}
          onAppendHistory={jest.fn()}
          conversationSessionId={sessionId}
          selectedTileAutoReadEnabled
          selectedTileAutoReadDelaySeconds={5}
        />
      );

    // Backspace cancels.
    const w1 = makeWrapper('s-bs');
    act(() => {
      w1.setProps({ output: [me] });
      w1.setProps({ output: [me, water] });
      w1.setProps({ output: [me] });
      jest.advanceTimersByTime(10000);
    });
    expect(onSpeak).not.toHaveBeenCalled();
    w1.unmount();

    // Clear cancels.
    const w2 = makeWrapper('s-clr');
    act(() => {
      w2.setProps({ output: [me] });
      w2.setProps({ output: [] });
      jest.advanceTimersByTime(10000);
    });
    expect(onSpeak).not.toHaveBeenCalled();
    w2.unmount();

    // Board switch cancels.
    const w3 = makeWrapper('s-brd');
    act(() => {
      w3.setProps({ output: [me] });
      w3.setProps({ activeBoardId: 'core' });
      jest.advanceTimersByTime(10000);
    });
    expect(onSpeak).not.toHaveBeenCalled();
    w3.unmount();

    // Emergency cancels.
    const w4 = makeWrapper('s-emg');
    act(() => {
      w4.setProps({ output: [me] });
      w4.setProps({ emergencyActive: true });
      jest.advanceTimersByTime(10000);
    });
    expect(onSpeak).not.toHaveBeenCalled();
    w4.unmount();

    // Manual cancel button cancels.
    const w5 = makeWrapper('s-can');
    act(() => {
      w5.setProps({ output: [me] });
    });
    w5.update();
    w5.find('[data-testid="selected-tile-auto-read-status"] button')
      .filterWhere(node => node.text().includes('取消本次自动朗读'))
      .first()
      .simulate('click');
    act(() => {
      jest.advanceTimersByTime(10000);
    });
    expect(onSpeak).not.toHaveBeenCalled();
    w5.unmount();

    // Unmount cancels pending timer with zero leak.
    const w6 = makeWrapper('s-unm');
    act(() => {
      w6.setProps({ output: [me] });
    });
    w6.unmount();
    act(() => {
      jest.advanceTimersByTime(10000);
    });
    expect(onSpeak).not.toHaveBeenCalled();
  });

  test('S05 pauses on patient interaction and resumes cleanly', async () => {
    const onSpeak = jest.fn((text, done) => {
      if (done) done();
    });
    const wrapper = mount(
      <ExpressionLoopPanel
        output={[]}
        boards={makeDrinkBoards()}
        activeBoardId="drinks"
        pictogramOrdering={{}}
        savedPhrases={[]}
        onApplyOutput={jest.fn()}
        onPictogramUsed={jest.fn()}
        onSpeak={onSpeak}
        onCancelSpeech={jest.fn()}
        onSavePhrase={jest.fn()}
        onAppendHistory={jest.fn()}
        conversationSessionId="s-pause"
        selectedTileAutoReadEnabled
        selectedTileAutoReadDelaySeconds={5}
      />
    );

    act(() => {
      wrapper.setProps({ output: [{ id: 'no', label: '不要' }] });
    });
    wrapper.update();
    act(() => {
      jest.advanceTimersByTime(2000);
    });
    wrapper
      .find('.CommunicationSupportPanel__content--expression')
      .simulate('mouseDown');
    wrapper.update();
    expect(
      wrapper.find('[data-testid="selected-tile-auto-read-status"]').text()
    ).toContain('已暂停');

    act(() => {
      jest.advanceTimersByTime(20000);
    });
    expect(onSpeak).not.toHaveBeenCalled();

    wrapper
      .find('[data-testid="selected-tile-auto-read-status"] button')
      .filterWhere(node => node.text().includes('继续等待'))
      .first()
      .simulate('click');
    await act(async () => {
      jest.advanceTimersByTime(3000);
      await Promise.resolve();
    });
    expect(onSpeak.mock.calls.map(call => call[0])).toEqual(['不要']);
    wrapper.unmount();
  });
});
