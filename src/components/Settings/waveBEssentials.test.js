import React from 'react';
import ReactDOM from 'react-dom';
import { act } from 'react-dom/test-utils';
import { MemoryRouter } from 'react-router-dom';
import {
  AUDIO_TEST_PHRASE,
  SpeechAudioTestCard,
  hasLocalSpeechEngine
} from './SpeechAudioTestCard.component';
import {
  formatStorageBytes,
  summarizeStorageQuota
} from './storageQuotaHelpers';
import StorageProtection from './StorageProtection';
import AboutTuyujiaCard from './AboutTuyujiaCard.component';
import DeviceMigrationGuide, {
  isStandaloneDisplayMode
} from './DeviceMigrationGuide.component';
import {
  CLIENT_ERROR_LOG_STORAGE_KEY,
  copySanitizedDiagnostics,
  recordClientError
} from '../../common/communicationSupport/clientErrorTelemetry';

let container = null;

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  localStorage.clear();
});

afterEach(() => {
  if (container) {
    ReactDOM.unmountComponentAtNode(container);
    container.remove();
    container = null;
  }
  localStorage.clear();
});

describe('#5 SpeechAudioTestCard', () => {
  test('hasLocalSpeechEngine detects speechSynthesis or local voices', () => {
    expect(
      hasLocalSpeechEngine([], { speechSynthesis: { speak: jest.fn() } })
    ).toBe(true);
    expect(
      hasLocalSpeechEngine([{ name: 'Mandarin', voiceSource: 'local' }], {})
    ).toBe(true);
    expect(
      hasLocalSpeechEngine([{ name: 'Cloud', voiceSource: 'cloud' }], {})
    ).toBe(false);
    expect(hasLocalSpeechEngine([], {})).toBe(false);
  });

  test('plays test phrase through speech action and shows 3 troubleshooting tips', () => {
    const speakMock = jest.fn((text, onend) => {
      onend({});
      return Promise.resolve();
    });

    act(() => {
      ReactDOM.render(
        <SpeechAudioTestCard
          speak={speakMock}
          voices={[{ name: '中文女声', voiceSource: 'local' }]}
          checkSpeechEngine={() => true}
        />,
        container
      );
    });

    const tips = container.querySelector('[data-testid="settings-speech-mute-tips"]');
    expect(tips).not.toBeNull();
    expect(tips.textContent).toContain('手机静音拨片');
    expect(tips.textContent).toContain('媒体音量');
    expect(tips.textContent).toContain('蓝牙耳机');

    const btn = container.querySelector('[data-testid="settings-speech-test-btn"]');
    act(() => {
      btn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });

    expect(speakMock).toHaveBeenCalledTimes(1);
    expect(speakMock).toHaveBeenCalledWith(
      AUDIO_TEST_PHRASE,
      expect.any(Function),
      expect.objectContaining({ playbackOwner: 'settings-audio-test' })
    );
    const status = container.querySelector(
      '[data-testid="settings-speech-test-status"]'
    );
    expect(status.getAttribute('role')).toBe('status');
    expect(status.textContent).toContain('测试音已触发播报');
  });

  test('degrades cleanly when no speech engine is available or playback fails', () => {
    const speakMock = jest.fn();

    act(() => {
      ReactDOM.render(
        <SpeechAudioTestCard
          speak={speakMock}
          voices={[]}
          checkSpeechEngine={() => false}
        />,
        container
      );
    });

    const btn = container.querySelector('[data-testid="settings-speech-test-btn"]');
    act(() => {
      btn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(speakMock).not.toHaveBeenCalled();
    const missingStatus = container.querySelector(
      '[data-testid="settings-speech-test-status"]'
    );
    expect(missingStatus.getAttribute('role')).toBe('alert');
    expect(missingStatus.textContent).toContain('未检测到可用的本地发音引擎');

    const failingSpeak = jest.fn((text, onend) => {
      onend({ error: true, reason: 'synthesis' });
      return Promise.resolve();
    });
    act(() => {
      ReactDOM.render(
        <SpeechAudioTestCard
          speak={failingSpeak}
          voices={[{ name: '本地语音', voiceSource: 'local' }]}
          checkSpeechEngine={() => true}
        />,
        container
      );
    });
    act(() => {
      container
        .querySelector('[data-testid="settings-speech-test-btn"]')
        .dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    const errorStatus = container.querySelector(
      '[data-testid="settings-speech-test-status"]'
    );
    expect(errorStatus.getAttribute('role')).toBe('alert');
    expect(errorStatus.textContent).toContain('试听播报异常');
  });
});

describe('#6 Storage quota helpers and StorageProtection bar', () => {
  test('formats byte sizes and flags >75% usage threshold strictly', () => {
    expect(formatStorageBytes(0)).toBe('0 B');
    expect(formatStorageBytes(512)).toBe('512 B');
    expect(formatStorageBytes(1536)).toBe('1.5 KB');
    expect(formatStorageBytes(18 * 1024 * 1024)).toBe('18 MB');
    expect(formatStorageBytes(1.5 * 1024 * 1024 * 1024)).toBe('1.5 GB');

    expect(summarizeStorageQuota(null).supported).toBe(false);
    expect(
      summarizeStorageQuota({ usage: 75, quota: 100, usedRatio: 0.75 })
    ).toMatchObject({
      supported: true,
      percent: 75,
      clampedPercent: 75,
      isHighUsage: false
    });
    expect(
      summarizeStorageQuota({ usage: 76, quota: 100, usedRatio: 0.76 })
    ).toMatchObject({
      supported: true,
      percent: 76,
      clampedPercent: 76,
      isHighUsage: true
    });
  });

  test('renders quota bar with >75% gentle reminder and never deletes local data', async () => {
    const origStorage = Object.getOwnPropertyDescriptor(
      window.navigator,
      'storage'
    );
    localStorage.setItem('user-preserved-key', 'must-stay');
    Object.defineProperty(window.navigator, 'storage', {
      configurable: true,
      value: {
        persisted: async () => true,
        persist: async () => true,
        estimate: async () => ({
          usage: 82 * 1024 * 1024,
          quota: 100 * 1024 * 1024
        })
      }
    });

    try {
      await act(async () => {
        ReactDOM.render(
          <MemoryRouter>
            <StorageProtection onBackup={jest.fn()} />
          </MemoryRouter>,
          container
        );
        await Promise.resolve();
      });

      const summary = container.querySelector(
        '[data-testid="storage-quota-summary"]'
      );
      expect(summary.textContent).toContain('82 MB');
      expect(summary.textContent).toContain('100 MB');
      expect(summary.textContent).toContain('82%');

      const bar = container.querySelector('[data-testid="storage-quota-bar"]');
      expect(bar.getAttribute('role')).toBe('progressbar');
      expect(bar.getAttribute('aria-valuenow')).toBe('82');

      const warning = container.querySelector(
        '[data-testid="storage-quota-warning"]'
      );
      expect(warning).not.toBeNull();
      expect(warning.textContent).toContain('建议导出备份或清理冗余缓存');
      expect(localStorage.getItem('user-preserved-key')).toBe('must-stay');
    } finally {
      if (origStorage) {
        Object.defineProperty(window.navigator, 'storage', origStorage);
      } else {
        delete window.navigator.storage;
      }
    }
  });

  test('degrades gracefully when navigator.storage.estimate throws or is unsupported', async () => {
    const origStorage = Object.getOwnPropertyDescriptor(
      window.navigator,
      'storage'
    );
    Object.defineProperty(window.navigator, 'storage', {
      configurable: true,
      value: {
        persisted: async () => false,
        estimate: async () => {
          throw new Error('Quota API blocked');
        }
      }
    });

    try {
      await act(async () => {
        ReactDOM.render(
          <MemoryRouter>
            <StorageProtection onBackup={jest.fn()} />
          </MemoryRouter>,
          container
        );
        await Promise.resolve();
      });

      expect(
        container.querySelector('[data-testid="storage-quota-bar"]')
      ).toBeNull();
      const fallback = container.querySelector(
        '[data-testid="storage-quota-fallback"]'
      );
      expect(fallback).not.toBeNull();
      expect(fallback.textContent).toContain('暂未提供可用空间估算');
    } finally {
      if (origStorage) {
        Object.defineProperty(window.navigator, 'storage', origStorage);
      } else {
        delete window.navigator.storage;
      }
    }
  });
});

describe('#7 AboutTuyujiaCard', () => {
  test('renders version, build id, CC attributions and reuses clientErrorTelemetry copy', async () => {
    recordClientError(
      {
        source: 'unit-test',
        message: 'Sample error with secret token=abc123456 and 中文正文'
      },
      { storage: localStorage }
    );
    expect(localStorage.getItem(CLIENT_ERROR_LOG_STORAGE_KEY)).toBeTruthy();

    let copiedPayload = '';
    const mockClipboardWrite = jest.fn(async text => {
      copiedPayload = text;
    });

    act(() => {
      ReactDOM.render(
        <AboutTuyujiaCard
          appVersion="0.1.1"
          buildIdentifier="beta@d9ffa7e"
          onCopyDiagnostics={() =>
            copySanitizedDiagnostics({
              storage: localStorage,
              win: {
                location: { pathname: '/settings' },
                navigator: {
                  userAgent: 'Chrome/120',
                  language: 'zh-CN',
                  onLine: true,
                  clipboard: { writeText: mockClipboardWrite }
                },
                innerWidth: 390,
                innerHeight: 844
              }
            })
          }
        />,
        container
      );
    });

    const versionMeta = container.querySelector(
      '[data-testid="about-version-meta"]'
    );
    expect(versionMeta.textContent).toContain('v0.1.1');
    expect(versionMeta.textContent).toContain('beta@d9ffa7e');

    const attributions = container.querySelector(
      '[data-testid="about-cc-attributions"]'
    );
    expect(attributions.textContent).toContain('ARASAAC');
    expect(attributions.textContent).toContain('CC BY-NC-SA 4.0');
    expect(attributions.textContent).toContain('Mulberry');
    expect(attributions.textContent).toContain('CC BY-SA 2.0 UK');

    const copyBtn = container.querySelector(
      '[data-testid="about-copy-diagnostics-btn"]'
    );
    await act(async () => {
      copyBtn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      await Promise.resolve();
    });

    expect(mockClipboardWrite).toHaveBeenCalledTimes(1);
    expect(copiedPayload).not.toContain('abc123456');
    expect(copiedPayload).not.toContain('中文正文');
    expect(copiedPayload).toContain('recentErrorCount');

    const status = container.querySelector(
      '[data-testid="about-copy-diagnostics-status"]'
    );
    expect(status.textContent).toContain('已复制脱敏诊断信息');
  });
});

describe('#8 DeviceMigrationGuide and PWA install guidance', () => {
  test('detects standalone display mode cleanly', () => {
    expect(isStandaloneDisplayMode({ standalone: true }, {})).toBe(true);
    expect(
      isStandaloneDisplayMode(
        {},
        { matchMedia: () => ({ matches: true }) }
      )
    ).toBe(true);
    expect(
      isStandaloneDisplayMode(
        {},
        { matchMedia: () => ({ matches: false }) }
      )
    ).toBe(false);
  });

  test('renders 3-step migration buttons, collapsible iOS/Android guide, and beforeinstallprompt install', async () => {
    const onExportZip = jest.fn();

    act(() => {
      ReactDOM.render(
        <MemoryRouter>
          <DeviceMigrationGuide
            onExportZip={onExportZip}
            checkStandalone={() => false}
          />
        </MemoryRouter>,
        container
      );
    });

    const card = container.querySelector('[data-testid="device-migration-card"]');
    expect(card.textContent).toContain('导出整库 ZIP');
    expect(card.textContent).toContain('文件传输助手');
    expect(card.textContent).toContain('新手机导入恢复');

    const zipBtn = container.querySelector(
      '[data-testid="migration-export-zip-btn"]'
    );
    act(() => {
      zipBtn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(onExportZip).toHaveBeenCalledTimes(1);

    expect(
      container
        .querySelector('[data-testid="migration-export-obz-btn"]')
        .getAttribute('href')
    ).toBe('/settings/export');
    expect(
      container
        .querySelector('[data-testid="migration-import-restore-btn"]')
        .getAttribute('href')
    ).toBe('/settings/import');

    // Collapsed by default
    expect(
      container.querySelector('[data-testid="pwa-install-guide-body"]')
    ).toBeNull();

    const toggle = container.querySelector(
      '[data-testid="pwa-install-guide-toggle"]'
    );
    act(() => {
      toggle.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });

    const body = container.querySelector(
      '[data-testid="pwa-install-guide-body"]'
    );
    expect(body).not.toBeNull();
    expect(body.textContent).toContain('iOS Safari');
    expect(body.textContent).toContain('Android Chrome / Edge');

    // Trigger beforeinstallprompt
    const promptSpy = jest.fn().mockResolvedValue(undefined);
    const installEvent = new Event('beforeinstallprompt');
    installEvent.preventDefault = jest.fn();
    installEvent.prompt = promptSpy;
    installEvent.userChoice = Promise.resolve({ outcome: 'accepted' });

    act(() => {
      window.dispatchEvent(installEvent);
    });

    expect(installEvent.preventDefault).toHaveBeenCalledTimes(1);
    const installBtn = container.querySelector(
      '[data-testid="pwa-install-prompt-btn"]'
    );
    expect(installBtn).not.toBeNull();

    await act(async () => {
      installBtn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      await Promise.resolve();
    });
    expect(promptSpy).toHaveBeenCalledTimes(1);
    expect(
      container.querySelector('[data-testid="pwa-install-status"]').textContent
    ).toContain('已确认添加到桌面');
  });

  test('hides PWA install guidance when already running in standalone mode', () => {
    act(() => {
      ReactDOM.render(
        <MemoryRouter>
          <DeviceMigrationGuide
            onExportZip={jest.fn()}
            checkStandalone={() => true}
          />
        </MemoryRouter>,
        container
      );
    });

    expect(
      container.querySelector('[data-testid="pwa-install-guide"]')
    ).toBeNull();
  });
});
