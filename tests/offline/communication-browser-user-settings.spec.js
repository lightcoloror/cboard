import { test, expect } from '@playwright/test';
import runBrowserUserSettings from '../../scripts/check-browser-user-settings.cjs';

test.use({ viewport: null, deviceScaleFactor: undefined });

test('native browser default font, 200% page zoom and 320 CSS px reflow preserve the receiver loop', async ({ browserName, baseURL }, info) => {
  test.skip(browserName !== 'chromium', 'The native settings adapter is Chrome-specific; this is not Firefox/WebKit evidence.');
  test.setTimeout(180000);
  process.env.CBOARD_BROWSER_SETTINGS_EVIDENCE_DIR = info.outputPath('native-settings');
  process.env.CBOARD_BROWSER_SETTINGS_BASE_URL = baseURL;
  const result = await runBrowserUserSettings();
  await info.attach('native-settings-results', {
    body: JSON.stringify(result, null, 2), contentType: 'application/json'
  });
  expect(result.cases).toHaveLength(6);
  expect(result.defaultFontInheritance.ratio).toBeCloseTo(2, 2);
  expect(result.cases.filter(entry => entry.error)).toEqual([]);
  expect(result.cases.flatMap(entry => entry.issues)).toEqual([]);
  expect(result.pass).toBe(true);
});
