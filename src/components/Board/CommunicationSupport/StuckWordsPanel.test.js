import React from 'react';
import { mount } from 'enzyme';
import { act } from 'react-dom/test-utils';
import CommunicationManagementDialog from './CommunicationManagementDialog.component';
import CommunicationSupportPanel from './CommunicationSupportPanel.component';
import StuckWordsPanel from './StuckWordsPanel.component';
import {
  STUCK_WORDS_MEDICAL_DISCLAIMER,
  loadStuckWordsState,
  recordStuckWord
} from '../../../common/communicationSupport/stuckWordsTracker';
import {
  loadConfirmedExplanations,
  loadScopedPersonalImagePreferences,
  loadShortcutEntries
} from '../../../common/communicationSupport/stuckWordResolutions';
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

  test('CW-T03: displays non-diagnostic plain-Chinese disclaimer without medical diagnosis or risk tier labels', () => {
    const now = 1766649600000;
    recordStuckWord({ word: '吸痰', source: 'missing_picture', now });
    recordStuckWord({ word: '吸痰', source: 'missing_picture', now: now + 10 });

    const wrapper = mount(<StuckWordsPanel now={now + 20} />);
    wrappers.push(wrapper);

    const text = wrapper.text();
    expect(text).toContain(STUCK_WORDS_MEDICAL_DISCLAIMER);
    const bodyWithoutDisclaimer = text.replace(
      STUCK_WORDS_MEDICAL_DISCLAIMER,
      ''
    );
    expect(bodyWithoutDisclaimer).not.toMatch(
      /诊断|失语分型|布洛卡|韦尼克|高风险等级|病情恶化/
    );
  });

  test('CW-T07: canceling any of the 4 closed-loop action forms produces zero side effects', () => {
    const now = 1766649600000;
    const identity = { patientId: 'p-cancel', workspaceId: 'ws-cancel' };
    recordStuckWord({
      word: '翻身',
      source: 'clarify_mark',
      identity,
      now
    });

    const beforeStorage = {};
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const k = window.localStorage.key(i);
      beforeStorage[k] = window.localStorage.getItem(k);
    }

    const wrapper = mount(
      <StuckWordsPanel
        identity={identity}
        confirmedExplanationCandidate={{
          text: '帮我左侧翻身',
          confirmationStatus: 'explicitly_confirmed'
        }}
        now={now}
      />
    );
    wrappers.push(wrapper);

    // Expand closed-loop drawer (collapsed by default)
    expect(
      wrapper.find('.CommunicationSupportPanel__stuckWordsDrawer').exists()
    ).toBe(false);
    act(() => {
      wrapper
        .find('button.CommunicationSupportPanel__stuckWordsManageBtn')
        .simulate('click');
    });
    wrapper.update();
    expect(
      wrapper.find('.CommunicationSupportPanel__stuckWordsDrawer').exists()
    ).toBe(true);

    ['补个人图', '换个人主图', '存已确认解释', '设快捷入口'].forEach(label => {
      act(() => {
        wrapper
          .find('button.CommunicationSupportPanel__stuckWordsActionBtn')
          .filterWhere(n => n.text() === label)
          .simulate('click');
      });
      wrapper.update();
      act(() => {
        wrapper
          .find('button.CommunicationSupportPanel__stuckWordsCancelBtn')
          .simulate('click');
      });
      wrapper.update();
    });

    const afterStorage = {};
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const k = window.localStorage.key(i);
      afterStorage[k] = window.localStorage.getItem(k);
    }
    expect(afterStorage).toEqual(beforeStorage);
    expect(loadScopedPersonalImagePreferences({ identity })).toEqual([]);
    expect(loadConfirmedExplanations({ identity })).toEqual([]);
    expect(loadShortcutEntries({ identity })).toEqual([]);
    expect(loadStuckWordsState({ identity, now }).resolutions).toEqual([]);
  });

  test('CW-T05 & CW-T06 UI: blocks unconfirmed explanation and saves shortcut/explanation cleanly when confirmed', () => {
    const now = 1766649600000;
    const identity = { patientId: 'p-ui', workspaceId: 'ws-ui' };
    const boards = [
      { id: 'b-1', tiles: [{ id: 't-1', label: '喝水' }, { id: 't-2', label: '吸痰' }] }
    ];
    const boardBefore = JSON.parse(JSON.stringify(boards));
    recordStuckWord({ word: '吸痰', source: 'clarify_mark', identity, now });

    // Unconfirmed candidate -> blocked in UI
    const unconfirmedWrapper = mount(
      <StuckWordsPanel
        identity={identity}
        boards={boards}
        confirmedExplanationCandidate={{
          text: '伙伴猜测的解释',
          confirmationStatus: 'unconfirmed'
        }}
        now={now}
      />
    );
    wrappers.push(unconfirmedWrapper);

    act(() => {
      unconfirmedWrapper
        .find('button.CommunicationSupportPanel__stuckWordsManageBtn')
        .simulate('click');
    });
    unconfirmedWrapper.update();
    act(() => {
      unconfirmedWrapper
        .find('button.CommunicationSupportPanel__stuckWordsActionBtn')
        .filterWhere(n => n.text() === '存已确认解释')
        .simulate('click');
    });
    unconfirmedWrapper.update();
    act(() => {
      unconfirmedWrapper
        .find('button.CommunicationSupportPanel__stuckWordsSaveBtn')
        .simulate('click');
    });
    unconfirmedWrapper.update();
    expect(unconfirmedWrapper.text()).toContain(
      '只有本人明确确认过的内容才能保存为已确认解释'
    );
    expect(loadConfirmedExplanations({ identity })).toEqual([]);

    // Confirmed candidate + shortcut pin -> succeeds without mutating boards
    const confirmedWrapper = mount(
      <StuckWordsPanel
        identity={identity}
        boards={boards}
        confirmedExplanationCandidate={{
          text: '需要吸痰器帮忙',
          confirmationStatus: 'explicitly_confirmed'
        }}
        now={now}
      />
    );
    wrappers.push(confirmedWrapper);

    act(() => {
      confirmedWrapper
        .find('button.CommunicationSupportPanel__stuckWordsManageBtn')
        .simulate('click');
    });
    confirmedWrapper.update();
    act(() => {
      confirmedWrapper
        .find('button.CommunicationSupportPanel__stuckWordsActionBtn')
        .filterWhere(n => n.text() === '设快捷入口')
        .simulate('click');
    });
    confirmedWrapper.update();
    act(() => {
      confirmedWrapper
        .find('button.CommunicationSupportPanel__stuckWordsSaveBtn')
        .simulate('click');
    });
    confirmedWrapper.update();
    expect(loadShortcutEntries({ identity })).toHaveLength(1);
    expect(boards).toEqual(boardBefore);

    // Filter chips work
    act(() => {
      confirmedWrapper
        .find('button.CommunicationSupportPanel__stuckWordsReasonBtn')
        .filterWhere(n => n.text() === '找不到已有图')
        .simulate('click');
    });
    confirmedWrapper.update();
    act(() => {
      confirmedWrapper
        .find('button.CommunicationSupportPanel__stuckWordsFilterChip')
        .filterWhere(n => n.text() === '缺图')
        .simulate('click');
    });
    confirmedWrapper.update();
    expect(confirmedWrapper.text()).toContain('暂无标记为「缺图」的卡壳词');
    act(() => {
      confirmedWrapper
        .find('button.CommunicationSupportPanel__stuckWordsFilterChip')
        .filterWhere(n => n.text() === '找不到已有图')
        .simulate('click');
    });
    confirmedWrapper.update();
    expect(confirmedWrapper.text()).toContain('吸痰');
  });

  test('CW-T10 UI: reason annotation under QuotaExceededError shows plain-Chinese error without faking success', () => {
    const now = 1766649600000;
    const quotaStorage = {
      getItem: jest.fn(() =>
        JSON.stringify({
          schemaVersion: 2,
          enabled: true,
          events: [{ word: '翻身', source: 'clarify_mark', ts: now, reason: null }],
          resolutions: []
        })
      ),
      setItem: jest.fn(() => {
        const err = new Error('QuotaExceededError');
        err.name = 'QuotaExceededError';
        throw err;
      })
    };

    const wrapper = mount(<StuckWordsPanel storage={quotaStorage} now={now} />);
    wrappers.push(wrapper);

    act(() => {
      wrapper
        .find('button.CommunicationSupportPanel__stuckWordsManageBtn')
        .simulate('click');
    });
    wrapper.update();
    act(() => {
      wrapper
        .find('button.CommunicationSupportPanel__stuckWordsReasonBtn')
        .filterWhere(n => n.text() === '缺图')
        .simulate('click');
    });
    wrapper.update();

    expect(wrapper.text()).toContain(
      '本机存储空间已满或受限，本次更改未能保存'
    );
    expect(wrapper.text()).not.toContain('已标记「翻身」的原因');
    expect(wrapper.text()).not.toContain('QuotaExceededError');
  });

  test('P1-04-2: stuck-words personal image save passes localOnly=true and never triggers careMode cloud sync', () => {
    const now = Date.now();
    recordStuckWord({ word: '翻身', source: 'missing_picture', now });

    // 1) CommunicationManagementDialog wraps onPersonalImageSave with localOnly: true
    const saveSpy = jest.fn(() => true);
    const removeSpy = jest.fn(() => true);
    const dialogWrapper = mount(
      <CommunicationManagementDialog
        open
        initialTab="stuck-words"
        onClose={jest.fn()}
        savedPhrases={[]}
        historyItems={[]}
        onSavedPhrasesChange={jest.fn()}
        onHistoryChange={jest.fn()}
        onPersonalImageSave={saveSpy}
        onPersonalImageRemove={removeSpy}
        onApplyOutput={jest.fn()}
        onSpeak={jest.fn()}
      />
    );
    wrappers.push(dialogWrapper);

    act(() => {
      dialogWrapper
        .find('button.CommunicationSupportPanel__stuckWordsManageBtn')
        .simulate('click');
    });
    dialogWrapper.update();
    act(() => {
      dialogWrapper
        .find('button.CommunicationSupportPanel__stuckWordsActionBtn')
        .filterWhere(n => n.text() === '补个人图')
        .simulate('click');
    });
    dialogWrapper.update();
    act(() => {
      dialogWrapper
        .find('input.CommunicationSupportPanel__stuckWordsInput')
        .simulate('change', {
          target: { value: 'data:image/png;base64,AAAA' }
        });
    });
    dialogWrapper.update();
    act(() => {
      dialogWrapper
        .find('button.CommunicationSupportPanel__stuckWordsSaveBtn')
        .simulate('click');
    });
    dialogWrapper.update();

    expect(saveSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        image: 'data:image/png;base64,AAAA',
        scope: 'device-private'
      }),
      expect.objectContaining({ localOnly: true })
    );

    // 2) Full CommunicationSupportPanel in careMode must NOT invoke onCarePersonalImagesChanged
    const onCareChanged = jest.fn();
    const panelWrapper = mount(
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
        careMode
        onCarePersonalImagesChanged={onCareChanged}
        managementRequested
      />
    );
    wrappers.push(panelWrapper);

    const dialogNode = panelWrapper.find(CommunicationManagementDialog);
    expect(dialogNode.exists()).toBe(true);
    let localOnlySaved = false;
    act(() => {
      localOnlySaved = dialogNode.prop('onPersonalImageSave')(
        {
          tileId: 't-local',
          boardId: 'b-local',
          labelSnapshot: '翻身',
          image: 'data:image/png;base64,BBBB'
        },
        { localOnly: true }
      );
    });
    expect(localOnlySaved).toBe(true);
    expect(onCareChanged).not.toHaveBeenCalled();

    // Sanity check: non-localOnly careMode save still notifies parent
    act(() => {
      dialogNode.prop('onPersonalImageSave')({
        tileId: 't-sync',
        boardId: 'b-sync',
        labelSnapshot: '喝水',
        image: 'data:image/png;base64,DDDD'
      });
    });
    expect(onCareChanged).toHaveBeenCalledTimes(1);
  });

  test('P1-04-3 & P1-04-4 UI: rejects unsafe image URLs and invokes rollback when resolution write fails', () => {
    const now = 1766649600000;
    const quotaStorage = {
      getItem: jest.fn(() =>
        JSON.stringify({
          schemaVersion: 2,
          enabled: true,
          events: [{ word: '翻身', source: 'missing_picture', ts: now, reason: null }],
          resolutions: []
        })
      ),
      setItem: jest.fn(() => {
        const err = new Error('QuotaExceededError');
        err.name = 'QuotaExceededError';
        throw err;
      })
    };
    const saveSpy = jest.fn(() => true);
    const rollbackSpy = jest.fn(() => true);

    const wrapper = mount(
      <StuckWordsPanel
        storage={quotaStorage}
        onPersonalImageSave={saveSpy}
        onPersonalImageRollback={rollbackSpy}
        now={now}
      />
    );
    wrappers.push(wrapper);

    act(() => {
      wrapper
        .find('button.CommunicationSupportPanel__stuckWordsManageBtn')
        .simulate('click');
    });
    wrapper.update();
    act(() => {
      wrapper
        .find('button.CommunicationSupportPanel__stuckWordsActionBtn')
        .filterWhere(n => n.text() === '补个人图')
        .simulate('click');
    });
    wrapper.update();

    // Unsafe URL blocked before save
    act(() => {
      wrapper
        .find('input.CommunicationSupportPanel__stuckWordsInput')
        .simulate('change', {
          target: { value: 'javascript:alert(1)' }
        });
    });
    wrapper.update();
    act(() => {
      wrapper
        .find('button.CommunicationSupportPanel__stuckWordsSaveBtn')
        .simulate('click');
    });
    wrapper.update();
    expect(saveSpy).not.toHaveBeenCalled();
    expect(wrapper.text()).toContain('不允许外部链接或脚本地址');

    // Valid image + quota error on resolution write -> rolls back and shows error
    act(() => {
      wrapper
        .find('input.CommunicationSupportPanel__stuckWordsInput')
        .simulate('change', {
          target: { value: 'data:image/png;base64,CCCC' }
        });
    });
    wrapper.update();
    act(() => {
      wrapper
        .find('button.CommunicationSupportPanel__stuckWordsSaveBtn')
        .simulate('click');
    });
    wrapper.update();
    expect(saveSpy).toHaveBeenCalledTimes(1);
    expect(rollbackSpy).toHaveBeenCalledTimes(1);
    expect(wrapper.text()).toContain(
      '本机存储空间已满或受限，本次更改未能保存'
    );
  });
});
