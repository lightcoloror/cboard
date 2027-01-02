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

test('gate ④ catches missing border-top-left-radius: 0 on .Tile--folder in Tile.css and Board.css', () => {
  const { checkTileFolderBorder } = require('./check-ui-regression-gate.cjs');
  const files = ['src/components/Board/Tile/Tile.css', 'src/components/Board/Board.css'];
  withMutatedWorkspace(
    files,
    root =>
      patchFile(root, 'src/components/Board/Tile/Tile.css', text =>
        text.replace(
          '.Tile--folder .TileShape--folder::before {\n  border-top-left-radius: 0;\n}',
          '.Tile--folder .TileShape--folder::before {\n  border-top-left-radius: 8px;\n}'
        )
      ),
    root => assert.throws(() => checkTileFolderBorder(root), /红线④失败/)
  );
  withMutatedWorkspace(
    files,
    root =>
      patchFile(root, 'src/components/Board/Board.css', text =>
        text + '\n.Board--simpleBar .Tile--folder .TileShape--folder::before { border-top-left-radius: 12px; }'
      ),
    root => assert.throws(() => checkTileFolderBorder(root), /红线④失败/)
  );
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
    'src/components/Settings/Settings.component.js',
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

test('gate ⑬ catches missing emergency fallback asset and hidden confused badge', () => {
  const { checkP0WordlessBlindspotClosure } = require('./check-ui-regression-gate.cjs');
  const files = [
    'src/common/accountMedia.js',
    ...listFilesInDir('src/common/communicationSupport'),
    'src/components/Board/Board.component.js',
    'src/components/Board/Board.css',
    'src/components/Board/CandidateSentencesDialog.js',
    'src/components/Board/FullScreenSentenceDialog.js',
    'src/components/Board/useAccountMediaSource.js',
    'src/components/Board/animatedTileMedia.js',
    'src/components/Board/animatedTilePlaybackController.js',
    'src/components/Board/CommunicationSupport/QuickSuggestionTrack.js',
    'src/components/Board/CommunicationSupport/PatientPictogram.js',
    ...Object.values(require('../src/common/communicationSupport/emergencyPictograms.json')).map(image => 'public' + image),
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
      patchFile(root, 'src/common/communicationSupport/emergencyPictograms.json', text =>
        text.replace('/symbols/tuyujia/breathing-hard.webp', '/symbols/tuyujia/missing-breath.webp')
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

test('cboard base capability parity gate passes all 34 items (21 required + 13 excluded) on live workspace', () => {
  const { checkCboardParityGate, loadManifest } = require('./check-cboard-parity-gate.cjs');
  const manifest = loadManifest();
  assert.equal(manifest.updatedAt, '2027-01-01');
  assert.equal(manifest.capabilities.length, 34);
  assert.equal(
    manifest.capabilities.filter(item => item.status === 'required_reachable').length,
    21
  );
  assert.equal(
    manifest.capabilities.filter(item => item.status === 'intentionally_excluded').length,
    13
  );
  for (const id of [
    'communicator_dialog_multi_board',
    'live_mode_typing',
    'dark_theme_is_dark_sync',
    'board_share_domestic',
    'default_board_selector',
    'output_remove_and_share_settings',
    'speech_pitch_voice_cloud',
    'hide_output_active',
    'language_and_offline_symbols',
    'guest_welcome_wall_and_overseas_oauth'
  ]) {
    const cap = manifest.capabilities.find(item => item.id === id);
    assert(cap, `白名单缺少 2027-01-01 拍板条目：${id}`);
    assert.equal(cap.decision_date, '2027-01-01', `${id} 必须登记 decision_date: 2027-01-01`);
  }
  assert.match(
    checkCboardParityGate(),
    /全量 34 项登记（必留可达 21 项 \+ 明确取舍 13 项），\d+ 条机械校验全部通过，零遗漏零回流/
  );
});

test('cboard parity gate schema rejects missing decision_reason or silently dropped audit capability', () => {
  const { loadManifest, validateManifestSchema } = require('./check-cboard-parity-gate.cjs');
  const base = loadManifest();

  const missingReason = JSON.parse(JSON.stringify(base));
  const gtagItem = missingReason.capabilities.find(c => c.id === 'google_firebase_analytics');
  gtagItem.decision_reason = '';
  assert.throws(() => validateManifestSchema(missingReason), /decision_reason/);

  const silentDrop = JSON.parse(JSON.stringify(base));
  silentDrop.capabilities = silentDrop.capabilities.filter(c => c.id !== 'print_board_button');
  assert.throws(() => validateManifestSchema(silentDrop), /零静默删减违规.*tier1-03/);
});

test('cboard parity gate catches injected regressions across layout, top-8 capabilities, and excluded backflow', () => {
  const { checkCboardParityGate, loadManifest } = require('./check-cboard-parity-gate.cjs');
  const manifest = loadManifest();
  const trackedFiles = Array.from(
    new Set([
      'scripts/cboard-base-capabilities.json',
      ...manifest.capabilities.flatMap(item => item.files || [])
    ])
  );

  // 1. Re-inject narrow desktop max-width on .Board
  withMutatedWorkspace(
    trackedFiles,
    root =>
      patchFile(root, 'src/components/Board/Board.css', text =>
        text + '\n@media (min-width: 1025px) {\n  .Board {\n    max-width: 960px;\n  }\n}\n'
      ),
    root => assert.throws(() => checkCboardParityGate(root), /layout-e3ab39f2.*max-width/)
  );

  // 2. Disconnect PrintBoardButton mount in Board.component.js
  withMutatedWorkspace(
    trackedFiles,
    root =>
      patchFile(root, 'src/components/Board/Board.component.js', text =>
        text.replace('<PrintBoardButton', '<RemovedPrintButton')
      ),
    root => assert.throws(() => checkCboardParityGate(root), /tier1-03:print_board_button/)
  );

  // 3. Re-introduce 8-board slice truncation in getAvailableGalleries
  withMutatedWorkspace(
    trackedFiles,
    root =>
      patchFile(root, 'src/components/Board/Board.component.js', text =>
        text.replace(
          '        isCustom: true\n      });\n    });\n\n    return items;',
          '        isCustom: true\n      });\n    });\n\n    return items.slice(0, 8);'
        )
      ),
    root => assert.throws(() => checkCboardParityGate(root), /tier1-01:communicator_dialog_multi_board/)
  );

  // 4. Break PremiumFeature !legacyServicesEnabled passthrough
  withMutatedWorkspace(
    trackedFiles,
    root =>
      patchFile(root, 'src/components/PremiumFeature/PremiumFeature.js', text =>
        text.replace('if (!legacyServicesEnabled) {', 'if (false && !legacyServicesEnabled) {')
      ),
    root => assert.throws(() => checkCboardParityGate(root), /tier1-05:premium_feature_passthrough/)
  );

  // 5. Re-introduce overseas social share icons into BoardShare
  withMutatedWorkspace(
    trackedFiles,
    root =>
      patchFile(root, 'src/components/Board/BoardShare/BoardShare.component.js', text =>
        "import { FacebookShareButton } from 'react-share';\n" + text
      ),
    root => assert.throws(() => checkCboardParityGate(root), /tier1-07-overseas-social:overseas_social_share_buttons/)
  );

  // 6. Re-introduce gtag.js into public/index.html
  withMutatedWorkspace(
    trackedFiles,
    root =>
      patchFile(root, 'public/index.html', text =>
        text.replace('</head>', '  <script src="https://www.googletagmanager.com/gtag/js"></script>\n</head>')
      ),
    root => assert.throws(() => checkCboardParityGate(root), /tier3-01:google_firebase_analytics/)
  );

  // 7. Break Grid.container aspect ratio clamp
  withMutatedWorkspace(
    trackedFiles,
    root =>
      patchFile(root, 'src/components/Grid/Grid.container.js', text =>
        text.replace('Math.round(tileWidth / 1.4)', '80')
      ),
    root => assert.throws(() => checkCboardParityGate(root), /layout-e3ab39f2:multi_aspect_full_width_responsive_layout/)
  );

  // 8. Re-enable hidden public boards tab (#1)
  withMutatedWorkspace(
    trackedFiles,
    root =>
      patchFile(root, 'src/components/Communicator/CommunicatorDialog/CommunicatorDialog.component.js', text =>
        text.replace('export const PUBLIC_BOARDS_TAB_ENABLED = false;', 'export const PUBLIC_BOARDS_TAB_ENABLED = true;')
      ),
    root => assert.throws(() => checkCboardParityGate(root), /tier1-01:communicator_dialog_multi_board/)
  );

  // 9. Re-introduce DefaultBoardSelector entry (#2)
  withMutatedWorkspace(
    trackedFiles,
    root =>
      patchFile(root, 'src/components/Board/BoardMenuDrawer.js', text =>
        text.replace('data-testid="drawer-more-settings-link"', 'data-testid="drawer-more-settings-link" data-leak="drawer-default-board-selector-btn"')
      ),
    root => assert.throws(() => checkCboardParityGate(root), /tier1-08:default_board_selector/)
  );

  // 10. Re-introduce BoardShare entry (#3)
  withMutatedWorkspace(
    trackedFiles,
    root =>
      patchFile(root, 'src/components/Board/Board.component.js', text =>
        text.replace('data-testid="editbar-print-board-btn"', 'data-testid="editbar-print-board-btn" data-leak="editbar-share-board-btn"')
      ),
    root => assert.throws(() => checkCboardParityGate(root), /tier1-07:board_share_domestic/)
  );

  // 11. Re-introduce /settings/language or /settings/symbols (#4)
  withMutatedWorkspace(
    trackedFiles,
    root =>
      patchFile(root, 'src/components/Settings/Settings.component.js', text =>
        text.replace("url: '/settings/help'", "url: '/settings/help' }, { url: '/settings/language'")
      ),
    root => assert.throws(() => checkCboardParityGate(root), /tier2-08:language_and_offline_symbols/)
  );

  // 12. Re-introduce no-op removeOutputActive / shareShowActive toggles in Navigation (#7)
  withMutatedWorkspace(
    trackedFiles,
    root =>
      patchFile(root, 'src/components/Settings/Navigation/Navigation.component.js', text =>
        text.replace('toggleQuickUnlock = () => {', 'toggleRemoveOutput = () => {};\n  toggleQuickUnlock = () => {')
      ),
    root => assert.throws(() => checkCboardParityGate(root), /tier1-13:output_remove_and_share_settings/)
  );

  // 13. Re-introduce ElevenLabs API Key input in Speech settings (#9)
  withMutatedWorkspace(
    trackedFiles,
    root =>
      patchFile(root, 'src/components/Settings/Speech/Speech.component.js', text =>
        text.replace('className="Speech"', 'className="Speech" data-leak="elevenlabs-api-key"')
      ),
    root => assert.throws(() => checkCboardParityGate(root), /tier2-04:speech_pitch_voice_cloud/)
  );

  // 14. Re-introduce overseas OAuth button in WelcomeScreen (#10)
  withMutatedWorkspace(
    trackedFiles,
    root =>
      patchFile(root, 'src/components/WelcomeScreen/WelcomeScreen.container.js', text =>
        "import { GoogleLoginButton } from 'react-social-login-buttons';\n" + text
      ),
    root => assert.throws(() => checkCboardParityGate(root), /tier3-05:guest_welcome_wall_and_overseas_oauth/)
  );

  // 15. Flip advanced-settings-only defaults (#5 LiveMode, #6 DarkMode, #8 HideOutput) to true
  for (const [field, expectedRef] of [
    ['liveMode', /tier1-04:live_mode_typing/],
    ['darkThemeActive', /tier1-06:dark_theme_is_dark_sync/],
    ['hideOutputActive', /tier2-07:hide_output_active/]
  ]) {
    withMutatedWorkspace(
      trackedFiles,
      root =>
        patchFile(root, 'src/components/App/App.reducer.js', text =>
          text.replace(`${field}: false`, `${field}: true`)
        ),
      root => assert.throws(() => checkCboardParityGate(root), expectedRef)
    );
  }
});

const hardeningFaults = [
  ['MOUNT_SYNC', 'parity', 'src/components/Board/BoardMenuDrawer.js',
    'signedIn && <SyncButton />', 'false && <SyncButton />'],
  ['OBZ_ALL', 'parity', 'src/components/Settings/Export/Export.container.js',
    'openboardExportAdapter(singleBoard || boards, intl)', 'openboardExportAdapter(singleBoard || [], intl)'],
  ['OVERSEAS', 'parity', 'public/index.html',
    '</body>', '<iframe src="https://www.youtube-nocookie.com/embed/fixture"></iframe></body>'],
  ['PUBLIC_BOARD', 'parity', 'src/components/Communicator/CommunicatorDialog/CommunicatorDialogBoardItem.component.js',
    'board.isPublic !== true || this.state.loading', 'this.state.loading'],
  ['SPEECH_ROUTE', 'ui', 'src/components/Board/CommunicationSupport/CommunicationPassportDialog.component.js',
    'onSpeak(text);', 'window.speechSynthesis.speak(text);']
];

for (const [rule, group, file, before, after] of hardeningFaults) {
  test('predeploy hardening rejects synthetic ' + rule + ' with process exit 1', () => {
    const child = require('node:child_process').spawnSync(process.execPath, ['-e', `
      const assert = require('node:assert/strict');
      const fs = require('node:fs');
      const path = require('node:path');
      const [rule, group, target, before, after] = process.argv.slice(1);
      const { checkParityHardening } = require('./scripts/parity-hardening-rules.cjs');
      const { runChecks } = require('./scripts/verify-predeploy.cjs');
      let applied = false;
      runChecks([[rule, async () => {
        const report = await checkParityHardening({ group, read(file) {
          const source = fs.readFileSync(file, 'utf8');
          if (file !== path.resolve(target)) return source;
          assert.equal(source.split(before).length, 2, 'fixture must match exactly once');
          applied = true;
          return source.replace(before, after);
        } });
        assert(applied, 'fixture was never read');
        const failures = report.checks.filter(check => check.status === 'FAIL');
        if (failures.length === 1 && failures[0].id === rule) {
          throw new Error('fixture rejected: ' + failures[0].message);
        }
        console.error(JSON.stringify(report));
        return 'fixture did not uniquely trigger the expected check';
      }]]).then(code => { process.exitCode = code; });
    `, rule, group, file, before, after], { cwd: repoRoot, encoding: 'utf8', timeout: 45000 });
    assert.ifError(child.error);
    assert.equal(child.status, 1, child.stdout + child.stderr);
    assert.match(child.stdout, new RegExp('FAIL ' + rule + ' · fixture rejected:'));
  });
}

test('predeploy entry points pass both hardening groups after synthetic faults', async () => {
  const { verifyCboardParityGate } = require('./check-cboard-parity-gate.cjs');
  const { verifyUiRegressionGate } = require('./check-ui-regression-gate.cjs');
  assert.match(await verifyCboardParityGate(), /7\/7 防假绿检查通过/);
  assert.match(await verifyUiRegressionGate(), /4\/4 防假绿检查通过/);
});
