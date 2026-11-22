import { test, expect } from '@playwright/test';
import runConsistencyCheck from '../../scripts/check-initial-candidate-consistency.cjs';

test('active language keeps initial candidates consistent across cold and warm browser launches', async ({
  browserName,
  baseURL
}, info) => {
  test.skip(
    browserName !== 'chromium',
    'This regression uses isolated Chrome profiles.'
  );
  test.setTimeout(180000);
  process.env.CONSISTENCY_EVIDENCE_DIR = info.outputPath('initial-candidates');
  process.env.CONSISTENCY_BASE = baseURL;
  process.env.CONSISTENCY_BUILD = process.env.PLAYWRIGHT_OFFLINE_BUILD_PATH;
  const result = await runConsistencyCheck();
  await info.attach('startup-candidate-results', {
    body: JSON.stringify(result, null, 2),
    contentType: 'application/json'
  });
  expect(result.runs).toHaveLength(5);
  expect(result.pass).toBe(true);
});
