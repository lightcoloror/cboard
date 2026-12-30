const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { createHash } = require('node:crypto');
const { once } = require('node:events');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { parseArgs } = require('node:util');
const { chromium } = require('@playwright/test');
const {
  staticPreview,
  releasePort,
  browserOptions,
  withPage
} = require('./run-e2e.cjs');
const scenarios = require('./specs/batch8-resilience-and-n32-s02.cjs');

const root = path.resolve(__dirname, '..');
const host = '127.0.0.1';

function resolveOptions(argv) {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      'build-dir': { type: 'string' },
      'output-dir': { type: 'string' },
      scenario: { type: 'string' }
    }
  });
  return {
    buildDir:
      values['build-dir'] ||
      positionals[0] ||
      process.env.BUILD_PATH ||
      'build',
    outputDir:
      values['output-dir'] || positionals[1] || process.env.E2E_OUTPUT_DIR,
    selected: values.scenario || positionals[2] || ''
  };
}

async function main() {
  const { buildDir, outputDir, selected } = resolveOptions(
    process.argv.slice(2)
  );
  const build = path.resolve(root, buildDir);
  const out = outputDir
    ? path.resolve(outputDir)
    : await fs.mkdtemp(path.join(os.tmpdir(), 'tuyujia-batch8-resilience-'));
  const screenshots = path.join(out, 'screenshots');
  await fs.mkdir(screenshots, { recursive: true });

  const manifest = JSON.parse(
    await fs.readFile(path.join(build, 'asset-manifest.json'), 'utf8')
  );
  const mainAssetRel =
    '.' + new URL(manifest.files['main.js'], 'http://' + host).pathname;
  const entryPath = path.resolve(build, mainAssetRel);
  assert(entryPath.startsWith(build + path.sep), 'Invalid main.js path');
  const entry = await fs.readFile(entryPath);
  const versionRaw = await fs
    .readFile(path.join(build, 'version.json'), 'utf8')
    .catch(() => null);
  const artifact = versionRaw ? JSON.parse(versionRaw) : {};
  const head = execFileSync('git', ['rev-parse', 'HEAD'], {
    cwd: root,
    encoding: 'utf8'
  }).trim();

  const report = {
    suite: 'batch8-resilience-and-n32-s02',
    startedAt: new Date().toISOString(),
    head,
    artifact: {
      ...artifact,
      mainJs: manifest.files['main.js'],
      sha256: createHash('sha256').update(entry).digest('hex')
    },
    outputDir: out,
    rows: [],
    totalPageErrors: 0,
    portReleased: false
  };

  const server = staticPreview(build).listen(0, host);
  let browser;
  try {
    await once(server, 'listening');
    report.port = server.address().port;
    const launchOpts = browserOptions();
    browser = await chromium.launch(launchOpts);
    report.browser = {
      channel:
        launchOpts.channel ||
        (launchOpts.executablePath ? 'custom' : 'bundled'),
      version: browser.version()
    };

    const checks = scenarios.filter(
      item => !selected || selected === item.id
    );
    assert(checks.length, `Invalid scenario ID: ${selected}`);

    for (const { id, options: contextOptions, test } of checks) {
      const row = { id, startedAt: new Date().toISOString() };
      report.rows.push(row);
      const t0 = performance.now();
      try {
        await withPage(
          browser,
          'http://' + host + ':' + report.port,
          { hasTouch: true, ...(contextOptions || {}) },
          row,
          async page => {
            try {
              await test({ page, row, outputDir: screenshots });
              assert.deepEqual(
                row.pageErrors,
                [],
                `Detected pageErrors: ${row.pageErrors.join(' | ')}`
              );
            } catch (error) {
              await page
                .screenshot({
                  path: path.join(screenshots, id + '-failure.png'),
                  animations: 'disabled'
                })
                .catch(() => {});
              throw error;
            }
          }
        );
        row.status = 'pass';
      } catch (error) {
        row.status = 'fail';
        row.error = error.message;
      } finally {
        row.durationMs = Math.round(performance.now() - t0);
        row.pageErrorCount = Array.isArray(row.pageErrors)
          ? row.pageErrors.length
          : 0;
        report.totalPageErrors += row.pageErrorCount;
      }
      console.log(
        `[batch8-e2e] ${row.status.toUpperCase()} ${id} (${row.durationMs}ms, pageErrors=${row.pageErrorCount})`,
        row.error || ''
      );
    }
  } finally {
    try {
      if (browser) await browser.close();
    } finally {
      if (report.port) {
        await releasePort(server, report.port);
        report.portReleased = true;
      }
      report.completedAt = new Date().toISOString();
      report.passed = report.rows.filter(row => row.status === 'pass').length;
      report.failed = report.rows.filter(row => row.status !== 'pass').length;
      report.verdict =
        report.failed === 0 &&
        report.totalPageErrors === 0 &&
        report.portReleased
          ? 'PASS'
          : 'FAIL';
      await fs.writeFile(
        path.join(out, 'batch8-resilience-browser.json'),
        JSON.stringify(report, null, 2) + '\n'
      );
    }
  }

  console.log(
    `[batch8-e2e] verdict=${report.verdict} passed=${report.passed}/${report.rows.length} pageErrors=${report.totalPageErrors} port=${report.port} portReleased=${report.portReleased} report=${path.join(out, 'batch8-resilience-browser.json')}`
  );
  process.exitCode = report.verdict === 'PASS' ? 0 : 1;
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
