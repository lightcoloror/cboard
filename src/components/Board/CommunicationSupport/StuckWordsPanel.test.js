import React from 'react';
import { mount } from 'enzyme';
import { act } from 'react-dom/test-utils';
import CommunicationManagementDialog from './CommunicationManagementDialog.component';
import CommunicationSupportPanel from './CommunicationSupportPanel.component';
import StuckWordsPanel from './StuckWordsPanel.component';
import {
  loadStuckWordsState,
  recordStuckWord
} from '../../../common/communicationSupport/stuckWordsTracker';
import { useCommunicationSpeechRecognition } from '../../../common/communicationSupport/communicationSpeech';

jest.mock('../../UI/BackButton', () => () => null);
jest.mock('../Symbol', () => {
  return function MockSymbol({ label }) {
    return <span data-symbol-label={label}>{label}</span>;
  };
});
jest.mock('../../../common/communicationSupport/communicationSpeech', () => ({
  useCommunicationSpeechRecognition: jest.fn()
}));

describe('StuckWordsPanel caregiver management tab and zero main-screen exposure', () => {
  let wrappers = [];

  beforeEach(() => {
    window.localStorage.clear();
    useCommunicationSpeechRecognition.mockReturnValue({
      isAvailable: false,
      isListening: false,
      interimText: '',
      error: '',
      startListening: jest.fn(),
      stopListening: jest.fn(),
      abortListening: jest.fn()
    });
  });

  afterEach(() => {
    wrappers.forEach(w => w.unmount());
    wrappers = [];
  });

  test('renders top 5 stuck words, pause switch, and one-click clear inside caregiver management dialog without internal codenames', () => {
    const now = Date.now();
    recordStuckWord({ word: '翻身', source: 'clarify_mark', now: now - 5000 });
    recordStuckWord({
      word: '翻身',
      source: 'missing_picture',
      now: now - 4000
    });
    recordStuckWord({
      word: '吸痰',
      source: 'missing_picture',
      now: now - 3000
    });

    const wrapper = mount(
      <CommunicationManagementDialog
        open
        onClose={jest.fn()}
        savedPhrases={[]}
        historyItems={[]}
        onSavedPhrasesChange={jest.fn()}
        onHistoryChange={jest.fn()}
        onApplyOutput={jest.fn()}
        onSpeak={jest.fn()}
      />
    );
    wrappers.push(wrapper);

    // Switch to "卡壳词（7天）" tab
    const tabButton = wrapper
      .find('ForwardRef(Button)')
      .filterWhere(node => node.text().includes('卡壳词（7天）'))
      .first();
    expect(tabButton.exists()).toBe(true);

    act(() => {
      tabButton.prop('onClick')();
    });
    wrapper.update();

    const card = wrapper.find('.CommunicationSupportPanel__stuckWordsCard');
    expect(card.exists()).toBe(true);
    expect(card.text()).toContain('本周最常卡壳词（仅本机最近 7 天）');
    expect(card.text()).toContain('翻身');
    expect(card.text()).toContain('共 2 次');
    expect(card.text()).toContain('澄清标卡 1 · 缺词补图 1');
    expect(card.text()).toContain('吸痰');

    // Strictly mutually exclusive tab rendering: must NEVER expose device-data destructive controls
    expect(wrapper.text()).not.toContain('清除全部本机数据');
    expect(wrapper.text()).not.toContain('导出完整本机备份');
    expect(wrapper.text()).not.toContain('只清除私人图片');
    expect(wrapper.text()).not.toContain('远程备图');
    expect(
      wrapper
        .find('ForwardRef(Button)')
        .filterWhere(node => node.text().includes('清除全部本机数据'))
        .exists()
    ).toBe(false);

    // No internal codenames in rendered text or attributes
    const html = card.html();
    const forbiddenCodeA = ['U', '4'].join('');
    const forbiddenCodeB = ['Batch', '13'].join('');
    expect(html).not.toContain(forbiddenCodeA);
    expect(html).not.toContain(forbiddenCodeB);

    // Toggle off
    const toggleBtn = wrapper.find(
      'button.CommunicationSupportPanel__stuckWordsToggle'
    );
    expect(toggleBtn.prop('aria-checked')).toBe(true);
    act(() => {
      toggleBtn.simulate('click');
    });
    wrapper.update();

    expect(
      wrapper
        .find('button.CommunicationSupportPanel__stuckWordsToggle')
        .prop('aria-checked')
    ).toBe(false);
    expect(wrapper.text()).toContain(
      '已关闭本机统计，新的标卡和缺词不会被记录'
    );
    expect(
      recordStuckWord({ word: '胃药', source: 'missing_picture' }).recorded
    ).toBe(false);

    // One-click clear
    const clearBtn = wrapper.find(
      'button.CommunicationSupportPanel__stuckWordsClearBtn'
    );
    expect(clearBtn.prop('disabled')).toBe(false);
    act(() => {
      clearBtn.simulate('click');
    });
    wrapper.update();

    expect(
      wrapper
        .find('button.CommunicationSupportPanel__stuckWordsClearBtn')
        .prop('disabled')
    ).toBe(true);
    expect(wrapper.text()).toContain('已清空本机卡壳词统计。');
    expect(wrapper.text()).toContain('最近 7 天还没有卡壳词记录');
    expect(loadStuckWordsState().events).toEqual([]);
  });

  test('never exposes stuck words UI on patient expression or receiver main screens', () => {
    recordStuckWord({ word: '翻身', source: 'clarify_mark' });

    const expressWrapper = mount(
      <CommunicationSupportPanel
        boards={[]}
        output={[{ id: '1', label: '喝水' }]}
        activeBoardId="root"
        pictogramOrdering={{}}
        onPictogramUsed={jest.fn()}
        onChangeSpeechRate={jest.fn()}
        onChangeDisplaySettings={jest.fn()}
        onApplyOutput={jest.fn()}
        onJumpBoard={jest.fn()}
        onSpeak={jest.fn()}
        onCancelSpeech={jest.fn()}
        receiverActive={false}
        managementRequested={false}
      />
    );
    wrappers.push(expressWrapper);

    expect(
      expressWrapper.find('.CommunicationSupportPanel__stuckWordsCard').exists()
    ).toBe(false);
    expect(expressWrapper.text()).not.toContain('本周最常卡壳词');

    const receiveWrapper = mount(
      <CommunicationSupportPanel
        boards={[]}
        output={[]}
        activeBoardId="root"
        pictogramOrdering={{}}
        onPictogramUsed={jest.fn()}
        onChangeSpeechRate={jest.fn()}
        onChangeDisplaySettings={jest.fn()}
        onApplyOutput={jest.fn()}
        onJumpBoard={jest.fn()}
        onSpeak={jest.fn()}
        onCancelSpeech={jest.fn()}
        receiverActive
        managementRequested={false}
      />
    );
    wrappers.push(receiveWrapper);

    expect(
      receiveWrapper.find('.CommunicationSupportPanel__stuckWordsCard').exists()
    ).toBe(false);
    expect(receiveWrapper.text()).not.toContain('本周最常卡壳词');
  });

  test('supports initialTab="stuck-words" via validTabs and mutually excludes device-data across tab switches', () => {
    const wrapper = mount(
      <CommunicationManagementDialog
        open
        initialTab="stuck-words"
        onClose={jest.fn()}
        savedPhrases={[]}
        historyItems={[]}
        onSavedPhrasesChange={jest.fn()}
        onHistoryChange={jest.fn()}
        onApplyOutput={jest.fn()}
        onSpeak={jest.fn()}
      />
    );
    wrappers.push(wrapper);

    expect(
      wrapper.find('.CommunicationSupportPanel__stuckWordsCard').exists()
    ).toBe(true);
    expect(wrapper.text()).not.toContain('清除全部本机数据');
    expect(wrapper.text()).not.toContain('导出完整本机备份');
    expect(wrapper.text()).not.toContain('导出常用语');

    // Switch to "本机数据" -> renders device-data and hides stuck-words
    const deviceTabBtn = wrapper
      .find('ForwardRef(Button)')
      .filterWhere(node => node.text() === '本机数据')
      .first();
    act(() => {
      deviceTabBtn.prop('onClick')();
    });
    wrapper.update();

    expect(
      wrapper.find('.CommunicationSupportPanel__stuckWordsCard').exists()
    ).toBe(false);
    expect(wrapper.text()).toContain('清除全部本机数据');
    expect(wrapper.text()).toContain('导出完整本机备份');

    // Unknown initialTab safely falls back to "phrases"
    const fallbackWrapper = mount(
      <CommunicationManagementDialog
        open
        initialTab="invalid-tab-key"
        onClose={jest.fn()}
        savedPhrases={[]}
        historyItems={[]}
        onSavedPhrasesChange={jest.fn()}
        onHistoryChange={jest.fn()}
        onApplyOutput={jest.fn()}
        onSpeak={jest.fn()}
      />
    );
    wrappers.push(fallbackWrapper);

    expect(
      fallbackWrapper
        .find('.CommunicationSupportPanel__stuckWordsCard')
        .exists()
    ).toBe(false);
    expect(fallbackWrapper.text()).toContain('导出常用语');
    expect(fallbackWrapper.text()).not.toContain('清除全部本机数据');
  });

  test('shows plain-Chinese storage write failure feedback instead of false success when localStorage.setItem throws QuotaExceededError', () => {
    const now = 1766649600000;
    const quotaStorage = {
      getItem: jest.fn(() =>
        JSON.stringify({
          schemaVersion: 1,
          enabled: true,
          events: [{ word: '翻身', source: 'clarify_mark', ts: now - 1000 }]
        })
      ),
      setItem: jest.fn(() => {
        const err = new Error('QuotaExceededError');
        err.name = 'QuotaExceededError';
        throw err;
      })
    };
    const onChange = jest.fn();

    const wrapper = mount(
      <StuckWordsPanel
        storage={quotaStorage}
        now={now}
        onChange={onChange}
      />
    );
    wrappers.push(wrapper);

    expect(wrapper.text()).toContain('翻身');

    // Attempt toggle off under QuotaExceededError -> must keep aria-checked=true and report write failure
    act(() => {
      wrapper
        .find('button.CommunicationSupportPanel__stuckWordsToggle')
        .simulate('click');
    });
    wrapper.update();

    expect(
      wrapper
        .find('button.CommunicationSupportPanel__stuckWordsToggle')
        .prop('aria-checked')
    ).toBe(true);
    expect(wrapper.text()).not.toContain('已关闭本机统计');
    expect(wrapper.text()).toContain(
      '本机存储空间已满或受限，本次更改未能保存'
    );
    expect(wrapper.text()).not.toContain('QuotaExceededError');
    expect(onChange).not.toHaveBeenCalled();

    // Attempt one-click clear under QuotaExceededError -> must NOT claim cleared and must retain items
    act(() => {
      wrapper
        .find('button.CommunicationSupportPanel__stuckWordsClearBtn')
        .simulate('click');
    });
    wrapper.update();

    expect(wrapper.text()).not.toContain('已清空本机卡壳词统计');
    expect(wrapper.text()).toContain('翻身');
    expect(
      wrapper
        .find('button.CommunicationSupportPanel__stuckWordsClearBtn')
        .prop('disabled')
    ).toBe(false);
    expect(wrapper.text()).toContain(
      '本机存储空间已满或受限，本次更改未能保存'
    );
    expect(onChange).not.toHaveBeenCalled();
  });
});
