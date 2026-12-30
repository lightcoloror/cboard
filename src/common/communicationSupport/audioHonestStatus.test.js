import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import React from 'react';
import { mount, shallow } from 'enzyme';
import { MemoryRouter } from 'react-router-dom';

import {
  evaluateHonestAudioStatus,
  readHostAudioVolume,
  TEST_AUDIO_PHRASE
} from './audioHonestStatus';
import Board from '../../components/Board/Board.component';
import BoardMenuDrawer from '../../components/Board/BoardMenuDrawer';
import * as staticMandarinSpeech from '../../providers/SpeechProvider/staticMandarinSpeech';
import staticMandarinEntries from '../../providers/SpeechProvider/staticMandarinEntries.json';
import audioManifest from '../../../public/audio/zh-CN/manifest.json';

jest.mock('react-intl', () => {
  const React = require('react');
  return {
    ...jest.requireActual('react-intl'),
    defineMessages: messages => messages,
    FormattedMessage: ({ defaultMessage, id }) =>
      React.createElement('span', null, defaultMessage || id || ''),
    injectIntl: Component => props =>
      React.createElement(Component, {
        ...props,
        intl: {
          messages: {},
          formatMessage: message =>
            (message && (message.defaultMessage || message.id)) || ''
        }
      })
  };
});

jest.mock(
  '../../components/Board/CommunicationSupport',
  () =>
    function CommunicationSupportFeature() {
      return null;
    }
);

jest.mock(
  '../../components/Board/Output',
  () =>
    function MockOutputContainer() {
      return <div className="MockOutputContainer" />;
    }
);

const INTERNAL_CODE_RE = /\b(?:E[1-6]|U[1-6]|R-\d{3}|G\d{2})\b/;
const FAKE_PERCENT_RE = /\d+\s*%/;
const RAW_TTS_ERROR_RE = /SpeechSynthesisErrorEvent/;

const intlMock = {
  messages: {},
  formatMessage: msg => msg.defaultMessage || msg.id || ''
};

describe('E1 honest audio status and offline audition', () => {
  const originalFetch = global.fetch;
  const originalXHR = global.XMLHttpRequest;
  const originalSendBeacon = navigator.sendBeacon;
  const originalWebSocket = global.WebSocket;

  beforeEach(() => {
    window.localStorage.clear();
    window.sessionStorage.clear();
    delete window.__TUYUJIA_HOST_AUDIO__;
    window.matchMedia = () => ({
      matches: false,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {}
    });
  });

  afterEach(() => {
    jest.restoreAllMocks();
    delete window.__TUYUJIA_HOST_AUDIO__;
    global.fetch = originalFetch;
    global.XMLHttpRequest = originalXHR;
    navigator.sendBeacon = originalSendBeacon;
    global.WebSocket = originalWebSocket;
  });

  test('E1-J01: returns unknown system volume state without host bridge and never fakes mute or %', () => {
    expect(readHostAudioVolume(window)).toBeNull();
    const status = evaluateHonestAudioStatus({
      appVolume: 1,
      hostVolume: readHostAudioVolume(window),
      hasUsableVoices: false,
      speechFailed: false
    });
    expect(status.systemVolumeState).toBe('unknown');
    expect(status.canReportSystemVolume).toBe(false);
    expect(status.shouldShowNotice).toBe(false);
    expect(status.headline).toContain('浏览器无法读取手机音量开关');
    expect(status.headline).not.toMatch(/系统已静音|手机已静音/);
    expect(FAKE_PERCENT_RE.test(status.headline)).toBe(false);
    expect(FAKE_PERCENT_RE.test(status.guidance)).toBe(false);
    expect(status.guidance).toContain('按侧面音量+键或拨回响铃');

    const onTestSpeech = jest.fn();
    const drawer = mount(
      <MemoryRouter>
        <BoardMenuDrawer
          open
          onClose={jest.fn()}
          onSelectGallery={jest.fn()}
          audioStatus={status}
          onTestSpeech={onTestSpeech}
        />
      </MemoryRouter>
    );
    drawer
      .find('button.ExpressImeDrawerRow')
      .filterWhere(btn => btn.text().includes('微信/离线与语音状态'))
      .simulate('click');

    const networkCard = drawer.find('.ExpressImeToolCard');
    expect(networkCard.exists()).toBe(true);
    expect(networkCard.text()).toContain('浏览器无法读取手机音量开关');
    expect(networkCard.text()).toContain('按侧面音量+键或拨回响铃');
    expect(networkCard.text()).not.toMatch(/系统已静音|\d+\s*%/);

    const testBtn = networkCard
      .find('button')
      .filterWhere(btn => btn.text().includes('测试播报'));
    expect(testBtn).toHaveLength(1);
    expect(testBtn.find('svg').exists()).toBe(true);
    testBtn.simulate('click');
    expect(onTestSpeech).toHaveBeenCalledTimes(1);
    drawer.unmount();
  });

  test('E1-J02: shows non-blocking notice on muted/low host or app volume and clears on success', () => {
    window.__TUYUJIA_HOST_AUDIO__ = { getMediaVolume: () => 0 };
    expect(readHostAudioVolume(window)).toBe(0);
    const lowStatus = evaluateHonestAudioStatus({
      appVolume: 1,
      hostVolume: 0.08
    });
    expect(lowStatus.systemVolumeState).toBe('low');
    expect(lowStatus.shouldShowNotice).toBe(true);

    const boundaryStatus = evaluateHonestAudioStatus({
      appVolume: 1,
      hostVolume: 0.1
    });
    expect(boundaryStatus.systemVolumeState).toBe('low');
    expect(boundaryStatus.shouldShowNotice).toBe(true);

    const okStatus = evaluateHonestAudioStatus({
      appVolume: 1,
      hostVolume: 0.5
    });
    expect(okStatus.systemVolumeState).toBe('ok');
    expect(okStatus.shouldShowNotice).toBe(false);

    // Host muted on Board renders notice
    const wrapper = shallow(
      <Board
        intl={intlMock}
        board={{ id: 'root', name: 'home', tiles: [] }}
        speechVolume={1}
      />
    );
    const notice = wrapper.find('.Board__speechNotice');
    expect(notice).toHaveLength(1);
    expect(notice.prop('role')).toBe('status');
    expect(notice.prop('aria-live')).toBe('polite');
    expect(notice.text()).toContain('按侧面音量+键或拨回响铃');
    expect(notice.find('.Board__speechNoticeBtn')).toHaveLength(2);
    wrapper.unmount();

    // App muted (speechVolume=0) renders notice even with healthy host volume
    window.__TUYUJIA_HOST_AUDIO__ = { getMediaVolume: () => 0.8 };
    const mutedAppWrapper = shallow(
      <Board
        intl={intlMock}
        board={{ id: 'root', name: 'home', tiles: [] }}
        speechVolume={0}
      />
    );
    expect(mutedAppWrapper.find('.Board__speechNotice')).toHaveLength(1);
    expect(mutedAppWrapper.find('.Board__speechNotice').text()).toContain(
      '应用内声音已关小或静音'
    );
    mutedAppWrapper.unmount();

    // Speech failure notice clears on tuyujia-speech-succeeded
    const failWrapper = shallow(
      <Board
        intl={intlMock}
        board={{ id: 'root', name: 'home', tiles: [] }}
        speechVolume={1}
      />
    );
    expect(failWrapper.find('.Board__speechNotice')).toHaveLength(0);
    window.dispatchEvent(
      new CustomEvent('tuyujia-speech-failed', {
        detail: { message: '暂时无法播放声音，可让身边的人看图' }
      })
    );
    expect(failWrapper.find('.Board__speechNotice')).toHaveLength(1);
    window.dispatchEvent(new Event('tuyujia-speech-succeeded'));
    expect(failWrapper.find('.Board__speechNotice')).toHaveLength(0);
    failWrapper.unmount();
  });

  test('E1-J03: audition plays static clip offline without output mutation, learning writes, or network', async () => {
    const fetchSpy = jest.fn();
    const xhrSpy = jest.fn();
    const beaconSpy = jest.fn();
    const wsSpy = jest.fn();
    global.fetch = fetchSpy;
    global.XMLHttpRequest = xhrSpy;
    navigator.sendBeacon = beaconSpy;
    global.WebSocket = wsSpy;

    const unlockSpy = jest
      .spyOn(staticMandarinSpeech, 'unlockStaticMandarin')
      .mockReturnValue({ context: { state: 'running' } });
    const planSpy = jest.spyOn(staticMandarinSpeech, 'planStaticMandarin');
    const playSpy = jest
      .spyOn(staticMandarinSpeech, 'playStaticMandarin')
      .mockResolvedValue({ ok: true });

    const changeOutput = jest.fn();
    const wrapper = shallow(
      <Board
        intl={intlMock}
        board={{ id: 'root', name: 'home', tiles: [] }}
        output={[]}
        changeOutput={changeOutput}
        speechVolume={0}
      />
    );

    const historyBefore = window.localStorage.length;
    const auditionBtn = wrapper
      .find('.Board__speechNoticeBtn--primary')
      .filterWhere(btn => btn.text().includes('试一下声音'));
    expect(auditionBtn).toHaveLength(1);
    auditionBtn.simulate('click');
    await Promise.resolve();

    expect(unlockSpy).toHaveBeenCalledTimes(1);
    expect(planSpy).toHaveBeenCalledWith(TEST_AUDIO_PHRASE);
    const returnedPlan = planSpy.mock.results[0].value;
    expect(returnedPlan).toHaveLength(1);
    expect(returnedPlan[0]).toContain('752c67bd88b2df9d.mp3');
    expect(playSpy).toHaveBeenCalledTimes(1);
    expect(playSpy.mock.calls[0][0]).toEqual(returnedPlan);
    expect(changeOutput).not.toHaveBeenCalled();
    expect(window.localStorage.length).toBe(historyBefore);
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(xhrSpy).not.toHaveBeenCalled();
    expect(beaconSpy).not.toHaveBeenCalled();
    expect(wsSpy).not.toHaveBeenCalled();
    wrapper.unmount();
  });

  test('E1-J04: manifest and staticMandarinEntries match and forbid microphone/ambient APIs', () => {
    const expectedHash =
      crypto
        .createHash('sha256')
        .update('听到了吗', 'utf8')
        .digest('hex')
        .slice(0, 16) + '.mp3';
    expect(expectedHash).toBe('752c67bd88b2df9d.mp3');
    expect(staticMandarinEntries['听到了吗']).toBe(expectedHash);
    expect(audioManifest.entries['听到了吗']).toBe(expectedHash);
    // Current board vocabulary also contains 也 / 了 / 很 / 请叫.
    // Guide prompts are in the audio package, outside the core count.
    expect(audioManifest.coreCount).toBe(301);
    expect(audioManifest.entries).toEqual(staticMandarinEntries);
    for (const word of ['也', '了', '很', '请叫']) {
      const clip = crypto.createHash('sha256').update(word).digest('hex').slice(0, 16) + '.mp3';
      expect(audioManifest.entries[word]).toEqual(clip);
      expect(fs.statSync(path.resolve(__dirname, '../../../public/audio/zh-CN', clip)).size)
        .toBeGreaterThanOrEqual(700);
    }

    const audioPath = path.resolve(
      __dirname,
      '../../../public/audio/zh-CN',
      expectedHash
    );
    expect(fs.existsSync(audioPath)).toBe(true);
    expect(fs.statSync(audioPath).size).toBeGreaterThanOrEqual(700);

    const moduleSource = fs.readFileSync(
      path.resolve(__dirname, 'audioHonestStatus.js'),
      'utf8'
    );
    expect(moduleSource).not.toMatch(/browserAudioLevel/);
    expect(moduleSource).not.toMatch(/getUserMedia/);
    expect(moduleSource).not.toMatch(/AudioContext/);
    expect(moduleSource).not.toMatch(/AmbientLightSensor/);
    expect(moduleSource).not.toMatch(/devicelight/);
  });

  test('E1-J05: manual stop reason does not trigger speech failure notice', () => {
    const wrapper = shallow(
      <Board
        intl={intlMock}
        board={{ id: 'root', name: 'home', tiles: [] }}
        speechVolume={1}
      />
    );
    window.dispatchEvent(
      new CustomEvent('tuyujia-speech-failed', {
        detail: { reason: 'stopped', message: 'stopped' }
      })
    );
    expect(wrapper.find('.Board__speechNotice')).toHaveLength(0);
    wrapper.unmount();
  });

  test('E1-J06: defends against throwing, non-finite, and out-of-range host volume values', () => {
    window.__TUYUJIA_HOST_AUDIO__ = {
      getMediaVolume: () => {
        throw new Error('bridge error');
      }
    };
    expect(readHostAudioVolume(window)).toBeNull();

    for (const bad of [NaN, undefined, null, '0', {}, Infinity, -Infinity]) {
      window.__TUYUJIA_HOST_AUDIO__ = { getMediaVolume: () => bad };
      expect(readHostAudioVolume(window)).toBeNull();
    }

    window.__TUYUJIA_HOST_AUDIO__ = { getMediaVolume: () => -0.5 };
    expect(readHostAudioVolume(window)).toBe(0);
    window.__TUYUJIA_HOST_AUDIO__ = { getMediaVolume: () => 1.5 };
    expect(readHostAudioVolume(window)).toBe(1);
    window.__TUYUJIA_HOST_AUDIO__ = { getMediaVolume: () => 0.4 };
    expect(readHostAudioVolume(window)).toBe(0.4);
  });

  test('E1-J07: notice and network controls pair SVG icons, keep >=48px targets, and leak no codes', () => {
    const wrapper = shallow(
      <Board
        intl={intlMock}
        board={{ id: 'root', name: 'home', tiles: [] }}
        speechVolume={0}
      />
    );
    const notice = wrapper.find('.Board__speechNotice');
    expect(notice.exists()).toBe(true);
    expect(INTERNAL_CODE_RE.test(notice.text())).toBe(false);
    expect(RAW_TTS_ERROR_RE.test(notice.text())).toBe(false);
    expect(FAKE_PERCENT_RE.test(notice.text())).toBe(false);

    notice.find('button').forEach(btn => {
      expect(btn.find('ExpressImeIcon').exists()).toBe(true);
      expect(INTERNAL_CODE_RE.test(btn.text())).toBe(false);
      expect(INTERNAL_CODE_RE.test(btn.prop('aria-label') || '')).toBe(false);
    });
    wrapper.unmount();

    const boardCss = fs.readFileSync(
      path.resolve(__dirname, '../../components/Board/Board.css'),
      'utf8'
    );
    const noticeBtnRule = boardCss.match(
      /\.Board__speechNoticeBtn\s*\{([^}]*)\}/
    );
    expect(noticeBtnRule).not.toBeNull();
    expect(noticeBtnRule[1]).toMatch(/min-width:\s*48px/);
    expect(noticeBtnRule[1]).toMatch(/min-height:\s*48px/);
  });
});
