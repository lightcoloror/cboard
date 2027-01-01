import React from 'react';
import { mount } from 'enzyme';
import { act } from 'react-dom/test-utils';
import {
  RECEIVER_PREFERENCES_STORAGE_KEY,
  saveReceiverPreferences
} from '../../../common/communicationSupport/receiverPreferences';
import ReceiverLoopPanel from './ReceiverLoopPanel.component';
import * as imageVerification from '../../../common/communicationSupport/browserImageVerification';
import * as symbolMatching from '../../../common/communicationSupport/symbolMatching';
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
    await click('全屏给 TA 看');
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
    expect(wrapper.find('section[aria-label="尚需伙伴解释"]').exists()).toBe(true);
    expect(wrapper.text()).not.toContain('本机图片暂不可用');
    await click('全屏给 TA 看');
    fail = true;
    await click('我会辅助解释，继续展示');
    expect(onApplyOutput).not.toHaveBeenCalled();
    expect(wrapper.text()).toContain('尚未保存');
    fail = false;
    await click('全屏给 TA 看');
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
    await click('全屏给 TA 看');
    await click('我会辅助解释，继续展示');
    expect(repo.loadCommunicationHistory()).toEqual(records);
    expect(repo.loadReceiverRecords()).toHaveLength(1);
    expect(speak).not.toHaveBeenCalled();
    wrapper.unmount();
  });
  test('recovered recognition stays in the list until the caregiver uses or abandons it', async () => {
    const result = {
      audioId: 'sealed',
      accountScope: 'synthetic',
      text: '我要喝水'
    };
    const acknowledgeAudioResult = jest.fn().mockResolvedValue(true);
    const abandonAudioResult = jest.fn().mockResolvedValue(true);
    const wrapper = mount(
      <ReceiverLoopPanel
        boards={[]}
        onApplyOutput={onApplyOutput}
        onJumpBoard={jest.fn()}
        speech={{
          pendingAudioResults: [result],
          acknowledgeAudioResult,
          abandonAudioResult
        }}
      />
    );
    const click = async text => {
      await act(async () =>
        wrapper
          .find('ForwardRef(Button)')
          .filterWhere(node => node.text() === text)
          .first()
          .prop('onClick')()
      );
      wrapper.update();
    };
    expect(
      wrapper
        .find('ForwardRef(TextField)')
        .first()
        .prop('value')
    ).toBe('');
    expect(acknowledgeAudioResult).not.toHaveBeenCalled();
    expect(abandonAudioResult).not.toHaveBeenCalled();
    await click('使用这段文字');
    expect(
      wrapper
        .find('ForwardRef(TextField)')
        .first()
        .prop('value')
    ).toBe(result.text);
    expect(acknowledgeAudioResult).toHaveBeenCalledWith(result);
    expect(onApplyOutput).not.toHaveBeenCalled();
    await click('放弃这段录音');
    expect(abandonAudioResult).toHaveBeenCalledWith(result);
    wrapper.unmount();
  });

  test('assisted fullscreen snapshots converted text-only items before sharing', async () => {
    symbolMatching.matchTextToCommunicationTiles.mockReturnValue({
      matches: [{ token: '不要', tile: null, matchType: 'none' }],
      matchRate: 0
    });
    const share = jest.fn(() => ({ ok: true }));
    const values = new Map();
    const repo = createCommunicationRepository({
      storage: {
        getItem: key => values.get(key) || null,
        setItem: (key, value) => values.set(key, value)
      }
    });
    const wrapper = mount(
      <ReceiverLoopPanel
        boards={[]}
        onApplyOutput={onApplyOutput}
        onJumpBoard={jest.fn()}
        onShareReceiver={share}
        onCreateDraft={repo.createReceiverDraft}
        onUpdateDraft={repo.updateReceiverDraft}
        onConfirmDraft={repo.confirmReceiverDraft}
      />
    );
    await setInput(wrapper, '不要');
    const click = async text => {
      await act(async () =>
        wrapper
          .find('ForwardRef(Button)')
          .filterWhere(node => node.text() === text)
          .first()
          .prop('onClick')()
      );
      wrapper.update();
    };
    await click('生成图片序列');
    await act(async () => jest.runAllTimers());
    wrapper.update();
    await click('全屏给 TA 看');
    await click('我会辅助解释，继续展示');
    const fullscreen = wrapper
      .find('MockReceiverDisplay')
      .filterWhere(node => node.prop('open'))
      .first();
    const items = fullscreen.prop('items');
    expect(items).toEqual([
      expect.objectContaining({ label: '不要', textOnly: true })
    ]);
    expect(
      fullscreen.prop('onShare')(items, {
        speechText: '不要',
        isCurrent: () => true
      })
    ).toEqual({ ok: true });
    expect(share).toHaveBeenCalledTimes(1);
    wrapper.unmount();
  });

  const onApplyOutput = jest.fn();
  const onAppendHistory = jest.fn();

  beforeEach(() => {
    jest.useFakeTimers();
    window.localStorage.removeItem(RECEIVER_PREFERENCES_STORAGE_KEY);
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
    window.localStorage.removeItem(RECEIVER_PREFERENCES_STORAGE_KEY);
    jest.runOnlyPendingTimers();
    jest.useRealTimers();
  });

  test('publishes review while image preparation is stalled and invalidates it on edit', async () => {
    const original = Object.getOwnPropertyDescriptor(window, 'caches');
    Object.defineProperty(window, 'caches', { configurable: true, value: {} });
    let rejectImages;
    const warm = jest.spyOn(imageVerification, 'prepareSelectedPackagedImages')
      .mockImplementation(() => new Promise((_, reject) => { rejectImages = reject; }));
    const wrapper = mount(<ReceiverLoopPanel boards={[]} onJumpBoard={jest.fn()} />);
    try {
      await setInput(wrapper, '想喝水');
      wrapper.find('ForwardRef(Button)').filterWhere(button => button.text() === '生成图片序列')
        .first().simulate('click');
      await act(async () => { jest.runAllTimers(); });
      wrapper.update();
      expect(warm).toHaveBeenCalledTimes(1);
      expect(wrapper.find('.ReceiverCards li')).toHaveLength(3);
      const { isCurrent } = warm.mock.calls[0][1];
      expect(isCurrent()).toBe(true);
      await setInput(wrapper, '新文字');
      expect(isCurrent()).toBe(false);
      await act(async () => { rejectImages(new Error('offline')); });
      expect(wrapper.find('ForwardRef(TextField)').first().prop('value')).toBe('新文字');
    } finally {
      wrapper.unmount();
      warm.mockRestore();
      if (original) Object.defineProperty(window, 'caches', original);
      else delete window.caches;
    }
  });

  test('patient receive review opens fullscreen without offering to send cards to output', async () => {
    const wrapper = mount(
      <ReceiverLoopPanel simplified boards={[]} onJumpBoard={jest.fn()} />
    );
    await setInput(wrapper, '想喝水');
    const action = label => wrapper.find('ForwardRef(Button)')
      .filterWhere(button => button.text() === label);
    action('生成图片序列').first().simulate('click');
    await act(async () => jest.runAllTimers());
    wrapper.update();

    expect(wrapper.find('.ReceiverCards strong').map(node => node.text()).join(' / ')).toBe('想 / 喝 / 水');
    expect(action('发送到输出栏')).toHaveLength(0);
    action('全屏给 TA 看').first().simulate('click');
    expect(wrapper.find('.MockReceiverDisplay')).toHaveLength(1);
    wrapper.unmount();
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

    expect(wrapper.find('.ReceiverCards li')).toHaveLength(3);
    expect(wrapper.text()).not.toMatch(/图片匹配：|预览图片：|精确匹配/);
    expect(wrapper.find('summary').filterWhere(n=>n.text().includes('调整配图')).first().parent().prop('open')).toBeFalsy();
    expect(wrapper.find('.ReceiverCards strong').map(node => node.text()).join(' / ')).toBe('想 / 喝 / 水');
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

    expect(wrapper.find('.ReceiverCards strong').map(node => node.text()).join(' / ')).toBe('喝 / 想 / 水');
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

    expect(wrapper.find('.ReceiverCards strong').map(node => node.text()).join(' / ')).toBe('想 / 喝 / 饮料');

    expect(wrapper.text()).toContain('请看看换的图是不是这个意思：水');
    expect(wrapper.text()).not.toContain('发送到输出栏');
    expect(onApplyOutput).not.toHaveBeenCalled();
    expect(onAppendHistory).not.toHaveBeenCalled();

    wrapper
      .find('ForwardRef(Button)')
      .filterWhere(node => node.text() === '全屏给 TA 看')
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
      .filterWhere(node => node.text() === '按一下对着说')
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
    expect(wrapper.find('.ReceiverCards li')).toHaveLength(3);

    for (const error of ['not-allowed', 'network', 'no-speech']) {
      wrapper.find('ForwardRef(Button)').filterWhere(node => node.text() === '按一下对着说')
        .first().simulate('click');
      wrapper.setProps({ speech: { ...speech, error } });
      expect(deliverFinalSpeech('  ')).toBe(false);
      expect(wrapper.find('ForwardRef(TextField)').first().prop('value')).toBe('我想喝水');
      expect(wrapper.find('.ReceiverCards li')).toHaveLength(3);
    }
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
      .filterWhere(node => node.text() === '应用并重新配图')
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
    expect(wrapper.text()).toContain('已重新配图。');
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
      .filterWhere(node => node.text() === '按一下对着说')
      .first()
      .simulate('click');

    expect(speech.startListening).toHaveBeenCalledWith(expect.any(Function), {
      language: 'zh-CN',
      processLocally: true
    });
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
      }),
      expect.objectContaining({
        isCurrent: expect.any(Function),
        timeout: expect.any(Number)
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

  test('keeps simulated Cantonese transcript editable while matching local equivalents', async () => {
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
    expect(wrapper.text()).not.toContain('说话轻时打开');
    act(() => {
      saveReceiverPreferences({ weakVoiceSafeMode: true });
    });
    wrapper.update();

    wrapper
      .find('ForwardRef(Button)')
      .filterWhere(node => node.text() === '按一下对着说')
      .first()
      .simulate('click');

    expect(speech.startListening).toHaveBeenCalledWith(expect.any(Function), {
      language: 'auto',
      omniEligible: true,
      processLocally: false,
      weakVoiceSafeMode: true
    });

    symbolMatching.matchTextToCommunicationTiles.mockImplementationOnce(text => ({
      inputText: text,
      segmentation: { segments: [text] },
      matches: [{
        token: text, tile: { id: 'fixture', tile: { label: text } }, matchType: 'exact',
        sourceSpan: { start: 0, end: Array.from(text).length, offsetUnit: 'unicode-code-point' }
      }]
    }));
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
    const restoreTranscript = wrapper
      .find('ForwardRef(Button)')
      .filterWhere(node => node.text() === '恢复原识别文字')
      .first();
    expect(restoreTranscript).toHaveLength(1);
    expect(symbolMatching.matchTextToCommunicationTiles).toHaveBeenCalledTimes(
      1
    );
    expect(
      symbolMatching.matchTextToCommunicationTiles
    ).toHaveBeenLastCalledWith('我不舒服，想上厕所', [], expect.any(Object));
    expect(onRecordMissingTokens).not.toHaveBeenCalled();
    expect(wrapper.find('.MockReceiverDisplay')).toHaveLength(0);

    await act(async () => restoreTranscript.simulate('click'));
    wrapper.update();
    expect(wrapper.find('ForwardRef(TextField)').at(0).prop('value'))
      .toBe('我唔舒服，想去廁所');

    // The next transcript replaces the first and uses the same entry point.
    wrapper
      .find('ForwardRef(Button)')
      .filterWhere(node => node.text() === '按一下对着说')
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
      expect.objectContaining({
        isCurrent: expect.any(Function),
        timeout: expect.any(Number)
      })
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
      .filterWhere(node => node.text() === '全屏给 TA 看')
      .first()
      .simulate('click');
    wrapper.update();

    expect(onConfirmDraft).toHaveBeenCalled();
    expect(onSpeak).toHaveBeenCalledWith('想喝水', expect.any(Function));

    onSpeak.mockClear();
    wrapper.find('button.MockReceiverFeedbackRepeat').simulate('click');
    wrapper.update();

    expect(onRecordPatientFeedback).toHaveBeenCalledWith(
      'receiver-1',
      'repeat_requested'
    );
    expect(onSpeak).toHaveBeenCalledWith('想喝水', expect.any(Function));
    expect(wrapper.find('.MockReceiverDisplay')).toHaveLength(1);

    onRecordPatientFeedback.mockReturnValueOnce(null);
    wrapper.find('button.MockReceiverFeedbackNotUnderstood').simulate('click');
    wrapper.update();

    expect(onRecordPatientFeedback).toHaveBeenCalledWith(
      'receiver-1',
      'not_understood'
    );
    expect(wrapper.find('.MockReceiverDisplay')).toHaveLength(0);
    expect(wrapper.text()).toContain('患者反馈未能保存，仍可继续沟通。');

    wrapper
      .find('ForwardRef(Button)')
      .filterWhere(node => node.text() === '全屏给 TA 看')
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
    expect(wrapper.text()).toContain('已恢复上次的配图。');
    expect(wrapper.find('.ReceiverCards li')).toHaveLength(1);

    wrapper
      .find('.CommunicationSupportPanel__rxInlineClear')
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

  test('inserts a selected pictogram and records replayable correction evidence', async () => {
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

    expect(wrapper.find('.ReceiverCards strong').map(node => node.text()).join(' / ')).toBe('想 / 饮料 / 喝 / 水');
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
  });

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
        .filterWhere(
          node => node.prop('label') === '提交本次人工换图和删除供审核'
        )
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
      .filterWhere(node => node.text() === '应用并重新配图')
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
    expect(wrapper.text()).toContain('已重新配图。');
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
      }),
      expect.objectContaining({
        isCurrent: expect.any(Function),
        timeout: expect.any(Number)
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
    expect(wrapper.text()).not.toContain('发送到输出栏');
    const button = wrapper.find('ForwardRef(Button)')
      .filterWhere(node => node.text() === '全屏给 TA 看').first();
    expect(button.prop('disabled')).toBe(false);
    await act(async () => {
      button.prop('onClick')();
    });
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
    expect(wrapper.text()).toContain('分开或合并词语');
  });

  test('fills editable input from image OCR without matching automatically', async () => {
    const onRecognizeImageText = jest.fn().mockResolvedValue({
      text: ' 我想\n喝水 ',
      provider: 'cboard-api-ai',
      sourceStored: false
    });
    saveReceiverPreferences({ imageOcrEnabled: true });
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
      .find('[data-testid="receiver-ocr-camera"]')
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

    expect(onRecognizeImageText).toHaveBeenCalledWith(
      file,
      expect.objectContaining({
        isCurrent: expect.any(Function),
        timeout: expect.any(Number)
      })
    );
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
    saveReceiverPreferences({ imageOcrEnabled: true });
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
      .find('[data-testid="receiver-ocr-camera"]')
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

  test('renders 503 OCR degradation notice inside the open OCR modal dialog with role="alert" and retains it on close', async () => {
    const onRecognizeImageText = jest.fn().mockRejectedValue({
      message: 'Request failed with status code 503',
      response: {
        status: 503,
        data: {
          error: {
            code: 'COMMUNICATION_RATE_LIMIT_UNAVAILABLE',
            message: 'Communication enhancement limit store is unavailable'
          }
        }
      }
    });
    saveReceiverPreferences({ imageOcrEnabled: true });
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
      .find('[data-testid="receiver-ocr-camera"]')
      .first()
      .simulate('click');
    wrapper.update();

    const file = new File(['image'], 'request.png', { type: 'image/png' });
    await act(async () => {
      wrapper
        .find('input[type="file"]')
        .first()
        .simulate('change', { target: { files: [file] } });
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

    const openOcrDialog = wrapper
      .find('ForwardRef(Dialog)')
      .filterWhere(
        dialog =>
          dialog.prop('open') === true &&
          dialog.text().includes('从图片提取文字')
      );
    expect(openOcrDialog).toHaveLength(1);
    const alertNode = openOcrDialog.find('[role="alert"]');
    expect(alertNode.exists()).toBe(true);
    expect(alertNode.text()).toContain('云端服务暂时不可用');
    expect(alertNode.text()).not.toContain('Request failed');

    openOcrDialog
      .find('ForwardRef(Button)')
      .filterWhere(node => node.text() === '关闭')
      .first()
      .simulate('click');
    wrapper.update();

    expect(
      wrapper
        .find('.CommunicationSupportPanel__environmentNotice')
        .map(node => node.text())
        .join(' ')
    ).toContain('云端服务暂时不可用');
    wrapper.unmount();
  });

  test('R-015 keeps image OCR inside collapsed extra tools, warns on 81-120/120+ drafts without auto-matching, preserves full OCR draft, and matches once shortened to <=80 chars', async () => {
    const longParagraph =
      '请先喝半杯温水。' +
      '休息一会儿再测量血压，'.repeat(10) +
      '有不舒服告诉我。';
    const onRecognizeImageText = jest.fn().mockResolvedValue({
      text: longParagraph,
      provider: 'synthetic-ocr',
      sourceStored: false
    });
    const wrapper = mount(
      <ReceiverLoopPanel
        simplified
        boards={[]}
        intl={null}
        onApplyOutput={onApplyOutput}
        onJumpBoard={jest.fn()}
        historyItems={[]}
        imageOcrAvailable
        onRecognizeImageText={onRecognizeImageText}
      />
    );

    // OCR camera is hidden by default until enabled in /settings
    expect(wrapper.find('[data-testid="receiver-ocr-camera"]')).toHaveLength(0);
    expect(wrapper.text()).not.toContain('更多输入工具');
    act(() => {
      saveReceiverPreferences({ imageOcrEnabled: true });
    });
    wrapper.update();
    const ocrBtn = wrapper.find('[data-testid="receiver-ocr-camera"]');
    expect(ocrBtn).toHaveLength(1);
    ocrBtn.first().simulate('click');
    wrapper.update();

    const file = new File(['image'], 'notice.png', { type: 'image/png' });
    await act(async () => {
      wrapper
        .find('input[type="file"]')
        .first()
        .simulate('change', { target: { files: [file] } });
    });
    wrapper.update();

    symbolMatching.matchTextToCommunicationTiles.mockClear();
    await act(async () => {
      wrapper
        .find('ForwardRef(Button)')
        .filterWhere(node => node.text() === '发送并识别')
        .first()
        .simulate('click');
      await Promise.resolve();
    });
    wrapper.update();

    const recognizedValue = wrapper.find('textarea#receiver-input').prop('value');
    expect(Array.from(recognizedValue)).toHaveLength(120);
    expect(wrapper.text()).toContain('120 字');
    expect(wrapper.text()).toContain('一次说一句（最多 80 字）');
    expect(symbolMatching.matchTextToCommunicationTiles).not.toHaveBeenCalled();

    // Clicking match at 120 chars is blocked and retains original OCR text
    const matchButton = () =>
      wrapper.find('button.CommunicationSupportPanel__matchButton');
    await act(async () => matchButton().simulate('click'));
    wrapper.update();
    expect(wrapper.text()).toContain('一次说一句（最多 80 字），更方便 TA 看图。');
    expect(wrapper.find('textarea#receiver-input').prop('value')).toBe(
      recognizedValue
    );
    expect(symbolMatching.matchTextToCommunicationTiles).not.toHaveBeenCalled();

    // Picking a single-sentence candidate fills <=80 sentence and keeps restore button
    const pickSentenceBtn = wrapper
      .find('ForwardRef(Button)')
      .filterWhere(node => node.text().includes('选用单句：请先喝半杯温水。'));
    expect(pickSentenceBtn.length).toBeGreaterThan(0);
    await act(async () => pickSentenceBtn.first().simulate('click'));
    wrapper.update();
    expect(wrapper.find('textarea#receiver-input').prop('value')).toBe(
      '请先喝半杯温水。'
    );

    // Matching the shortened sentence succeeds
    await act(async () => {
      matchButton().simulate('click');
      jest.advanceTimersByTime(50);
    });
    wrapper.update();
    expect(
      symbolMatching.matchTextToCommunicationTiles
    ).toHaveBeenLastCalledWith('请先喝半杯温水。', [], expect.any(Object));

    // Restoring original OCR text recovers all 120 chars, and 79 / 80 / 81 boundaries hold
    const restoreBtn = wrapper
      .find('ForwardRef(Button)')
      .filterWhere(node => node.text() === '恢复识字原文');
    expect(restoreBtn).toHaveLength(1);
    await act(async () => restoreBtn.first().simulate('click'));
    wrapper.update();
    expect(wrapper.find('textarea#receiver-input').prop('value')).toBe(
      recognizedValue
    );

    symbolMatching.matchTextToCommunicationTiles.mockClear();
    await setInput(wrapper, '水'.repeat(81));
    await act(async () => matchButton().simulate('click'));
    wrapper.update();
    expect(symbolMatching.matchTextToCommunicationTiles).not.toHaveBeenCalled();

    for (const boundaryLen of [80, 79]) {
      const boundaryText = '水'.repeat(boundaryLen);
      await setInput(wrapper, boundaryText);
      await act(async () => {
        matchButton().simulate('click');
        jest.advanceTimersByTime(50);
      });
      wrapper.update();
      expect(
        symbolMatching.matchTextToCommunicationTiles
      ).toHaveBeenLastCalledWith(boundaryText, [], expect.any(Object));
    }

    wrapper.unmount();
  });

  test('guards a paste longer than 80 characters and can immediately match a short sentence', async () => {
    const wrapper = mount(
      <ReceiverLoopPanel
        boards={[]}
        onApplyOutput={jest.fn()}
        onJumpBoard={jest.fn()}
      />
    );
    const matchButton = () =>
      wrapper.find('button.CommunicationSupportPanel__matchButton');
    const paste = '我今天想喝水，然后去洗手。'.repeat(100);
    for (const text of ['水'.repeat(81), paste]) {
      symbolMatching.matchTextToCommunicationTiles.mockClear();
      await setInput(wrapper, text);
      await act(async () => matchButton().simulate('click'));
      wrapper.update();
      expect(wrapper.text()).toContain(
        '一次说一句（最多 80 字），更方便 TA 看图。'
      );
      expect(
        wrapper
          .find('ForwardRef(TextField)')
          .at(0)
          .prop('value')
      ).toBe(text);
      expect(matchButton().prop('disabled')).toBe(false);
      expect(
        symbolMatching.matchTextToCommunicationTiles
      ).not.toHaveBeenCalled();
    }
    for (const text of ['水'.repeat(80), '想喝水']) {
      await setInput(wrapper, text);
      await act(async () => {
        matchButton().simulate('click');
        jest.advanceTimersByTime(50);
      });
      wrapper.update();
      expect(
        symbolMatching.matchTextToCommunicationTiles
      ).toHaveBeenLastCalledWith(text, [], expect.any(Object));
      expect(wrapper.find('.CommunicationSupportPanel__results')).toHaveLength(1);
    }
    wrapper.unmount();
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
      .find('.CommunicationSupportPanel__rxInlineClear')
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
        .filterWhere(node => node.text() === '按一下对着说')
    ).toHaveLength(0);
    expect(wrapper.find('ForwardRef(TextField)')).toHaveLength(1);
    wrapper.unmount();
  });

  describe('N47 voice transcript semantics', () => {
    test.each([
      ['错字', '我想合水', '我想喝水'],
      ['错字', '我想上测所。', '我想上厕所。'],
      ['错字', '我度子疼', '我肚子疼'],
      ['错字', '不药冷水', '不要冷水'],
      ['错字', '我不想合水', '我不想喝水'],
      ['停顿', '我，嗯，想，喝水', '我想喝水'],
      ['停顿', '我想，喝水', '我想喝水'],
      ['停顿', '那个，不要，不要冷水', '不要冷水'],
      ['停顿', '我想，我想上厕所', '我想上厕所'],
      ['粤普', '我想飲水', '我想喝水'],
      ['粤普', '唔要冻水', '不要冷水'],
      ['粤普', '我不想飲凍水', '我不想喝冷水'],
      ['粤普', '系唔系想飲水？', '是不是想喝水？'],
      ['粤普', '我唔舒服，想去廁所', '我不舒服，想上厕所'],
      ['粤普', '我，嗯，想，饮水', '我想喝水']
    ])('positive %s | %s', async (_kind, raw, expected) => {
      await checkVoiceTranscript({ raw, expected });
    });

    test.each([
      ['异义', '我想喝河水', false],
      ['异义', '不要喝药水', false],
      ['异义', '我要那瓶药水', false],
      ['异义', '我想河水', true],
      ['异义', '河水', true],
      ['异义', '药水', true],
      ['异义', '不药', true],
      ['异义', '饮水机坏了', true],
      ['人物', '我叫张飲水', true],
      ['人物', '请找合水', true],
      ['人物', '那个人叫李度子', false],
      ['人物', '合成人小吴唔想饮水', true],
      ['极性', '不要，不要冷水，拿药水', false],
      ['极性', '我不是不想喝水', false],
      ['极性', '不。要冷水', false],
      ['极性', '我想，嗯。不要冷水', false],
      ['极性', '唔要食藥，只要飲水', true],
      ['停顿', '嗯，好', false],
      ['停顿', '我想喝水。嗯。不要冷水', false]
    ])('negative %s | %s', async (_kind, raw, needsReview) => {
      await checkVoiceTranscript({ raw, expected: raw, needsReview });
    });

    async function checkVoiceTranscript({ raw, expected, needsReview = false }) {
      const speech = {
        isAvailable: true,
        isSenseVoice: true,
        isListening: false,
        startListening: jest.fn()
      };
      const wrapper = mount(
        <ReceiverLoopPanel boards={[]} intl={null} speech={speech} />
      );

      try {
        wrapper
          .find('ForwardRef(Button)')
          .filterWhere(node => node.text() === '按一下对着说')
          .first()
          .simulate('click');
        const [voiceCallback] = speech.startListening.mock.calls[0];
        await act(async () => {
          voiceCallback(raw, { detectedLang: 'zh' });
          jest.runAllTimers();
        });
        wrapper.update();

        const textField = () => wrapper.find('ForwardRef(TextField)').at(0);
        expect(textField().prop('value')).toBe(expected);
        if (needsReview) {
          expect(wrapper.text()).toContain('请核对识别文字');
          expect(symbolMatching.matchTextToCommunicationTiles).not.toHaveBeenCalled();
        } else {
          expect(symbolMatching.matchTextToCommunicationTiles).toHaveBeenCalledWith(
            expected, expect.any(Array), expect.any(Object)
          );
        }
        expect(wrapper.find('.MockReceiverDisplay')).toHaveLength(0);

        if (expected !== raw) {
          const restore = wrapper.find('ForwardRef(Button)')
            .filterWhere(node => node.text() === '恢复原识别文字');
          expect(restore).toHaveLength(1);
          await act(async () => restore.first().simulate('click'));
          wrapper.update();
          expect(textField().prop('value')).toBe(raw);
        }
      } finally {
        wrapper.unmount();
      }
    }
  });
});

test('ordinary receive has no shortcut pills and clarification examples remain usable', async () => {
  symbolMatching.buildCommunicationTileCatalog.mockReturnValue([]);
  const props = {
    boards: [],
    onApplyOutput: jest.fn(),
    onJumpBoard: jest.fn()
  };
  const ordinary = mount(<ReceiverLoopPanel {...props} simplified />);
  expect(ordinary.find('.CommunicationSupportPanel__example')).toHaveLength(0);
  expect(ordinary.find('button.CommunicationSupportPanel__extraButton')).toHaveLength(0);
  expect(ordinary.find('button.CommunicationSupportPanel__rxSampleChip').map(c => c.text())).toEqual([
    '哪里不舒服？',
    '想吃什么？',
    '要喝热水还是温水？'
  ]);
  ordinary.unmount();

  const clarification = mount(
    <ReceiverLoopPanel
      {...props}
      onClarificationReply={jest.fn()}
      clarificationExamples={['你想喝水吗？']}
    />
  );
  const example = clarification.find(
    'button.CommunicationSupportPanel__example'
  );
  expect(example.text()).toBe('你想喝水吗？');
  await act(async () => example.simulate('click'));
  clarification.update();
  expect(clarification.find('textarea#receiver-input').prop('value')).toBe(
    '你想喝水吗？'
  );
  clarification.unmount();
});
