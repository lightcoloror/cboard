import React from 'react';
import { mount } from 'enzyme';
import { act } from 'react-dom/test-utils';
import ExpressionLoopPanel from './ExpressionLoopPanel.component';
import ReceiverLoopPanel from './ReceiverLoopPanel.component';
import { normalizePictogramOrderingState } from '../../../common/communicationSupport/pictogramOrdering';
import { createBoardDTO } from '../../../common/communicationSupport/dto';
import { buildPersonalPictogramTileDTO } from '../../../common/communicationSupport/pictogramMetadataSuggestion';
import { PATIENT_ACTION_IDS } from '../../../common/communicationSupport/patientActionLanguage';
import PatientActionButton from './PatientActionButton.component';

function findPatientAction(wrapper, action) {
  return wrapper
    .find(PatientActionButton)
    .filterWhere(node => node.prop('action') === action)
    .first();
}

const boards = [
  createBoardDTO({
    id: 'core',
    name: '核心',
    tiles: [
      { id: 'me', label: '我', image: '/me.png' },
      { id: 'drink', label: '喝', image: '/drink.png', tuyujiaCategory: 'drink' },
      { id: 'water', label: '水', image: '/water.png', tuyujiaCategory: 'drink' },
      { id: 'cup', label: '水杯', image: '/cup.png', tuyujiaCategory: 'drink' },
      { id: 'nav', label: '更多', loadBoardId: 'other' },
      {
        ...buildPersonalPictogramTileDTO({
          id: 'private-p',
          boardId: 'core',
          category: 'people',
          label: '合成林安',
          image: 'private://secret.png'
        }),
        personId: 'secret-p1',
        communicationCategory: 'people'
      }
    ]
  })
];

const ambiguousOutput = [
  { id: 'me', label: '我', image: '/me.png' },
  { id: 'water', label: '水', image: '/water.png' }
];

function baseExpressionProps(overrides = {}) {
  return {
    boards,
    activeBoardId: 'core',
    pictogramOrdering: normalizePictogramOrderingState(),
    output: ambiguousOutput,
    onApplyOutput: jest.fn(),
    onPictogramUsed: jest.fn(),
    onSpeak: jest.fn(),
    onCancelSpeech: jest.fn(),
    onSavePhrase: jest.fn(),
    onAppendHistory: jest.fn(),
    conversationSessionId: 'session-phase123',
    candidateAutoplayDelaySeconds: 0,
    ...overrides
  };
}

describe('AI phase 1/2/3 component integration', () => {
  afterEach(() => {
    jest.useRealTimers();
    localStorage.clear();
  });

  test('phase 1: ReceiverLoopPanel aborts AI resegmentation at 1.5s soft timeout and keeps local segmentation', async () => {
    jest.useFakeTimers();
    let capturedSignal;
    const onAiResegment = jest.fn((_req, options) => {
      capturedSignal = options.signal;
      return new Promise(() => {});
    });
    const wrapper = mount(
      <ReceiverLoopPanel
        boards={boards}
        intl={null}
        onApplyOutput={jest.fn()}
        onJumpBoard={jest.fn()}
        historyItems={[]}
        aiAvailable
        onAiResegment={onAiResegment}
      />
    );
    const textField = wrapper.find('ForwardRef(TextField)').at(0);
    await act(async () => {
      textField.prop('onChange')({ target: { value: '我想喝水' } });
    });
    wrapper.update();
    wrapper
      .find('ForwardRef(Button)')
      .filterWhere(node => node.text() === '生成图片序列')
      .first()
      .simulate('click');
    await act(async () => {
      jest.runAllTimers();
    });
    wrapper.update();
    const beforeTokens = wrapper.text();
    expect(beforeTokens).toContain('水');

    await act(async () => {
      wrapper
        .find('ForwardRef(Button)')
        .filterWhere(node => node.text() === 'AI 优化分词')
        .first()
        .simulate('click');
      await Promise.resolve();
    });
    expect(onAiResegment).toHaveBeenCalledWith(
      expect.objectContaining({ text: '我想喝水' }),
      expect.objectContaining({ timeout: 1500 })
    );
    expect(capturedSignal && capturedSignal.aborted).toBe(false);

    await act(async () => {
      jest.advanceTimersByTime(1500);
      await Promise.resolve();
    });
    wrapper.update();
    expect(capturedSignal && capturedSignal.aborted).toBe(true);
    expect(wrapper.text()).toContain('超时');
    expect(wrapper.text()).toContain('水');
    wrapper.unmount();
  });

  test('phase 2: ExpressionLoopPanel opt-in sends sanitized 1-3 recent sentences and handles 422 fallback cleanly', async () => {
    const onGenerateAiSentences = jest.fn().mockResolvedValue({
      candidates: ['请把水递给我。', '我想喝水。'],
      provider: 'test-ai'
    });
    const wrapper = mount(
      <ExpressionLoopPanel
        {...baseExpressionProps({
          aiAvailable: true,
          onGenerateAiSentences,
          conversationContext: {
            scene: 'hospital',
            turns: [
              {
                direction: 'receive',
                text: '合成林安在302床吗？电话13800138000'
              },
              { direction: 'receive', text: '你要我把水递给你吗？' }
            ]
          }
        })}
      />
    );

    const toggle = wrapper.find('[data-testid="clarification-ai-context-toggle"]');
    expect(toggle).toHaveLength(1);
    expect(toggle.prop('checked')).toBe(false);

    // Without opt-in: recentSentences remains empty
    await act(async () => {
      findPatientAction(wrapper, PATIENT_ACTION_IDS.improve).prop('onClick')();
      await Promise.resolve();
    });
    wrapper.update();
    expect(onGenerateAiSentences).toHaveBeenLastCalledWith(
      expect.objectContaining({
        context: expect.objectContaining({ recentSentences: [] })
      }),
      expect.objectContaining({ timeout: 1500 })
    );

    // Turn on opt-in toggle -> sends sanitized recentSentences + allowClarificationContext: true
    onGenerateAiSentences.mockClear();
    toggle.simulate('change', { target: { checked: true } });
    wrapper.update();
    await act(async () => {
      findPatientAction(wrapper, PATIENT_ACTION_IDS.improve).prop('onClick')();
      await Promise.resolve();
    });
    wrapper.update();
    const [req, opts] = onGenerateAiSentences.mock.calls[0];
    expect(opts.allowClarificationContext).toBe(true);
    expect(req.context.recentSentences).toHaveLength(2);
    expect(JSON.stringify(req)).not.toMatch(/合成林安|13800138000|302床/);
    expect(wrapper.text()).toContain('请把水递给我。');
    wrapper.unmount();

    // 422 fallback on a fresh clarification turn retains local candidates cleanly
    const fallbackGenerate = jest.fn().mockRejectedValueOnce({
      response: {
        status: 422,
        data: { error: { code: 'AI_SENTENCE_CONTEXT_INSUFFICIENT' } }
      }
    });
    const fallbackWrapper = mount(
      <ExpressionLoopPanel
        {...baseExpressionProps({
          aiAvailable: true,
          aiClarificationContextEnabled: true,
          onGenerateAiSentences: fallbackGenerate,
          conversationContext: {
            scene: 'hospital',
            turns: [{ direction: 'receive', text: '你要我把水递给你吗？' }]
          }
        })}
      />
    );
    await act(async () => {
      findPatientAction(fallbackWrapper, PATIENT_ACTION_IDS.improve).prop('onClick')();
      await Promise.resolve();
    });
    fallbackWrapper.update();
    expect(fallbackWrapper.text()).toContain('已保留本地澄清顺序');
    expect(
      fallbackWrapper.find('button.CommunicationSupportPanel__candidate').length
    ).toBeGreaterThan(0);
    fallbackWrapper.unmount();
  });

  test('phase 3: ExpressionLoopPanel sends whitelisted IDs, filters hallucinations, and silently falls back on 1.5s timeout', async () => {
    jest.useFakeTimers();
    const onRecommendTiles = jest.fn().mockResolvedValue({
      tileIds: ['hallucinated-ghost', 'cup', 'drink'],
      provider: 'fast-slm'
    });
    const wrapper = mount(
      <ExpressionLoopPanel
        {...baseExpressionProps({
          aiAvailable: true,
          onRecommendTiles
        })}
      />
    );
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    wrapper.update();

    expect(onRecommendTiles).toHaveBeenCalledTimes(1);
    const [req, opts] = onRecommendTiles.mock.calls[0];
    expect(opts.timeout).toBe(1500);
    expect(req.candidates.map(c => c.id)).toEqual(
      expect.arrayContaining(['drink', 'cup'])
    );
    expect(req.candidates.map(c => c.id)).not.toEqual(
      expect.arrayContaining(['nav', 'private-p'])
    );
    expect(JSON.stringify(req)).not.toMatch(/合成林安|secret-p1|private:\/\/secret/);
    const suggestionText = wrapper
      .find('[data-testid="expression-pictogram-suggestions"]')
      .text();
    expect(suggestionText).toContain('水杯');
    expect(suggestionText).not.toContain('hallucinated-ghost');
    wrapper.unmount();

    // 1.5s timeout triggers abort and keeps local recommendations untouched
    let recSignal;
    const hangingRecommend = jest.fn((_req, options) => {
      recSignal = options.signal;
      return new Promise(() => {});
    });
    const timeoutWrapper = mount(
      <ExpressionLoopPanel
        {...baseExpressionProps({
          aiAvailable: true,
          onRecommendTiles: hangingRecommend
        })}
      />
    );
    await act(async () => {
      await Promise.resolve();
      jest.advanceTimersByTime(1500);
      await Promise.resolve();
    });
    timeoutWrapper.update();
    expect(recSignal && recSignal.aborted).toBe(true);
    expect(
      timeoutWrapper
        .find('[data-testid="expression-pictogram-suggestions"]')
        .exists()
    ).toBe(true);
    timeoutWrapper.unmount();

    // Offline / AI disabled never calls onRecommendTiles
    const offlineRecommend = jest.fn();
    const offlineWrapper = mount(
      <ExpressionLoopPanel
        {...baseExpressionProps({
          aiAvailable: false,
          onRecommendTiles: offlineRecommend
        })}
      />
    );
    await act(async () => {
      await Promise.resolve();
    });
    expect(offlineRecommend).not.toHaveBeenCalled();
    offlineWrapper.unmount();
  });
});
