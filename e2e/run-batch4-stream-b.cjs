const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { once } = require('node:events');
const { createHash } = require('node:crypto');
const { chromium } = require('@playwright/test');
const {
  staticPreview,
  releasePort,
  browserOptions,
  withPage
} = require('./run-e2e.cjs');
const scenarios = require('./specs/batch4-offline-and-gate.cjs');

async function main() {
  const [buildDir, outputDir, selected] = process.argv.slice(2);
  assert(
    buildDir && outputDir,
    'Usage: node e2e/run-batch4-stream-b.cjs <build-dir> <output-dir> [scenario-id]'
  );
  const build = path.resolve(buildDir);
  const out = path.resolve(outputDir);
  const screenshots = path.join(out, 'screenshots');
  await fs.mkdir(screenshots, { recursive: true });
  const manifest = JSON.parse(
    await fs.readFile(path.join(build, 'asset-manifest.json'), 'utf8')
  );
  const entry = await fs.readFile(path.join(build, manifest.files['main.js']));
  const report = {
    sha256: createHash('sha256')
      .update(entry)
      .digest('hex'),
    rows: [],
    portReleased: false
  };
  const server = staticPreview(build).listen(0, '127.0.0.1');
  let browser;
  try {
    await once(server, 'listening');
    report.port = server.address().port;
    browser = await chromium.launch(browserOptions());
    const checks = scenarios.filter(item => !selected || selected === item.id);
    assert(checks.length, 'Invalid scenario ID');
    for (const { id, options: contextOptions, test } of checks) {
      const row = { id };
      report.rows.push(row);
      try {
        await withPage(
          browser,
          'http://127.0.0.1:' + report.port,
          { hasTouch: true, ...(contextOptions || {}) },
          row,
          async page => {
            try {
              await test({ page, row, outputDir: screenshots });
              assert.deepEqual(row.pageErrors, []);
            } catch (error) {
              await page
                .screenshot({ path: path.join(screenshots, id + '-failure.png') })
                .catch(() => {});
              throw error;
            }
          }
        );
        row.status = 'pass';
      } catch (error) {
        row.status = 'fail';
        row.error = error.message;
      }
      console.log(id, row.status, row.error || '');
    }
  } finally {
    try {
      if (browser) await browser.close();
    } finally {
      if (report.port) {
        await releasePort(server, report.port);
        report.portReleased = true;
      }
      await fs.writeFile(
        path.join(out, 'batch4-streamB-browser.json'),
        JSON.stringify(report, null, 2) + '\n'
      );
    }
  }
  process.exitCode = report.rows.some(row => row.status !== 'pass') ? 1 : 0;
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
