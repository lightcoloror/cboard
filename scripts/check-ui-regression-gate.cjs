'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { spawnSync } = require('node:child_process');
const {
  defaultsBeforeGalleryV19,
  migrateDefaultGalleryV19
} = require('../src/common/communicationSupport/defaultGalleryV19.cjs');

const defaultRoot = path.resolve(__dirname, '..');
const RETIRED_BLACKLIST_PATTERN = /(?:^|\/)39610\.png(?:[?#]|$)/i;

let cachedBabelTools = null;

function getBabelTools() {
  if (cachedBabelTools) return cachedBabelTools;
  const babel = require(require.resolve('@babel/core', { paths: [defaultRoot] }));
  const transformModules = require.resolve(
    '@babel/plugin-transform-modules-commonjs',
    { paths: [defaultRoot] }
  );
  const transformReact = require.resolve('@babel/plugin-transform-react-jsx', {
    paths: [defaultRoot]
  });
  cachedBabelTools = { babel, transformModules, transformReact };
  return cachedBabelTools;
}

function createWorkspaceLoader(root = defaultRoot) {
  const { babel, transformModules, transformReact } = getBabelTools();
  const cache = new Map();

  function resolveLocalFile(fromDir, spec) {
    const base = path.resolve(fromDir, spec);
    const candidates = [
      base,
      base + '.js',
      base + '.cjs',
      base + '.json',
      path.join(base, 'index.js')
    ];
    for (const candidate of candidates) {
      if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
        return candidate;
      }
    }
    throw new Error(`无法解析本地模块 ${spec}（基目录 ${fromDir}）`);
  }

  function loadAbs(absPath) {
    const normalized = path.resolve(absPath);
    if (cache.has(normalized)) return cache.get(normalized).exports;
    if (normalized.endsWith('.json')) {
      const mod = { exports: JSON.parse(fs.readFileSync(normalized, 'utf8')) };
      cache.set(normalized, mod);
      return mod.exports;
    }
    const raw = fs.readFileSync(normalized, 'utf8');
    const mod = { exports: {} };
    cache.set(normalized, mod);
    const code = normalized.endsWith('.cjs')
      ? raw
      : babel.transformSync(raw, {
          filename: normalized,
          babelrc: false,
          configFile: false,
          plugins: [transformModules, transformReact]
        }).code;
    const dir = path.dirname(normalized);
    const localRequire = spec => {
      if (spec.startsWith('.')) {
        return loadAbs(resolveLocalFile(dir, spec));
      }
      const resolved = require.resolve(spec, {
        paths: [root, defaultRoot, dir]
      });
      return require(resolved);
    };
    const wrapper = new vm.Script(
      `(function(exports, require, module, __filename, __dirname){\n${code}\n})`,
      { filename: normalized }
    ).runInThisContext();
    wrapper(mod.exports, localRequire, mod, normalized, dir);
    return mod.exports;
  }

  return relPath => loadAbs(path.join(root, relPath));
}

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
    2,
    '红线①失败：BoardMenuDrawer 必须仅含「更多设置(/settings)」与「高级设置(/settings/advanced)」两个收起入口（实得 ' +
      settingsLinks.length +
      ' 个）'
  );
  assert.match(
    js,
    /to=["']\/settings["'][\s\S]{0,160}data-testid=["']drawer-more-settings-link["']/,
    '红线①失败：BoardMenuDrawer 缺少「更多设置」入口锚点'
  );
  assert.match(
    js,
    /to=["']\/settings\/advanced["'][\s\S]{0,160}data-testid=["']drawer-advanced-settings-link["']/,
    '红线①失败：BoardMenuDrawer 缺少「高级设置」入口锚点'
  );
  assert.doesNotMatch(
    js,
    /ExpressImeDrawer__settingsGroup|嵌套设置|二级设置菜单/,
    '红线①失败：BoardMenuDrawer 禁含嵌套设置子菜单'
  );
  assert.doesNotMatch(
    js,
    /drawer-print-board-btn|drawer-manage-boards-btn|drawer-scanner-entry|ExpressImeGalleryPicker/,
    '红线①失败：BoardMenuDrawer 精简抽屉禁止堆砌打印/图板集/扫描等低频项'
  );
  const paperBlock = extractCssBlock(css, /\.ExpressImeDrawerPaper/);
  assert(
    paperBlock && /background:\s*transparent\s*!important/i.test(paperBlock),
    '红线①失败：Board.css .ExpressImeDrawerPaper 必须透明以露出右侧图板'
  );
  assert(
    /width:\s*min\(\s*3[456]\dpx\s*,\s*80vw\s*\)/i.test(paperBlock),
    '红线①失败：Board.css .ExpressImeDrawerPaper 宽度必须约束在 340–360px / <=80vw'
  );
  const backdropBlock = extractCssBlock(css, /\.ExpressImeDrawerBackdrop/);
  assert(
    backdropBlock && /background:\s*rgba\(\s*15\s*,\s*23\s*,\s*42\s*,\s*0\.2[0-5]\s*\)/i.test(backdropBlock),
    '红线①失败：Board.css .ExpressImeDrawerBackdrop 必须为轻半透明遮罩（绝不黑屏）'
  );
  return '① BoardMenuDrawer 轻遮罩侧边抽屉 + 精简三块结构（无黑底旧 Navbar/嵌套/低频堆砌）';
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
  const boardCss = readUtf8(root, 'src/components/Board/Board.css');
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
    /\.Tile--folder\s+\.TileShape--folder::before\s*\{[^}]*border-top-left-radius:\s*0\s*;/,
    '红线④失败：Tile.css .Tile--folder 主卡片缺少 border-top-left-radius: 0（左上角会与耳标产生缺口）'
  );
  assert.doesNotMatch(
    boardCss,
    /\.Board--simpleBar\s+(?:\.Tile--folder\s+)?\.TileShape(?:--folder)?::before\s*\{/,
    '红线④失败：简化栏须沿用原卡片与文件夹外形'
  );
  assert.match(css, /:hover\s*\{[^}]*--folder-border-width:\s*3px;/);
  assert.match(css, /:hover\s+\.TileShape:not\(\.TileShape--folder\)::before\s*\{[^}]*border-width:\s*3px;/);
  assert.match(css, /:hover\s+\.TileShape--folder::after\s*\{[^}]*border-color:\s*var\(--tile-feedback, #101c2d\)/);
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
  return '④ Tile.css 文件夹边框连续（含 .Tile--folder border-top-left-radius: 0）且无硬编码黄顶条';
}

function checkStartupLoadingWordlessSvgAndAnimation(root = defaultRoot) {
  const html = readUtf8(root, 'public/index.html');
  const React = require('react');
  const { renderToStaticMarkup } = require('react-dom/server');
  const StartupLoading = createWorkspaceLoader(root)('src/StartupLoading.js').default;
  const shell = /<section\b[^>]*\bid="startup"[^>]*>[\s\S]*?<\/section>/i.exec(html);
  assert(shell, '红线⑤失败：public/index.html 缺少启动骨架屏');

  for (const [file, markup] of [
    ['public/index.html', shell[0]],
    ['src/StartupLoading.js', renderToStaticMarkup(React.createElement(StartupLoading))]
  ]) {
    const gate = '红线⑤失败：' + file;
    assert.match(markup, /<svg\b[^>]*\bstartup-loader__emblem\b/, gate + ' 缺少启动加载 SVG');
    assert.match(markup, /class="startup-loader__topbar"/, gate + ' 缺少顶栏占位');
    assert.equal([...markup.matchAll(/class="startup-loader__tile"/g)].length, 9, gate + ' 必须有九张骨架卡');
    assert.doesNotMatch(markup, /<(?:text|tspan|strong|p|small|script)\b/i, gate + ' 禁止纯文字等待卡');
    assert.equal(markup.replace(/<[^>]+>/g, '').trim(), '', gate + ' 禁止可见等待文字');
  }
  assert.doesNotMatch(html, /\b(?:startup-default|startup-simple|data-simple-start)\b/, '红线⑤失败：遗留纯文字等待卡');
  assert.match(html, /\.startup-loader__grid\s*\{[^}]*grid-template-columns:\s*repeat\(3,/,
    '红线⑤失败：启动骨架必须为三列');
  assert.match(html, /\.startup-loader__ring\s*\{[^}]*animation:\s*tyjStartupSpin\b/,
    '红线⑤失败：启动加载圆环缺少旋转');
  assert.match(html, /\.startup-loader__tile\s*\{[^}]*animation:\s*tyjStartupTile\b/,
    '红线⑤失败：启动骨架缺少脉冲');
  assert.match(html,
    /@media\s*\(prefers-reduced-motion:\s*reduce\)\s*\{\s*\.startup-loader__ring\s*,\s*\.startup-loader__board\s*,\s*\.startup-loader__tile\s*\{\s*animation:\s*none\s*\}/,
    '红线⑤失败：启动加载缺少减弱动效');
  return '⑤ 冷启与恢复阶段无字九宫格、加载徽标及减弱动效';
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
  assert.match(dialogJs, /phrases\.map\(phrase =>/, '红线⑦失败：紧急求助必须按原顺序展示全部九格');
  assert.doesNotMatch(dialogJs, /phrases\.filter\(/, '红线⑦失败：紧急求助网格不能移除选中格');
  assert.match(dialogJs, /aria-pressed=\{selected\?\.id === phrase\.id\}/);
  assert.match(
    dialogJs,
    /data-selected=\{Boolean\(selected\)\}\s*>\s*<span>\{selected\?\.text\}<\/span>/
  );
  const css = readUtf8(root, 'src/components/Board/CommunicationSupport/CommunicationSupportPanel.css');
  assert.match(css, /__emergencyGrid\s*\{[^}]*grid-template-columns:\s*repeat\(3,/);
  return '⑦ 紧急求助九格固定且选中原地高亮';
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

function checkRuntimePastelColorAndV21Migration(root = defaultRoot) {
  const runtimeWriteTargets = [
    'src/components/Board/Board.reducer.js',
    'src/components/Board/Board.container.js',
    'src/components/Board/TileEditor/TileEditor.component.js',
    'src/components/Board/BoardTour/photoCard.js',
    'src/components/Board/CommunicationSupport/CommunicationSupportPanel.component.js',
    'src/components/Board/CommunicationSupport/MissingTokenQueue.component.js',
    'src/common/communicationSupport/receiverPipeline.js',
    'src/common/communicationSupport/careSync.js'
  ];
  for (const relPath of runtimeWriteTargets) {
    const src = readUtf8(root, relPath);
    assert.match(
      src,
      /\bensureTilePastelBackgroundColor\s*\(/,
      `红线⑨失败：运行时入板路径 ${relPath} 未调用 ensureTilePastelBackgroundColor`
    );
  }

  const load = createWorkspaceLoader(root);
  const { ensureTilePastelBackgroundColor } = load(
    'src/common/communicationSupport/pastelColorGate.js'
  );
  const { migrateDefaultGalleryV21 } = load(
    'src/common/communicationSupport/defaultGalleryV21.js'
  );

  const washMissing = ensureTilePastelBackgroundColor({
    id: 'gate-wash-missing',
    label: '洗脸'
  });
  assert.equal(
    washMissing.backgroundColor,
    '#DCF2E1',
    `红线⑨失败：「洗脸」缺色图卡未自动补为动作绿 #DCF2E1（实得 ${washMissing.backgroundColor}）`
  );

  const washWhite = ensureTilePastelBackgroundColor({
    id: 'gate-wash-white',
    label: '洗脸',
    backgroundColor: '#ffffff'
  });
  assert.equal(
    washWhite.backgroundColor,
    '#DCF2E1',
    `红线⑨失败：「洗脸」纯白图卡未自动补为 #DCF2E1（实得 ${washWhite.backgroundColor}）`
  );

  const preservedCustom = ensureTilePastelBackgroundColor({
    id: 'gate-wash-custom',
    label: '洗脸',
    backgroundColor: '#E0F2FE'
  });
  assert.equal(
    preservedCustom.backgroundColor,
    '#E0F2FE',
    '红线⑨失败：非白色自定义背景被意外覆盖'
  );

  const folderColored = ensureTilePastelBackgroundColor({
    id: 'gate-folder',
    label: '日常护理',
    loadBoard: 'sub-daily'
  });
  assert.equal(
    folderColored.backgroundColor,
    '#E3ECE9',
    `红线⑨失败：文件夹图卡未自动补为 #E3ECE9（实得 ${folderColored.backgroundColor}）`
  );

  const legacyState = {
    _persist: { version: 20 },
    board: {
      syncMeta: {},
      boards: [
        {
          id: 'H1iZY6DnvT-',
          tiles: [
            {
              id: 't-wash-1',
              label: '洗脸',
              image: '/symbols/picom/59359.png'
            },
            {
              id: 'device_private_selfie_v21',
              label: '洗脸',
              scope: 'device-private',
              image: 'data:image/png;base64,iVBORw0KGgo=',
              backgroundColor: '#ffffff'
            }
          ]
        }
      ]
    }
  };
  const migrated = migrateDefaultGalleryV21(legacyState);
  const migratedTiles = migrated.board.boards[0].tiles;
  assert.equal(
    migratedTiles[0].backgroundColor,
    '#DCF2E1',
    '红线⑨失败：v21 迁移未将缺色「洗脸」补为 #DCF2E1'
  );
  assert.equal(
    migratedTiles[1].backgroundColor,
    '#DCF2E1',
    '红线⑨失败：v21 迁移未将纯白自拍「洗脸」补为 #DCF2E1'
  );
  assert.equal(
    migratedTiles[1].image,
    'data:image/png;base64,iVBORw0KGgo=',
    '红线⑨失败：v21 迁移破坏了用户自拍图片数据'
  );
  assert.strictEqual(
    migrateDefaultGalleryV21(migrated),
    migrated,
    '红线⑨失败：v21 迁移不满足幂等性'
  );

  const reducersJs = readUtf8(root, 'src/reducers.js');
  assert.match(
    reducersJs,
    /\bmigrateDefaultGalleryV21\b/,
    '红线⑨失败：src/reducers.js 未引入 migrateDefaultGalleryV21'
  );
  assert.match(
    reducersJs,
    /\b21:\s*state\s*=>\s*migrateDefaultGalleryV21\(state\)/,
    '红线⑨失败：src/reducers.js 的 boardMigrations 未挂接 v21 补色迁移'
  );
  const versionMatch = /\bversion:\s*(\d+)\s*,/.exec(reducersJs);
  assert(
    versionMatch && Number(versionMatch[1]) >= 21,
    `红线⑨失败：src/reducers.js 持久化版本号必须 >= 21（实得 ${versionMatch ? versionMatch[1] : '缺失'}）`
  );

  return '⑨ 运行态补色接入 + 洗脸=#DCF2E1 + v21 迁移挂接';
}

function checkBaseNativeIntegrationNoSidecar(root = defaultRoot) {
  // 1. 统一编辑锁单源
  const boardContainerJs = readUtf8(root, 'src/components/Board/Board.container.js');
  assert.match(
    boardContainerJs,
    /\bhandleLockClick\s*=\s*\(\)\s*=>\s*this\.requestLockChange\(false\)/,
    '红线⑩失败：Board.container 缺少统一锁切换入口 requestLockChange'
  );
  assert.match(
    boardContainerJs,
    /\bhandleBoardEdit\s*=\s*\(\)\s*=>\s*\{\s*if\s*\(this\.state\.isLocked\)\s*this\.requestLockChange\(true\);/,
    '红线⑩失败：Board.container 的 handleBoardEdit 未经统一锁单源 requestLockChange(true)'
  );
  assert.match(
    boardContainerJs,
    /\bfinishLockChange\s*=\s*\(isLocked,\s*enterEdit\)\s*=>/,
    '红线⑩失败：Board.container 缺少统一锁提交方法 finishLockChange'
  );
  const lockedGuardedHandlers = [
    'toggleSelectMode',
    'handleEditBoardTitle',
    'handleEditClick',
    'handleBoardTypeChange',
    'saveNativeChange',
    'handleAddClick',
    'handleAddRemoveRow',
    'handleAddRemoveColumn',
    'handleTileDrop',
    'handleSelectClick',
    'handleSelectAllToggle'
  ];
  for (const handlerName of lockedGuardedHandlers) {
    const methodRe = new RegExp(
      `\\b${handlerName}\\b[\\s\\S]{0,220}if\\s*\\(this\\.state\\.isLocked\\b`
    );
    assert.match(
      boardContainerJs,
      methodRe,
      `红线⑩失败：Board.container.${handlerName} 缺少 this.state.isLocked 统一编辑锁守卫`
    );
  }
  const settingsJs = readUtf8(root, 'src/components/Settings/Settings.component.js');
  assert.match(
    settingsJs,
    /testId:\s*['"]settings-board-edit-btn['"][\s\S]{0,160}navigateWithBoardAction\(\s*['"]edit['"]\s*\)/,
    '红线⑩失败：Settings 图板编辑入口未通过 boardAction(edit) 复用统一锁单源'
  );
  assert.match(
    settingsJs,
    /testId:\s*['"]settings-board-lock-btn['"][\s\S]{0,160}navigateWithBoardAction\(\s*['"]toggleLock['"]\s*\)/,
    '红线⑩失败：Settings 锁定入口未通过 boardAction(toggleLock) 复用统一锁单源'
  );
  assert.match(
    boardContainerJs,
    /if\s*\(\s*action\s*===\s*['"]edit['"]\s*\)\s*\{\s*this\.handleBoardEdit\(\);/,
    '红线⑩失败：Board.container 未将 settings edit 意图路由至统一 handleBoardEdit'
  );
  assert.match(
    boardContainerJs,
    /if\s*\(\s*action\s*===\s*['"]toggleLock['"]\s*\)\s*\{\s*this\.handleLockClick\(\);/,
    '红线⑩失败：Board.container 未将 settings toggleLock 意图路由至统一 handleLockClick'
  );

  // 2. 演示模式偏好隔离
  const load = createWorkspaceLoader(root);
  const demoMode = load('src/demoMode.js');
  const demoKey = '__ui_regression_gate_demo_probe__';
  try {
    demoMode.setDemoModeOverride(true);
    const prefStore = demoMode.boardPreferenceStorage();
    const sessStore = demoMode.boardSessionStorage();
    assert(
      prefStore && typeof prefStore.setItem === 'function' && prefStore === sessStore,
      '红线⑩失败：演示模式下 boardPreferenceStorage/boardSessionStorage 未返回隔离内存存储'
    );
    prefStore.setItem(demoKey, 'isolated-ok');
    assert.equal(
      prefStore.getItem(demoKey),
      'isolated-ok',
      '红线⑩失败：演示模式内存存储读写异常'
    );
    prefStore.removeItem(demoKey);
  } finally {
    demoMode.setDemoModeOverride(null);
  }

  const demoStorageUsers = [
    'src/components/Board/boardAccessibility.js',
    'src/components/Board/Board.component.js',
    'src/common/communicationSupport/communicationMethodPreferences.js',
    'src/common/communicationSupport/emergencyCommunication.js',
    'src/common/communicationSupport/receiverPreferences.js'
  ];
  for (const relPath of demoStorageUsers) {
    assert.match(
      readUtf8(root, relPath),
      /\bboardPreferenceStorage\s*\(/,
      `红线⑩失败：${relPath} 未使用 boardPreferenceStorage() 做演示模式偏好隔离`
    );
  }
  const nativePrefsJs = readUtf8(
    root,
    'src/components/Board/CommunicationSupport/nativePreferences.js'
  );
  assert.match(
    nativePrefsJs,
    /if\s*\(\s*isLogged\s*&&\s*!careMode\s*&&\s*!demoMode\b[\s\S]{0,120}API\.updateSettings/,
    '红线⑩失败：nativePreferences.commitPreferences 未在演示/照护模式下阻断云端偏好覆盖'
  );

  // 3. 协作模式图板深链不回首板
  const appJs = readUtf8(root, 'src/components/App/App.component.js');
  assert.match(
    appJs,
    /path=\{\s*\[\s*['"]\/['"]\s*,\s*['"]\/board\/:id['"]\s*\]\s*\}[\s\S]{0,420}<CareHome\s+\{\.\.\.routeProps\}\s*\/>/,
    '红线⑩失败：App.component 未将 /board/:id 深链透传给 CareHome'
  );
  const careHomeJs = readUtf8(root, 'src/components/Care/CareHome.js');
  assert.match(
    careHomeJs,
    /const\s+\{\s*activeBoardId,\s*missing\s*\}\s*=\s*resolveCareBoard\(\s*boards,\s*match\?\.params\?\.id\s*\)/,
    '红线⑩失败：CareHome 未使用 match?.params?.id 解析协作模式图板深链'
  );
  assert.match(
    careHomeJs,
    /history\?\.push\(\s*['"]\/board\/['"]\s*\+\s*encodeURIComponent\(id\)\s*\)/,
    '红线⑩失败：CareHome 图板跳转未同步写入 /board/:id 深链'
  );
  const resolveMatch =
    /export\s+function\s+resolveCareBoard\s*\(([^)]*)\)\s*\{([\s\S]*?)\r?\n\}/.exec(
      careHomeJs
    );
  assert(resolveMatch, '红线⑩失败：CareHome 缺少导出函数 resolveCareBoard');
  const resolveCareBoard = new vm.Script(
    `(function(${resolveMatch[1]}) {${resolveMatch[2]}\n})`
  ).runInThisContext();
  assert.deepEqual(
    resolveCareBoard([{ id: 'root' }, { id: 'sub-med' }], 'sub-med'),
    { activeBoardId: 'sub-med', missing: false },
    '红线⑩失败：resolveCareBoard 实测深链 sub-med 被错误回退首板'
  );
  assert.deepEqual(
    resolveCareBoard([{ id: 'root' }, { id: 'sub-med' }], 'non-existent'),
    { activeBoardId: 'root', missing: true },
    '红线⑩失败：resolveCareBoard 缺失图板时未正确回退首板并标注 missing'
  );

  // 4. Care 已选条复用原生 Output
  const outputContainerJs = readUtf8(root, 'src/components/Board/Output/Output.container.js');
  assert.match(
    outputContainerJs,
    /if\s*\(\s*this\.props\.selectionOnly\s*\)\s*return\s+this\.renderSelection\(\);/,
    '红线⑩失败：OutputContainer 缺少 selectionOnly 复用分支'
  );
  assert.match(
    outputContainerJs,
    /renderSelection\(\)\s*\{[\s\S]{0,900}<Symbol\b[\s\S]{0,600}handleBackspaceClick[\s\S]{0,300}handleClearClick[\s\S]{0,300}handleUndoDelete/,
    '红线⑩失败：OutputContainer.renderSelection 未复用原生 Symbol 及撤回/清空/撤销逻辑'
  );
  const careExprBoardJs = readUtf8(root, 'src/components/Care/CareExpressionBoard.js');
  assert.match(
    careExprBoardJs,
    /import\s*\{\s*OutputContainer\s+as\s+Output\s*\}\s*from\s*['"]\.\.\/Board\/Output\/Output\.container['"]/,
    '红线⑩失败：CareExpressionBoard 未导入原生 OutputContainer'
  );
  assert.match(
    careExprBoardJs,
    /<Output\s+selectionOnly\b/,
    '红线⑩失败：CareExpressionBoard 已选条未以 <Output selectionOnly /> 复用原生 Output'
  );

  return '⑩ 统一编辑锁单源 + 演示偏好隔离 + Care 深链 + 原生 Output 复用';
}

function checkNavigationEmptyStateFullscreenAndMotion(root = defaultRoot) {
  // 1. 输出栏 0 卡空态常驻与按钮占位
  const symbolOutputJs = readUtf8(
    root,
    'src/components/Board/Output/SymbolOutput/SymbolOutput.js'
  );
  const symbolOutputCss = readUtf8(
    root,
    'src/components/Board/Output/SymbolOutput/SymbolOutput.css'
  );
  assert.match(
    symbolOutputJs,
    /isEmpty\s*&&\s*symbols\.length\s*===\s*0\s*\?\s*\(\s*<div\s+className=["']SymbolOutput__b1Empty["']/,
    '红线⑪失败：SymbolOutput 缺少 0 卡空态常驻容器 SymbolOutput__b1Empty'
  );
  assert.match(
    symbolOutputJs,
    /<ActionScene\s+kind=["']express["']/,
    '红线⑪失败：SymbolOutput 空态提示缺少表达引导图示 ActionScene'
  );
  assert.match(
    symbolOutputJs,
    /SymbolOutput__b2Actions[\s\S]{0,220}actionOrder\.map\(action\s*=>\s*actions\[action\]\)/,
    '红线⑪失败：SymbolOutput 操作栏未保持固定顺序常驻占位'
  );
  assert.match(
    symbolOutputJs,
    /SymbolOutput__b2Btn--show[\s\S]{0,160}disabled=\{isEmpty\}/,
    '红线⑪失败：SymbolOutput 空态按钮未通过 disabled={isEmpty} 保持占位'
  );
  assert.match(
    symbolOutputCss,
    /\.SymbolOutput__b1Empty\s*\{/,
    '红线⑪失败：SymbolOutput.css 缺少 .SymbolOutput__b1Empty 占位样式'
  );

  // 2. 子板一键回首页（rootBoard）+ 父板原图卡面包屑
  const boardJs = readUtf8(root, 'src/components/Board/Board.component.js');
  assert.match(
    boardJs,
    /const\s+rootId\s*=\s*this\.props\.communicator\?\.rootBoard\s*\|\|\s*['"]root['"]/,
    '红线⑪失败：Board.component 未按 communicator?.rootBoard 解析首页 rootId'
  );
  assert.match(
    boardJs,
    /onClick=\{\(\)\s*=>\s*onRequestToRootBoard\(rootId\)\}[\s\S]{0,140}<span>回首页<\/span>/,
    '红线⑪失败：Board.component 子板导航缺少一键回首页（onRequestToRootBoard(rootId)）'
  );
  assert.match(
    boardJs,
    /const\s+folderTile\s*=\s*parentBoard\?\.tiles\?\.find\(tile\s*=>\s*tile\?\.loadBoard\s*===\s*board\.id\)/,
    '红线⑪失败：Board.component 子板面包屑未从 parentBoard 查找父板原图卡'
  );
  assert.match(
    boardJs,
    /<span\s+className=["']Board__subboardTitle["']>\s*\{folderImage\s*\?\s*\(\s*<img\s+className=["']Board__subboardImage["']\s+src=\{folderImage\}/,
    '红线⑪失败：Board.component 子板标题面包屑未展示父板原图卡缩略图'
  );

  // 3. 全屏滑切与横竖屏自适应滚动
  const navJs = readUtf8(root, 'src/components/Board/fullscreenPictureNavigation.js');
  assert.match(
    navJs,
    /const\s+SWIPE_MIN_DISTANCE\s*=\s*40\s*;/,
    '红线⑪失败：fullscreenPictureNavigation 缺少滑切阈值 SWIPE_MIN_DISTANCE'
  );
  assert.match(
    navJs,
    /export\s+function\s+usePortraitViewport[\s\S]{0,400}orientationchange/,
    '红线⑪失败：fullscreenPictureNavigation 缺少横竖屏监听 usePortraitViewport'
  );
  assert.match(
    navJs,
    /export\s+function\s+usePictureSwipe[\s\S]{0,1200}onPointerDown[\s\S]{0,600}onTouchStart[\s\S]{0,600}onTouchEnd/,
    '红线⑪失败：fullscreenPictureNavigation 缺少 pointer/touch 滑切处理 usePictureSwipe'
  );

  const fullScreenJs = readUtf8(root, 'src/components/Board/FullScreenSentenceDialog.js');
  assert.match(
    fullScreenJs,
    /usePortraitViewport\([\s\S]{0,80}\)\s*;[\s\S]{0,160}usePictureSwipe\(/,
    '红线⑪失败：FullScreenSentenceDialog 未同时接入横竖屏适配与滑切手势'
  );
  assert.match(
    fullScreenJs,
    /ExpressImeFullscreen__body--\$\{portrait\s*\?\s*['"]portrait['"]\s*:\s*['"]landscape['"]\}/,
    '红线⑪失败：FullScreenSentenceDialog 未按横竖屏切换自适应滚动类名'
  );

  const receiverDisplayJs = readUtf8(
    root,
    'src/components/Board/CommunicationSupport/ReceiverDisplay.component.js'
  );
  assert.match(
    receiverDisplayJs,
    /usePortraitViewport\(open\)[\s\S]{0,220}usePictureSwipe\(/,
    '红线⑪失败：ReceiverDisplay 未同时接入横竖屏适配与滑切手势'
  );
  assert.match(
    receiverDisplayJs,
    /CommunicationSupportPanel__displayOverlay--\$\{portrait\s*\?\s*['"]portrait['"]\s*:\s*['"]landscape['"]\}/,
    '红线⑪失败：ReceiverDisplay 未按横竖屏切换序列容器布局类名'
  );

  const boardCss = readUtf8(root, 'src/components/Board/Board.css');
  const panelCss = readUtf8(
    root,
    'src/components/Board/CommunicationSupport/CommunicationSupportPanel.css'
  );
  assert(
    extractCssBlock(boardCss, /\.ExpressImeFullscreen__body--portrait/) &&
      /\.ExpressImeFullscreen__body--landscape\b/.test(boardCss),
    '红线⑪失败：Board.css 缺少全屏横竖屏自适应滚动样式'
  );
  assert(
    extractCssBlock(panelCss, /\.CommunicationSupportPanel__displayBody--portrait/) &&
      extractCssBlock(panelCss, /\.CommunicationSupportPanel__displayOverlay--portrait/) &&
      extractCssBlock(panelCss, /\.CommunicationSupportPanel__displayOverlay--landscape/),
    '红线⑪失败：CommunicationSupportPanel.css 缺少接收全屏横竖屏自适应滚动样式'
  );

  // 4. 全站浮窗 200ms 平滑收起（BoardMotionDialog）
  const motionJs = readUtf8(root, 'src/components/Board/BoardMotionDialog.js');
  assert.match(
    motionJs,
    /export\s+const\s+BOARD_DIALOG_TRANSITION_MS\s*=\s*200\s*;/,
    '红线⑪失败：BoardMotionDialog 动效时长必须锁定 200ms'
  );
  assert.match(
    motionJs,
    /BoardMotionSurface[\s\S]{0,160}BoardMotionSurface--\$\{state\}/,
    '红线⑪失败：BoardMotionDialog 缺少 BoardMotionSurface 状态类切换'
  );
  assert.match(
    motionJs,
    /prefersReducedMotion\(\)\s*\?\s*0\s*:\s*BOARD_DIALOG_TRANSITION_MS/,
    '红线⑪失败：BoardMotionDialog 缺少 prefers-reduced-motion 0ms 降级'
  );
  assert.match(
    boardCss,
    /\.BoardMotionSurface\s*\{[^}]*200ms[^}]*transform\s+200ms/,
    '红线⑪失败：Board.css 缺少 .BoardMotionSurface 200ms 平滑收起过渡'
  );
  assert.match(
    boardCss,
    /@media\s*\(prefers-reduced-motion:\s*reduce\)[\s\S]{0,200}\.BoardMotionSurface/,
    '红线⑪失败：Board.css 缺少 BoardMotionSurface 减动效降级'
  );

  const motionDialogConsumers = [
    'src/components/Board/BoardMenuDrawer.js',
    'src/components/Board/Output/SymbolOutput/SymbolOutput.js',
    'src/components/Board/CandidateSentencesDialog.js',
    'src/components/Board/FullScreenSentenceDialog.js',
    'src/components/Board/CommunicationSupport/EmergencyCommunicationDialog.component.js',
    'src/components/Board/CommunicationSupport/DualClarificationDialog.component.js',
    'src/components/Board/CommunicationSupport/ReceiverDisplay.component.js',
    'src/components/Board/CommunicationSupport/ReceiverLoopPanel.component.js'
  ];
  for (const relPath of motionDialogConsumers) {
    assert.match(
      readUtf8(root, relPath),
      /\b(?:BoardMotionDialog|instantBoardDialog|smoothBoardDialog|getBoardDialogTransitionDuration)\b/,
      `红线⑪失败：浮窗组件 ${relPath} 未接入 BoardMotionDialog 统一 200ms 平滑动效`
    );
  }

  return '⑪ 空态常驻占位 + rootBoard/原图面包屑 + 全屏滑切横竖屏 + 200ms BoardMotionDialog';
}

function checkRuntimeV20DedupAndAacSourceFilter(root = defaultRoot) {
  const load = createWorkspaceLoader(root);
  const {
    GENERAL_PICTURE_BOARD_ID,
    areTilesDuplicate,
    isUserCustomPhotoTile
  } = load('src/common/communicationSupport/tileDeduplication.cjs');
  const { migrateDefaultGalleryV20 } = load(
    'src/common/communicationSupport/defaultGalleryV20.cjs'
  );
  const {
    getAacSourcePriority,
    isExternalNonAacPhotoCandidate,
    isStandardAacLibraryCandidate,
    isUserPrivatePhotoCandidate
  } = load('src/common/communicationSupport/aacSourcePolicy.js');

  const boardsJson = JSON.parse(readUtf8(root, 'src/api/boards.json'));
  const coreJson = JSON.parse(readUtf8(root, 'src/api/corePicSeePal.json'));
  const defaults = [...boardsJson.advanced, ...coreJson];

  const wantA = {
    id: 'pi-home-want',
    label: '要',
    image: '/symbols/tuyujia/want.svg'
  };
  const wantB = {
    id: 'pi-core-want',
    label: '要',
    image: '/symbols/tuyujia/want.svg'
  };
  const repeat1 = {
    id: 'pi-home-repeat',
    label: '再说一次',
    image: '/symbols/tuyujia/say-it-again.svg'
  };
  const repeat2 = {
    id: 'pi-quick-repeat',
    label: '再说一次',
    image: '/symbols/tuyujia/say-it-again.svg'
  };
  const repeat3 = {
    id: 'pi-repair-repeat',
    label: '再说一次',
    image: '/symbols/tuyujia/say-it-again.svg'
  };
  const washSys1 = {
    id: 'tuyujia-builtin-wash-face',
    label: '洗脸',
    image: '/symbols/picom/59359.png'
  };
  const washSysDup = {
    id: 'wash-face-dup-clone',
    label: '洗脸',
    image: '/symbols/picom/59359.png'
  };
  const userSelfie = {
    id: 'device_private_selfie_wash',
    label: '洗脸',
    scope: 'device-private',
    image: 'data:image/png;base64,iVBORw0KGgo='
  };

  assert.equal(
    areTilesDuplicate(wantA, wantB),
    true,
    '红线⑫失败：tileDeduplication.areTilesDuplicate 未识别同图同义「要」重复'
  );
  assert.equal(
    areTilesDuplicate(washSys1, userSelfie),
    false,
    '红线⑫失败：tileDeduplication 误将用户自拍与系统卡判为重复'
  );
  assert.equal(
    isUserCustomPhotoTile(userSelfie),
    true,
    '红线⑫失败：tileDeduplication 未将自拍识别为用户私照'
  );

  // 实测场景 1：通用补图含 要×2 + 再说一次×3 + 洗脸 + 自拍，且主/语义板已含规范 要/再说一次
  const stateWithDuplicates = {
    _persist: { version: 19 },
    board: {
      syncMeta: {},
      boards: [
        { id: 'pi-core-words-v1', tiles: [{ ...wantB }] },
        { id: 'pi-repair-v1', tiles: [{ ...repeat3 }] },
        {
          id: GENERAL_PICTURE_BOARD_ID,
          tiles: [
            { ...wantA },
            { ...wantB },
            { ...repeat1 },
            { ...repeat2 },
            { ...repeat3 },
            { ...washSys1 },
            { ...washSysDup },
            { ...userSelfie }
          ]
        }
      ]
    }
  };
  const migratedV20 = migrateDefaultGalleryV20(stateWithDuplicates, defaults);
  const galleryBoard = migratedV20.board.boards.find(
    b => b.id === GENERAL_PICTURE_BOARD_ID
  );
  assert(galleryBoard, '红线⑫失败：v20 迁移后通用补图丢失');
  const galleryWants = galleryBoard.tiles.filter(t => t.label === '要');
  const galleryRepeats = galleryBoard.tiles.filter(t => t.label === '再说一次');
  const galleryWashSys = galleryBoard.tiles.filter(
    t => t.label === '洗脸' && !isUserCustomPhotoTile(t)
  );
  const gallerySelfies = galleryBoard.tiles.filter(
    t => t.id === userSelfie.id
  );
  assert.equal(
    galleryWants.length,
    0,
    `红线⑫失败：v20 未归零通用补图中「要×2」重复残留（剩 ${galleryWants.length} 张）`
  );
  assert.equal(
    galleryRepeats.length,
    0,
    `红线⑫失败：v20 未归零通用补图中「再说一次×3」重复残留（剩 ${galleryRepeats.length} 张）`
  );
  assert.equal(
    galleryWashSys.length,
    1,
    `红线⑫失败：v20 去重后「洗脸」系统卡应恰好留 1 张（实得 ${galleryWashSys.length} 张）`
  );
  assert.equal(
    gallerySelfies.length,
    1,
    '红线⑫失败：v20 迁移误删了用户自拍照'
  );
  assert.equal(
    gallerySelfies[0].image,
    userSelfie.image,
    '红线⑫失败：v20 迁移修改了用户自拍图源'
  );
  assert.strictEqual(
    migrateDefaultGalleryV20(migratedV20, defaults),
    migratedV20,
    '红线⑫失败：v20 迁移不满足幂等性'
  );

  // 实测场景 2：AAC 图源策略硬过滤 ai-realistic-symbols-a-picom-collection 与外部 JPEG 写实照
  const picomRealistic = {
    provider: 'globalsymbols',
    repoKey: 'ai-realistic-symbols-a-picom-collection',
    image: 'https://cdn.globalsymbols.com/picom/realistic-wash.png'
  };
  const externalJpeg = {
    provider: 'globalsymbols',
    repoKey: 'community-photos',
    image: 'https://cdn.example.com/wash-face.jpg',
    native_format: 'jpg'
  };
  const externalJpegSourceUrl = {
    provider: 'globalsymbols',
    sourceUrl: 'https://cdn.example.com/real-photo.jpeg',
    image: 'https://cdn.example.com/proxy?id=1'
  };
  const standardArasaac = {
    provider: 'arasaac',
    image: '/symbols/arasaac/picinterpreter-care/6632.png'
  };
  const privateJpegPhoto = {
    scope: 'device-private',
    image: 'data:image/jpeg;base64,/9j/4AAQSkZJRg=='
  };

  assert.equal(
    isExternalNonAacPhotoCandidate(picomRealistic),
    true,
    '红线⑫失败：aacSourcePolicy 未过滤 ai-realistic-symbols-a-picom-collection'
  );
  assert.equal(
    isExternalNonAacPhotoCandidate(externalJpeg),
    true,
    '红线⑫失败：aacSourcePolicy 未过滤外部 JPEG 写实照（.jpg/native_format）'
  );
  assert.equal(
    isExternalNonAacPhotoCandidate(externalJpegSourceUrl),
    true,
    '红线⑫失败：aacSourcePolicy 未过滤 sourceUrl 为 .jpeg 的外部写实照'
  );
  assert.equal(
    isExternalNonAacPhotoCandidate(standardArasaac),
    false,
    '红线⑫失败：aacSourcePolicy 误杀标准 ARASAAC 图源'
  );
  assert.equal(
    isStandardAacLibraryCandidate(standardArasaac),
    true,
    '红线⑫失败：aacSourcePolicy 未将 ARASAAC 识别为标准 AAC 图库'
  );
  assert.equal(
    isUserPrivatePhotoCandidate(privateJpegPhoto),
    true,
    '红线⑫失败：aacSourcePolicy 未识别用户私照'
  );
  assert.equal(
    isExternalNonAacPhotoCandidate(privateJpegPhoto),
    false,
    '红线⑫失败：aacSourcePolicy 误杀用户私有 JPEG 自拍照'
  );
  assert(
    getAacSourcePriority(standardArasaac) === 0 &&
      getAacSourcePriority(picomRealistic) === 9 &&
      getAacSourcePriority(externalJpeg) === 9,
    '红线⑫失败：aacSourcePolicy 优先级排序未确保标准 AAC(0) 优于外部写实照(9)'
  );

  // 源码接线核验
  const semanticsJs = readUtf8(root, 'src/common/communicationSupport/pictogramSemantics.js');
  assert.match(
    semanticsJs,
    /if\s*\(\s*!allowExternalPhotos\s*&&\s*isExternalNonAacPhotoCandidate\(pictogram\)\s*\)\s*return\s+reject\(['"]external-non-aac-photo['"]\)/,
    '红线⑫失败：pictogramSemantics 自动补图未硬过滤 external-non-aac-photo'
  );
  assert.match(
    readUtf8(root, 'src/common/communicationSupport/missingTokens.js'),
    /\bgetAacSourcePriority\b/,
    '红线⑫失败：missingTokens 未接入 getAacSourcePriority 排序'
  );
  assert.match(
    readUtf8(root, 'src/components/Board/SymbolSearch/SymbolSearch.component.js'),
    /\bisExternalNonAacPhotoCandidate\b/,
    '红线⑫失败：SymbolSearch 未接入 isExternalNonAacPhotoCandidate 降权外部写实照'
  );
  for (const relPath of [
    'src/components/Board/Board.reducer.js',
    'src/components/Board/Board.container.js',
    'src/components/Board/CommunicationSupport/CommunicationSupportPanel.component.js',
    'src/common/communicationSupport/careSync.js'
  ]) {
    assert.match(
      readUtf8(root, relPath),
      /tileDeduplication\.cjs/,
      `红线⑫失败：运行态入板路径 ${relPath} 未接入 tileDeduplication.cjs 去重`
    );
  }
  assert.match(
    readUtf8(root, 'src/reducers.js'),
    /\b20:\s*state\s*=>\s*migrateDefaultGalleryV20\(state,\s*galleryDefaults\)/,
    '红线⑫失败：src/reducers.js 未挂接 v20 无损去重迁移'
  );

  return '⑫ v20 实测去重保自拍 + AAC 图源硬过滤 picom/JPEG';
}

function checkP0WordlessBlindspotClosure(root = defaultRoot) {
  const load = createWorkspaceLoader(root);

  // 1. 320px 快捷卡防裁切与语义兜底
  const quickTrackJs = readUtf8(
    root,
    'src/components/Board/CommunicationSupport/QuickSuggestionTrack.js'
  );
  assert.match(
    quickTrackJs,
    /<PatientPictogram\s+image=\{item\.image\}\s+label=\{item\.label\}\s+size=\{40\}\s*\/>/,
    '红线⑬失败：QuickSuggestionTrack 缺少 PatientPictogram 语义兜底'
  );
  assert.match(
    quickTrackJs,
    /Board__quickTrack[\s\S]{0,600}Board__quickPager/,
    '红线⑬失败：QuickSuggestionTrack 缺少横向轨道或翻页器'
  );
  assert.match(
    readUtf8(root, 'src/components/Board/Board.component.js'),
    /<QuickSuggestionTrack\b/,
    '红线⑬失败：Board.component 未接入 QuickSuggestionTrack'
  );
  const boardCss = readUtf8(root, 'src/components/Board/Board.css');
  assert.match(
    boardCss,
    /@media\s*\(max-width:\s*480px\)\s*\{[\s\S]{0,400}\.Board__quickTrack\s*\{[^}]*grid-auto-columns:\s*calc\(\(100%\s*-\s*6px\)\s*\/\s*2\);[\s\S]{0,200}\.Board__zoneCItem\s*\{[^}]*min-height:\s*70px;/,
    '红线⑬失败：Board.css 缺少 320px 窄屏快捷卡防裁切布局规则'
  );
  const { patientPictogramFor } = load(
    'src/components/Board/CommunicationSupport/PatientPictogram.js'
  );
  assert.equal(
    patientPictogramFor('我要喝水'),
    'wantWater',
    '红线⑬失败：PatientPictogram 语义兜底未能命中「我要喝水」'
  );
  assert.equal(
    patientPictogramFor('不'),
    'negative',
    '红线⑬失败：PatientPictogram 语义兜底未能命中「不」'
  );

  // 2. Care 档案大人物图
  const carePicJs = readUtf8(root, 'src/components/Care/CareProfilePicture.js');
  assert.match(
    carePicJs,
    /width="76"\s+height="76"/,
    '红线⑬失败：CareProfilePicture 缺少 76×76 大人物图尺寸'
  );
  assert.doesNotMatch(
    carePicJs,
    /<(?:text|tspan)\b/i,
    '红线⑬失败：CareProfilePicture 人物图 SVG 禁含文字节点'
  );
  const { assignCareProfilePictures } = load(
    'src/components/Care/CareProfilePicture.js'
  );
  const assigned = assignCareProfilePictures([
    { id: 'care-p1' },
    { id: 'care-p2' },
    { id: 'care-p3' }
  ]);
  assert.equal(
    new Set(assigned.values()).size,
    3,
    '红线⑬失败：assignCareProfilePictures 未为不同患者档案分配区分人物图'
  );
  assert.match(
    readUtf8(root, 'src/components/Care/CareHome.js'),
    /<CareProfilePicture\s+index=\{profilePictures\.get\(profile\.id\)\}\s*\/>/,
    '红线⑬失败：CareHome 未在档案入口展示 CareProfilePicture 大人物图'
  );

  // 3. 接收全屏缺图兜底
  const receiverDisplayJs = readUtf8(
    root,
    'src/components/Board/CommunicationSupport/ReceiverDisplay.component.js'
  );
  assert.match(
    receiverDisplayJs,
    /function\s+UnresolvedPicture\([\s\S]{0,400}<PatientPictogram\s+label=\{label\}\s+size=\{72\}/,
    '红线⑬失败：ReceiverDisplay 缺少 UnresolvedPicture 缺图语义大图兜底'
  );
  assert.match(
    receiverDisplayJs,
    /<UnresolvedPicture\s+label=\{sourceWord\}\s*\/>/,
    '红线⑬失败：ReceiverDisplay 无图项未使用 UnresolvedPicture 兜底'
  );
  assert.match(
    receiverDisplayJs,
    /fallback=\{<UnresolvedPicture\s+label=\{sourceWord\}\s+unavailable\s*\/>\}/,
    '红线⑬失败：ReceiverDisplay 只读快照失载未使用 UnresolvedPicture 兜底'
  );
  assert.match(
    receiverDisplayJs,
    /localImageFallback=\{<UnresolvedPicture\s+label=\{sourceWord\}\s+unavailable\b/,
    '红线⑬失败：ReceiverDisplay Symbol 失载未使用 UnresolvedPicture 兜底'
  );

  // 4. 候选句差异标识
  const { candidatePicturePreview } = load(
    'src/components/Board/CommunicationSupport/candidatePicturePreview.js'
  );
  const selectedPhone = [
    { id: 't-i', label: '我', image: '/symbols/arasaac/picinterpreter-care/6632.png' },
    { id: 't-phone', label: '手机', image: '/symbols/tuyujia/phone.svg' }
  ];
  const holdPreview = candidatePicturePreview(
    {
      text: '我拿手机。',
      pictureChoice: [
        selectedPhone[0],
        { label: '拿手机', image: '/symbols/tuyujia/hold-phone.svg' }
      ]
    },
    selectedPhone
  );
  const callPreview = candidatePicturePreview(
    {
      text: '我打电话。',
      pictureChoice: [
        selectedPhone[0],
        { label: '打电话', image: '/symbols/tuyujia/call-family.svg' }
      ]
    },
    selectedPhone
  );
  assert.notEqual(
    holdPreview.map(item => item.label).join('|'),
    callPreview.map(item => item.label).join('|'),
    '红线⑬失败：candidatePicturePreview 未保留对立候选句的差异图示'
  );
  const unknownPreview = candidatePicturePreview(
    { text: '请帮我调整呼吸机参数' },
    []
  );
  assert(
    unknownPreview.some(item => item.needsPartner === true),
    '红线⑬失败：candidatePicturePreview 未给未图示词标记 needsPartner'
  );
  const candidateDialogJs = readUtf8(root, 'src/components/Board/CandidateSentencesDialog.js');
  assert(
    /\bcandidatePicturePreview\(item,\s*symbols\)/.test(candidateDialogJs) &&
      /<PatientPictogram\s+image=\{tk\.image\}\s+label=\{tk\.label\}\s+kind=\{tk\.kind\}/.test(
        candidateDialogJs
      ),
    '红线⑬失败：CandidateSentencesDialog 未用 candidatePicturePreview + PatientPictogram 展示候选差异图示'
  );
  const fullScreenDialogJs = readUtf8(root, 'src/components/Board/FullScreenSentenceDialog.js');
  assert(
    /\bcandidatePicturePreview\(currentCandidate,/.test(fullScreenDialogJs) &&
      /renderSequence\(candidatePictures\)/.test(fullScreenDialogJs),
    '红线⑬失败：FullScreenSentenceDialog 候选全屏未接入 candidatePicturePreview'
  );

  // 5. 紧急求助各子项独立失载 SVG
  const emergencyDialogJs = readUtf8(
    root,
    'src/components/Board/CommunicationSupport/EmergencyCommunicationDialog.component.js'
  );
  assert.match(
    emergencyDialogJs,
    /<PatientVisualIcon\s+kind=\{phrase\.id\}\s+size=\{44\}/,
    '红线⑬失败：紧急求助网格项未按 phrase.id 渲染独立失载 SVG'
  );
  const patientScenesJs = readUtf8(
    root,
    'src/components/Board/CommunicationSupport/PatientScenes.js'
  );
  const visualIconsJs = readUtf8(
    root,
    'src/components/Board/CommunicationSupport/PatientVisualIcons.js'
  );
  assert.doesNotMatch(
    patientScenesJs,
    /<(?:text|tspan)\b/i,
    '红线⑬失败：PatientScenes 失载 SVG 禁含文字节点'
  );
  const emergencyIds = [
    'breath',
    'help',
    'pain',
    'doctor',
    'stop',
    'callFamily',
    'uncomfortable',
    'scared',
    'custom'
  ];
  for (const id of emergencyIds) {
    const inScenes = new RegExp(`\\b${id}\\s*:`).test(patientScenesJs);
    const inIcons = new RegExp(`case\\s+['"]${id}['"]\\s*:`).test(visualIconsJs);
    assert(
      inScenes || inIcons,
      `红线⑬失败：紧急求助子项 ${id} 缺少独立失载 SVG 定义`
    );
  }

  // 6. 逐图「不懂」标记常显
  assert.match(
    receiverDisplayJs,
    /CommunicationSupportPanel__markPicture[\s\S]{0,420}<span\s+className=["']CommunicationSupportPanel__markBadge["']>\s*<PatientVisualIcon\s+kind=["']confused["']\s+size=\{32\}\s*\/>\s*<span>不懂<\/span>/,
    '红线⑬失败：ReceiverDisplay 逐图修复模式缺少常显「不懂」图标徽标'
  );
  const panelCss = readUtf8(
    root,
    'src/components/Board/CommunicationSupport/CommunicationSupportPanel.css'
  );
  const markBadgeBlock = extractCssBlock(panelCss, /\.CommunicationSupportPanel__markBadge/);
  assert(
    markBadgeBlock && /display:\s*inline-flex\s*;/.test(markBadgeBlock),
    '红线⑬失败：CommunicationSupportPanel.css 缺少常显 .CommunicationSupportPanel__markBadge 样式'
  );

  // 7. 照护联想看图展开
  const exprLoopJs = readUtf8(
    root,
    'src/components/Board/CommunicationSupport/ExpressionLoopPanel.component.js'
  );
  assert.match(
    exprLoopJs,
    /<PatientVisualIcon\s+kind=\{showPictogramSuggestions\s*\?\s*['"]chevronUp['"]\s*:\s*['"]chevronDown['"]\}\s+size=\{24\}\s*\/>/,
    '红线⑬失败：ExpressionLoopPanel 联想展开/收起按钮缺少方向图标'
  );
  assert.match(
    exprLoopJs,
    /<PatientPictogram\s+key=\{`\$\{tile\.boardId\}:\$\{tile\.id\}`\}\s+image=\{tile\.image\}\s+label=\{tile\.label\}\s+render=\{\(visual,\s*needsPartner\)\s*=>/,
    '红线⑬失败：ExpressionLoopPanel 照护联想项未使用 PatientPictogram 看图渲染及伙伴确认分支'
  );

  return '⑬ 8 项 P0 无字盲区闭环（快捷卡/Care人物/接收兜底/候选差异/急救SVG/不懂常显/照护联想）';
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
    checkRetiredPictogramBlacklist(root),
    checkRuntimePastelColorAndV21Migration(root),
    checkBaseNativeIntegrationNoSidecar(root),
    checkNavigationEmptyStateFullscreenAndMotion(root),
    checkRuntimeV20DedupAndAacSourceFilter(root),
    checkP0WordlessBlindspotClosure(root)
  ];
  return (
    '13/13 永久红线通过（' +
    details.map(item => item.slice(0, 1)).join('') +
    '）'
  );
}

function checkInteractionBehavior(root) {
  const pkg = require.resolve('@craco/craco/package.json', { paths: [root] });
  const craco = path.resolve(path.dirname(pkg), require(pkg).bin.craco);
  const result = spawnSync(process.execPath, [craco, 'test', '--watchAll=false', '--runInBand',
    '--silent', '--runTestsByPath',
    'src/components/Board/__tests__/Board.imeExpressLayout.test.js',
    'src/components/Board/__tests__/BoardMotionDialog.test.js',
    'src/components/Board/CommunicationSupport/ReceiverLoopPanel.component.test.js',
    'src/components/Board/__tests__/BoardMenuDrawer.cues.test.js',
    'src/components/Board/Output/SymbolOutput/SymbolOutput.test.js',
    'src/components/Board/CommunicationSupport/nativePreferences.test.js',
    'src/common/communicationSupport/expressionDraft.test.js'
  ], { cwd: root, encoding: 'utf8', timeout: 120000, env: { ...process.env, CI: 'true' } });
  if (result.error) throw result.error;
  assert.equal(result.status, 0, 'AAC 交互回归失败\n' + result.stdout + result.stderr);
  return '草稿清空和恢复、暂存隔离、持久化反馈、移词释放、即时入场、减弱动效和焦点归还';
}

async function verifyUiRegressionGate(root = defaultRoot) {
  const summary = checkUiRegressionGate(root) + ' ' + require('./batch11-rules.cjs').assertBatch11(root);
  const hardening = await require('./parity-hardening-rules.cjs').requireHardening(root, 'ui');
  return summary + ' · ' + hardening + ' · ' + checkInteractionBehavior(root);
}

if (require.main === module) {
  verifyUiRegressionGate().then(summary => {
    console.log('[ui-gate] PASS ' + summary);
  }).catch(error => {
    console.error('[ui-gate] FAIL ' + error.message);
    process.exitCode = 1;
  });
}

module.exports = {
  verifyUiRegressionGate,
  RETIRED_BLACKLIST_PATTERN,
  createWorkspaceLoader,
  checkBoardMenuDrawer,
  checkSymbolOutputMoreSheet,
  checkNoDefaultPersistentBoardTour,
  checkTileFolderBorder,
  checkStartupLoadingWordlessSvgAndAnimation,
  checkD765PaletteLock,
  checkEmergencyNineGridAndPinnedFilter,
  checkRetiredPictogramBlacklist,
  checkRuntimePastelColorAndV21Migration,
  checkBaseNativeIntegrationNoSidecar,
  checkNavigationEmptyStateFullscreenAndMotion,
  checkRuntimeV20DedupAndAacSourceFilter,
  checkP0WordlessBlindspotClosure,
  checkUiRegressionGate
};
