'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const defaultRoot = path.resolve(__dirname, '..');
const defaultManifestPath = path.join(__dirname, 'cboard-base-capabilities.json');

const ALLOWED_STATUSES = new Set(['required_reachable', 'intentionally_excluded']);
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function stripBlockComments(text) {
  return text.replace(/\/\*[\s\S]*?\*\//g, '');
}

function readUtf8(root, relPath) {
  const abs = path.join(root, relPath);
  assert(fs.existsSync(abs), `文件缺失：${relPath}`);
  return fs.readFileSync(abs, 'utf8');
}

function extractBraceBlock(source, anchorPattern, flags = '') {
  const re = new RegExp(anchorPattern, flags);
  const match = re.exec(source);
  if (!match) return null;
  const openBraceIndex = source.indexOf('{', match.index + match[0].length - 1);
  if (openBraceIndex < 0) return null;
  let depth = 0;
  let inSingle = false;
  let inDouble = false;
  let inTemplate = false;
  let escaped = false;
  for (let i = openBraceIndex; i < source.length; i += 1) {
    const ch = source[i];
    if (escaped) {
      escaped = false;
      continue;
    }
    if (ch === '\\' && (inSingle || inDouble || inTemplate)) {
      escaped = true;
      continue;
    }
    if (!inDouble && !inTemplate && ch === "'") {
      inSingle = !inSingle;
      continue;
    }
    if (!inSingle && !inTemplate && ch === '"') {
      inDouble = !inDouble;
      continue;
    }
    if (!inSingle && !inDouble && ch === '`') {
      inTemplate = !inTemplate;
      continue;
    }
    if (inSingle || inDouble || inTemplate) continue;
    if (ch === '{') depth += 1;
    else if (ch === '}') {
      depth -= 1;
      if (depth === 0) {
        return source.slice(openBraceIndex, i + 1);
      }
    }
  }
  return null;
}

function findCssRulesForExactSelector(cssText, targetSelector) {
  const cleaned = stripBlockComments(cssText);
  const blocks = [];
  let cursor = 0;
  while (cursor < cleaned.length) {
    const braceStart = cleaned.indexOf('{', cursor);
    if (braceStart < 0) break;
    const header = cleaned.slice(cursor, braceStart).trim();
    if (header.startsWith('@media') || header.startsWith('@supports')) {
      // Descend into @media / @supports body rather than skipping nested rules.
      cursor = braceStart + 1;
      continue;
    }
    let depth = 1;
    let i = braceStart + 1;
    while (i < cleaned.length && depth > 0) {
      if (cleaned[i] === '{') depth += 1;
      else if (cleaned[i] === '}') depth -= 1;
      i += 1;
    }
    const body = cleaned.slice(braceStart + 1, i - 1);
    const selectors = header
      .replace(/^\}+/, '')
      .split(',')
      .map(s => s.trim())
      .filter(Boolean);
    if (selectors.includes(targetSelector)) {
      blocks.push({ header, body });
    }
    cursor = i;
  }
  return blocks;
}

function checkBoardNoNarrowMaxWidth(root) {
  const css = readUtf8(root, 'src/components/Board/Board.css');
  const boardRules = findCssRulesForExactSelector(css, '.Board');
  assert(boardRules.length > 0, 'Board.css 未找到 .Board 根容器规则');
  const hasFullWidth = boardRules.some(rule => /\bwidth\s*:\s*100%\s*;/i.test(rule.body));
  assert(hasFullWidth, 'Board.css 的 .Board 规则缺少 width: 100%');
  for (const rule of boardRules) {
    assert.doesNotMatch(
      rule.body,
      /\bmax-width\s*:/i,
      `Board.css 的 .Board 规则禁止设置 max-width 宽屏窄条限宽（命中：${rule.body.trim().slice(0, 120)}）`
    );
  }
  assert.match(
    css,
    /\.Board__phrasesScroll\s*>\s*\*\s*\{[^}]*max-width:\s*1280px\s*;/,
    'Board.css 缺少 .Board__phrasesScroll > * 的 1280px 阅读宽度约束'
  );
  assert.match(
    css,
    /\.Board__receiveStickyHead\s*\{[^}]*max-width:\s*1280px\s*;/,
    'Board.css 缺少 .Board__receiveStickyHead 的 1280px 宽度约束'
  );
}

function checkGridAspectRatioGuard(root) {
  const src = readUtf8(root, 'src/components/Grid/Grid.container.js');
  assert.match(
    src,
    /tileWidth\s*\/\s*1\.4/,
    'Grid.container.js 缺少最小行高宽高比护栏（tileWidth / 1.4）'
  );
  assert.match(
    src,
    /tileWidth\s*\/\s*0\.78/,
    'Grid.container.js 缺少最大行高宽高比护栏（tileWidth / 0.78）'
  );

  const getBpBlock = extractBraceBlock(
    src,
    'getBreakpointFromWidth\\s*\\(\\s*breakpoints\\s*,\\s*width\\s*\\)\\s*\\{'
  );
  const calcRowBlock = extractBraceBlock(src, 'calcRowHeight\\s*\\(\\s*\\)\\s*\\{');
  assert(getBpBlock && calcRowBlock, 'Grid.container.js 无法解析 getBreakpointFromWidth 或 calcRowHeight');

  const GridProbe = new vm.Script(
    `(function() {
      function Probe(props) { this.props = props; }
      Probe.prototype.getBreakpointFromWidth = function(breakpoints, width) ${getBpBlock};
      Probe.prototype.calcRowHeight = function() ${calcRowBlock};
      return Probe;
    })()`
  ).runInThisContext();

  const breakpoints = { lg: 1200, md: 996, sm: 768, xs: 567, xxs: 0 };
  const cols = { lg: 6, md: 6, sm: 5, xs: 4, xxs: 3 };
  const rows = { lg: 3, md: 3, sm: 3, xs: 3, xxs: 3 };
  const gap = 10;

  const viewports = [
    { label: '1920x520 ultra-wide', width: 1920, height: 520 },
    { label: '1280x800 desktop', width: 1280, height: 800 },
    { label: '1024x768 tablet', width: 1024, height: 768 },
    { label: '390x844 mobile-portrait', width: 390, height: 844 }
  ];

  for (const vp of viewports) {
    const probe = new GridProbe({
      breakpoints,
      cols,
      rows,
      gap,
      size: { width: vp.width, height: vp.height }
    });
    const bp = probe.getBreakpointFromWidth(breakpoints, vp.width);
    const colCount = cols[bp];
    const tileWidth = (vp.width - gap * (colCount + 1)) / colCount;
    const rowHeight = probe.calcRowHeight();
    const ratio = tileWidth / rowHeight;
    assert(
      Number.isFinite(rowHeight) && rowHeight >= 80 && ratio >= 0.74 && ratio <= 1.46,
      `Grid.container 宽高比护栏实测失效（${vp.label}：tileWidth=${tileWidth.toFixed(1)}, rowHeight=${rowHeight}, ratio=${ratio.toFixed(2)}）`
    );
  }
}

function checkPremiumFeaturePassthroughBehavior(root) {
  const src = readUtf8(root, 'src/components/PremiumFeature/PremiumFeature.js');
  const fnBlock = extractBraceBlock(
    src,
    'export\\s+function\\s+PremiumFeature\\s*\\([\\s\\S]*?\\)\\s*\\{'
  );
  assert(fnBlock, 'PremiumFeature.js 未找到导出函数 PremiumFeature');
  const earlyReturnIdx = fnBlock.indexOf('!legacyServicesEnabled');
  const capturedIdx = fnBlock.indexOf('onClickCapture');
  assert(
    earlyReturnIdx > 0 && (capturedIdx < 0 || earlyReturnIdx < capturedIdx),
    'PremiumFeature 必须在 onClickCapture 拦截前执行 !legacyServicesEnabled 直通放行'
  );
}

function checkSettingsNoActiveAdSense(root) {
  const src = readUtf8(root, 'src/components/Settings/Settings.component.js');
  const activeCode = stripBlockComments(src);
  assert.doesNotMatch(
    activeCode,
    /<this\.AddSense\b/,
    'Settings.component.js 渲染路径出现了未注释的 <this.AddSense />'
  );
}

const RUNTIME_CHECKS = {
  board_no_narrow_max_width: checkBoardNoNarrowMaxWidth,
  grid_aspect_ratio_guard: checkGridAspectRatioGuard,
  premium_feature_passthrough_behavior: checkPremiumFeaturePassthroughBehavior,
  settings_no_active_adsense: checkSettingsNoActiveAdSense
};

function loadManifest(manifestPath = defaultManifestPath) {
  assert(fs.existsSync(manifestPath), `基座能力白名单缺失：${manifestPath}`);
  return JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
}

function validateManifestSchema(manifest) {
  assert(manifest && typeof manifest === 'object', '白名单配置必须为 JSON 对象');
  assert(Array.isArray(manifest.capabilities) && manifest.capabilities.length > 0,
    '白名单 capabilities 不能为空');
  assert(Array.isArray(manifest.expectedAuditRefs) && manifest.expectedAuditRefs.length >= 33,
    'expectedAuditRefs 必须覆盖全量 32 项审计条目 + 多比例排版条目');

  const seenIds = new Set();
  const seenAuditRefs = new Set();
  let requiredCount = 0;
  let excludedCount = 0;

  for (const cap of manifest.capabilities) {
    assert(cap && typeof cap === 'object', '能力项必须为对象');
    assert(typeof cap.id === 'string' && cap.id.trim().length > 0, '能力项缺少有效 id');
    assert(!seenIds.has(cap.id), `重复的能力 id：${cap.id}`);
    seenIds.add(cap.id);

    assert(typeof cap.auditRef === 'string' && cap.auditRef.trim().length > 0,
      `能力 ${cap.id} 缺少 auditRef`);
    assert(!seenAuditRefs.has(cap.auditRef), `重复的 auditRef：${cap.auditRef}`);
    seenAuditRefs.add(cap.auditRef);

    assert(typeof cap.name === 'string' && cap.name.trim().length > 0,
      `能力 ${cap.id} 缺少 name`);
    assert(ALLOWED_STATUSES.has(cap.status),
      `能力 ${cap.id} 的 status 非法：${cap.status}（仅允许 required_reachable / intentionally_excluded）`);

    assert(Array.isArray(cap.files) && cap.files.length > 0,
      `能力 ${cap.id} 必须登记关联 files`);
    assert(Array.isArray(cap.assertions) && cap.assertions.length > 0,
      `能力 ${cap.id} 必须包含至少 1 条机械校验 assertions`);

    if (cap.status === 'required_reachable') {
      requiredCount += 1;
      assert(Array.isArray(cap.entryPoints) && cap.entryPoints.length > 0,
        `必留能力 ${cap.id} 必须登记非空 entryPoints`);
      if (cap.decision_date !== undefined) {
        assert(
          typeof cap.decision_date === 'string' && ISO_DATE_RE.test(cap.decision_date),
          `必留能力 ${cap.id} 若登记 decision_date 必须为 YYYY-MM-DD 格式`
        );
      }
    } else {
      excludedCount += 1;
      assert(
        typeof cap.decision_reason === 'string' && cap.decision_reason.trim().length >= 10,
        `明确取舍能力 ${cap.id} 必须写明不少于 10 字的 decision_reason`
      );
      assert(
        typeof cap.decision_date === 'string' && ISO_DATE_RE.test(cap.decision_date),
        `明确取舍能力 ${cap.id} 必须写明 YYYY-MM-DD 格式的 decision_date`
      );
    }
  }

  // Enforce zero-omission coverage of all 32 audit items + e3ab39f2 layout.
  const missingRefs = manifest.expectedAuditRefs.filter(ref => !seenAuditRefs.has(ref));
  assert.deepEqual(
    missingRefs,
    [],
    `白名单存在遗漏的基座能力审计条目（零静默删减违规）：${missingRefs.join(', ')}`
  );

  for (let i = 1; i <= 14; i += 1) {
    const ref = `tier1-${String(i).padStart(2, '0')}`;
    assert(seenAuditRefs.has(ref), `缺少第 1 档审计条目 ${ref}`);
  }
  for (let i = 1; i <= 10; i += 1) {
    const ref = `tier2-${String(i).padStart(2, '0')}`;
    assert(seenAuditRefs.has(ref), `缺少第 2 档审计条目 ${ref}`);
  }
  for (let i = 1; i <= 8; i += 1) {
    const ref = `tier3-${String(i).padStart(2, '0')}`;
    assert(seenAuditRefs.has(ref), `缺少第 3 档审计条目 ${ref}`);
  }
  assert(seenAuditRefs.has('layout-e3ab39f2'), '缺少多比例全幅自适应排版条目 layout-e3ab39f2');

  return { total: manifest.capabilities.length, requiredCount, excludedCount };
}

function runAssertion(root, cap, rule) {
  const prefix = `[${cap.auditRef}:${cap.id}]`;
  if (rule.type === 'file_exists') {
    assert(
      fs.existsSync(path.join(root, rule.file)),
      `${prefix} ${rule.message || '必需文件缺失：' + rule.file}`
    );
    return;
  }
  if (rule.type === 'match') {
    const content = readUtf8(root, rule.file);
    const re = new RegExp(rule.pattern, rule.flags || '');
    assert.match(content, re, `${prefix} ${rule.message}`);
    return;
  }
  if (rule.type === 'not_match') {
    const content = readUtf8(root, rule.file);
    const re = new RegExp(rule.pattern, rule.flags || '');
    assert.doesNotMatch(content, re, `${prefix} ${rule.message}`);
    return;
  }
  if (rule.type === 'fn_body_not_match') {
    const content = readUtf8(root, rule.file);
    const body = extractBraceBlock(content, rule.functionAnchor, rule.anchorFlags || '');
    assert(body, `${prefix} 无法定位函数体：${rule.functionAnchor}（${rule.file}）`);
    const re = new RegExp(rule.pattern, rule.flags || '');
    assert.doesNotMatch(body, re, `${prefix} ${rule.message}`);
    return;
  }
  if (rule.type === 'runtime_check') {
    const checker = RUNTIME_CHECKS[rule.name];
    assert(typeof checker === 'function', `${prefix} 未知的 runtime_check：${rule.name}`);
    try {
      checker(root);
    } catch (error) {
      throw new Error(`${prefix} ${error.message}`);
    }
    return;
  }
  throw new Error(`${prefix} 不支持的 assertion 类型：${rule.type}`);
}

function checkCboardParityGate(root = defaultRoot, options = {}) {
  const manifestPath = options.manifestPath || path.join(root, 'scripts/cboard-base-capabilities.json');
  const manifest = options.manifest || loadManifest(manifestPath);
  const counts = validateManifestSchema(manifest);

  const failures = [];
  let assertionCount = 0;

  for (const cap of manifest.capabilities) {
    if (cap.status === 'required_reachable') {
      for (const relFile of cap.files) {
        if (!fs.existsSync(path.join(root, relFile))) {
          failures.push(`[${cap.auditRef}:${cap.id}] 必留能力文件缺失：${relFile}`);
        }
      }
    }
    for (const rule of cap.assertions) {
      assertionCount += 1;
      try {
        runAssertion(root, cap, rule);
      } catch (error) {
        failures.push(error.message);
      }
    }
  }

  assert.equal(
    failures.length,
    0,
    `Cboard 基座能力白名单与取舍门禁失败（${failures.length} 项）：\n- ${failures.join('\n- ')}`
  );

  return (
    `全量 ${counts.total} 项登记（必留可达 ${counts.requiredCount} 项 + 明确取舍 ${counts.excludedCount} 项），` +
    `${assertionCount} 条机械校验全部通过，零遗漏零回流`
  );
}

async function verifyCboardParityGate(root = defaultRoot) {
  const summary = checkCboardParityGate(root);
  const hardening = await require('./parity-hardening-rules.cjs').requireHardening(root, 'parity');
  return summary + ' · ' + hardening;
}

if (require.main === module) {
  verifyCboardParityGate().then(summary => {
    console.log('[parity-gate] PASS ' + summary);
  }).catch(error => {
    console.error('[parity-gate] FAIL ' + error.message);
    process.exitCode = 1;
  });
}

module.exports = {
  verifyCboardParityGate,
  checkCboardParityGate,
  validateManifestSchema,
  loadManifest,
  findCssRulesForExactSelector,
  extractBraceBlock
};
