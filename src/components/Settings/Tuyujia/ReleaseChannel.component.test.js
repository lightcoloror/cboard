import React from 'react';
import ReactDOM from 'react-dom';
import { act } from 'react-dom/test-utils';
import { IntlProvider } from 'react-intl';
import zhMessages from '../../../translations/zh-CN.aac-review.json';
import ReleaseChannelSettings from './ReleaseChannel.component';
import { clearReleaseRefreshParam, getReleaseChannel } from './releaseChannel';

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
    process.env = originalEnv;
    global.fetch = originalFetch;
  });

  async function render() {
    await act(async () => {
      ReactDOM.render(
        <IntlProvider locale="en" messages={zhMessages}>
          <ReleaseChannelSettings
            history={{ replace: jest.fn() }}
            onRefresh={onRefresh}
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
    act(() => {
      refresh.click();
    });
    expect(onRefresh).toHaveBeenCalledTimes(1);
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
});
