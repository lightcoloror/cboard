import React from 'react';
import ReactDOM from 'react-dom';
import { act } from 'react-dom/test-utils';
import AiAssistanceSettings from './AiAssistanceSettings.component';
import { boardPreferenceStorage } from '../../demoMode';
import {
  AI_ASSISTANCE_PREFERENCES_STORAGE_KEY,
  loadAiAssistancePreferences
} from '../../common/communicationSupport/communicationPreferences';

describe('AiAssistanceSettings unified AI preferences section', () => {
  let container;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    try {
      boardPreferenceStorage().removeItem(AI_ASSISTANCE_PREFERENCES_STORAGE_KEY);
    } catch (_) {}
  });

  afterEach(() => {
    if (container) {
      ReactDOM.unmountComponentAtNode(container);
      container.remove();
      container = null;
    }
    try {
      boardPreferenceStorage().removeItem(AI_ASSISTANCE_PREFERENCES_STORAGE_KEY);
    } catch (_) {}
  });

  test('renders 3-tier AI context radios, private-name toggle, capability switches, and requires informed confirmation before persisting raw mode', () => {
    act(() => {
      ReactDOM.render(<AiAssistanceSettings />, container);
    });

    const offBtn = container.querySelector('[data-testid="ai-context-mode-off"]');
    const redactedBtn = container.querySelector(
      '[data-testid="ai-context-mode-redacted"]'
    );
    const rawBtn = container.querySelector('[data-testid="ai-context-mode-raw"]');
    expect(offBtn.getAttribute('aria-checked')).toBe('true');
    expect(redactedBtn.getAttribute('aria-checked')).toBe('false');
    expect(rawBtn.getAttribute('aria-checked')).toBe('false');

    // Switching to redacted persists immediately
    act(() => {
      redactedBtn.click();
    });
    expect(redactedBtn.getAttribute('aria-checked')).toBe('true');
    expect(loadAiAssistancePreferences().aiContextDataMode).toBe('redacted');

    // Clicking raw opens confirmation dialog without switching immediately
    act(() => {
      rawBtn.click();
    });
    expect(loadAiAssistancePreferences().aiContextDataMode).toBe('redacted');
    const dialog = document.body.querySelector(
      '[data-testid="ai-raw-context-confirm-dialog"]'
    );
    expect(dialog).not.toBeNull();
    expect(dialog.textContent).toContain('私有照片');

    // Cancelling keeps redacted
    const cancelBtn = document.body.querySelector(
      '[data-testid="ai-raw-context-cancel-btn"]'
    );
    act(() => {
      cancelBtn.click();
    });
    expect(loadAiAssistancePreferences().aiContextDataMode).toBe('redacted');

    // Confirming persists raw
    act(() => {
      rawBtn.click();
    });
    const confirmBtn = document.body.querySelector(
      '[data-testid="ai-raw-context-confirm-btn"]'
    );
    act(() => {
      confirmBtn.click();
    });
    expect(rawBtn.getAttribute('aria-checked')).toBe('true');
    expect(loadAiAssistancePreferences().aiContextDataMode).toBe('raw');

    // Toggle private tile names switch
    const privSwitch = container.querySelector(
      '[data-testid="ai-recommend-private-names-switch"]'
    );
    expect(privSwitch.checked).toBe(false);
    act(() => {
      privSwitch.click();
    });
    expect(privSwitch.checked).toBe(true);
    expect(loadAiAssistancePreferences().aiRecommendPrivateTileNames).toBe(true);
  });
});
