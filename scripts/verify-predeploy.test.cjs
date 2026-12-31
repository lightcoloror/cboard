const assert = require('node:assert/strict');
const { test } = require('node:test');
const { checkHtml, precachePaths, checkBundledModules, isGeneratedArtifact, runChecks } = require('./verify-predeploy.cjs');
const { hasRedCrossOnLightGround } = require('./red-cross-on-light-ground.cjs');

const viewport = '<meta content="width=device-width, viewport-fit=cover" name="viewport">';

test('rejects tracking and remote scripts while allowing the local bundles', () => {
  assert.match(checkHtml(viewport + '<script src="/static/js/main.js"></script>'), /viewport-fit=cover/);
  assert.throws(() => checkHtml('<meta name=viewport>'), /缺少 viewport-fit/);
  assert.throws(() => checkHtml(viewport + '<script>gtag("config")</script>'), /追踪/);
  assert.throws(() => checkHtml(viewport + '<script defer src=//unknown.example/collector.js>'), /第三方/);
});

test('reads actual precache entries without accepting mentions elsewhere in the worker', () => {
  assert.deepEqual(precachePaths('var precacheConfig = [["symbols/a.svg","123"],["/symbols/b.svg","456"]];\n// /symbols/c.svg'),
    new Set(['/symbols/a.svg', '/symbols/b.svg']));
  assert.throws(() => precachePaths('// symbols/a.svg'), /precacheConfig/);
});

test('detects red crosses on a rendered pale ground, excluding transparent ground and red blocks', () => {
  const width = 32;
  const pixels = new Uint8Array(width * width * 4);
  function paint(background, solid = false, color = [205, 30, 42, 255]) {
    for (let y = 4; y < 28; y++) {
      for (let x = 4; x < 28; x++) {
        const cross = Math.abs(x - 16) <= 1 && Math.abs(y - 16) <= 7 ||
          Math.abs(y - 16) <= 1 && Math.abs(x - 16) <= 7;
        pixels.set(cross || solid ? color : background, (y * width + x) * 4);
      }
    }
  }
  paint([245, 236, 215, 255]);
  assert(hasRedCrossOnLightGround(pixels, width, width));
  paint([245, 236, 215, 255], false, [229, 134, 20, 255]);
  assert(!hasRedCrossOnLightGround(pixels, width, width));
  paint([0, 0, 0, 0]);
  assert(!hasRedCrossOnLightGround(pixels, width, width));
  paint([245, 236, 215, 255], true);
  assert(!hasRedCrossOnLightGround(pixels, width, width));
});

test('reports each result and returns nonzero if any check fails', async () => {
  const lines = [];
  const exit = await runChecks([
    ['first', () => { throw new Error('exact reason'); }],
    ['second', async () => 'verified']
  ], line => lines.push(line));
  assert.equal(exit, 1);
  assert.deepEqual(lines, [
    '[predeploy] FAIL first · exact reason',
    '[predeploy] PASS second · verified',
    '[predeploy] 1/2 PASS'
  ]);
  assert.equal(await runChecks([['only', () => 'verified']], () => {}), 0);
});

test('rejects CommonJS maps emitted as static URLs instead of bundled modules', () => {
  const files = { 'main.js': '/static/js/main.js', 'guide.svg': '/static/media/guide.svg' };
  checkBundledModules(files);
  for (const name of ['supplementalImageBindings', 'supplementalVectorSymbols']) {
    assert.throws(() => checkBundledModules({
      ...files, [name + '.cjs']: '/static/media/' + name + '.1234.cjs'
    }), /CommonJS/);
  }
});

test('skips generated build and gate output directories while keeping untracked source files scanned', () => {
  assert.equal(isGeneratedArtifact('build-beta/service-worker.js'), true);
  assert.equal(isGeneratedArtifact('release-gate-output-beta/release-gate-report.json'), true);
  assert.equal(isGeneratedArtifact('package-lock.json'), false);
  assert.equal(isGeneratedArtifact('src/newSecret.js'), false);
  assert.equal(isGeneratedArtifact('custom-dist/app.js', require('node:path').resolve(__dirname, '..', 'custom-dist')), true);
});

test('permanent UI regression gate enforces all 8 redlines on the live workspace', () => {
  const { checkUiRegressionGate } = require('./check-ui-regression-gate.cjs');
  assert.match(checkUiRegressionGate(), /8\/8 永久红线通过/);
});
