import React from 'react';
import { mount } from 'enzyme';
import { act } from 'react-dom/test-utils';
import ReceiverLoopPanel from './ReceiverLoopPanel.component';
import * as symbolMatching from '../../../common/communicationSupport/symbolMatching';
import {
  loadReceiverPreferences,
  RECEIVER_LANGUAGE_PERSISTENCE_MODES,
  RECEIVER_PREFERENCES_STORAGE_KEY,
  saveReceiverPreferences
} from '../../../common/communicationSupport/receiverPreferences';

jest.mock('../../../common/communicationSupport/symbolMatching', () => ({
  createTextCommunicationCatalogItem: jest.fn(),
  buildCommunicationTileCatalog: jest.fn(),
  createCommunicationOutputFromMatches: jest.fn(),
  matchTextToCommunicationTiles: jest.fn()
}));

jest.mock('../Symbol', () => function MockSymbol(props) {
  return (
    <div
      className="MockSymbol"
      data-media-type={props.mediaType || ''}
    >
      {props.label}
    </div>
  );
});

jest.mock('../../UI/InputImage', () => function MockInputImage(props) {
  return (
    <div className="MockInputImage" data-allow-capture={props.allowCapture ? 'true' : 'false'}>
      {props.allowCapture && <input type="file" capture="environment" />}
    </div>
  );
});

function buildSpeech(overrides = {}) {
  return {
    isAvailable: true,
    isListening: false,
    interimText: '',
    error: '',
    audioLevel: 0,
    audioLevelAvailable: false,
    startListening: jest.fn(),
    stopListening: jest.fn(),
    ...overrides
  };
}

describe('ReceiverLoopPanel Wave 27 redesign', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.clearAllMocks();
    window.localStorage.removeItem(RECEIVER_PREFERENCES_STORAGE_KEY);
    const actual = jest.requireActual(
      '../../../common/communicationSupport/symbolMatching'
    );
    symbolMatching.createTextCommunicationCatalogItem.mockImplementation(
      actual.createTextCommunicationCatalogItem
    );
    symbolMatching.buildCommunicationTileCatalog.mockReturnValue([]);
    symbolMatching.createCommunicationOutputFromMatches.mockImplementation(
      items => items.filter(item => item.tile).map(item => item.tile.tile)
    );
    symbolMatching.matchTextToCommunicationTiles.mockImplementation(text => ({
      inputText: text,
      segmentation: { segments: [text] },
      matches: [
        {
          token: text,
          matchType: 'exact',
          sourceSpan: {
            start: 0,
            end: Array.from(text).length,
            offsetUnit: 'unicode-code-point'
          },
          tile: {
            id: 'water',
            boardId: 'home',
            boardName: '首页',
            displayLabel: text,
            tile: { id: 'water', label: text, image: '/water.png' }
          }
        }
      ]
    }));
  });

  afterEach(() => {
    jest.useRealTimers();
    window.localStorage.removeItem(RECEIVER_PREFERENCES_STORAGE_KEY);
  });

  test('removes idle grey generate box, more-tools fold, and distant reset button', () => {
    const wrapper = mount(
      <ReceiverLoopPanel
        boards={[]}
        intl={null}
        onJumpBoard={jest.fn()}
        simplified
        speech={buildSpeech()}
      />
    );

    expect(
      wrapper
        .find('button')
        .filterWhere(node => node.text().includes('生成图片序列'))
    ).toHaveLength(0);
    expect(wrapper.text()).not.toContain('更多输入工具');
    expect(wrapper.text()).not.toContain('重新输入');
    expect(wrapper.text()).not.toContain('说话轻时打开');
    expect(wrapper.find('button.CommunicationSupportPanel__extraButton')).toHaveLength(0);
    expect(wrapper.find('details.CommunicationSupportPanel__weakSpeech')).toHaveLength(0);
    expect(wrapper.find('[data-testid="receiver-auto-language-hint"]')).toHaveLength(0);
    wrapper.unmount();
  });

  test('renders pure zero-text SVG+CSS empty animation in idle stage', () => {
    const wrapper = mount(
      <ReceiverLoopPanel
        boards={[]}
        intl={null}
        onJumpBoard={jest.fn()}
        speech={buildSpeech()}
      />
    );

    const anim = wrapper.find('.tyj-rx-empty-anim');
    expect(anim).toHaveLength(1);
    expect(anim.prop('role')).toBe('img');
    expect(anim.prop('aria-label')).toContain('左边的人说话，图卡依次出现');
    expect(anim.find('svg text')).toHaveLength(0);
    const cards = anim.find('g[data-motion]').filterWhere(node => node.prop('style')['--motion'] === 'rxPop');
    expect(cards).toHaveLength(3);
    wrapper.unmount();
  });

  test('runs unified blue hero button 3-state loop without duplicate input status bar', async () => {
    let voiceCallback = null;
    const speech = buildSpeech({
      startListening: jest.fn(cb => {
        voiceCallback = cb;
      })
    });
    const wrapper = mount(
      <ReceiverLoopPanel
        boards={[]}
        intl={null}
        onJumpBoard={jest.fn()}
        speech={speech}
      />
    );

    const hero = () => wrapper.find('button.CommunicationSupportPanel__voiceButton--hero');

    // State 1: idle
    expect(hero().prop('data-state')).toBe('idle');
    expect(hero().text()).toContain('按一下对着说');
    expect(hero().prop('disabled')).toBe(false);
    hero().simulate('click');
    expect(speech.startListening).toHaveBeenCalledTimes(1);

    // State 2: listening
    wrapper.setProps({ speech: { ...speech, isListening: true } });
    wrapper.update();
    expect(hero().prop('data-state')).toBe('listening');
    expect(hero().text()).toContain('正在听… 点此结束');
    expect(hero().find('.CommunicationSupportPanel__rxBtnEq')).toHaveLength(1);
    expect(wrapper.find('.CommunicationSupportPanel__audioLevel')).toHaveLength(0);
    hero().simulate('click');
    expect(speech.stopListening).toHaveBeenCalledTimes(1);

    // State 3: converting (disabled with spinner)
    wrapper.setProps({ speech: { ...speech, isListening: false } });
    await act(async () => {
      voiceCallback('要喝热水还是温水？', { detectedLang: 'zh' });
    });
    wrapper.update();
    expect(hero().prop('data-state')).toBe('converting');
    expect(hero().text()).toContain('正在识别并出图…');
    expect(hero().prop('disabled')).toBe(true);
    expect(hero().prop('aria-busy')).toBe('true');
    expect(hero().find('.CommunicationSupportPanel__rxBtnSpinner')).toHaveLength(1);
    expect(wrapper.find('.CommunicationSupportPanel__rxConvertingStage')).toHaveLength(1);

    // Finish matching
    await act(async () => {
      jest.advanceTimersByTime(50);
    });
    wrapper.update();
    expect(symbolMatching.matchTextToCommunicationTiles).toHaveBeenCalledWith(
      '要喝热水还是温水？',
      expect.any(Array),
      expect.any(Object)
    );
    expect(hero().prop('data-state')).toBe('idle');
    expect(hero().prop('disabled')).toBe(false);
    wrapper.unmount();
  });

  test('uses updated caregiver copy, sample chips, and inline clear x', async () => {
    const wrapper = mount(
      <ReceiverLoopPanel
        boards={[]}
        intl={null}
        onJumpBoard={jest.fn()}
        speech={buildSpeech()}
      />
    );

    expect(wrapper.find('.CommunicationSupportPanel__rxComposerTitle').text()).toBe(
      '对 TA 说的话'
    );
    expect(wrapper.text()).not.toContain('家属原话');
    expect(wrapper.text()).toContain(
      '说完自动出图，也可直接打字或用手机语音输入法转文字'
    );
    expect(wrapper.find('textarea#receiver-input').prop('placeholder')).toBe(
      '哪里不舒服？'
    );

    const chips = wrapper.find('button.CommunicationSupportPanel__rxSampleChip');
    expect(chips.map(c => c.text())).toEqual([
      '哪里不舒服？',
      '想吃什么？',
      '要喝热水还是温水？'
    ]);

    // Click chip -> fills input & triggers matching
    await act(async () => {
      chips.at(2).simulate('click');
    });
    wrapper.update();
    expect(wrapper.find('textarea#receiver-input').prop('value')).toBe(
      '要喝热水还是温水？'
    );
    expect(wrapper.find('.CommunicationSupportPanel__rxInlineClear')).toHaveLength(1);
    expect(wrapper.find('.CommunicationSupportPanel__rxConvertingStage')).toHaveLength(1);

    await act(async () => {
      jest.advanceTimersByTime(50);
    });
    wrapper.update();

    // Clear with inline x
    wrapper.find('.CommunicationSupportPanel__rxInlineClear').simulate('click');
    wrapper.update();
    expect(wrapper.find('textarea#receiver-input').prop('value')).toBe('');
    expect(wrapper.find('.tyj-rx-empty-anim')).toHaveLength(1);
    wrapper.unmount();
  });

  test('syncs corner language pill, weak voice sensitivity, and OCR camera with settings', () => {
    const speech = buildSpeech({ isSenseVoice: true });
    const wrapper = mount(
      <ReceiverLoopPanel
        boards={[]}
        intl={null}
        onJumpBoard={jest.fn()}
        speech={speech}
        imageOcrAvailable
        onRecognizeImageText={jest.fn()}
      />
    );

    // OCR camera hidden by default; language pill defaults to 普通话
    expect(wrapper.find('[data-testid="receiver-ocr-camera"]')).toHaveLength(0);
    expect(wrapper.find('[data-testid="receiver-lang-pill"]').text()).toContain('普通话');

    // Toggle corner pill to 粤语
    wrapper.find('[data-testid="receiver-lang-pill"]').simulate('click');
    wrapper.update();
    wrapper
      .find('button.CommunicationSupportPanel__rxLangOpt')
      .filterWhere(node => node.text().includes('粤语优先'))
      .simulate('click');
    wrapper.update();
    expect(wrapper.find('[data-testid="receiver-lang-pill"]').text()).toContain('粤语');

    // Update settings from /settings side: enable weakVoiceSafeMode & imageOcrEnabled
    act(() => {
      saveReceiverPreferences({
        recognitionLanguage: 'yue-HK',
        weakVoiceSafeMode: true,
        imageOcrEnabled: true
      });
    });
    wrapper.update();

    // OCR camera now appears inside input row
    expect(wrapper.find('[data-testid="receiver-ocr-camera"]')).toHaveLength(1);

    // Voice start passes yue-HK + weakVoiceSafeMode
    wrapper.find('button.CommunicationSupportPanel__voiceButton--hero').simulate('click');
    expect(speech.startListening).toHaveBeenCalledWith(expect.any(Function), {
      language: 'yue-HK',
      omniEligible: true,
      processLocally: false,
      weakVoiceSafeMode: true
    });

    // Clicking camera opens OCR dialog
    wrapper.find('[data-testid="receiver-ocr-camera"]').simulate('click');
    wrapper.update();
    expect(
      wrapper
        .find('ForwardRef(Dialog)')
        .filterWhere(dialog => dialog.prop('open') === true)
        .text()
    ).toContain('从图片提取文字');
    wrapper.unmount();
  });

  test('anchors generate-sequence button inside composer card right below input without order:-1 jump', () => {
    const wrapper = mount(
      <ReceiverLoopPanel
        boards={[]}
        intl={null}
        onJumpBoard={jest.fn()}
        simplified
        speech={buildSpeech()}
      />
    );

    const textarea = wrapper.find('textarea#receiver-input');
    textarea.simulate('change', { target: { value: '要喝温水' } });
    wrapper.update();

    const composer = wrapper.find('.CommunicationSupportPanel__rxComposerCard');
    expect(composer.find('[data-testid="receiver-inline-submit-row"]')).toHaveLength(1);
    expect(
      composer
        .find('button.CommunicationSupportPanel__matchButton')
        .text()
    ).toContain('生成图片序列');
    // Only one generate button rendered (not duplicated in bottom actions)
    expect(wrapper.find('button.CommunicationSupportPanel__matchButton')).toHaveLength(1);

    const css = require('fs').readFileSync(
      require('path').join(__dirname, 'CommunicationSupportPanel.css'),
      'utf8'
    );
    expect(css).not.toMatch(
      /\.CommunicationSupportPanel__content--simpleReceiver[\s\S]{0,120}\.CommunicationSupportPanel__actions\s*\{[^}]*order:\s*-1/
    );
    wrapper.unmount();
  });

  test('supports both fixed-default (session temp switch) and remember-switch (persistent) corner language modes', () => {
    // Mode 1: fixed-default (default) — corner switch is session-only, remount restores default
    const speech1 = buildSpeech({ isSenseVoice: true });
    let wrapper = mount(
      <ReceiverLoopPanel
        boards={[]}
        intl={null}
        onJumpBoard={jest.fn()}
        speech={speech1}
      />
    );
    expect(loadReceiverPreferences().recognitionLanguage).toBe('zh-CN');
    expect(loadReceiverPreferences().languagePersistenceMode).toBe(
      RECEIVER_LANGUAGE_PERSISTENCE_MODES.fixedDefault
    );

    wrapper.find('[data-testid="receiver-lang-pill"]').simulate('click');
    wrapper.update();
    expect(wrapper.find('[data-testid="receiver-lang-mode-hint"]').text()).toContain(
      '仅本次临时切换'
    );
    wrapper
      .find('button.CommunicationSupportPanel__rxLangOpt')
      .filterWhere(node => node.text().includes('粤语优先'))
      .simulate('click');
    wrapper.update();

    expect(wrapper.find('[data-testid="receiver-lang-pill"]').text()).toContain('粤语');
    expect(wrapper.find('[data-testid="receiver-lang-pill"]').prop('data-temp-override')).toBe('true');
    // Persisted default stays Mandarin
    expect(loadReceiverPreferences().recognitionLanguage).toBe('zh-CN');

    wrapper.find('button.CommunicationSupportPanel__voiceButton--hero').simulate('click');
    expect(speech1.startListening).toHaveBeenCalledWith(
      expect.any(Function),
      expect.objectContaining({ language: 'yue-HK' })
    );
    wrapper.unmount();

    // New session restores saved default (Mandarin)
    wrapper = mount(
      <ReceiverLoopPanel
        boards={[]}
        intl={null}
        onJumpBoard={jest.fn()}
        speech={buildSpeech({ isSenseVoice: true })}
      />
    );
    expect(wrapper.find('[data-testid="receiver-lang-pill"]').text()).toContain('普通话');
    expect(wrapper.find('[data-testid="receiver-lang-pill"]').prop('data-temp-override')).toBe('false');

    // Mode 2: remember-switch — corner switch persists and preserves other receiver flags
    act(() => {
      saveReceiverPreferences({
        recognitionLanguage: 'zh-CN',
        weakVoiceSafeMode: true,
        imageOcrEnabled: true,
        languagePersistenceMode: RECEIVER_LANGUAGE_PERSISTENCE_MODES.rememberSwitch
      });
    });
    wrapper.update();
    wrapper.find('[data-testid="receiver-lang-pill"]').simulate('click');
    wrapper.update();
    expect(wrapper.find('[data-testid="receiver-lang-mode-hint"]').text()).toContain(
      '随切随记'
    );
    wrapper
      .find('button.CommunicationSupportPanel__rxLangOpt')
      .filterWhere(node => node.text().includes('粤语优先'))
      .simulate('click');
    wrapper.update();

    expect(loadReceiverPreferences()).toEqual({
      recognitionLanguage: 'yue-HK',
      weakVoiceSafeMode: true,
      slowSpeechPause: false,
      imageOcrEnabled: true,
      languagePersistenceMode: RECEIVER_LANGUAGE_PERSISTENCE_MODES.rememberSwitch
    });
    wrapper.unmount();

    // Remount keeps Cantonese
    const remounted = mount(
      <ReceiverLoopPanel
        boards={[]}
        intl={null}
        onJumpBoard={jest.fn()}
        speech={buildSpeech({ isSenseVoice: true })}
      />
    );
    expect(remounted.find('[data-testid="receiver-lang-pill"]').text()).toContain('粤语');
    remounted.unmount();
  });

  test('smoothly closes the receiver corner language menu over 200ms and collapses delay under reduced motion', () => {
    const wrapper = mount(
      <ReceiverLoopPanel
        boards={[]}
        intl={null}
        onJumpBoard={jest.fn()}
        speech={buildSpeech()}
      />
    );
    wrapper.find('[data-testid="receiver-lang-pill"]').simulate('click');
    wrapper.update();
    expect(wrapper.find('#receiver-lang-menu')).toHaveLength(1);
    expect(wrapper.find('#receiver-lang-menu').prop('data-state')).toBe('open');

    // Selecting an option transitions into closing state before unmounting
    wrapper
      .find('button.CommunicationSupportPanel__rxLangOpt')
      .filterWhere(node => node.text().includes('粤语优先'))
      .simulate('click');
    wrapper.update();
    expect(wrapper.find('#receiver-lang-menu')).toHaveLength(1);
    expect(wrapper.find('#receiver-lang-menu').hasClass('is-closing')).toBe(true);
    expect(wrapper.find('#receiver-lang-menu').prop('data-state')).toBe('closing');

    act(() => {
      jest.advanceTimersByTime(200);
    });
    wrapper.update();
    expect(wrapper.find('#receiver-lang-menu')).toHaveLength(0);
    wrapper.unmount();
  });

  test('persists automaticOnlineSearch preference and provides inline quick-fill controls on missing rows', async () => {
    window.localStorage.removeItem('tuyujia-receiver-auto-online-search');
    symbolMatching.matchTextToCommunicationTiles.mockImplementation(text => ({
      inputText: text,
      segmentation: { segments: [text] },
      matches: [
        {
          token: '头晕',
          matchType: 'unmatched',
          tile: null
        }
      ]
    }));
    const onReviewMissingToken = jest.fn(() => ({ id: 'missing-1', status: 'resolved' }));
    const onRecordMissingTokens = jest.fn(() => [
      { id: 'missing-1', normalizedToken: '头晕', status: 'new' }
    ]);
    const onGenerateMissingTokenPictogram = jest.fn((_req, options) => new Promise((_res, rej) => {
      options.signal.addEventListener('abort', () => {
        const err = new Error('canceled');
        err.code = 'ERR_CANCELED';
        rej(err);
      });
    }));

    const wrapper = mount(
      <ReceiverLoopPanel
        boards={[]}
        intl={null}
        onJumpBoard={jest.fn()}
        speech={buildSpeech()}
        allowAutomaticOnlineSearch
        onlineSearchAvailable
        aiImageGenerationAvailable
        onReviewMissingToken={onReviewMissingToken}
        onRecordMissingTokens={onRecordMissingTokens}
        onGenerateMissingTokenPictogram={onGenerateMissingTokenPictogram}
      />
    );
    await act(async () => {
      wrapper.find('textarea#receiver-input').simulate('change', { target: { value: '头晕' } });
    });
    wrapper.update();
    await act(async () => {
      wrapper.find('button.CommunicationSupportPanel__matchButton').simulate('click');
      jest.advanceTimersByTime(50);
    });
    wrapper.update();

    const quickCheckbox = wrapper
      .find('.CommunicationSupportPanel__missing input[type="checkbox"]')
      .first();
    expect(quickCheckbox.prop('checked')).toBe(false);
    quickCheckbox.simulate('change', { target: { checked: true } });
    expect(window.localStorage.getItem('tuyujia-receiver-auto-online-search')).toBe('true');

    // Open MatchRow quick-fill
    const quickFill = wrapper.find('.CommunicationSupportPanel__missingQuickFill');
    expect(quickFill).toHaveLength(1);
    quickFill
      .find('button')
      .filterWhere(btn => btn.text().includes('拍照/选图'))
      .first()
      .simulate('click');
    wrapper.update();
    expect(wrapper.find('.CommunicationSupportPanel__missingQuickUpload input[capture="environment"]')).toHaveLength(1);

    // Inline AI generate + cancel
    quickFill
      .find('button')
      .filterWhere(btn => btn.text().includes('AI 生图'))
      .first()
      .simulate('click');
    wrapper.update();
    expect(onGenerateMissingTokenPictogram).toHaveBeenCalledWith(
      { label: '头晕', libraryStatus: 'missing' },
      expect.objectContaining({ timeout: 30000, signal: expect.any(AbortSignal) })
    );
    await act(async () => {
      wrapper
        .find('.CommunicationSupportPanel__missingQuickFill button')
        .filterWhere(btn => btn.text().includes('取消生成'))
        .first()
        .simulate('click');
    });
    wrapper.update();
    expect(wrapper.text()).toContain('已取消 AI 生图');
    wrapper.unmount();

    // Remount keeps automaticOnlineSearch preference enabled
    const remounted = mount(
      <ReceiverLoopPanel
        boards={[]}
        intl={null}
        onJumpBoard={jest.fn()}
        speech={buildSpeech()}
        allowAutomaticOnlineSearch
        onlineSearchAvailable
        onReviewMissingToken={onReviewMissingToken}
        onRecordMissingTokens={onRecordMissingTokens}
      />
    );
    expect(
      remounted
        .find('input[type="checkbox"]')
        .filterWhere(cb => cb.prop('checked') === true).length
    ).toBeGreaterThanOrEqual(1);
    remounted.unmount();
    window.localStorage.removeItem('tuyujia-receiver-auto-online-search');
  });

  test('passes current recognitionLanguage (yue-HK) to on-device speech check/install and allows processLocally alongside SenseVoice', () => {
    const checkOnDeviceAvailability = jest.fn();
    const installOnDeviceLanguage = jest.fn();
    const speech = buildSpeech({
      isSenseVoice: true,
      onDeviceSupported: true,
      onDeviceStatus: 'downloadable',
      onDeviceLanguage: 'yue-HK',
      checkOnDeviceAvailability,
      installOnDeviceLanguage
    });

    const wrapper = mount(
      <ReceiverLoopPanel
        boards={[]}
        intl={null}
        onJumpBoard={jest.fn()}
        speech={speech}
      />
    );

    // Switch corner language pill to Cantonese
    wrapper.find('[data-testid="receiver-lang-pill"]').simulate('click');
    wrapper.update();
    wrapper
      .find('button.CommunicationSupportPanel__rxLangOpt')
      .filterWhere(node => node.text().includes('粤语优先'))
      .simulate('click');
    wrapper.update();

    // Click on-device install button -> passes 'yue-HK'
    wrapper
      .find('.CommunicationSupportPanel__onDeviceSpeech button')
      .simulate('click');
    expect(installOnDeviceLanguage).toHaveBeenCalledWith('yue-HK');

    // When status becomes available for yue-HK, checkbox unlocks and startListening sets processLocally: true
    wrapper.setProps({
      speech: {
        ...speech,
        onDeviceStatus: 'available',
        onDeviceLanguage: 'yue-HK'
      }
    });
    wrapper.update();
    wrapper
      .find('.CommunicationSupportPanel__onDeviceSpeech button')
      .simulate('click');
    expect(checkOnDeviceAvailability).toHaveBeenCalledWith('yue-HK');

    const toggle = wrapper.find(
      '.CommunicationSupportPanel__onDeviceSpeech input[type="checkbox"]'
    );
    expect(toggle.prop('disabled')).toBe(false);
    toggle.simulate('change', { target: { checked: true } });
    wrapper.update();

    wrapper
      .find('button.CommunicationSupportPanel__voiceButton--hero')
      .simulate('click');
    expect(speech.startListening).toHaveBeenCalledWith(expect.any(Function), {
      language: 'yue-HK',
      processLocally: true
    });
    wrapper.unmount();
  });
});
