'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {
  defaultsBeforeGalleryV19,
  migrateDefaultGalleryV19
} = require('../src/common/communicationSupport/defaultGalleryV19.cjs');

const defaultRoot = path.resolve(__dirname, '..');
const RETIRED_BLACKLIST_PATTERN = /(?:^|\/)39610\.png(?:[?#]|$)/i;

function readUtf8(root, relPath) {
  return fs.readFileSync(path.join(root, relPath), 'utf8');
}

function extractCssBlock(css, selectorPattern) {
  const match = new RegExp(
    '(?:^|\\r?\\n)' + selectorPattern.source + '\\s*\\{([^}]*)\\}',
    selectorPattern.flags
  ).exec(css);
  return match ? match[1] : null;
}

function checkBoardMenuDrawer(root = defaultRoot) {
  const js = readUtf8(root, 'src/components/Board/BoardMenuDrawer.js');
  const css = readUtf8(root, 'src/components/Board/Board.css');
  assert.doesNotMatch(
    js,
    /ExpressImeDrawer__navbarBox|\bimport\s+Navbar\b|<Navbar\b/,
    '红线①失败：BoardMenuDrawer 禁含黑底旧 Navbar'
  );
  assert.doesNotMatch(
    css,
    /\.ExpressImeDrawer__navbarBox\b/,
    '红线①失败：Board.css 禁含旧 ExpressImeDrawer__navbarBox 样式'
  );
  const settingsLinks = [...js.matchAll(/\bto=["']\/settings(?:\/[^"']*)?["']/g)];
  assert.equal(
    settingsLinks.length,
    1,
    '红线①失败：BoardMenuDrawer 必须仅含唯一一层 /settings 入口（实得 ' + settingsLinks.length + ' 个）'
  );
  assert.match(
    js,
    /data-testid=["']drawer-more-settings-link["']/,
    '红线①失败：BoardMenuDrawer 缺少唯一更多设置锚点'
  );
  assert.doesNotMatch(
    js,
    /ExpressImeDrawer__settingsGroup|嵌套设置|二级设置菜单/,
    '红线①失败：BoardMenuDrawer 禁含嵌套设置子菜单'
  );
  return '① BoardMenuDrawer 无黑底旧 Navbar/嵌套设置';
}

function checkSymbolOutputMoreSheet(root = defaultRoot) {
  const js = readUtf8(root, 'src/components/Board/Output/SymbolOutput/SymbolOutput.js');
  const sheetMatch =
    /<BoardMotionDialog[\s\S]*?className=["']ExpressImeSheetDialog["'][\s\S]*?<\/BoardMotionDialog>/.exec(
      js
    );
  assert(sheetMatch, '红线②失败：未找到 SymbolOutput 更多浮窗 JSX 区块');
  const sheet = sheetMatch[0];
  assert.doesNotMatch(
    sheet,
    /confirmClear|onClearClick|清空整句话|清空图卡|清空当前句|ExpressImeSheetItem--danger/,
    '红线②失败：SymbolOutput 更多浮窗禁含重复清空按钮'
  );
  return '② SymbolOutput 更多浮窗无重复清空';
}

function checkNoDefaultPersistentBoardTour(root = defaultRoot) {
  const js = readUtf8(root, 'src/components/Board/Board.component.js');
  assert.match(
    js,
    /\bguideStage:\s*null\s*,/,
    '红线③失败：Board 初始态必须设置 guideStage: null（禁止默认常驻引导）'
  );
  assert.doesNotMatch(
    js,
    /\bguideStage:\s*['"](?:first|family)['"]/,
    '红线③失败：Board 禁止在默认状态硬编码开启 BoardTour'
  );
  assert.match(
    js,
    /\{guideStage\s*&&\s*\(\s*<BoardTour\b/,
    '红线③失败：<BoardTour> 必须严格受 guideStage 门控渲染'
  );
  const allTourTags = [...js.matchAll(/<BoardTour\b/g)];
  assert.equal(
    allTourTags.length,
    1,
    '红线③失败：Board.component.js 中出现多余的未门控 <BoardTour> 渲染'
  );
  return '③ 表达主屏非引导态无默认常驻 BoardTour';
}

function checkTileFolderBorder(root = defaultRoot) {
  const css = readUtf8(root, 'src/components/Board/Tile/Tile.css');
  assert.match(
    css,
    /--folder-flap-height:\s*12px\s*;/,
    '红线④失败：Tile.css 缺少 --folder-flap-height: 12px'
  );
  assert.match(
    css,
    /--folder-border-width:\s*1\.5px\s*;/,
    '红线④失败：Tile.css 缺少 --folder-border-width: 1.5px'
  );
  assert.match(
    css,
    /\.TileShape::before,\s*\.TileShape--folder::after\s*\{[^}]*box-sizing:\s*border-box;/,
    '红线④失败：Tile.css 文件夹边框未使用统一 border-box'
  );
  assert.match(
    css,
    /\.TileShape--folder::before\s*\{[^}]*top:\s*var\(--folder-flap-height\);[^}]*border:\s*var\(--folder-border-width\)\s+solid\s+#6e8b83;/,
    '红线④失败：Tile.css 文件夹主框未与折耳对齐或边框色偏离 #6e8b83'
  );
  assert.match(
    css,
    /\.TileShape--folder::after\s*\{[^}]*height:\s*calc\(var\(--folder-flap-height\)\s*\+\s*var\(--folder-border-width\)\);[^}]*border-bottom:\s*0;/,
    '红线④失败：Tile.css 文件夹折耳边框未与主框无缝连续'
  );
  assert.doesNotMatch(
    css,
    /#fff176|#ffeb3b|#ffd54f|#facc15|#eab308|rgb\(\s*255\s*,\s*241\s*,\s*118\s*\)|border-top\s*:[^;]*(?:yellow|#ff[de])/i,
    '红线④失败：Tile.css 禁含硬编码黄顶条'
  );
  return '④ Tile.css 文件夹边框连续且无硬编码黄顶条';
}

function checkStartupLoadingWordlessSvgAndAnimation(root = defaultRoot) {
  const html = readUtf8(root, 'public/index.html');
  const startupJs = readUtf8(root, 'src/StartupLoading.js');
  const indexCss = readUtf8(root, 'src/index.css');

  const htmlSvg = /<svg\b[\s\S]*?<\/svg>/i.exec(html);
  assert(htmlSvg, '红线⑤失败：public/index.html 缺少启动加载 SVG');
  assert.doesNotMatch(
    htmlSvg[0],
    /<(?:text|tspan)\b/i,
    '红线⑤失败：public/index.html 启动 SVG 禁含文字节点'
  );
  assert.match(
    html,
    /@keyframes\s+tyjStartupSpin\b/,
    '红线⑤失败：public/index.html 缺少启动加载动画 keyframes'
  );
  assert.match(
    html,
    /\.startup-loader__ring\s*\{[^}]*animation:\s*tyjStartupSpin\b/,
    '红线⑤失败：public/index.html 缺少启动加载圆环动画绑定'
  );
  assert.match(
    html,
    /@media\s*\(prefers-reduced-motion:\s*reduce\)/,
    '红线⑤失败：public/index.html 缺少 prefers-reduced-motion 降级'
  );

  const jsSvg = /<svg\b[\s\S]*?<\/svg>/i.exec(startupJs);
  assert(jsSvg, '红线⑤失败：src/StartupLoading.js 缺少启动加载 SVG');
  assert.doesNotMatch(
    jsSvg[0],
    /<(?:text|tspan)\b/i,
    '红线⑤失败：src/StartupLoading.js 启动 SVG 禁含文字节点'
  );
  assert.match(
    indexCss,
    /@keyframes\s+startupLoadingSpin\b/,
    '红线⑤失败：src/index.css 缺少 StartupLoading 动画 keyframes'
  );
  assert.match(
    indexCss,
    /\.StartupLoading__ring\s*\{[^}]*animation:\s*startupLoadingSpin\b/,
    '红线⑤失败：src/index.css 缺少 StartupLoading__ring 动画绑定'
  );
  assert.match(
    indexCss,
    /@media\s*\(prefers-reduced-motion:\s*reduce\)[\s\S]*?\.StartupLoading__ring/,
    '红线⑤失败：src/index.css 缺少 StartupLoading 减动效降级'
  );
  return '⑤ public/index.html 与 StartupLoading 无字 SVG + 加载动画';
}

function checkD765PaletteLock(root = defaultRoot) {
  const boardCss = readUtf8(root, 'src/components/Board/Board.css');
  const outputCss = readUtf8(root, 'src/components/Board/Output/SymbolOutput/SymbolOutput.css');
  const panelCss = readUtf8(
    root,
    'src/components/Board/CommunicationSupport/CommunicationSupportPanel.css'
  );

  const checks = [
    [boardCss, /\.Board__zoneABar/, /background:\s*#f8fbfa\s*;/i, '顶栏背景 #f8fbfa'],
    [boardCss, /\.Board__zoneABar/, /#d5dfdc/i, '顶栏底线 #d5dfdc'],
    [boardCss, /\.Board__alarmBtn/, /background:\s*#b91c1c\s*;/i, '顶栏求助背景 #b91c1c'],
    [boardCss, /\.ExpressImeSwitch__seg\.is-active/, /background:\s*#146152\s*;/i, '表达主态背景 #146152'],
    [boardCss, /\.ExpressImeSwitch__seg--receive\.is-active/, /background:\s*#12497a\s*;/i, '出图主态背景 #12497a'],
    [outputCss, /\.SymbolOutput__b2Btn--sos/, /background:\s*#b91c1c\s*;/i, '句栏求助背景 #b91c1c'],
    [outputCss, /\.SymbolOutput__b2Btn--speak/, /background:\s*#146152\s*;/i, '句栏播报背景 #146152'],
    [outputCss, /\.SymbolOutput__b2Btn--show/, /background:\s*#edf4fb\s*;/i, '给TA看背景 #edf4fb'],
    [outputCss, /\.SymbolOutput__b2Btn--show/, /color:\s*#12497a\s*;/i, '给TA看字色 #12497a'],
    [panelCss, /\.CommunicationSupportPanel__matchButton--inline/, /background-color:\s*#0f4c81\b/i, '出图主按钮 #0f4c81']
  ];

  for (const [css, selector, pattern, label] of checks) {
    const block = extractCssBlock(css, selector);
    assert(
      block && pattern.test(block),
      '红线⑥失败：d765e3e2 锁定色值漂移 -> ' + label
    );
  }
  return '⑥ d765e3e2 顶栏/求助/出图/播报色值锁定';
}

function checkEmergencyNineGridAndPinnedFilter(root = defaultRoot) {
  const emergencyJs = readUtf8(root, 'src/common/communicationSupport/emergencyCommunication.js');
  const dialogJs = readUtf8(
    root,
    'src/components/Board/CommunicationSupport/EmergencyCommunicationDialog.component.js'
  );

  const fixedBlockMatch =
    /FIXED_EMERGENCY_COMMUNICATION_PHRASES\s*=\s*Object\.freeze\(\[([\s\S]*?)\]\);/.exec(
      emergencyJs
    );
  assert(fixedBlockMatch, '红线⑦失败：未找到 FIXED_EMERGENCY_COMMUNICATION_PHRASES');
  const fixedIds = [...fixedBlockMatch[1].matchAll(/\bid:\s*['"]([^'"]+)['"]/g)].map(m => m[1]);
  assert.equal(
    fixedIds.length,
    8,
    '红线⑦失败：紧急求助固定格必须为 8 项（加第 9 格自定义共 9 格），实得 ' + fixedIds.length
  );
  assert.deepEqual(
    fixedIds,
    ['breath', 'help', 'pain', 'doctor', 'stop', 'callFamily', 'uncomfortable', 'scared'],
    '红线⑦失败：紧急求助固定 8 格清单不符'
  );
  for (const forbidden of ['water', 'toilet', 'quiet']) {
    assert(!fixedIds.includes(forbidden), '红线⑦失败：紧急求助禁含 ' + forbidden);
  }
  assert.match(
    emergencyJs,
    /EMERGENCY_CUSTOM_SLOT_ID\s*=\s*['"]custom['"]/,
    '红线⑦失败：紧急求助缺少第 9 格 custom 槽位'
  );
  assert.match(
    dialogJs,
    /phrases\.filter\(\s*phrase\s*=>\s*phrase\.id\s*!==\s*selected\?\.id\s*\)/,
    '红线⑦失败：EmergencyCommunicationDialog 网格必须过滤已置顶选中项'
  );
  return '⑦ 紧急求助严格 9 格且网格过滤置顶项';
}

function collectImageStrings(node, acc = []) {
  if (!node) return acc;
  if (typeof node === 'string') {
    if (RETIRED_BLACKLIST_PATTERN.test(node)) acc.push(node);
    return acc;
  }
  if (Array.isArray(node)) {
    for (const item of node) collectImageStrings(item, acc);
    return acc;
  }
  if (typeof node === 'object') {
    for (const value of Object.values(node)) collectImageStrings(value, acc);
  }
  return acc;
}

function checkRetiredPictogramBlacklist(root = defaultRoot) {
  const templateFiles = [
    'src/api/boards.json',
    'src/api/corePicSeePal.json',
    'src/common/communicationSupport/emergencyPictograms.json',
    'src/common/communicationSupport/patientSemanticPictures.json'
  ];
  const hits = [];
  for (const relPath of templateFiles) {
    const parsed = JSON.parse(readUtf8(root, relPath));
    for (const match of collectImageStrings(parsed)) {
      hits.push(relPath + ':' + match);
    }
  }
  const supplementalRaw = readUtf8(
    root,
    'src/common/communicationSupport/supplementalImageBindings.cjs'
  );
  if (RETIRED_BLACKLIST_PATTERN.test(supplementalRaw)) {
    hits.push('src/common/communicationSupport/supplementalImageBindings.cjs:39610.png');
  }
  assert.deepEqual(
    hits,
    [],
    '红线⑧失败：淘汰黑名单图（39610.png）在模板中命中：' + hits.join(', ')
  );

  // Verify v19 migration leaves zero 39610.png hits when upgrading legacy stock boards.
  const boardsJson = JSON.parse(readUtf8(root, 'src/api/boards.json'));
  const coreJson = JSON.parse(readUtf8(root, 'src/api/corePicSeePal.json'));
  const defaults = [...boardsJson.advanced, ...coreJson];
  const legacyBoards = defaultsBeforeGalleryV19(defaults);
  assert(
    collectImageStrings(legacyBoards).length >= 2,
    '红线⑧失败：v19 回退夹具未生成旧版 39610.png 样本'
  );
  const migrated = migrateDefaultGalleryV19(
    { _persist: { version: 18 }, board: { boards: legacyBoards, syncMeta: {} } },
    defaults
  );
  const migratedHits = collectImageStrings(migrated.board.boards);
  assert.deepEqual(
    migratedHits,
    [],
    '红线⑧失败：v19 迁移结果中仍残留淘汰图 39610.png：' + migratedHits.join(', ')
  );
  return '⑧ 淘汰黑名单图（39610.png）在模板与 v19 迁移结果中 0 命中';
}

function checkUiRegressionGate(root = defaultRoot) {
  const details = [
    checkBoardMenuDrawer(root),
    checkSymbolOutputMoreSheet(root),
    checkNoDefaultPersistentBoardTour(root),
    checkTileFolderBorder(root),
    checkStartupLoadingWordlessSvgAndAnimation(root),
    checkD765PaletteLock(root),
    checkEmergencyNineGridAndPinnedFilter(root),
    checkRetiredPictogramBlacklist(root)
  ];
  return '8/8 永久红线通过（' + details.map(item => item.slice(0, 1)).join('') + '）';
}

if (require.main === module) {
  try {
    console.log('[ui-regression-gate] PASS ' + checkUiRegressionGate());
  } catch (error) {
    console.error('[ui-regression-gate] FAIL ' + error.message);
    process.exitCode = 1;
  }
}

module.exports = {
  RETIRED_BLACKLIST_PATTERN,
  checkBoardMenuDrawer,
  checkSymbolOutputMoreSheet,
  checkNoDefaultPersistentBoardTour,
  checkTileFolderBorder,
  checkStartupLoadingWordlessSvgAndAnimation,
  checkD765PaletteLock,
  checkEmergencyNineGridAndPinnedFilter,
  checkRetiredPictogramBlacklist,
  checkUiRegressionGate
};
