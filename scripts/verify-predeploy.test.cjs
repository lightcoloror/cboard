const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const { checkHtml, precachePaths, checkBundledModules, isGeneratedArtifact, runChecks } = require('./verify-predeploy.cjs');
const { hasRedCrossOnLightGround } = require('./red-cross-on-light-ground.cjs');

const repoRoot = path.resolve(__dirname, '..');

function withMutatedWorkspace(relFiles, mutate, fn) {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'cboard-ui-gate-'));
  try {
    for (const relPath of relFiles) {
      const src = path.join(repoRoot, relPath);
      const dst = path.join(tmpRoot, relPath);
      fs.mkdirSync(path.dirname(dst), { recursive: true });
      fs.copyFileSync(src, dst);
    }
    mutate(tmpRoot);
    return fn(tmpRoot);
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
}

function patchFile(root, relPath, transform) {
  const abs = path.join(root, relPath);
  const original = fs.readFileSync(abs, 'utf8');
  const next = transform(original);
  assert.notEqual(next, original, `故障注入未命中目标内容：${relPath}`);
  fs.writeFileSync(abs, next, 'utf8');
}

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

test('permanent UI regression gate enforces all 13 redlines on the live workspace', () => {
  const { checkUiRegressionGate } = require('./check-ui-regression-gate.cjs');
  assert.match(checkUiRegressionGate(), /13\/13 永久红线通过（①②③④⑤⑥⑦⑧⑨⑩⑪⑫⑬）/);
});

function listFilesInDir(relDir) {
  const absDir = path.join(repoRoot, relDir);
  return fs
    .readdirSync(absDir, { withFileTypes: true })
    .filter(entry => entry.isFile())
    .map(entry => path.posix.join(relDir, entry.name));
}

test('gate ⑨ catches broken runtime pastel color backfill and missing v21 migration', () => {
  const { checkRuntimePastelColorAndV21Migration } = require('./check-ui-regression-gate.cjs');
  const files = [
    ...listFilesInDir('src/common/communicationSupport'),
    'src/translations/zh-CN.json',
    'src/translations/zh-CN.aac-review.json',
    'src/components/Board/Board.reducer.js',
    'src/components/Board/Board.container.js',
    'src/components/Board/TileEditor/TileEditor.component.js',
    'src/components/Board/BoardTour/photoCard.js',
    'src/components/Board/CommunicationSupport/CommunicationSupportPanel.component.js',
    'src/components/Board/CommunicationSupport/MissingTokenQueue.component.js',
    'src/reducers.js'
  ];
  withMutatedWorkspace(
    files,
    root =>
      patchFile(root, 'src/common/communicationSupport/pastelColorGate.js', text =>
        text.replace(
          'backgroundColor: resolveRuntimeTilePastelHex(tile, options)',
          'backgroundColor: "#FFFFFF"'
        )
      ),
    root => assert.throws(() => checkRuntimePastelColorAndV21Migration(root), /红线⑨失败/)
  );
  withMutatedWorkspace(
    files,
    root =>
      patchFile(root, 'src/reducers.js', text =>
        text.replace('21: state => migrateDefaultGalleryV21(state)', '21: state => state')
      ),
    root => assert.throws(() => checkRuntimePastelColorAndV21Migration(root), /红线⑨失败/)
  );
});

test('gate ⑩ catches broken Care deep-link resolution and non-native Care output', () => {
  const { checkBaseNativeIntegrationNoSidecar } = require('./check-ui-regression-gate.cjs');
  const files = [
    'src/demoMode.js',
    'src/components/App/App.component.js',
    'src/components/Board/Board.container.js',
    'src/components/Board/Board.component.js',
    'src/components/Board/BoardMenuDrawer.js',
    'src/components/Board/boardAccessibility.js',
    'src/components/Board/Output/Output.container.js',
    'src/components/Board/CommunicationSupport/nativePreferences.js',
    'src/components/Care/CareHome.js',
    'src/components/Care/CareExpressionBoard.js',
    'src/common/communicationSupport/communicationMethodPreferences.js',
    'src/common/communicationSupport/emergencyCommunication.js',
    'src/common/communicationSupport/receiverPreferences.js'
  ];
  withMutatedWorkspace(
    files,
    root =>
      patchFile(root, 'src/components/Care/CareHome.js', text =>
        text.replace('activeBoardId: requested?.id || boards[0]?.id,', 'activeBoardId: boards[0]?.id,')
      ),
    root => assert.throws(() => checkBaseNativeIntegrationNoSidecar(root), /红线⑩失败/)
  );
  withMutatedWorkspace(
    files,
    root =>
      patchFile(root, 'src/components/Care/CareExpressionBoard.js', text =>
        text.replace('<Output\n        selectionOnly', '<div')
      ),
    root => assert.throws(() => checkBaseNativeIntegrationNoSidecar(root), /红线⑩失败/)
  );
});

test('gate ⑪ catches removed 200ms dialog motion and removed rootBoard home button', () => {
  const { checkNavigationEmptyStateFullscreenAndMotion } = require('./check-ui-regression-gate.cjs');
  const files = [
    'src/components/Board/Output/SymbolOutput/SymbolOutput.js',
    'src/components/Board/Output/SymbolOutput/SymbolOutput.css',
    'src/components/Board/Board.component.js',
    'src/components/Board/Board.css',
    'src/components/Board/BoardMenuDrawer.js',
    'src/components/Board/BoardMotionDialog.js',
    'src/components/Board/CandidateSentencesDialog.js',
    'src/components/Board/FullScreenSentenceDialog.js',
    'src/components/Board/fullscreenPictureNavigation.js',
    'src/components/Board/CommunicationSupport/CommunicationSupportPanel.css',
    'src/components/Board/CommunicationSupport/EmergencyCommunicationDialog.component.js',
    'src/components/Board/CommunicationSupport/DualClarificationDialog.component.js',
    'src/components/Board/CommunicationSupport/ReceiverDisplay.component.js',
    'src/components/Board/CommunicationSupport/ReceiverLoopPanel.component.js'
  ];
  withMutatedWorkspace(
    files,
    root =>
      patchFile(root, 'src/components/Board/BoardMotionDialog.js', text =>
        text.replace('export const BOARD_DIALOG_TRANSITION_MS = 200;', 'export const BOARD_DIALOG_TRANSITION_MS = 0;')
      ),
    root => assert.throws(() => checkNavigationEmptyStateFullscreenAndMotion(root), /红线⑪失败/)
  );
  withMutatedWorkspace(
    files,
    root =>
      patchFile(root, 'src/components/Board/Board.component.js', text =>
        text.replace('onClick={() => onRequestToRootBoard(rootId)}', 'onClick={() => {}}')
      ),
    root => assert.throws(() => checkNavigationEmptyStateFullscreenAndMotion(root), /红线⑪失败/)
  );
});

test('gate ⑫ catches disabled v20 deduplication and bypassed AAC photo source filter', () => {
  const { checkRuntimeV20DedupAndAacSourceFilter } = require('./check-ui-regression-gate.cjs');
  const files = [
    ...listFilesInDir('src/common/communicationSupport'),
    'src/translations/zh-CN.json',
    'src/translations/zh-CN.aac-review.json',
    'src/api/boards.json',
    'src/api/corePicSeePal.json',
    'src/components/Board/Board.reducer.js',
    'src/components/Board/Board.container.js',
    'src/components/Board/CommunicationSupport/CommunicationSupportPanel.component.js',
    'src/components/Board/SymbolSearch/SymbolSearch.component.js',
    'src/reducers.js'
  ];
  withMutatedWorkspace(
    files,
    root =>
      patchFile(root, 'src/common/communicationSupport/aacSourcePolicy.js', text =>
        text.replace(
          'export function isExternalNonAacPhotoCandidate(candidate) {',
          'export function isExternalNonAacPhotoCandidate(candidate) { return false;'
        )
      ),
    root => assert.throws(() => checkRuntimeV20DedupAndAacSourceFilter(root), /红线⑫失败/)
  );
  withMutatedWorkspace(
    files,
    root =>
      patchFile(root, 'src/common/communicationSupport/defaultGalleryV20.cjs', text =>
        text.replace(
          'function migrateDefaultGalleryV20(state, defaults = []) {',
          'function migrateDefaultGalleryV20(state, defaults = []) { return state;'
        )
      ),
    root => assert.throws(() => checkRuntimeV20DedupAndAacSourceFilter(root), /红线⑫失败/)
  );
});

test('gate ⑬ catches missing emergency fallback SVG and hidden confused badge', () => {
  const { checkP0WordlessBlindspotClosure } = require('./check-ui-regression-gate.cjs');
  const files = [
    ...listFilesInDir('src/common/communicationSupport'),
    'src/components/Board/Board.component.js',
    'src/components/Board/Board.css',
    'src/components/Board/CandidateSentencesDialog.js',
    'src/components/Board/FullScreenSentenceDialog.js',
    'src/components/Board/CommunicationSupport/QuickSuggestionTrack.js',
    'src/components/Board/CommunicationSupport/PatientPictogram.js',
    'src/components/Board/CommunicationSupport/PatientScenes.js',
    'src/components/Board/CommunicationSupport/PatientVisualIcons.js',
    'src/components/Board/CommunicationSupport/candidatePicturePreview.js',
    'src/components/Board/CommunicationSupport/ReceiverDisplay.component.js',
    'src/components/Board/CommunicationSupport/EmergencyCommunicationDialog.component.js',
    'src/components/Board/CommunicationSupport/ExpressionLoopPanel.component.js',
    'src/components/Board/CommunicationSupport/CommunicationSupportPanel.css',
    'src/components/Care/CareHome.js',
    'src/components/Care/CareProfilePicture.js'
  ];
  withMutatedWorkspace(
    files,
    root =>
      patchFile(root, 'src/components/Board/CommunicationSupport/PatientScenes.js', text =>
        text.replace(/\bbreath:\s*<>/, 'removedBreath: <>')
      ),
    root => assert.throws(() => checkP0WordlessBlindspotClosure(root), /红线⑬失败/)
  );
  withMutatedWorkspace(
    files,
    root =>
      patchFile(root, 'src/components/Board/CommunicationSupport/CommunicationSupportPanel.css', text =>
        text.replace(
          '.CommunicationSupportPanel__markBadge {\n  display: inline-flex;',
          '.CommunicationSupportPanel__markBadge {\n  display: none;'
        )
      ),
    root => assert.throws(() => checkP0WordlessBlindspotClosure(root), /红线⑬失败/)
  );
});
