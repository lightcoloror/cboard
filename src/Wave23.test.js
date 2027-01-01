import React from 'react';
import { mount } from 'enzyme';
import ErrorBoundary from './ErrorBoundary';
import StartupLoading from './StartupLoading';
import { fetchReleaseManifest } from './components/Settings/Tuyujia/releaseChannel';
import { cachedMandarinClips, playStaticMandarin } from './providers/SpeechProvider/staticMandarinSpeech';

const read = path => require('fs').readFileSync(require('path').resolve(__dirname, path), 'utf8');

test('viewport, scalable SOS, safe area, emergency guidance, wordless startup grid and tracking guard', () => {
  const html = read('../public/index.html');
  expect(html).toContain('viewport-fit=cover');
  expect(html).not.toMatch(/gtag|googletagmanager/i);
  expect(html).toContain('class="startup-loader__emblem"');
  expect(html).toContain('@keyframes tyjStartupSpin');
  expect(html).toContain('prefers-reduced-motion: reduce');
  const shell = html.match(/<section\b[^>]*id="startup"[\s\S]*?<\/section>/)[0];
  expect(shell.match(/class="startup-loader__tile"/g)).toHaveLength(9);
  expect(shell.replace(/<[^>]+>/g, '').trim()).toBe('');
  const loader = mount(<StartupLoading />);
  expect(loader.find('.startup-loader').prop('aria-busy')).toBe('true');
  expect(loader.find('.startup-loader__tile')).toHaveLength(9);
  expect(loader.find('svg.startup-loader__emblem')).toHaveLength(1);
  expect(loader.text()).toBe('');
  loader.unmount();
  const board = read('components/Board/Board.css');
  expect(board).toMatch(/ExpressImeTopBtn--sos[^{}]*\{[^}]*font-size: clamp\([^)]*rem/);
  expect(board).toMatch(/Fullscreen__foot \{[^}]*safe-area-inset-bottom/);
  expect(read('components/Board/Output/SymbolOutput/SymbolOutput.css')).toMatch(/__undoClear \{[^}]*min-height: 48px/);
  expect(read('components/Board/CommunicationSupport/EmergencyCommunicationDialog.component.js'))
    .toContain('仅作辅助沟通，非医疗诊断；紧急情况请直接拨打 120');
});

test('render failure can remount without clearing personal data', () => {
  const log = jest.spyOn(console, 'error').mockImplementation(() => {});
  let fail = true;
  function Child() {
    if (fail) throw new Error('synthetic render failure');
    return <div>恢复成功</div>;
  }
  localStorage.setItem('tuyujia-last-tab', 'express');
  localStorage.setItem('communicationPassport', 'synthetic');
  try {
    const wrapper = mount(<ErrorBoundary><Child /></ErrorBoundary>);
    expect(wrapper.text()).toContain('重新加载');
    fail = false;
    wrapper.find('button').last().simulate('click');
    expect(wrapper.text()).toBe('恢复成功');
    expect(localStorage.getItem('tuyujia-last-tab')).toBeNull();
    expect(localStorage.getItem('communicationPassport')).toBe('synthetic');
    wrapper.unmount();
  } finally {
    log.mockRestore();
    localStorage.clear();
  }
});

test.each([true, false])('release lookup respects external cancellation and 10s timer (%s)', async external => {
  jest.useFakeTimers();
  try {
    const owner = new AbortController();
    const fetchImpl = jest.fn((url, { signal }) => new Promise((resolve, reject) => {
      signal.addEventListener('abort', () => reject(new Error('aborted')));
    }));
    const result = fetchReleaseManifest({ fetchImpl, signal: owner.signal });
    const signal = fetchImpl.mock.calls[0][1].signal;
    jest.advanceTimersByTime(9999);
    expect(signal.aborted).toBe(false);
    if (external) owner.abort();
    else jest.advanceTimersByTime(1);
    expect(signal.aborted).toBe(true);
    expect(owner.signal.aborted).toBe(external);
    await expect(result).resolves.toBeNull();
  } finally {
    jest.useRealTimers();
  }
});

test('a revisioned MP3 is decoded without a worker or network and finishes only on ended', async () => {
  const originalFetch = window.fetch;
  const originalCache = window.caches;
  window.fetch = jest.fn();
  window.caches = { match: jest.fn(async () => ({ ok: true, status: 200, arrayBuffer: async () => new ArrayBuffer(8) })) };
  const node = { connect() {}, disconnect() {}, stop() {}, start: jest.fn(), playbackRate: {} };
  const context = {
    state: 'running', currentTime: 0,
    decodeAudioData: (data, done) => done({ duration: 1 }),
    createGain: () => ({ gain: {}, connect() {}, disconnect() {} }),
    createBufferSource: () => node
  };
  try {
    const plan = ['/audio/zh-CN/test.mp3'];
    const cachedClips = await cachedMandarinClips(plan);
    expect(window.caches.match).toHaveBeenCalledWith(plan[0], { ignoreSearch: true });
    const result = playStaticMandarin(plan, { context }, { cachedClips }, {
      isCurrent: () => true, onCleanup() {}
    });
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(node.start).toHaveBeenCalledTimes(1);
    expect(window.fetch).not.toHaveBeenCalled();
    node.onended();
    await expect(result).resolves.toMatchObject({ ok: true, scheduled: true });
  } finally {
    window.fetch = originalFetch;
    if (originalCache) window.caches = originalCache;
    else delete window.caches;
  }
});
