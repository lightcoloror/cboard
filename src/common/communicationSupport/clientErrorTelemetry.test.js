import React from 'react';
import { mount } from 'enzyme';
import { act } from 'react-dom/test-utils';
import {
  ANONYMOUS_ERROR_REPORTING_KEY,
  CLIENT_ERROR_LOG_STORAGE_KEY,
  MAX_CLIENT_ERROR_LOGS,
  buildSanitizedErrorEntry,
  copySanitizedDiagnostics,
  formatDiagnosticsForCopy,
  getAnonymousErrorReportingEnabled,
  installGlobalErrorListeners,
  readClientErrorLogs,
  recordClientError,
  resetClientErrorTelemetryState,
  resolveClientErrorsEndpoint,
  sanitizeErrorText,
  sanitizeRoutePath,
  sendAnonymousErrorReport,
  setAnonymousErrorReportingEnabled
} from './clientErrorTelemetry';
import ErrorBoundary from '../../ErrorBoundary';
import ClientDiagnosticsSettings from '../../components/Settings/ClientDiagnosticsSettings.component';
import { FIXED_EMERGENCY_COMMUNICATION_PHRASES } from './emergencyCommunication';

describe('Wave A #1: client error telemetry, ErrorBoundary & Settings UI', () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.sessionStorage.clear();
    resetClientErrorTelemetryState();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  test('strictly scrubs dialogue text, names, emails, tokens, Bearer headers, query params and data URI photos', () => {
    const leakyMessage =
      'Failed for 张三 我今天头很痛想喝温水 email=patient@example.com ' +
      'Bearer eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTYifQ.sig123456 ' +
      'token=secret_value_987654321 ' +
      'url=https://app.tuyujia.cn/board/b123?text=%E6%88%91%E7%96%BC&token=xyz#hash ' +
      'photo=data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw== ' +
      'phone=13800138000';

    const sanitized = sanitizeErrorText(leakyMessage, 500);

    expect(sanitized).not.toContain('张三');
    expect(sanitized).not.toContain('我今天头很痛');
    expect(sanitized).not.toContain('patient@example.com');
    expect(sanitized).not.toContain('eyJhbGciOiJIUzI1NiJ9');
    expect(sanitized).not.toContain('secret_value_987654321');
    expect(sanitized).not.toContain('token=xyz');
    expect(sanitized).not.toContain('#hash');
    expect(sanitized).not.toContain('data:image/jpeg');
    expect(sanitized).not.toContain('/9j/4AAQSkZJRg');
    expect(sanitized).not.toContain('13800138000');
    expect(sanitized).toContain('[REDACTED_TEXT]');
    expect(sanitized).toContain('[REDACTED_EMAIL]');
    expect(sanitized).toContain('[REDACTED_AUTH]');
    expect(sanitized).toContain('[REDACTED_DATA_URI]');
  });

  test('sanitizes route paths by stripping query, hash and sensitive ids', () => {
    expect(sanitizeRoutePath('/board/abc123?token=secret#frag')).toBe('/board/:id');
    expect(sanitizeRoutePath('/board/root?from=home#top')).toBe('/board/root');
    expect(sanitizeRoutePath('/activate/very-secret-activation-token')).toBe(
      '/activate/:redacted'
    );
    expect(sanitizeRoutePath('/settings?section=advanced')).toBe('/settings');
  });

  test('maintains a ring buffer of at most 30 entries in localStorage', () => {
    for (let i = 1; i <= 35; i += 1) {
      recordClientError({
        source: 'runtime',
        message: `TypeError synthetic code ${i}`
      });
    }

    const logs = readClientErrorLogs();
    expect(logs).toHaveLength(MAX_CLIENT_ERROR_LOGS);
    expect(logs[0].message).toContain('code 6');
    expect(logs[logs.length - 1].message).toContain('code 35');
    expect(
      JSON.parse(window.localStorage.getItem(CLIENT_ERROR_LOG_STORAGE_KEY))
    ).toHaveLength(30);
  });

  test('anonymous error reporting defaults to OFF and only sends throttled sanitized POST when enabled', async () => {
    const fetchMock = jest.fn(() => Promise.resolve({ ok: true }));
    expect(getAnonymousErrorReportingEnabled()).toBe(false);

    const entry = buildSanitizedErrorEntry({
      source: 'window-error',
      message: 'TypeError: Cannot read properties of null (reading foo)'
    });

    const offResult = await sendAnonymousErrorReport(entry, {
      fetchImpl: fetchMock,
      apiUrl: 'https://beta.tuyujia.test/api/',
      now: () => 100000
    });
    expect(offResult).toEqual({ sent: false, reason: 'disabled' });
    expect(fetchMock).not.toHaveBeenCalled();

    setAnonymousErrorReportingEnabled(true);
    expect(window.localStorage.getItem(ANONYMOUS_ERROR_REPORTING_KEY)).toBe('true');
    expect(resolveClientErrorsEndpoint('https://beta.tuyujia.test/api/')).toBe(
      'https://beta.tuyujia.test/api/client-errors'
    );

    const onResult = await sendAnonymousErrorReport(entry, {
      fetchImpl: fetchMock,
      apiUrl: 'https://beta.tuyujia.test/api/',
      now: () => 100000
    });
    expect(onResult).toEqual({ sent: true });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith(
      'https://beta.tuyujia.test/api/client-errors',
      expect.objectContaining({
        method: 'POST',
        credentials: 'omit',
        keepalive: true
      })
    );

    // Burst within min interval is throttled
    const burstResult = await sendAnonymousErrorReport(entry, {
      fetchImpl: fetchMock,
      apiUrl: 'https://beta.tuyujia.test/api/',
      now: () => 101000
    });
    expect(burstResult).toEqual({ sent: false, reason: 'throttled' });

    // Same signature within 60s dedupe window is deduplicated
    const dupResult = await sendAnonymousErrorReport(entry, {
      fetchImpl: fetchMock,
      apiUrl: 'https://beta.tuyujia.test/api/',
      now: () => 110000
    });
    expect(dupResult).toEqual({ sent: false, reason: 'deduplicated' });

    // Silent failure when network rejects
    const failingFetch = jest.fn(() => Promise.reject(new Error('offline')));
    const otherEntry = buildSanitizedErrorEntry({
      source: 'window-error',
      message: 'ReferenceError: somethingElse is not defined'
    });
    const failedResult = await sendAnonymousErrorReport(otherEntry, {
      fetchImpl: failingFetch,
      apiUrl: 'https://beta.tuyujia.test/api/',
      now: () => 110000
    });
    expect(failedResult).toEqual({ sent: false, reason: 'network-error' });
  });

  test('installGlobalErrorListeners captures window error and unhandledrejection and cleans up', () => {
    const target = new EventTarget();
    const stop = installGlobalErrorListeners({ win: target });

    const errEvent = new Event('error');
    errEvent.message = 'Script error for 王小明 data:image/png;base64,AAAA';
    errEvent.filename = 'https://app.test/static/js/main.js?token=abc';
    errEvent.lineno = 12;
    target.dispatchEvent(errEvent);

    const rejEvent = new Event('unhandledrejection');
    rejEvent.reason = new Error('Rejection Bearer my-secret-token-123456');
    target.dispatchEvent(rejEvent);

    const logs = readClientErrorLogs();
    expect(logs).toHaveLength(2);
    expect(logs[0].source).toBe('window-error');
    expect(logs[0].message).not.toContain('王小明');
    expect(logs[0].message).not.toContain('data:image/png');
    expect(logs[1].source).toBe('unhandledrejection');
    expect(logs[1].message).not.toContain('my-secret-token-123456');

    stop();
    const afterStop = new Event('error');
    afterStop.message = 'After unsubscribe error';
    target.dispatchEvent(afterStop);
    expect(readClientErrorLogs()).toHaveLength(2);
  });

  test('ErrorBoundary renders draft-preserving reload, emergency card, and sanitized diagnostics copy without leaking PII', async () => {
    const errorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
    const writeText = jest.fn(() => Promise.resolve());
    Object.defineProperty(window.navigator, 'clipboard', {
      value: { writeText },
      configurable: true
    });

    window.localStorage.setItem('tuyujia-draft-v1', JSON.stringify(['我要喝水']));

    function CrashingChild() {
      throw new Error(
        'Render crash: 患者李四说我想喝水 Bearer tok_secret_1234567890 data:image/png;base64,iVBORw0KGgo='
      );
    }

    const wrapper = mount(
      <ErrorBoundary>
        <CrashingChild />
      </ErrorBoundary>
    );

    expect(wrapper.text()).toContain('保留草稿一键刷新');
    expect(wrapper.text()).toContain('直达急救卡');
    expect(wrapper.text()).toContain('一键复制脱敏诊断信息');

    // Recorded log must be sanitized
    const logs = readClientErrorLogs();
    expect(logs).toHaveLength(1);
    expect(logs[0].source).toBe('error-boundary');
    expect(logs[0].message).not.toContain('患者李四');
    expect(logs[0].message).not.toContain('tok_secret');
    expect(logs[0].message).not.toContain('data:image/png');

    // Copy sanitized diagnostics
    await act(async () => {
      wrapper.find('[data-testid="error-boundary-copy-diagnostics-btn"]').simulate('click');
      await new Promise(resolve => setTimeout(resolve, 0));
    });
    wrapper.update();
    expect(writeText).toHaveBeenCalledTimes(1);
    const copiedText = writeText.mock.calls[0][0];
    expect(copiedText).not.toContain('患者李四');
    expect(copiedText).not.toContain('tok_secret');
    expect(copiedText).not.toContain('data:image/png');
    expect(wrapper.find('[data-testid="error-boundary-copy-feedback"]').text()).toContain(
      '已复制脱敏诊断信息'
    );

    // Local draft remains intact
    expect(window.localStorage.getItem('tuyujia-draft-v1')).toContain('我要喝水');

    // Direct jump to crash-proof emergency card
    wrapper.find('[data-testid="error-boundary-emergency-btn"]').simulate('click');
    wrapper.update();
    expect(wrapper.find('[data-testid="error-boundary-emergency"]').exists()).toBe(true);
    expect(wrapper.text()).toContain('120');

    // Select an emergency phrase -> enlarges display
    const firstPhrase = FIXED_EMERGENCY_COMMUNICATION_PHRASES[0];
    wrapper
      .find('[data-testid="error-boundary-emergency"] button')
      .filterWhere(b => b.text() === firstPhrase.label)
      .simulate('click');
    wrapper.update();
    expect(
      wrapper.find('[data-testid="error-boundary-emergency-display"]').text()
    ).toContain(firstPhrase.text);

    wrapper.unmount();
    errorSpy.mockRestore();
  });

  test('ClientDiagnosticsSettings defaults reporting OFF, toggles persistence, and copies sanitized diagnostics', async () => {
    const writeText = jest.fn(() => Promise.resolve());
    Object.defineProperty(window.navigator, 'clipboard', {
      value: { writeText },
      configurable: true
    });

    const wrapper = mount(<ClientDiagnosticsSettings />);
    const toggle = wrapper.find(
      'input[data-testid="settings-anonymous-error-reporting-switch"]'
    );
    expect(toggle.prop('checked')).toBe(false);

    toggle.simulate('change', { target: { checked: true } });
    wrapper.update();
    expect(getAnonymousErrorReportingEnabled()).toBe(true);
    expect(
      wrapper
        .find('input[data-testid="settings-anonymous-error-reporting-switch"]')
        .prop('checked')
    ).toBe(true);

    await act(async () => {
      wrapper.find('button[data-testid="settings-copy-diagnostics-btn"]').simulate('click');
      await new Promise(resolve => setTimeout(resolve, 0));
    });
    wrapper.update();
    expect(writeText).toHaveBeenCalledTimes(1);
    expect(
      wrapper.find('[data-testid="settings-copy-diagnostics-status"]').text()
    ).toContain('已复制脱敏诊断信息');

    const copyRes = await copySanitizedDiagnostics();
    expect(copyRes.ok).toBe(true);
    expect(JSON.parse(formatDiagnosticsForCopy()).schema).toBe(
      'tuyujia-sanitized-diagnostics-v1'
    );

    wrapper.unmount();
  });
});
