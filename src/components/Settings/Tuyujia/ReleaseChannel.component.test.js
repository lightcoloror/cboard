import React from 'react';
import ReactDOM from 'react-dom';
import { act } from 'react-dom/test-utils';
import { IntlProvider } from 'react-intl';
import zhMessages from '../../../translations/zh-CN.aac-review.json';
import {
  SW_WAITING_UPDATE_EVENT,
  SW_SKIP_WAITING_MESSAGE
} from '../../../registerServiceWorker';
import ReleaseChannelSettings from './ReleaseChannel.component';
import {
  clearReleaseRefreshParam,
  fetchReleaseManifest,
  getReleaseChannel,
  getReleaseChannelCacheKey,
  isReleaseUpdateAvailable,
  loadRuntimeReleaseChannel,
  parseReleaseManifest,
  resetReleaseChannelCache,
  resolveReleaseChannel
} from './releaseChannel';

jest.unmock('react-intl');
jest.mock('../../UI/FullScreenDialog', () => ({ title, children }) => (
  <section>
    <h1>{title}</h1>
    {children}
  </section>
));

const currentCommit = 'a'.repeat(40);
const nextCommit = 'b'.repeat(40);

const manifest = (channel, commit) => ({
  ok: true,
  json: async () => ({ channel, commit })
});

describe('TuYuJia release settings', () => {
  let container;
  let onRefresh;
  let originalFetch;
  let originalEnv;

  beforeEach(() => {
    originalFetch = global.fetch;
    originalEnv = process.env;
    process.env = {
      ...originalEnv,
      REACT_APP_RELEASE_CHANNEL: 'stable',
      REACT_APP_RELEASE_COMMIT: currentCommit,
      REACT_APP_STABLE_URL: 'https://stable.example.test/',
      REACT_APP_BETA_URL: 'https://beta.example.test/'
    };
    global.fetch = jest.fn();
    jest.spyOn(document, 'hidden', 'get').mockReturnValue(false);
    onRefresh = jest.fn();
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  afterEach(() => {
    act(() => {
      ReactDOM.unmountComponentAtNode(container);
    });
    container.remove();
    jest.restoreAllMocks();
    resetReleaseChannelCache();
    process.env = originalEnv;
    global.fetch = originalFetch;
  });

  async function render(refresh = onRefresh) {
    await act(async () => {
      ReactDOM.render(
        <IntlProvider locale="en" messages={zhMessages}>
          <ReleaseChannelSettings
            history={{ replace: jest.fn() }}
            onRefresh={refresh}
          />
        </IntlProvider>,
        container
      );
    });
  }

  test('checks without HTTP cache and only refreshes after the user clicks', async () => {
    global.fetch
      .mockResolvedValueOnce(manifest('stable', currentCommit))
      .mockResolvedValueOnce(manifest('stable', nextCommit));

    await render();
    expect(global.fetch).toHaveBeenCalledWith(
      '/version.json',
      expect.objectContaining({ cache: 'no-store' })
    );
    expect(container.textContent).toContain('稳定版（推荐 · 日常使用）');
    expect(container.textContent).toContain('两通道本地图卡分开保存');
    expect(container.querySelector('a').href).toBe(
      'https://beta.example.test/'
    );
    expect(container.querySelector('button')).toBeNull();

    await act(async () => {
      window.dispatchEvent(new Event('online'));
    });
    const refresh = container.querySelector('button');
    expect(refresh.textContent).toBe('检测到新版本，点击刷新生效');
    expect(onRefresh).not.toHaveBeenCalled();
    await act(async () => {
      refresh.click();
    });
    expect(onRefresh).toHaveBeenCalledTimes(1);
  });

  test('offers a waiting worker update and posts SKIP_WAITING through the default button', async () => {
    global.fetch.mockResolvedValue(manifest('stable', currentCommit));
    const originalWorker = navigator.serviceWorker;
    const reload = jest.spyOn(window.location, 'reload').mockImplementation(() => {});
    const controller = { state: 'activated' };
    const worker = Object.assign(new EventTarget(), { controller });
    const waiting = {
      state: 'installed',
      postMessage: jest.fn(() => {
        worker.controller = waiting;
        worker.dispatchEvent(new Event('controllerchange'));
      })
    };
    const registration = Object.assign(new EventTarget(), {
      active: controller,
      waiting,
      update: jest.fn().mockResolvedValue(undefined)
    });
    worker.getRegistration = jest.fn().mockResolvedValue(registration);
    navigator.serviceWorker = worker;
    try {
      await render(null);
      await act(async () => {
        ReactDOM.render(
          <IntlProvider locale="en" messages={zhMessages}>
            <ReleaseChannelSettings history={{ replace: jest.fn() }} />
          </IntlProvider>,
          container
        );
        window.dispatchEvent(new CustomEvent(SW_WAITING_UPDATE_EVENT, {
          detail: { hasWaitingUpdate: true }
        }));
      });
      expect(reload).not.toHaveBeenCalled();
      await act(async () => {
        container.querySelector('button').click();
      });
      expect(registration.update).toHaveBeenCalledTimes(1);
      expect(waiting.postMessage).toHaveBeenCalledWith(SW_SKIP_WAITING_MESSAGE);
      expect(reload).toHaveBeenCalledTimes(1);
    } finally {
      navigator.serviceWorker = originalWorker;
    }
  });

  test.each([
    ['another channel', () => manifest('stable', nextCommit)],
    ['an invalid manifest', () => manifest('beta', 'not-a-commit')],
    ['a missing manifest', () => ({ ok: false })],
    [
      'an offline device',
      () => {
        throw new Error('offline');
      }
    ]
  ])('keeps beta navigation available with %s', async (_, response) => {
    process.env.REACT_APP_RELEASE_CHANNEL = 'beta';
    global.fetch.mockImplementation(async () => response());
    await render();
    expect(container.textContent).toContain('抢先体验版（跟随开发者最新进展）');
    expect(container.querySelector('a').href).toBe(
      'https://stable.example.test/'
    );
    expect(container.querySelector('button')).toBeNull();
    expect(onRefresh).not.toHaveBeenCalled();
  });

  test('defaults to stable and rejects a switch within the current origin', () => {
    const config = getReleaseChannel({
      REACT_APP_BETA_URL: `${window.location.origin}/beta/`
    });
    expect(config).toEqual({
      channel: 'stable',
      alternateUrl: null,
      commit: ''
    });
  });

  test('removes the refresh marker without losing the URL state', () => {
    const priorUrl = window.location.href;
    const replace = jest
      .spyOn(window.history, 'replaceState')
      .mockImplementation(() => {});
    try {
      window.location.href = `${
        window.location.origin
      }/settings/tuyujia/version?demo=1&tuyujia-refresh=1#panel`;
      clearReleaseRefreshParam();
      expect(replace).toHaveBeenCalledWith(
        window.history.state,
        '',
        `${window.location.origin}/settings/tuyujia/version?demo=1#panel`
      );
    } finally {
      window.location.href = priorUrl;
    }
  });

  test('resolves runtime channel from /version.json for channel-agnostic builds without false updates', async () => {
    delete process.env.REACT_APP_RELEASE_CHANNEL;
    delete process.env.REACT_APP_BETA_URL;
    delete process.env.REACT_APP_STABLE_URL;
    process.env.REACT_APP_RELEASE_COMMIT = currentCommit;

    global.fetch
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          channel: 'beta',
          commit: currentCommit,
          stableUrl: 'https://stable.example.test/',
          betaUrl: 'https://beta.example.test/'
        })
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          channel: 'stable',
          commit: currentCommit,
          stableUrl: 'https://stable.example.test/',
          betaUrl: 'https://beta.example.test/'
        })
      });

    await render();
    expect(global.fetch).toHaveBeenCalledWith(
      '/version.json',
      expect.objectContaining({ cache: 'no-store', redirect: 'error' })
    );
    expect(container.textContent).toContain('抢先体验版（跟随开发者最新进展）');
    expect(container.querySelector('a').href).toBe(
      'https://stable.example.test/'
    );
    expect(container.querySelector('button')).toBeNull();

    // Same-bundle promotion: only /version.json switches channel while commit stays identical.
    await act(async () => {
      window.dispatchEvent(new Event('online'));
    });
    expect(container.textContent).toContain('稳定版（推荐 · 日常使用）');
    expect(container.querySelector('a').href).toBe(
      'https://beta.example.test/'
    );
    expect(container.querySelector('button')).toBeNull();
    expect(onRefresh).not.toHaveBeenCalled();
  });

  test('rejects cross-channel manifests when build channel is pinned and isolates origin caches', async () => {
    const mismatch = resolveReleaseChannel({
      manifest: {
        channel: 'stable',
        commit: nextCommit,
        betaUrl: 'https://beta.example.test/'
      },
      env: {
        REACT_APP_RELEASE_CHANNEL: 'beta',
        REACT_APP_RELEASE_COMMIT: currentCommit,
        REACT_APP_STABLE_URL: 'https://stable.example.test/'
      },
      origin: 'https://beta.example.test'
    });
    expect(mismatch).toEqual({
      channel: 'beta',
      alternateUrl: 'https://stable.example.test/',
      commit: currentCommit,
      source: 'build',
      hasRuntimeManifest: false,
      channelMismatch: true
    });
    expect(
      isReleaseUpdateAvailable({
        currentCommit,
        currentChannel: 'beta',
        latestManifest: { channel: 'stable', commit: nextCommit },
        origin: 'https://beta.example.test'
      })
    ).toBe(false);

    const fetchImpl = jest
      .fn()
      .mockResolvedValueOnce(manifest('beta', currentCommit))
      .mockResolvedValueOnce(manifest('stable', nextCommit));
    const betaRes = await loadRuntimeReleaseChannel({
      env: {},
      origin: 'https://beta.example.test',
      fetchImpl
    });
    const stableRes = await loadRuntimeReleaseChannel({
      env: {},
      origin: 'https://stable.example.test',
      fetchImpl
    });
    expect(betaRes.release.channel).toBe('beta');
    expect(stableRes.release.channel).toBe('stable');
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(getReleaseChannelCacheKey('prefs', 'beta')).not.toBe(
      getReleaseChannelCacheKey('prefs', 'stable')
    );
    expect(() => getReleaseChannelCacheKey('prefs', 'canary')).toThrow();
  });

  test('rejects malformed or credentialed manifest fields and same-origin switch URLs', async () => {
    expect(parseReleaseManifest(null, 'https://app.example.test')).toBeNull();
    expect(
      parseReleaseManifest({ channel: 'canary' }, 'https://app.example.test')
    ).toBeNull();
    const parsed = parseReleaseManifest(
      {
        channel: 'beta',
        commit: 'invalid',
        stableUrl: 'https://user:pass@stable.example.test/',
        betaUrl: 'https://app.example.test/'
      },
      'https://app.example.test'
    );
    expect(parsed).toEqual({
      channel: 'beta',
      commit: '',
      builtAt: '',
      stableUrl: null,
      betaUrl: null,
      alternateUrl: null
    });

    const badFetch = jest.fn().mockRejectedValue(new TypeError('redirected'));
    expect(await fetchReleaseManifest({ fetchImpl: badFetch })).toBeNull();
    expect(badFetch).toHaveBeenCalledWith(
      '/version.json',
      expect.objectContaining({ cache: 'no-store', redirect: 'error' })
    );
  });
});
