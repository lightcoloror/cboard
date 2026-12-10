import React from 'react';
import { mount } from 'enzyme';
import { act } from 'react-dom/test-utils';
import { interruptSpeechQueues } from '../../../providers/SpeechProvider/speechInterruption';
import ReceiverLoopPanel from './ReceiverLoopPanel.component';
import * as symbolMatching from '../../../common/communicationSupport/symbolMatching';
import * as visualReview from '../../../common/communicationSupport/pictogramVisualReview';
import * as imageVerification from '../../../common/communicationSupport/browserImageVerification';
import { createCommunicationRepository } from '../../../common/communicationSupport/repository';

const mockedMatches = [
  {
    token: '想',
    matchType: 'exact',
    tile: {
      id: 'want',
      boardId: 'home',
      boardName: '首页',
      displayLabel: '想',
      tile: {
        id: 'want',
        label: '我想',
        image: '/want.png'
      }
    }
  },
  {
    token: '喝',
    matchType: 'exact',
    tile: {
      id: 'drink-verb',
      boardId: 'home',
      boardName: '首页',
      tile: {
        id: 'drink-verb',
        label: '喝',
        image: '/drink-verb.png'
      }
    }
  },
  {
    token: '水',
    matchType: 'exact',
    tile: {
      id: 'water',
      boardId: 'home',
      boardName: '首页',
      tile: {
        id: 'water',
        label: '水',
        image: '/water.png'
      }
    }
  }
];

jest.mock('../../../common/communicationSupport/symbolMatching', () => ({
  applyCommunicationContextGuards: jest.requireActual(
    '../../../common/communicationSupport/symbolMatching'
  ).applyCommunicationContextGuards,
  createTextCommunicationCatalogItem: jest.requireActual(
    '../../../common/communicationSupport/symbolMatching'
  ).createTextCommunicationCatalogItem,
  buildCommunicationTileCatalog: jest.fn(),
  createCommunicationOutputFromMatches: jest.fn(),
  matchTextToCommunicationTiles: jest.fn()
}));

jest.mock('../Symbol', () => {
  return function MockSymbol(props) {
    return (
      <div className={`MockSymbol ${props.className || ''}`}>{props.label}</div>
    );
  };
});

jest.mock('./ReceiverDisplay.component', () => {
  return function MockReceiverDisplay({ open, onFeedback, onReplay }) {
    return open ? (
      <div className="MockReceiverDisplay">
        全屏已打开
        <button
          className="MockReceiverFeedbackUnderstood"
          onClick={() => onFeedback('understood')}
        >
          明白了
        </button>
        <button
          className="MockReceiverFeedbackNotUnderstood"
          onClick={() => onFeedback('not_understood')}
        >
          没明白
        </button>
        <button
          className="MockReceiverFeedbackRepeat"
          onClick={() => {
            onFeedback('repeat_requested');
            onReplay();
          }}
        >
          再说一次
        </button>
      </div>
    ) : null;
  };
});

async function setInput(wrapper, value) {
  const textField = wrapper.find('ForwardRef(TextField)').at(0);
  await act(async () => {
    textField.prop('onChange')({
      target: { value }
    });
  });
  wrapper.update();
}

describe('ReceiverLoopPanel', () => {
  test('saved label follows current content; silent failure keeps UI text and retry saves without matching', async () => {
    const values = new Map();
    let fail = false;
    const repo = createCommunicationRepository({
      storage: {
        getItem: key => values.get(key) || null,
        setItem: (key, value) => {
          if (!(fail && key === 'cboard_communication_receiver_records'))
            values.set(key, value);
        }
      }
    });
    const wrapper = mount(
      <ReceiverLoopPanel
        boards={[]}
        onApplyOutput={jest.fn()}
        onJumpBoard={jest.fn()}
        onCreateDraft={repo.createReceiverDraft}
        onUpdateDraft={repo.updateReceiverDraft}
        onDiscardResumableRecord={repo.discardResumableReceiverRecord}
      />
    );
    await setInput(wrapper, '我今晚不回家吃饭');
    expect(
      wrapper.find('[data-testid="receiver-draft-save-status"]').text()
    ).toBe('已保存到本机');
    fail = true;
    await setInput(wrapper, '明早七点半回家');
    expect(
      wrapper.find('[data-testid="receiver-draft-save-status"]').text()
    ).not.toContain('已保存到本机');
    expect(repo.loadResumableReceiverRecord().inputText).toBe(
      '我今晚不回家吃饭'
    );
    fail = false;
    await act(async () =>
      wrapper
        .find('button')
        .filterWhere(node => node.text() === '重试保存')
        .simulate('click')
    );
    wrapper.update();
    expect(
      wrapper.find('[data-testid="receiver-draft-save-status"]').text()
    ).toBe('已保存到本机');
    expect(repo.loadResumableReceiverRecord().inputText).toBe('明早七点半回家');
    expect(repo.loadCommunicationHistory()).toHaveLength(0);
    wrapper.unmount();
  });
  test('persists unfinished input through unmount and idle reopen without matching or uploading', async () => {
    const values = new Map();
    let timestamp = 100;
    const storage = {
      getItem: key => values.get(key) || null,
      setItem: (key, value) => values.set(key, value)
    };
    const repo = createCommunicationRepository({
      storage,
      now: () => timestamp
    });
    const props = {
      boards: [],
      onApplyOutput: jest.fn(),
      onJumpBoard: jest.fn(),
      onCreateDraft: repo.createReceiverDraft,
      onUpdateDraft: repo.updateReceiverDraft,
      onDiscardResumableRecord: repo.discardResumableReceiverRecord
    };
    let wrapper = mount(<ReceiverLoopPanel {...props} />);
    await setInput(wrapper, '我今晚不回家吃饭');
    expect(repo.loadCommunicationHistory()).toEqual([]);
    wrapper.unmount();
    timestamp += 31 * 60 * 1000;
    wrapper = mount(
      <ReceiverLoopPanel
        {...props}
        initialRecord={repo.loadResumableReceiverRecord()}
      />
    );
    expect(
      wrapper
        .find('ForwardRef(TextField)')
        .at(0)
        .prop('value')
    ).toBe('我今晚不回家吃饭');
    await setInput(wrapper, '');
    expect(repo.loadResumableReceiverRecord()).toBeNull();
    wrapper.unmount();
  });
  test('partner consent is content-bound, cancellable and distinct from understanding; failed save retries once', async () => {
    symbolMatching.matchTextToCommunicationTiles.mockReturnValue({
      matches: [{ token: '不要', tile: null, matchType: 'none' }],
      matchRate: 0
    });
    const values = new Map();
    let fail = false;
    const repo = createCommunicationRepository({
      storage: {
        getItem: key => values.get(key) || null,
        setItem: (key, value) => {
          if (!fail) values.set(key, value);
        }
      }
    });
    const speak = jest.fn();
    const props = {
      boards: [],
      intl: null,
      onApplyOutput,
      onJumpBoard: jest.fn(),
      onSpeak: speak,
      onCreateDraft: repo.createReceiverDraft,
      onUpdateDraft: repo.updateReceiverDraft,
      onConfirmDraft: repo.confirmReceiverDraft,
      onAppendHistory
    };
    let wrapper = mount(<ReceiverLoopPanel {...props} />);
    const click = async label => {
      await act(async () =>
        wrapper
          .find('ForwardRef(Button)')
          .filterWhere(n => n.text() === label)
          .first()
          .prop('onClick')()
      );
      wrapper.update();
    };
    await setInput(wrapper, '不要');
    await click('生成图片序列');
    await act(async () => jest.runAllTimers());
    wrapper.update();
    await click('全屏展示');
    expect(
      wrapper
        .find('ForwardRef(Dialog)')
        .filterWhere(
          n => n.prop('aria-labelledby') === 'receiver-assistance-title'
        )
        .prop('open')
    ).toBe(true);
    expect(onApplyOutput).not.toHaveBeenCalled();
    await click('返回复核');
    expect(
      wrapper
        .find('ForwardRef(Dialog)')
        .filterWhere(
          n => n.prop('aria-labelledby') === 'receiver-assistance-title'
        )
        .prop('open')
    ).toBe(false);
    await click('保留文字');
    expect(wrapper.text()).toContain('尚有意思未图示');
    expect(wrapper.text()).not.toContain('本机图片暂不可用');
    await click('全屏展示');
    fail = true;
    await click('我会辅助解释，继续展示');
    expect(onApplyOutput).not.toHaveBeenCalled();
    expect(wrapper.text()).toContain('尚未保存');
    fail = false;
    await click('全屏展示');
    const confirm = wrapper
      .find('ForwardRef(Button)')
      .filterWhere(n => n.text() === '我会辅助解释，继续展示')
      .prop('onClick');
    await act(async () => {
      confirm();
      confirm();
    });
    wrapper.update();
    expect(onApplyOutput).not.toHaveBeenCalled();
    expect(
      wrapper
        .find('MockReceiverDisplay')
        .filterWhere(node => node.prop('open') === true)
        .first()
        .prop('items')
    ).toEqual([expect.objectContaining({ label: '不要', textOnly: true })]);
    expect(speak).not.toHaveBeenCalled();
    const records = repo.loadCommunicationHistory();
    expect(records).toHaveLength(1);
    expect(JSON.stringify(records)).not.toContain(
      '"patientFeedback":"understood"'
    );
    wrapper.unmount();
    wrapper = mount(
      <ReceiverLoopPanel
        {...props}
        initialRecord={repo.loadReceiverRecords()[0]}
      />
    );
    expect(wrapper.find('.MockReceiverDisplay')).toHaveLength(0);
    expect(speak).not.toHaveBeenCalled();
    await click('全屏展示');
    await click('我会辅助解释，继续展示');
    expect(repo.loadCommunicationHistory()).toEqual(records);
    expect(repo.loadReceiverRecords()).toHaveLength(1);
    expect(speak).not.toHaveBeenCalled();
    wrapper.unmount();
  });
  const onApplyOutput = jest.fn();
  const onAppendHistory = jest.fn();

  beforeEach(() => {
    jest.useFakeTimers();
    onApplyOutput.mockClear();
    onAppendHistory.mockClear();
    symbolMatching.buildCommunicationTileCatalog.mockReturnValue([
      {
        id: 'drink',
        boardName: '饮品',
        labels: ['饮料'],
        synonyms: ['喝的'],
        tile: {
          id: 'drink',
          label: '饮料',
          image: '/drink.png'
        }
      }
    ]);
    symbolMatching.matchTextToCommunicationTiles.mockClear();
    symbolMatching.matchTextToCommunicationTiles.mockReturnValue({
      matches: mockedMatches,
      matchRate: 1
    });
    symbolMatching.createCommunicationOutputFromMatches.mockImplementation(
      matches =>
        matches
          .filter(item => item.tile && item.tile.tile)
          .map(item => ({
            id: item.tile.tile.id,
            label: item.tile.displayLabel || item.tile.tile.label,
            image: item.tile.tile.image,
            ...(item.tile.textOnly ? { textOnly: true } : {})
          }))
    );
  });

  afterEach(() => {
    jest.runOnlyPendingTimers();
    jest.useRealTimers();
  });

  test('keeps an unverified manual swap in review before any output or history write', async () => {
    const wrapper = mount(
      <ReceiverLoopPanel
        boards={[]}
        intl={null}
        onApplyOutput={onApplyOutput}
        onJumpBoard={jest.fn()}
        onAppendHistory={onAppendHistory}
        historyItems={[]}
      />
    );

    await setInput(wrapper, '想喝水');

    wrapper
      .find('ForwardRef(Button)')
      .filterWhere(node => node.text() === '生成图片序列')
      .first()
      .simulate('click');

    await act(async () => {
      jest.runAllTimers();
    });
    wrapper.update();

    expect(wrapper.text()).toContain('图片匹配：3/3');
    expect(wrapper.text()).toContain('已全部配图，发送前请确认');
    expect(wrapper.text()).toContain('精确匹配');
    expect(wrapper.text()).toContain('预览图片：想 / 喝 / 水');
    expect(
      wrapper.find('div.MockSymbol.CommunicationSupportPanel__symbol--preview')
    ).toHaveLength(3);
    expect(
      wrapper
        .find('div.MockSymbol.CommunicationSupportPanel__symbol--preview')
        .at(0)
        .text()
    ).toBe('想');

    wrapper
      .find('ForwardRef(Button)')
      .filterWhere(node => node.text() === '右移')
      .at(0)
      .simulate('click');
    wrapper.update();

    expect(wrapper.text()).toContain('预览图片：喝 / 想 / 水');
    expect(wrapper.text()).toContain('完整原句');
    wrapper
      .find('ForwardRef(Button)')
      .filterWhere(n => n.text() === '左移')
      .at(1)
      .simulate('click');
    wrapper.update();

    wrapper
      .find('ForwardRef(Button)')
      .filterWhere(node => node.text() === '换图')
      .at(2)
      .simulate('click');
    wrapper.update();

    expect(
      wrapper.find('div.MockSymbol.CommunicationSupportPanel__symbol--swap')
        .length
    ).toBeGreaterThan(0);

    wrapper
      .find('button')
      .filterWhere(node => node.text().includes('饮料'))
      .first()
      .simulate('click');
    wrapper.update();

    expect(wrapper.text()).toContain('预览图片：想 / 喝 / 饮料');

    expect(wrapper.text()).toContain('所选图卡尚未核对为等义');
    expect(
      wrapper
        .find('ForwardRef(Button)')
        .filterWhere(node => node.text() === '发送到输出栏')
        .first()
        .prop('disabled')
    ).toBe(true);
    expect(onApplyOutput).not.toHaveBeenCalled();
    expect(onAppendHistory).not.toHaveBeenCalled();

    wrapper
      .find('ForwardRef(Button)')
      .filterWhere(node => node.text() === '全屏展示')
      .first()
      .simulate('click');
    wrapper.update();
    expect(onAppendHistory).not.toHaveBeenCalled();
    expect(
      wrapper
        .findWhere(
          node =>
            node.prop('aria-labelledby') === 'receiver-assistance-title' &&
            node.prop('open') === true
        )
        .exists()
    ).toBe(true);
  });

  test('keeps browser speech text and segmentation editable before confirmation', async () => {
    let deliverFinalSpeech;
    const speech = {
      isAvailable: true,
      isListening: false,
      interimText: '',
      error: '',
      startListening: jest.fn(onResult => {
        deliverFinalSpeech = onResult;
      }),
      stopListening: jest.fn()
    };
    const wrapper = mount(
      <ReceiverLoopPanel
        boards={[]}
        intl={null}
        onApplyOutput={onApplyOutput}
        onJumpBoard={jest.fn()}
        historyItems={[]}
        speech={speech}
      />
    );

    wrapper
      .find('ForwardRef(Button)')
      .filterWhere(node => node.text() === '语音输入')
      .first()
      .simulate('click');

    expect(speech.startListening).toHaveBeenCalledTimes(1);

    await act(async () => {
      deliverFinalSpeech('我想喝水');
      jest.runAllTimers();
    });
    wrapper.update();

    expect(
      wrapper
        .find('ForwardRef(TextField)')
        .at(0)
        .prop('value')
    ).toBe('我想喝水');
    expect(
      symbolMatching.matchTextToCommunicationTiles
    ).toHaveBeenLastCalledWith(
      '我想喝水',
      [],
      expect.objectContaining({
        missingTokenRecords: [],
        correctionMemory: null
      })
    );
    expect(wrapper.text()).toContain('图片匹配：3/3');

    await setInput(wrapper, '我想喝苹果');
    expect(
      wrapper
        .find('ForwardRef(TextField)')
        .at(0)
        .prop('value')
    ).toBe('我想喝苹果');

    wrapper
      .find('ForwardRef(Button)')
      .filterWhere(node => node.text() === '生成图片序列')
      .first()
      .simulate('click');
    await act(async () => {
      jest.runAllTimers();
    });
    wrapper.update();

    await act(async () => {
      wrapper
        .find('ForwardRef(TextField)')
        .at(1)
        .prop('onChange')({
        target: { value: '我想 / 喝 / 苹果' }
      });
    });
    wrapper.update();
    wrapper
      .find('ForwardRef(Button)')
      .filterWhere(node => node.text() === '按此分词重新匹配')
      .first()
      .simulate('click');
    wrapper.update();

    expect(
      symbolMatching.matchTextToCommunicationTiles
    ).toHaveBeenLastCalledWith(
      '我想喝苹果',
      [],
      expect.objectContaining({
        preSegmented: ['我想', '喝', '苹果']
      })
    );
    expect(wrapper.text()).toContain('已按人工分词重新匹配，可以继续确认。');
    wrapper.unmount();
  });

  test('renders a seven-bar meter driven by the real browser audio level', () => {
    const wrapper = mount(
      <ReceiverLoopPanel
        boards={[]}
        intl={null}
        onApplyOutput={onApplyOutput}
        onJumpBoard={jest.fn()}
        historyItems={[]}
        speech={{
          isAvailable: true,
          isListening: true,
          interimText: '',
          error: '',
          audioLevel: 0.6,
          audioLevelAvailable: true,
          startListening: jest.fn(),
          stopListening: jest.fn()
        }}
      />
    );

    const meter = wrapper.find(
      '.CommunicationSupportPanel__audioBars[role="meter"]'
    );
    expect(wrapper.text()).toContain('实时麦克风音量');
    expect(wrapper.text()).toContain('音量只在本机计算，不保存');
    expect(meter).toHaveLength(1);
    expect(meter.prop('aria-valuenow')).toBe(60);
    expect(meter.find('.CommunicationSupportPanel__audioBar')).toHaveLength(7);
    expect(
      meter
        .find('.CommunicationSupportPanel__audioBar')
        .at(2)
        .prop('style').transform
    ).toBe('scaleY(0.648)');
    wrapper.unmount();
  });

  test('shows an honest listening fallback instead of a fake waveform', () => {
    const wrapper = mount(
      <ReceiverLoopPanel
        boards={[]}
        intl={null}
        onApplyOutput={onApplyOutput}
        onJumpBoard={jest.fn()}
        historyItems={[]}
        speech={{
          isAvailable: true,
          isListening: true,
          interimText: '',
          error: '',
          audioLevel: 0,
          audioLevelAvailable: false,
          startListening: jest.fn(),
          stopListening: jest.fn()
        }}
      />
    );

    expect(wrapper.text()).toContain(
      '正在监听；当前仅显示识别状态，识别结果仍可人工修改。'
    );
    expect(wrapper.find('.CommunicationSupportPanel__audioBars')).toHaveLength(
      0
    );
    wrapper.unmount();
  });

  test('lets the caregiver explicitly use an installed on-device speech pack', () => {
    const speech = {
      isAvailable: true,
      isListening: false,
      interimText: '',
      error: '',
      onDeviceSupported: true,
      onDeviceStatus: 'available',
      onDeviceLanguage: 'zh-CN',
      checkOnDeviceAvailability: jest.fn(),
      installOnDeviceLanguage: jest.fn(),
      startListening: jest.fn(),
      stopListening: jest.fn()
    };
    const wrapper = mount(
      <ReceiverLoopPanel
        boards={[]}
        intl={null}
        onApplyOutput={onApplyOutput}
        onJumpBoard={jest.fn()}
        historyItems={[]}
        speech={speech}
      />
    );

    act(() => {
      wrapper
        .find('ForwardRef(Checkbox)')
        .filterWhere(
          node =>
            node.prop('inputProps') &&
            node.prop('inputProps')['aria-label'] === '优先在本机识别'
        )
        .first()
        .prop('onChange')({ target: { checked: true } });
    });
    wrapper.update();

    wrapper
      .find('ForwardRef(Button)')
      .filterWhere(node => node.text() === '语音输入')
      .first()
      .simulate('click');

    expect(speech.startListening).toHaveBeenCalledWith(
      expect.any(Function),
      expect.objectContaining({
        language: 'zh-CN',
        processLocally: true
      })
    );
  });

  test('keeps manual Cantonese typing unmutated, shows notice + normalize button, waits for manual matching, and restores source', async () => {
    const onNormalizeDialectText = jest.fn().mockResolvedValue({
      sourceText: '我想饮水',
      normalizedText: '我想喝水',
      dialect: 'cantonese',
      provider: 'cboard-api-ai',
      sourceStored: false
    });
    const wrapper = mount(
      <ReceiverLoopPanel
        boards={[]}
        intl={null}
        onApplyOutput={onApplyOutput}
        onJumpBoard={jest.fn()}
        historyItems={[]}
        dialectNormalizationAvailable
        onNormalizeDialectText={onNormalizeDialectText}
      />
    );

    expect(wrapper.text()).not.toContain('粤语输入与转图卡词');
    await setInput(wrapper, '我想饮水');
    expect(
      wrapper
        .find('ForwardRef(TextField)')
        .at(0)
        .prop('value')
    ).toBe('我想饮水');
    expect(wrapper.text()).toContain('检测到粤语或繁体表达');
    const matchCallCount =
      symbolMatching.matchTextToCommunicationTiles.mock.calls.length;

    await act(async () => {
      wrapper
        .find('ForwardRef(Button)')
        .filterWhere(node => node.text() === '粤语转图卡词')
        .first()
        .simulate('click');
      await Promise.resolve();
    });
    wrapper.update();

    expect(onNormalizeDialectText).toHaveBeenCalledWith(
      expect.objectContaining({
        text: '我想饮水',
        dialect: 'cantonese',
        pictogramVocabulary: expect.arrayContaining(['饮料', '喝的'])
      })
    );
    expect(
      wrapper
        .find('ForwardRef(TextField)')
        .at(0)
        .prop('value')
    ).toBe('我想喝水');
    expect(symbolMatching.matchTextToCommunicationTiles).toHaveBeenCalledTimes(
      matchCallCount
    );
    expect(wrapper.text()).toContain('已生成可编辑的普通话图卡词草稿');

    act(() => {
      wrapper
        .find('ForwardRef(Button)')
        .filterWhere(node => node.text() === '恢复原识别文字')
        .first()
        .simulate('click');
    });
    wrapper.update();
    expect(
      wrapper
        .find('ForwardRef(TextField)')
        .at(0)
        .prop('value')
    ).toBe('我想饮水');
    wrapper.unmount();
  });

  test('auto-normalizes Cantonese voice results without manual toggle, prevents raw missing-token pollution, and keeps Mandarin untouched', async () => {
    let voiceCallback = null;
    const onRecordMissingTokens = jest.fn();
    const speech = {
      isAvailable: true,
      isSenseVoice: true,
      isListening: false,
      interimText: '',
      error: '',
      startListening: jest.fn(cb => {
        voiceCallback = cb;
      }),
      stopListening: jest.fn()
    };
    const wrapper = mount(
      <ReceiverLoopPanel
        boards={[]}
        intl={null}
        onApplyOutput={onApplyOutput}
        onJumpBoard={jest.fn()}
        onRecordMissingTokens={onRecordMissingTokens}
        historyItems={[]}
        speech={speech}
      />
    );

    expect(wrapper.text()).not.toContain('粤语输入与转图卡词');
    expect(wrapper.text()).toContain('支持普通话 / 粤语自动识别，直接说即可');

    wrapper
      .find('ForwardRef(Button)')
      .filterWhere(node => node.text() === '语音输入')
      .first()
      .simulate('click');

    expect(speech.startListening).toHaveBeenCalledWith(
      expect.any(Function),
      expect.objectContaining({
        language: 'auto',
        processLocally: false
      })
    );

    await act(async () => {
      voiceCallback('我唔舒服，想去廁所', { detectedLang: 'yue' });
      jest.runAllTimers();
    });
    wrapper.update();

    expect(
      wrapper
        .find('ForwardRef(TextField)')
        .at(0)
        .prop('value')
    ).toBe('我不舒服，想上厕所');
    expect(wrapper.text()).toContain(
      '已自动将粤语「我唔舒服，想去廁所」转为图卡词'
    );
    expect(symbolMatching.matchTextToCommunicationTiles).toHaveBeenCalledTimes(
      1
    );
    expect(
      symbolMatching.matchTextToCommunicationTiles
    ).toHaveBeenLastCalledWith('我不舒服，想上厕所', [], expect.any(Object));
    expect(onRecordMissingTokens).not.toHaveBeenCalled();
    expect(wrapper.find('.MockReceiverDisplay')).toHaveLength(0);

    const button = label =>
      wrapper
        .find('ForwardRef(Button)')
        .filterWhere(node => node.text() === label)
        .first();
    expect(
      wrapper
        .find('[aria-label="说话者核对原话"]')
        .first()
        .text()
    ).toContain('我唔舒服，想去廁所');
    expect(button('全屏展示').prop('disabled')).toBe(true);
    act(() => {
      button('我已核对这句原话').simulate('click');
    });
    wrapper.update();
    expect(button('全屏展示').prop('disabled')).toBe(false);
    expect(wrapper.find('.MockReceiverDisplay')).toHaveLength(0);

    const restoreBtn = wrapper
      .find('ForwardRef(Button)')
      .filterWhere(node => node.text() === '恢复原识别文字');
    expect(restoreBtn).toHaveLength(1);

    await act(async () => {
      restoreBtn.first().simulate('click');
    });
    wrapper.update();
    expect(
      wrapper
        .find('ForwardRef(TextField)')
        .at(0)
        .prop('value')
    ).toBe('我唔舒服，想去廁所');

    wrapper
      .find('ForwardRef(Button)')
      .filterWhere(node => node.text() === '语音输入')
      .first()
      .simulate('click');
    await act(async () => {
      voiceCallback('我想喝水', { detectedLang: 'zh' });
      jest.runAllTimers();
    });
    wrapper.update();
    expect(
      wrapper
        .find('ForwardRef(TextField)')
        .at(0)
        .prop('value')
    ).toBe('我想喝水');
    expect(
      wrapper
        .find('ForwardRef(Button)')
        .filterWhere(node => node.text() === '恢复原识别文字')
    ).toHaveLength(0);
    expect(
      symbolMatching.matchTextToCommunicationTiles
    ).toHaveBeenLastCalledWith('我想喝水', [], expect.any(Object));

    wrapper
      .find('ForwardRef(Button)')
      .filterWhere(node => node.text() === '语音输入')
      .first()
      .simulate('click');
    await act(async () => {
      voiceCallback('我想喝水', { detectedLang: 'zh' });
      jest.runAllTimers();
    });
    wrapper.update();
    expect(
      wrapper
        .find('ForwardRef(TextField)')
        .at(0)
        .prop('value')
    ).toBe('我想喝水');
    expect(wrapper.text()).not.toContain('恢复原识别文字');
    wrapper.unmount();
  });

  test('uses local Cantonese normalization after a monthly enhancement quota', async () => {
    const onNormalizeDialectText = jest.fn().mockRejectedValue({
      response: {
        status: 429,
        data: {
          error: { code: 'COMMUNICATION_MONTHLY_QUOTA_EXCEEDED' }
        }
      }
    });
    const wrapper = mount(
      <ReceiverLoopPanel
        boards={[]}
        intl={null}
        onApplyOutput={onApplyOutput}
        onJumpBoard={jest.fn()}
        historyItems={[]}
        dialectNormalizationAvailable
        onNormalizeDialectText={onNormalizeDialectText}
      />
    );

    await setInput(wrapper, '我想饮水');

    await act(async () => {
      wrapper
        .find('ForwardRef(Button)')
        .filterWhere(node => node.text() === '粤语转图卡词')
        .first()
        .simulate('click');
      await Promise.resolve();
    });
    wrapper.update();

    expect(
      wrapper
        .find('ForwardRef(TextField)')
        .at(0)
        .prop('value')
    ).toBe('我想喝水');
    expect(wrapper.text()).toContain('本月增强服务额度已用完');
    expect(wrapper.text()).toContain('本地高置信词典');
  });

  test('fills editable Cantonese text from approved audio without matching automatically', async () => {
    const onRecognizeDialectAudio = jest.fn().mockResolvedValue({
      text: '我想饮水',
      dialect: 'cantonese',
      engine: '16k_yue',
      provider: 'tencentcloud-asr',
      audioDurationMs: 1200,
      audioStored: false,
      providerProcessing: true
    });
    const wrapper = mount(
      <ReceiverLoopPanel
        boards={[]}
        intl={null}
        onApplyOutput={onApplyOutput}
        onJumpBoard={jest.fn()}
        historyItems={[]}
        dialectAudioRecognitionAvailable
        onRecognizeDialectAudio={onRecognizeDialectAudio}
      />
    );

    wrapper
      .find('ForwardRef(Button)')
      .filterWhere(node => node.text() === '粤语录音识别')
      .first()
      .simulate('click');
    wrapper.update();

    const audio = new File(['ID3audio'], 'caregiver.mp3', {
      type: 'audio/mpeg'
    });
    await act(async () => {
      wrapper
        .find('input[type="file"]')
        .first()
        .simulate('change', {
          target: { files: [audio] }
        });
    });
    wrapper.update();
    act(() => {
      wrapper
        .find('ForwardRef(FormControlLabel)')
        .filterWhere(
          node =>
            node.prop('label') ===
            '我同意本次录音发送到服务端和外部语音提供方进行识别'
        )
        .first()
        .find('ForwardRef(Checkbox)')
        .prop('onChange')({ target: { checked: true } });
    });
    wrapper.update();
    const matchCallCount =
      symbolMatching.matchTextToCommunicationTiles.mock.calls.length;

    await act(async () => {
      wrapper
        .find('ForwardRef(Button)')
        .filterWhere(node => node.text() === '发送并识别')
        .first()
        .simulate('click');
      await Promise.resolve();
    });
    wrapper.update();

    const uploadedAudio = onRecognizeDialectAudio.mock.calls[0][0];
    expect({
      name: uploadedAudio.name,
      type: uploadedAudio.type,
      size: uploadedAudio.size
    }).toEqual({
      name: 'caregiver.mp3',
      type: 'audio/mpeg',
      size: audio.size
    });
    expect(
      wrapper
        .find('ForwardRef(TextField)')
        .at(0)
        .prop('value')
    ).toBe('我想饮水');
    expect(symbolMatching.matchTextToCommunicationTiles).toHaveBeenCalledTimes(
      matchCallCount
    );
    expect(wrapper.text()).toContain('粤语识别原文已填入');
    wrapper.unmount();
  });

  test('keeps manual Cantonese input available when audio quota is exhausted', async () => {
    const onRecognizeDialectAudio = jest.fn().mockRejectedValue({
      response: {
        status: 429,
        data: {
          error: { code: 'COMMUNICATION_MONTHLY_QUOTA_EXCEEDED' }
        }
      }
    });
    const wrapper = mount(
      <ReceiverLoopPanel
        boards={[]}
        intl={null}
        onApplyOutput={onApplyOutput}
        onJumpBoard={jest.fn()}
        historyItems={[]}
        dialectAudioRecognitionAvailable
        onRecognizeDialectAudio={onRecognizeDialectAudio}
      />
    );

    wrapper
      .find('ForwardRef(Button)')
      .filterWhere(node => node.text() === '粤语录音识别')
      .first()
      .simulate('click');
    wrapper.update();

    const audio = new File(['ID3audio'], 'caregiver.mp3', {
      type: 'audio/mpeg'
    });
    await act(async () => {
      wrapper
        .find('input[type="file"]')
        .first()
        .simulate('change', {
          target: { files: [audio] }
        });
    });
    wrapper.update();
    act(() => {
      wrapper
        .find('ForwardRef(FormControlLabel)')
        .filterWhere(
          node =>
            node.prop('label') ===
            '我同意本次录音发送到服务端和外部语音提供方进行识别'
        )
        .first()
        .find('ForwardRef(Checkbox)')
        .prop('onChange')({ target: { checked: true } });
    });
    wrapper.update();

    await act(async () => {
      wrapper
        .find('ForwardRef(Button)')
        .filterWhere(node => node.text() === '发送并识别')
        .first()
        .simulate('click');
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });
    wrapper.update();

    expect(onRecognizeDialectAudio).toHaveBeenCalledWith(
      audio,
      expect.any(AbortSignal)
    );
    expect(document.body.textContent).toContain('本月增强服务额度已用完');
    expect(document.body.textContent).toContain('当前仍可手工输入');
    expect(
      wrapper
        .find('ForwardRef(TextField)')
        .at(0)
        .prop('value')
    ).toBe('');
    wrapper.unmount();
  });

  test('records patient feedback and keeps repeat requests in full screen', async () => {
    const onCreateDraft = jest.fn(entry => ({
      ...entry,
      id: 'receiver-1',
      sessionId: 'session-1',
      patientId: 'patient-1',
      workspaceId: 'workspace-1',
      recordStatus: 'draft',
      createdAt: 10,
      updatedAt: 10
    }));
    const onConfirmDraft = jest.fn((draft, entry) => ({
      ...draft,
      ...entry,
      recordStatus: 'confirmed',
      confirmedAt: 20,
      updatedAt: 20
    }));
    const onRecordPatientFeedback = jest.fn((recordId, feedback) => ({
      id: recordId,
      patientFeedback: feedback
    }));
    const onSpeak = jest.fn();
    const onCancelSpeech = jest.fn();
    const wrapper = mount(
      <ReceiverLoopPanel
        boards={[]}
        intl={null}
        onApplyOutput={onApplyOutput}
        onJumpBoard={jest.fn()}
        onCreateDraft={onCreateDraft}
        onConfirmDraft={onConfirmDraft}
        onRecordPatientFeedback={onRecordPatientFeedback}
        onSpeak={onSpeak}
        onCancelSpeech={onCancelSpeech}
        historyItems={[]}
      />
    );

    await setInput(wrapper, '想喝水');
    wrapper
      .find('ForwardRef(Button)')
      .filterWhere(node => node.text() === '生成图片序列')
      .first()
      .simulate('click');
    await act(async () => {
      jest.runAllTimers();
    });
    wrapper.update();
    wrapper
      .find('ForwardRef(Button)')
      .filterWhere(node => node.text() === '全屏展示')
      .first()
      .simulate('click');
    wrapper.update();

    expect(onConfirmDraft).toHaveBeenCalled();
    expect(onSpeak).toHaveBeenCalledWith('想喝水', expect.any(Function), {
      playbackOwner: expect.any(Object)
    });

    onSpeak.mockClear();
    wrapper.find('button.MockReceiverFeedbackRepeat').simulate('click');
    wrapper.update();

    expect(onRecordPatientFeedback).toHaveBeenCalledWith(
      'receiver-1',
      'repeat_requested'
    );
    expect(onSpeak).toHaveBeenCalledWith('想喝水', expect.any(Function), {
      playbackOwner: expect.any(Object)
    });
    expect(wrapper.find('.MockReceiverDisplay')).toHaveLength(1);

    interruptSpeechQueues({});
    onCancelSpeech.mockClear();
    onRecordPatientFeedback.mockReturnValueOnce(null);
    wrapper.find('button.MockReceiverFeedbackNotUnderstood').simulate('click');
    wrapper.update();

    expect(onRecordPatientFeedback).toHaveBeenCalledWith(
      'receiver-1',
      'not_understood'
    );
    expect(onCancelSpeech).not.toHaveBeenCalled();
    expect(wrapper.find('.MockReceiverDisplay')).toHaveLength(0);
    expect(wrapper.text()).toContain('患者反馈未能保存，仍可继续沟通。');

    wrapper
      .find('ForwardRef(Button)')
      .filterWhere(node => node.text() === '全屏展示')
      .first()
      .simulate('click');
    wrapper.update();

    expect(onConfirmDraft).toHaveBeenCalledTimes(1);
    expect(wrapper.find('.MockReceiverDisplay')).toHaveLength(1);
  });

  test('restores and explicitly discards a persisted receiver draft', () => {
    const onDiscardResumableRecord = jest.fn(() => true);
    const initialRecord = {
      id: 'receiver-restored',
      sessionId: 'session-1',
      patientId: 'patient-1',
      workspaceId: 'workspace-1',
      direction: 'receive',
      inputText: '想喝水',
      labels: ['饮料'],
      output: [
        {
          id: 'drink',
          label: '饮料',
          image: '/drink.png',
          vocalization: '饮料'
        }
      ],
      pictogramSequence: [
        {
          pictogramId: 'drink',
          label: '饮料',
          source: 'corrected',
          matchType: 'manual',
          originalToken: '水'
        }
      ],
      recordStatus: 'draft',
      createdAt: 10,
      updatedAt: 10
    };
    const wrapper = mount(
      <ReceiverLoopPanel
        boards={[]}
        intl={null}
        initialRecord={initialRecord}
        onApplyOutput={onApplyOutput}
        onJumpBoard={jest.fn()}
        onDiscardResumableRecord={onDiscardResumableRecord}
        historyItems={[]}
      />
    );

    expect(
      wrapper
        .find('ForwardRef(TextField)')
        .at(0)
        .prop('value')
    ).toBe('想喝水');
    expect(wrapper.text()).toContain('已恢复上次未完成的图片复核。');
    expect(wrapper.text()).toContain('图片匹配：1/1');

    wrapper
      .find('ForwardRef(Button)')
      .filterWhere(node => node.text() === '重新输入')
      .first()
      .simulate('click');
    wrapper.update();

    expect(onDiscardResumableRecord).toHaveBeenCalledWith('receiver-restored', {
      expected: initialRecord
    });
    expect(
      wrapper
        .find('ForwardRef(TextField)')
        .at(0)
        .prop('value')
    ).toBe('');
    wrapper.unmount();
  });

  test.each(['saved', 'quota', 'stale candidate'])(
    'handles receiver edits when %s',
    async scenario => {
      const onCreateDraft = jest.fn(entry => ({
        ...entry,
        id: 'receiver-1',
        sessionId: 'session-1',
        patientId: 'patient-1',
        workspaceId: 'workspace-1',
        recordStatus: 'draft',
        createdAt: 10,
        updatedAt: 10
      }));
      const onUpdateDraft = jest.fn((draft, entry) => ({
        ...draft,
        ...entry,
        recordStatus: 'draft'
      }));
      const onRecordCorrection = jest.fn();
      const wrapper = mount(
        <ReceiverLoopPanel
          boards={[]}
          intl={null}
          onApplyOutput={onApplyOutput}
          onJumpBoard={jest.fn()}
          onCreateDraft={onCreateDraft}
          onUpdateDraft={onUpdateDraft}
          onRecordCorrection={onRecordCorrection}
          historyItems={[]}
        />
      );

      await setInput(wrapper, '我想喝水');
      wrapper
        .find('ForwardRef(Button)')
        .filterWhere(node => node.text() === '生成图片序列')
        .first()
        .simulate('click');
      await act(async () => {
        jest.runAllTimers();
      });
      wrapper.update();

      let lateResult;
      let resolveImage;
      let readImage;
      let verifyImage;
      if (scenario === 'stale candidate') {
        readImage = jest
          .spyOn(visualReview, 'readReviewedPictogramImage')
          .mockReturnValueOnce(
            new Promise(resolve => {
              resolveImage = resolve;
            })
          );
        verifyImage = jest.spyOn(imageVerification, 'verifyBrowserLocalImage');
        const row = wrapper.find('MatchRow').first();
        lateResult = row.prop('onOnlineCandidatePick')(row.prop('match').id, {
          picture: {
            id: 'downloaded',
            label: '迟到图片',
            image: 'https://example.test/downloaded.png',
            source: {
              provider: 'arasaac',
              originalId: '123',
              name: 'ARASAAC',
              license: 'CC BY-NC-SA',
              sourceUrl: 'https://example.test/source'
            }
          },
          review: {}
        });
        expect(readImage).toHaveBeenCalled();
      }
      if (scenario === 'quota') {
        onUpdateDraft.mockImplementation(() => {
          throw new DOMException('storage full', 'QuotaExceededError');
        });
      }

      wrapper
        .find('ForwardRef(Button)')
        .filterWhere(node => node.text() === '后加图片')
        .first()
        .simulate('click');
      wrapper.update();
      wrapper
        .find('button')
        .filterWhere(node => node.text().includes('饮料'))
        .first()
        .simulate('click');
      wrapper.update();

      if (scenario === 'quota') {
        expect(onUpdateDraft).toHaveBeenCalled();
        expect(onRecordCorrection).not.toHaveBeenCalled();
        expect(wrapper.text()).toContain('图片修改尚未保存');
        wrapper.unmount();
        return;
      }
      if (lateResult) {
        const updates = onUpdateDraft.mock.calls.length;
        verifyImage.mockResolvedValue({ status: 'available' });
        try {
          await act(async () => {
            resolveImage('https://example.test/downloaded.png');
            await lateResult;
          });
          wrapper.update();
          expect(verifyImage).toHaveBeenCalledWith(
            'https://example.test/downloaded.png'
          );
          expect(onUpdateDraft).toHaveBeenCalledTimes(updates);
        } finally {
          readImage.mockRestore();
          verifyImage.mockRestore();
        }
      }
      expect(wrapper.text()).toContain('预览图片：想 / 饮料 / 喝 / 水');
      expect(onUpdateDraft.mock.invocationCallOrder.slice(-1)[0]).toBeLessThan(
        onRecordCorrection.mock.invocationCallOrder[0]
      );
      expect(onRecordCorrection).toHaveBeenCalledWith(
        expect.objectContaining({
          expressionId: 'receiver-1',
          action: 'insert_pictogram',
          originalToken: '',
          normalizedToken: '饮料',
          sequenceIndexBefore: null,
          sequenceIndexAfter: 1,
          pictogramIdBefore: null,
          pictogramIdAfter: 'drink',
          pictogramIdsBefore: ['want', 'drink-verb', 'water'],
          pictogramIdsAfter: ['want', 'drink', 'drink-verb', 'water'],
          isUsedForLearning: true
        })
      );
      expect(
        onUpdateDraft.mock.calls[onUpdateDraft.mock.calls.length - 1][1]
          .pictogramSequence[1]
      ).toEqual(
        expect.objectContaining({
          pictogramId: 'drink',
          source: 'manual'
        })
      );
    }
  );

  test('lets the caregiver disable future learning without blocking correction', async () => {
    const onCreateDraft = jest.fn(entry => ({
      ...entry,
      id: 'receiver-1',
      sessionId: 'session-1',
      patientId: 'patient-1',
      workspaceId: 'workspace-1',
      recordStatus: 'draft',
      createdAt: 10,
      updatedAt: 10
    }));
    const onRecordCorrection = jest.fn();
    const wrapper = mount(
      <ReceiverLoopPanel
        boards={[]}
        intl={null}
        onApplyOutput={onApplyOutput}
        onJumpBoard={jest.fn()}
        onCreateDraft={onCreateDraft}
        onUpdateDraft={(draft, entry) => ({
          ...draft,
          ...entry,
          recordStatus: 'draft'
        })}
        onRecordCorrection={onRecordCorrection}
        historyItems={[]}
      />
    );

    await setInput(wrapper, '我想喝水');
    wrapper
      .find('ForwardRef(Button)')
      .filterWhere(node => node.text() === '生成图片序列')
      .first()
      .simulate('click');
    await act(async () => {
      jest.runAllTimers();
    });
    wrapper.update();

    await act(async () => {
      wrapper
        .find('ForwardRef(FormControlLabel)')
        .filterWhere(node => node.prop('label') === '记住本次人工换图和删除')
        .first()
        .prop('control')
        .props.onChange({ target: { checked: false } });
    });
    wrapper.update();
    wrapper
      .find('ForwardRef(Button)')
      .filterWhere(node => node.text() === '换图')
      .first()
      .simulate('click');
    wrapper.update();
    wrapper
      .find('button')
      .filterWhere(node => node.text().includes('饮料'))
      .first()
      .simulate('click');

    expect(onRecordCorrection).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'replace_pictogram',
        isUsedForLearning: false
      })
    );
  });

  test('lets the caregiver edit segmentation and rematch immediately', async () => {
    const wrapper = mount(
      <ReceiverLoopPanel
        boards={[]}
        intl={null}
        onApplyOutput={onApplyOutput}
        onJumpBoard={jest.fn()}
        historyItems={[]}
      />
    );

    await setInput(wrapper, '我想喝水');
    wrapper
      .find('ForwardRef(Button)')
      .filterWhere(node => node.text() === '生成图片序列')
      .first()
      .simulate('click');
    await act(async () => {
      jest.runAllTimers();
    });
    wrapper.update();

    const segmentationField = wrapper.find('ForwardRef(TextField)').at(1);
    await act(async () => {
      segmentationField.prop('onChange')({
        target: { value: '我想 / 喝 / 水' }
      });
    });
    wrapper.update();
    wrapper
      .find('ForwardRef(Button)')
      .filterWhere(node => node.text() === '按此分词重新匹配')
      .first()
      .simulate('click');
    wrapper.update();

    expect(
      symbolMatching.matchTextToCommunicationTiles
    ).toHaveBeenLastCalledWith(
      '我想喝水',
      [],
      expect.objectContaining({
        preSegmented: ['我想', '喝', '水']
      })
    );
    expect(wrapper.text()).toContain('已按人工分词重新匹配，可以继续确认。');
  });

  test('applies optional AI resegmentation only through the review flow', async () => {
    const onAiResegment = jest.fn().mockResolvedValue({
      tokens: ['想', '喝', '水'],
      provider: 'cboard-api-ai'
    });
    const wrapper = mount(
      <ReceiverLoopPanel
        boards={[]}
        intl={null}
        onApplyOutput={onApplyOutput}
        onJumpBoard={jest.fn()}
        historyItems={[]}
        aiAvailable
        onAiResegment={onAiResegment}
      />
    );

    await setInput(wrapper, '想喝水');
    wrapper
      .find('ForwardRef(Button)')
      .filterWhere(node => node.text() === '生成图片序列')
      .first()
      .simulate('click');
    await act(async () => {
      jest.runAllTimers();
    });
    wrapper.update();

    await act(async () => {
      wrapper
        .find('ForwardRef(Button)')
        .filterWhere(node => node.text() === 'AI 优化分词')
        .first()
        .simulate('click');
      await Promise.resolve();
    });
    wrapper.update();

    expect(onAiResegment).toHaveBeenCalledWith(
      expect.objectContaining({
        text: '想喝水',
        pictogramVocabulary: expect.any(Array)
      })
    );
    expect(wrapper.text()).toContain('当前结果尚未改变');
    expect(onApplyOutput).not.toHaveBeenCalled();
    await act(async () => {
      wrapper
        .find('ForwardRef(Button)')
        .filterWhere(node => node.text() === '采用分词建议')
        .first()
        .simulate('click');
    });
    wrapper.update();
    expect(wrapper.text()).toContain('AI 分词已应用，可以继续人工确认。');
    expect(wrapper.find('[aria-label="AI 分词建议"]')).toHaveLength(0);
  });

  test('keeps the current pictures when AI merges them into a single unpictured word', async () => {
    const onAiResegment = jest.fn().mockResolvedValue({ tokens: ['想喝水'] });
    const fallback = symbolMatching.matchTextToCommunicationTiles.getMockImplementation();
    symbolMatching.matchTextToCommunicationTiles.mockImplementation(
      (text, boards, options) =>
        options?.preSegmented?.[0] === text
          ? {
              inputText: text,
              segmentation: { segments: [text] },
              matches: [{ token: text, matchType: 'none', tile: null }]
            }
          : fallback(text, boards, options)
    );
    const wrapper = mount(
      <ReceiverLoopPanel
        boards={[]}
        intl={null}
        onApplyOutput={onApplyOutput}
        onJumpBoard={jest.fn()}
        historyItems={[]}
        aiAvailable
        onAiResegment={onAiResegment}
      />
    );
    try {
      await setInput(wrapper, '想喝水');
      wrapper
        .find('ForwardRef(Button)')
        .filterWhere(node => node.text() === '生成图片序列')
        .first()
        .simulate('click');
      await act(async () => {
        jest.runAllTimers();
      });
      wrapper.update();
      const rows = () =>
        wrapper
          .find('.CommunicationSupportPanel__matchRow')
          .map(row => row.text());
      const before = rows();
      expect(before).toHaveLength(3);
      await act(async () => {
        wrapper
          .find('ForwardRef(Button)')
          .filterWhere(node => node.text() === 'AI 优化分词')
          .first()
          .simulate('click');
        await Promise.resolve();
      });
      wrapper.update();
      expect(onAiResegment).toHaveBeenCalledTimes(1);
      expect(wrapper.text()).toContain('AI 建议会改动已核对的图卡或文字位置');
      expect(wrapper.find('[aria-label="AI 分词建议"]')).toHaveLength(0);
      expect(rows()).toEqual(before);
      expect(onApplyOutput).not.toHaveBeenCalled();
    } finally {
      wrapper.unmount();
      symbolMatching.matchTextToCommunicationTiles.mockImplementation(fallback);
    }
  });

  test.each(['during', 'after', 'changed'])(
    'preserves a restored-draft AI result across an equivalent board refresh: %s',
    async mode => {
      const values = new Map();
      const repo = createCommunicationRepository({
        storage: {
          getItem: key => values.get(key) || null,
          setItem: (key, value) => values.set(key, value)
        },
        now: () => 100
      });
      const boards = [
        {
          id: 'home',
          name: '首页',
          tiles: [{ id: 'water', label: '水', image: '/water.png' }]
        }
      ];
      let resolveSuggestion;
      const onAiResegment = jest.fn(
        () =>
          new Promise(resolve => {
            resolveSuggestion = resolve;
          })
      );
      const props = {
        boards,
        intl: null,
        onApplyOutput,
        onJumpBoard: jest.fn(),
        onCreateDraft: repo.createReceiverDraft,
        onUpdateDraft: repo.updateReceiverDraft,
        aiAvailable: true,
        onAiResegment
      };
      let wrapper = mount(<ReceiverLoopPanel {...props} />);
      await setInput(wrapper, '想喝水');
      wrapper
        .find('ForwardRef(Button)')
        .filterWhere(node => node.text() === '生成图片序列')
        .first()
        .simulate('click');
      await act(async () => {
        jest.runAllTimers();
      });
      wrapper.update();
      const draft = repo.loadResumableReceiverRecord();
      expect(draft).toBeTruthy();
      wrapper.unmount();
      wrapper = mount(<ReceiverLoopPanel {...props} initialRecord={draft} />);
      const before = wrapper
        .find('ForwardRef(TextField)')
        .at(1)
        .prop('value');
      await act(async () => {
        wrapper
          .find('ForwardRef(Button)')
          .filterWhere(node => node.text() === 'AI 优化分词')
          .first()
          .simulate('click');
      });
      const refreshedBoards = JSON.parse(JSON.stringify(boards));
      if (mode === 'changed') refreshedBoards[0].tiles[0].label = '药';
      if (mode !== 'after') {
        await act(async () => {
          wrapper.setProps({ boards: refreshedBoards });
        });
      }
      await act(async () => {
        resolveSuggestion({ tokens: ['想', '喝', '水'] });
        await Promise.resolve();
      });
      if (mode === 'after') {
        await act(async () => {
          wrapper.setProps({ boards: refreshedBoards });
        });
      }
      wrapper.update();
      expect(onAiResegment).toHaveBeenCalledTimes(1);
      expect(
        wrapper
          .find('ForwardRef(TextField)')
          .at(1)
          .prop('value')
      ).toBe(before);
      expect(wrapper.find('[aria-label="AI 分词建议"]')).toHaveLength(
        mode === 'changed' ? 0 : 1
      );
      expect(onApplyOutput).not.toHaveBeenCalled();
      if (mode !== 'changed') {
        await act(async () => {
          wrapper
            .find('ForwardRef(Button)')
            .filterWhere(node => node.text() === '采用分词建议')
            .first()
            .simulate('click');
        });
        wrapper.update();
        expect(
          wrapper
            .find('ForwardRef(TextField)')
            .at(1)
            .prop('value')
        ).toBe('想 / 喝 / 水');
      }
      wrapper.unmount();
    }
  );

  test.each(['dismiss', 'edit', 'late', 'lossy'])(
    'does not replace the current draft for an AI suggestion that is %s',
    async mode => {
      let resolveSuggestion;
      const onAiResegment = jest.fn(
        () =>
          new Promise(resolve => {
            resolveSuggestion = resolve;
          })
      );
      const wrapper = mount(
        <ReceiverLoopPanel
          boards={[]}
          intl={null}
          onApplyOutput={onApplyOutput}
          onJumpBoard={jest.fn()}
          historyItems={[]}
          aiAvailable
          onAiResegment={onAiResegment}
        />
      );
      await setInput(wrapper, '想喝水');
      wrapper
        .find('ForwardRef(Button)')
        .filterWhere(node => node.text() === '生成图片序列')
        .first()
        .simulate('click');
      await act(async () => {
        jest.runAllTimers();
      });
      wrapper.update();
      await act(async () => {
        wrapper
          .find('ForwardRef(Button)')
          .filterWhere(node => node.text() === 'AI 优化分词')
          .first()
          .simulate('click');
      });
      if (mode === 'late') await setInput(wrapper, '不要喝水');
      await act(async () => {
        resolveSuggestion({
          tokens: mode === 'lossy' ? ['喝', '水'] : ['想', '喝', '水']
        });
        await Promise.resolve();
      });
      wrapper.update();
      if (mode === 'dismiss') {
        await act(async () => {
          wrapper
            .find('ForwardRef(Button)')
            .filterWhere(node => node.text() === '保留当前结果')
            .first()
            .simulate('click');
        });
      }
      if (mode === 'edit') await setInput(wrapper, '不要喝水');
      wrapper.update();
      expect(wrapper.find('[aria-label="AI 分词建议"]')).toHaveLength(0);
      expect(wrapper.text()).not.toContain('AI 分词已应用');
      expect(onApplyOutput).not.toHaveBeenCalled();
      if (mode === 'lossy') expect(wrapper.text()).toContain('未完整保留原文');
      wrapper.unmount();
    }
  );

  test('blocks final output and display while an unmatched negation would be omitted', async () => {
    symbolMatching.matchTextToCommunicationTiles.mockReturnValue({
      segmentation: {
        segments: ['不', '想', '喝', '水'],
        engine: 'intl-segmenter'
      },
      matches: [
        { token: '不', tile: null, matchType: 'none' },
        ...mockedMatches
      ],
      matchRate: 0.75
    });
    const wrapper = mount(
      <ReceiverLoopPanel
        boards={[]}
        intl={null}
        onApplyOutput={onApplyOutput}
        onJumpBoard={jest.fn()}
        historyItems={[]}
        onAppendHistory={onAppendHistory}
      />
    );
    await setInput(wrapper, '不想喝水');
    wrapper
      .find('ForwardRef(Button)')
      .filterWhere(node => node.text() === '生成图片序列')
      .first()
      .simulate('click');
    await act(async () => {
      jest.runAllTimers();
    });
    wrapper.update();
    for (const label of ['发送到输出栏', '全屏展示']) {
      const button = wrapper
        .find('ForwardRef(Button)')
        .filterWhere(node => node.text() === label)
        .first();
      expect(button.prop('disabled')).toBe(label === '发送到输出栏');
      await act(async () => {
        button.prop('onClick')();
      });
    }
    expect(onApplyOutput).not.toHaveBeenCalled();
    expect(onAppendHistory).not.toHaveBeenCalled();
    wrapper.unmount();
  });

  test('keeps editable segmentation when the monthly AI quota is exhausted', async () => {
    const onAiResegment = jest.fn().mockRejectedValue({
      response: {
        status: 429,
        data: {
          error: { code: 'COMMUNICATION_MONTHLY_QUOTA_EXCEEDED' }
        }
      }
    });
    const wrapper = mount(
      <ReceiverLoopPanel
        boards={[]}
        intl={null}
        onApplyOutput={onApplyOutput}
        onJumpBoard={jest.fn()}
        historyItems={[]}
        aiAvailable
        onAiResegment={onAiResegment}
      />
    );

    await setInput(wrapper, '我想喝水');
    wrapper
      .find('ForwardRef(Button)')
      .filterWhere(node => node.text() === '生成图片序列')
      .first()
      .simulate('click');
    await act(async () => {
      jest.runAllTimers();
    });
    wrapper.update();

    await act(async () => {
      wrapper
        .find('ForwardRef(Button)')
        .filterWhere(node => node.text() === 'AI 优化分词')
        .first()
        .simulate('click');
      await Promise.resolve();
    });
    wrapper.update();

    expect(wrapper.text()).toContain('本月 AI 增强额度已用完');
    expect(wrapper.text()).toContain('分词结果（可修改）');
  });

  test('fills editable input from image OCR without matching automatically', async () => {
    const onRecognizeImageText = jest.fn().mockResolvedValue({
      text: ' 我想\n喝水 ',
      provider: 'cboard-api-ai',
      sourceStored: false
    });
    const wrapper = mount(
      <ReceiverLoopPanel
        boards={[]}
        intl={null}
        onApplyOutput={onApplyOutput}
        onJumpBoard={jest.fn()}
        historyItems={[]}
        imageOcrAvailable
        onRecognizeImageText={onRecognizeImageText}
      />
    );

    wrapper
      .find('ForwardRef(Button)')
      .filterWhere(node => node.text() === '图片识字')
      .first()
      .simulate('click');
    wrapper.update();

    const file = new File(['image'], 'request.png', {
      type: 'image/png'
    });
    await act(async () => {
      wrapper
        .find('input[type="file"]')
        .first()
        .simulate('change', {
          target: { files: [file] }
        });
    });
    wrapper.update();

    await act(async () => {
      wrapper
        .find('ForwardRef(Button)')
        .filterWhere(node => node.text() === '发送并识别')
        .first()
        .simulate('click');
      await Promise.resolve();
    });
    wrapper.update();

    expect(onRecognizeImageText).toHaveBeenCalledWith(file);
    expect(
      wrapper
        .find('ForwardRef(TextField)')
        .first()
        .prop('value')
    ).toBe('我想 喝水');
    expect(wrapper.text()).toContain(
      '识别文字已填入，可继续人工修改后再生成图片序列。'
    );
    expect(symbolMatching.matchTextToCommunicationTiles).not.toHaveBeenCalled();
  });

  test('keeps manual text input available when image OCR is rate limited', async () => {
    const onRecognizeImageText = jest.fn().mockRejectedValue({
      response: { status: 429, data: {} }
    });
    const wrapper = mount(
      <ReceiverLoopPanel
        boards={[]}
        intl={null}
        onApplyOutput={onApplyOutput}
        onJumpBoard={jest.fn()}
        historyItems={[]}
        imageOcrAvailable
        onRecognizeImageText={onRecognizeImageText}
      />
    );

    wrapper
      .find('ForwardRef(Button)')
      .filterWhere(node => node.text() === '图片识字')
      .first()
      .simulate('click');
    wrapper.update();
    const file = new File(['image'], 'request.png', {
      type: 'image/png'
    });
    await act(async () => {
      wrapper
        .find('input[type="file"]')
        .first()
        .simulate('change', {
          target: { files: [file] }
        });
    });
    wrapper.update();

    await act(async () => {
      wrapper
        .find('ForwardRef(Button)')
        .filterWhere(node => node.text() === '发送并识别')
        .first()
        .simulate('click');
      await Promise.resolve();
    });
    wrapper.update();

    expect(wrapper.text()).toContain('图片识字请求较多，请稍后重试');
    expect(wrapper.text()).toContain('当前仍可手工输入文字');
  });

  test('cancels a delayed match when the caregiver resets the input', async () => {
    const wrapper = mount(
      <ReceiverLoopPanel
        boards={[]}
        intl={null}
        onApplyOutput={onApplyOutput}
        onJumpBoard={jest.fn()}
        onAppendHistory={onAppendHistory}
        historyItems={[]}
      />
    );

    await setInput(wrapper, '我想喝水');

    wrapper
      .find('ForwardRef(Button)')
      .filterWhere(node => node.text() === '生成图片序列')
      .first()
      .simulate('click');

    wrapper
      .find('ForwardRef(Button)')
      .filterWhere(node => node.text() === '重新输入')
      .first()
      .simulate('click');

    await act(async () => {
      jest.runAllTimers();
    });
    wrapper.update();

    expect(symbolMatching.matchTextToCommunicationTiles).not.toHaveBeenCalled();
    expect(wrapper.text()).not.toContain('预览图片：');
    wrapper.unmount();
  });

  test('hides unsupported browser speech and keeps text input available', () => {
    const wrapper = mount(
      <ReceiverLoopPanel
        boards={[]}
        intl={null}
        onApplyOutput={onApplyOutput}
        onJumpBoard={jest.fn()}
        historyItems={[]}
        speech={{
          isAvailable: false,
          isListening: false,
          interimText: '',
          error: '',
          startListening: jest.fn(),
          stopListening: jest.fn()
        }}
      />
    );

    expect(wrapper.text()).toContain(
      '当前环境不支持浏览器语音输入，请使用文字输入。'
    );
    expect(
      wrapper
        .find('ForwardRef(Button)')
        .filterWhere(node => node.text() === '语音输入')
    ).toHaveLength(0);
    expect(wrapper.find('ForwardRef(TextField)')).toHaveLength(1);
    wrapper.unmount();
  });
});
