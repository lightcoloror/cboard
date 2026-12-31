import React from 'react';
import { mount } from 'enzyme';
import { act } from 'react-dom/test-utils';
import ExpressionLoopPanel from './ExpressionLoopPanel.component';
import {
  RECEIVER_PREFERENCES_STORAGE_KEY,
  saveReceiverPreferences
} from '../../../common/communicationSupport/receiverPreferences';
import ReceiverLoopPanel from './ReceiverLoopPanel.component';
import CommunicationSupportPanel from './CommunicationSupportPanel.component';
import API from '../../../api';
import * as localData from '../../../common/communicationSupport/localData';
import { PATIENT_ACTION_IDS } from '../../../common/communicationSupport/patientActionLanguage';
import { buildCommunicationAiSentenceRequest } from '../../../common/communicationSupport/communicationAi';
import { buildPartnerExpressionLoopState } from '../../../common/communicationSupport/expressionPipeline';
import { createExpressionDraftService } from '../../../common/communicationSupport/expressionDraft';

const ambiguousOutput = [
  { id: 'me', label: '我', image: '/symbols/me.svg' },
  { id: 'water', label: '水', image: '/symbols/water.svg' }
];
const onlineChoices = ['我想喝水。', '请把水递给我。'];

function findPatientAction(wrapper, actionId) {
  return wrapper
    .find('PatientActionButton')
    .filterWhere(node => node.prop('action') === actionId)
    .first();
}

function makeExpressionProps(overrides = {}) {
  return {
    output: ambiguousOutput,
    boards: [],
    activeBoardId: 'home',
    pictogramOrdering: {},
    savedPhrases: [],
    active: true,
    aiAvailable: true,
    conversationSessionId: 'session-synthetic-1',
    conversationContext: {
      sessionId: 'session-synthetic-1',
      scene: 'hospital',
      turns: [
        { direction: 'receive', text: '合成门牌Q777。' },
        { direction: 'receive', text: '虚构乙澈，你要我把什么递给你？' }
      ]
    },
    candidateAutoplayDelaySeconds: 0,
    onApplyOutput: jest.fn(),
    onPictogramUsed: jest.fn(),
    onSpeak: jest.fn(),
    onCancelSpeech: jest.fn(),
    onSavePhrase: jest.fn(),
    onAppendHistory: jest.fn(entry => ({ ...entry, id: 'expr-synthetic-1' })),
    onUseSavedPhrase: jest.fn(),
    onSaveCandidateFeedbackDraft: jest.fn(() => ({ id: 'fb-synthetic-1' })),
    onDiscardCandidateFeedbackDraft: jest.fn(),
    ...overrides
  };
}

describe('Stream A: ExpressionLoopPanel privacy, isCurrent guard, manual wording protection, and timeout', () => {
  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  test('P02/R-017: sends empty recentSentences for free-form question while preserving local eligibility', async () => {
    let inflightCurrent = null;
    const onGenerateAiSentences = jest.fn((_req, opts) => {
      inflightCurrent = opts?.isCurrent?.();
      return Promise.resolve({
        candidates: [onlineChoices[1], onlineChoices[0]],
        provider: 'cboard-api-ai'
      });
    });
    const wrapper = mount(
      <ExpressionLoopPanel
        {...makeExpressionProps({ onGenerateAiSentences })}
      />
    );
    try {
      await act(async () => {
        findPatientAction(wrapper, PATIENT_ACTION_IDS.improve).simulate('click');
        await Promise.resolve();
      });
      wrapper.update();

      expect(onGenerateAiSentences).toHaveBeenCalledTimes(1);
      const [sentReq, sentOpts] = onGenerateAiSentences.mock.calls[0];
      expect(sentReq).toEqual({
        contractVersion: 1,
        pictogramLabels: ['我', '水'],
        candidateCount: 2,
        candidateMode: 'clarification',
        context: {
          recentSentences: [],
          candidateFeedback: [],
          scene: 'hospital'
        }
      });
      expect(JSON.stringify(sentReq)).not.toMatch(/合成门牌Q777|虚构乙澈|递给你/);
      expect(typeof sentOpts.isCurrent).toBe('function');
      expect(inflightCurrent).toBe(true);
      expect(sentOpts.timeout).toBeGreaterThan(0);
      expect(wrapper.text()).toContain('已补充在线说法');
    } finally {
      window.localStorage.removeItem(RECEIVER_PREFERENCES_STORAGE_KEY);
      wrapper.unmount();
    }
  });

  test('P02/R-017: refuses to replay a legacy draft pendingAi body containing recentSentences', async () => {
    let stored = null;
    const service = createExpressionDraftService({
      repository: {
        loadCommunicationIdentity: () => ({
          workspaceId: 'w-synthetic',
          patientId: 'p-synthetic'
        }),
        loadExpressionDraft: () => stored,
        writeExpressionDraft: value => {
          stored = JSON.parse(JSON.stringify(value));
        },
        loadCommunicationHistory: () => []
      }
    });
    const legacyBody = buildCommunicationAiSentenceRequest({
      output: ambiguousOutput,
      candidateMode: 'clarification',
      context: { scene: 'hospital' }
    });
    legacyBody.context.recentSentences = ['合成门牌Q777。'];
    service.save({
      pipeline: buildPartnerExpressionLoopState(ambiguousOutput, {
        localOnly: true
      }),
      pendingAi: {
        requestId: 'legacy-req-1',
        fingerprint: 'legacy-fp-1',
        scope: {},
        body: legacyBody
      }
    });
    const pendingBefore = JSON.stringify(stored.snapshot.pendingAi);
    const onGenerateAiSentences = jest.fn();

    const wrapper = mount(
      <ExpressionLoopPanel
        {...makeExpressionProps({
          expressionDraftService: service,
          onGenerateAiSentences
        })}
      />
    );
    try {
      act(() => {
        wrapper.find('button#expression-draft-continue-button').simulate('click');
      });
      wrapper.update();
      await act(async () => {
        findPatientAction(wrapper, PATIENT_ACTION_IDS.improve).simulate('click');
        await Promise.resolve();
      });
      wrapper.update();

      expect(onGenerateAiSentences).not.toHaveBeenCalled();
      expect(wrapper.text()).toContain('上次请求与当前图卡或隐私设置不一致');
      expect(JSON.stringify(stored.snapshot.pendingAi)).toBe(pendingBefore);
    } finally {
      window.localStorage.removeItem(RECEIVER_PREFERENCES_STORAGE_KEY);
      wrapper.unmount();
    }
  });

  test('blocks dispatch before call when context key drifts prior to click', async () => {
    let liveScope = 'scope-B';
    const onGenerateAiSentences = jest.fn();
    const wrapper = mount(
      <ExpressionLoopPanel
        {...makeExpressionProps({
          aiContextKey: 'scope-A',
          getAiContextKey: () => liveScope,
          onGenerateAiSentences
        })}
      />
    );
    try {
      await act(async () => {
        findPatientAction(wrapper, PATIENT_ACTION_IDS.improve).simulate('click');
        await Promise.resolve();
      });
      expect(onGenerateAiSentences).not.toHaveBeenCalled();
    } finally {
      window.localStorage.removeItem(RECEIVER_PREFERENCES_STORAGE_KEY);
      wrapper.unmount();
    }
  });

  test.each(['profile-switch', 'aba-bounce', 'session-switch', 'output-edit'])(
    'discards late clarification response when %s occurs mid-flight',
    async scenario => {
      let liveScope = 'scope-A';
      let resolveAi;
      let capturedGuard;
      const onGenerateAiSentences = jest.fn((_req, opts) => {
        capturedGuard = opts.isCurrent;
        return new Promise(resolve => {
          resolveAi = resolve;
        });
      });

      const wrapper = mount(
        <ExpressionLoopPanel
          {...makeExpressionProps({
            aiContextKey: 'scope-A',
            getAiContextKey: () => liveScope,
            onGenerateAiSentences
          })}
        />
      );
      try {
        act(() => {
          findPatientAction(wrapper, PATIENT_ACTION_IDS.improve).simulate(
            'click'
          );
        });
        expect(onGenerateAiSentences).toHaveBeenCalledTimes(1);
        expect(capturedGuard()).toBe(true);

        if (scenario === 'profile-switch') {
          liveScope = 'scope-B';
        } else if (scenario === 'aba-bounce') {
          liveScope = 'scope-B';
          act(() => {
            wrapper.setProps({ aiContextKey: 'scope-B' });
          });
          liveScope = 'scope-A';
          act(() => {
            wrapper.setProps({ aiContextKey: 'scope-A' });
          });
        } else if (scenario === 'session-switch') {
          act(() => {
            wrapper.setProps({
              conversationSessionId: 'session-synthetic-2'
            });
          });
        } else if (scenario === 'output-edit') {
          act(() => {
            wrapper.setProps({ output: [ambiguousOutput[1]] });
          });
        }

        expect(capturedGuard()).toBe(false);
        await act(async () => {
          resolveAi({ candidates: [onlineChoices[1], onlineChoices[0]] });
          await Promise.resolve();
        });
        wrapper.update();
        expect(wrapper.text()).not.toContain('已补充在线说法');
      } finally {
        window.localStorage.removeItem(RECEIVER_PREFERENCES_STORAGE_KEY);
      wrapper.unmount();
      }
    }
  );

  test('cancels in-flight AI clarification as soon as partner starts manually typing or submits wording', async () => {
    let resolveAi;
    let capturedGuard;
    const onGenerateAiSentences = jest.fn((_req, opts) => {
      capturedGuard = opts.isCurrent;
      return new Promise(resolve => {
        resolveAi = resolve;
      });
    });

    const wrapper = mount(
      <ExpressionLoopPanel
        {...makeExpressionProps({ onGenerateAiSentences })}
      />
    );
    try {
      act(() => {
        findPatientAction(wrapper, PATIENT_ACTION_IDS.improve).simulate('click');
      });
      expect(capturedGuard()).toBe(true);

      // Typing in manual partner wording immediately cancels pending AI
      act(() => {
        wrapper
          .find('#expression-partner-wording')
          .simulate('change', { target: { value: '我改成温水。' } });
      });
      wrapper.update();
      expect(capturedGuard()).toBe(false);

      // Submitting manual wording locks in partner sentence
      act(() => {
        wrapper
          .find('form')
          .filterWhere(form => form.find('#expression-partner-wording').length > 0)
          .simulate('submit', { preventDefault() {} });
      });
      wrapper.update();

      await act(async () => {
        resolveAi({ candidates: [onlineChoices[1], onlineChoices[0]] });
        await Promise.resolve();
      });
      wrapper.update();

      expect(wrapper.text()).toContain('我改成温水。');
      expect(wrapper.text()).not.toContain('已补充在线说法');
      expect(wrapper.text()).not.toContain(onlineChoices[1]);
    } finally {
      window.localStorage.removeItem(RECEIVER_PREFERENCES_STORAGE_KEY);
      wrapper.unmount();
    }
  });

  test('times out hung clarification request gracefully without freezing UI and drops late resolution', async () => {
    jest.useFakeTimers();
    let resolveAi;
    let capturedGuard;
    const onGenerateAiSentences = jest.fn((_req, opts) => {
      capturedGuard = opts.isCurrent;
      return new Promise(resolve => {
        resolveAi = resolve;
      });
    });

    const wrapper = mount(
      <ExpressionLoopPanel
        {...makeExpressionProps({
          onGenerateAiSentences,
          aiRequestTimeoutMs: 1200
        })}
      />
    );
    try {
      act(() => {
        findPatientAction(wrapper, PATIENT_ACTION_IDS.improve).simulate('click');
      });
      wrapper.update();
      expect(wrapper.text()).toContain('生成中');

      await act(async () => {
        jest.advanceTimersByTime(1200);
        await Promise.resolve();
      });
      wrapper.update();

      expect(wrapper.text()).toContain('AI 请求超时，已保留本地说法');
      expect(wrapper.text()).not.toContain('生成中');
      expect(capturedGuard()).toBe(false);

      // Late resolution after timeout must be dropped
      await act(async () => {
        resolveAi({ candidates: [onlineChoices[1], onlineChoices[0]] });
        await Promise.resolve();
      });
      wrapper.update();
      expect(wrapper.text()).not.toContain('已补充在线说法');
    } finally {
      window.localStorage.removeItem(RECEIVER_PREFERENCES_STORAGE_KEY);
      wrapper.unmount();
    }
  });
});

describe('Stream A: ReceiverLoopPanel manual sentence protection, isCurrent guard, and timeout', () => {
  beforeEach(() => {
    window.localStorage.removeItem(RECEIVER_PREFERENCES_STORAGE_KEY);
    jest.useFakeTimers();
  });

  afterEach(() => {
    window.localStorage.removeItem(RECEIVER_PREFERENCES_STORAGE_KEY);
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  async function setReceiverInput(wrapper, value) {
    await act(async () => {
      wrapper
        .find('ForwardRef(TextField)')
        .first()
        .prop('onChange')({ target: { value } });
    });
    wrapper.update();
  }

  test('late OCR response after manual edit does NOT overwrite manual original sentence', async () => {
    let resolveOcr;
    let capturedGuard;
    const onRecognizeImageText = jest.fn((_file, opts) => {
      capturedGuard = opts.isCurrent;
      return new Promise(resolve => {
        resolveOcr = resolve;
      });
    });

    saveReceiverPreferences({ imageOcrEnabled: true });
    const wrapper = mount(
      <ReceiverLoopPanel
        boards={[]}
        intl={null}
        onApplyOutput={jest.fn()}
        onJumpBoard={jest.fn()}
        historyItems={[]}
        imageOcrAvailable
        onRecognizeImageText={onRecognizeImageText}
      />
    );
    try {
      // Open OCR dialog via inline camera button (enabled via /settings)
      act(() => {
        wrapper.find('[data-testid="receiver-ocr-camera"]').first().simulate('click');
      });
      wrapper.update();

      const file = new File(['png-bytes'], 'note.png', { type: 'image/png' });
      act(() => {
        wrapper
          .find('input[type="file"]')
          .first()
          .simulate('change', { target: { files: [file] } });
      });
      wrapper.update();

      act(() => {
        wrapper
          .find('ForwardRef(Button)')
          .filterWhere(node => node.text() === '发送并识别')
          .first()
          .simulate('click');
      });
      expect(onRecognizeImageText).toHaveBeenCalledTimes(1);
      expect(capturedGuard()).toBe(true);

      // User manually edits original sentence while OCR is still in flight
      await setReceiverInput(wrapper, '我手动修改的原句');
      expect(capturedGuard()).toBe(false);

      // Late OCR resolves -> must NOT overwrite manual sentence
      await act(async () => {
        resolveOcr({ text: '迟到的OCR文本' });
        await Promise.resolve();
      });
      wrapper.update();

      expect(
        wrapper.find('ForwardRef(TextField)').first().prop('value')
      ).toBe('我手动修改的原句');
      expect(wrapper.text()).not.toContain('迟到的OCR文本');
    } finally {
      window.localStorage.removeItem(RECEIVER_PREFERENCES_STORAGE_KEY);
      wrapper.unmount();
    }
  });

  test('late speech recognition callback after manual edit does NOT overwrite manual original sentence', async () => {
    let speechCallback;
    const speech = {
      isAvailable: true,
      isListening: false,
      interimText: '',
      error: '',
      startListening: jest.fn(cb => {
        speechCallback = cb;
      }),
      stopListening: jest.fn(),
      abortListening: jest.fn()
    };

    const wrapper = mount(
      <ReceiverLoopPanel
        boards={[]}
        intl={null}
        onApplyOutput={jest.fn()}
        onJumpBoard={jest.fn()}
        historyItems={[]}
        speech={speech}
      />
    );
    try {
      act(() => {
        wrapper
          .find('ForwardRef(Button)')
          .filterWhere(node => node.text() === '按一下对着说')
          .first()
          .simulate('click');
      });
      expect(typeof speechCallback).toBe('function');

      await setReceiverInput(wrapper, '人工输入优先保留');

      let accepted;
      await act(async () => {
        accepted = speechCallback('迟到的语音识别结果');
      });
      wrapper.update();

      expect(accepted).toBe(false);
      expect(
        wrapper.find('ForwardRef(TextField)').first().prop('value')
      ).toBe('人工输入优先保留');
    } finally {
      window.localStorage.removeItem(RECEIVER_PREFERENCES_STORAGE_KEY);
      wrapper.unmount();
    }
  });

  test('late dialect normalization and AI resegment responses are discarded after scope switch or manual edit', async () => {
    let scope = 'scope-A';
    jest
      .spyOn(localData, 'getCommunicationStorageScopeKey')
      .mockImplementation(() => scope);

    let resolveDialect;
    let dialectGuard;
    const onNormalizeDialectText = jest.fn((_req, opts) => {
      dialectGuard = opts.isCurrent;
      return new Promise(resolve => {
        resolveDialect = resolve;
      });
    });

    let resolveResegment;
    let resegmentGuard;
    const onAiResegment = jest.fn((_req, opts) => {
      resegmentGuard = opts.isCurrent;
      return new Promise(resolve => {
        resolveResegment = resolve;
      });
    });

    const wrapper = mount(
      <ReceiverLoopPanel
        boards={[]}
        intl={null}
        onApplyOutput={jest.fn()}
        onJumpBoard={jest.fn()}
        historyItems={[]}
        aiAvailable
        onAiResegment={onAiResegment}
        dialectNormalizationAvailable
        onNormalizeDialectText={onNormalizeDialectText}
      />
    );
    try {
      await setReceiverInput(wrapper, '我想饮水');
      act(() => {
        wrapper
          .find('ForwardRef(Button)')
          .filterWhere(node => node.text() === '粤语转图卡词')
          .first()
          .simulate('click');
      });
      expect(dialectGuard()).toBe(true);

      // Manual edit cancels dialect normalization
      await setReceiverInput(wrapper, '我自己改好了');
      expect(dialectGuard()).toBe(false);
      await act(async () => {
        resolveDialect({ normalizedText: '我想喝水', changed: true });
        await Promise.resolve();
      });
      wrapper.update();
      expect(
        wrapper.find('ForwardRef(TextField)').first().prop('value')
      ).toBe('我自己改好了');

      // Generate sequence, then trigger AI resegmentation and switch scope mid-flight
      await setReceiverInput(wrapper, '想喝水');
      act(() => {
        wrapper
          .find('ForwardRef(Button)')
          .filterWhere(node => node.text() === '生成图片序列')
          .first()
          .simulate('click');
      });
      await act(async () => {
        jest.runAllTimers();
      });
      wrapper.update();

      act(() => {
        wrapper
          .find('ForwardRef(Button)')
          .filterWhere(node => node.text() === 'AI 优化分词')
          .first()
          .simulate('click');
      });
      expect(resegmentGuard()).toBe(true);

      scope = 'scope-B';
      expect(resegmentGuard()).toBe(false);
      await act(async () => {
        resolveResegment({ tokens: ['想', '喝', '水'], provider: 'cboard-api-ai' });
        await Promise.resolve();
      });
      wrapper.update();
      expect(wrapper.find('[aria-label="AI 分词建议"]')).toHaveLength(0);
    } finally {
      window.localStorage.removeItem(RECEIVER_PREFERENCES_STORAGE_KEY);
      wrapper.unmount();
    }
  });

  test('ReceiverLoopPanel degrades gracefully on AI resegment, dialect normalization, and OCR timeouts', async () => {
    const onAiResegment = jest.fn(() => new Promise(() => {}));
    const onNormalizeDialectText = jest.fn(() => new Promise(() => {}));
    const onRecognizeImageText = jest.fn(() => new Promise(() => {}));

    const wrapper = mount(
      <ReceiverLoopPanel
        boards={[]}
        intl={null}
        onApplyOutput={jest.fn()}
        onJumpBoard={jest.fn()}
        historyItems={[]}
        aiAvailable
        onAiResegment={onAiResegment}
        dialectNormalizationAvailable
        onNormalizeDialectText={onNormalizeDialectText}
        imageOcrAvailable
        onRecognizeImageText={onRecognizeImageText}
        aiRequestTimeoutMs={1000}
        mediaRequestTimeoutMs={1500}
      />
    );
    try {
      // 1) Dialect normalization timeout falls back to local dictionary
      await setReceiverInput(wrapper, '我想饮水');
      act(() => {
        wrapper
          .find('ForwardRef(Button)')
          .filterWhere(node => node.text() === '粤语转图卡词')
          .first()
          .simulate('click');
      });
      await act(async () => {
        jest.advanceTimersByTime(1000);
        await Promise.resolve();
      });
      wrapper.update();
      expect(wrapper.text()).toContain('网络转换超时，已用本地高置信词典生成可编辑草稿');
      expect(
        wrapper.find('ForwardRef(TextField)').first().prop('value')
      ).toBe('我想喝水');

      // 2) AI resegment timeout preserves review and re-enables button
      act(() => {
        wrapper
          .find('ForwardRef(Button)')
          .filterWhere(node => node.text() === '生成图片序列')
          .first()
          .simulate('click');
      });
      await act(async () => {
        jest.advanceTimersByTime(50);
      });
      wrapper.update();

      act(() => {
        wrapper
          .find('ForwardRef(Button)')
          .filterWhere(node => node.text() === 'AI 优化分词')
          .first()
          .simulate('click');
      });
      await act(async () => {
        jest.advanceTimersByTime(1000);
        await Promise.resolve();
      });
      wrapper.update();
      expect(wrapper.text()).toContain('AI 分词请求超时，当前结果已保留');
      expect(wrapper.text()).not.toContain('AI 分词中...');

      // 3) OCR timeout preserves manual text and clears loading state
      act(() => {
        saveReceiverPreferences({ imageOcrEnabled: true });
      });
      wrapper.update();
      act(() => {
        wrapper.find('[data-testid="receiver-ocr-camera"]').first().simulate('click');
      });
      wrapper.update();
      const file = new File(['png-bytes'], 'note.png', { type: 'image/png' });
      act(() => {
        wrapper
          .find('input[type="file"]')
          .first()
          .simulate('change', { target: { files: [file] } });
      });
      wrapper.update();
      act(() => {
        wrapper
          .find('ForwardRef(Button)')
          .filterWhere(node => node.text() === '发送并识别')
          .first()
          .simulate('click');
      });
      await act(async () => {
        jest.advanceTimersByTime(1500);
        await Promise.resolve();
      });
      wrapper.update();
      expect(wrapper.text()).toContain('图片识字超时，原输入已保留');
      expect(
        wrapper.find('ForwardRef(TextField)').first().prop('value')
      ).toBe('我想喝水');
    } finally {
      window.localStorage.removeItem(RECEIVER_PREFERENCES_STORAGE_KEY);
      wrapper.unmount();
    }
  });
});

describe('Stream A: CommunicationSupportPanel context-key and options forwarding', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  test('forwards options to AI API methods and invalidates getAiContextKey on scope drift', async () => {
    const genSpy = jest
      .spyOn(API, 'generateCommunicationSentences')
      .mockResolvedValue({ candidates: ['我想喝水。'] });
    const resegSpy = jest
      .spyOn(API, 'resegmentCommunicationText')
      .mockResolvedValue({ tokens: ['想', '喝', '水'] });
    let liveScope = 'scope-a';
    jest
      .spyOn(localData, 'getCommunicationStorageScopeKey')
      .mockImplementation(() => liveScope);

    let wrapper;
    await act(async () => {
      wrapper = mount(
        <CommunicationSupportPanel
          boards={[]}
          activeBoardId="home"
          pictogramOrdering={{}}
          output={ambiguousOutput}
          intl={{ formatMessage: ({ defaultMessage }) => defaultMessage }}
          isLogged
          accountId="synthetic-account-1"
          onApplyOutput={jest.fn()}
          onJumpBoard={jest.fn()}
          onPictogramUsed={jest.fn()}
          onChangeSpeechRate={jest.fn()}
          onChangeDisplaySettings={jest.fn()}
          onSpeak={jest.fn()}
          onCancelSpeech={jest.fn()}
        />
      );
    });
    wrapper.update();
    try {
      const expr = wrapper.find('ExpressionLoopPanel').first();
      const guard = () => true;
      await expr.prop('onGenerateAiSentences')(
        { pictogramLabels: ['我', '水'] },
        { isCurrent: guard, timeout: 5000 }
      );
      expect(genSpy).toHaveBeenCalledWith(
        { pictogramLabels: ['我', '水'] },
        { isCurrent: guard, timeout: 5000 }
      );

      const initialKey = expr.prop('getAiContextKey')();
      expect(initialKey).not.toBe('unavailable');
      liveScope = 'scope-b';
      expect(expr.prop('getAiContextKey')()).toBe('unavailable');

      wrapper
        .find('button')
        .filterWhere(node => node.text() === '接收理解')
        .first()
        .simulate('click');
      wrapper.update();
      const receiver = wrapper.find('ReceiverLoopPanel').first();
      await receiver.prop('onAiResegment')(
        { text: '想喝水' },
        { isCurrent: guard, timeout: 4000 }
      );
      expect(resegSpy).toHaveBeenCalledWith(
        { text: '想喝水' },
        { isCurrent: guard, timeout: 4000 }
      );
    } finally {
      window.localStorage.removeItem(RECEIVER_PREFERENCES_STORAGE_KEY);
      wrapper.unmount();
    }
  });
});
