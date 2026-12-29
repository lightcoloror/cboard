'use strict';

const assert = require('node:assert/strict');
const { createHash, randomBytes } = require('node:crypto');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { parseArgs } = require('node:util');
const { readIcon, withOfflinePage } = require('./check-symbol-transparency.cjs');
const { buildProfiles } = require('./symbol-profiles.cjs');

const root = path.join(__dirname, '..');
const guide = 'src/components/Board/BoardTour/';
const base = 'dadcff7e6722f68537c784c7189b231b77a5dad1';
const sha = data => createHash('sha256').update(data).digest('hex');
const layout = { columns: 3, rows: 8, margin: 24, gap: 20, half: 252, height: 288, tile: 222 };

// Lettering is baked into two audited PNGs. These source-pixel polygons are
// only for the anonymous view; keep the actual source hash and audit trail.
const masks = {
  'public/symbols/arasaac/picinterpreter-care/27363.png': [
    [[108, 31], [191, 31], [191, 51], [108, 51]],
    [[132, 50], [174, 50], [174, 68], [132, 68]]
  ],
  'public/symbols/arasaac/toShout.png': [
    [[361, 187], [471, 132], [494, 182], [380, 235]]
  ]
};

function readPairs(audit, profiles) {
  assert.ok(audit.includes(base), 'Wrong audit revision');
  const pairs = [];
  function asset(file, kind) {
    assert.ok(!file.includes('..') && /^(?:public\/symbols\/|src\/components\/Board\/BoardTour\/illustrations\/)[\w,./-]+\.(?:svg|png)$/.test(file));
    const bytes = fs.readFileSync(path.join(root, file));
    const original = execFileSync('git', ['show', base + ':' + file], { cwd: root, maxBuffer: 2 ** 22 });
    const canonical = buf => file.endsWith('.svg') ? buf.toString('utf8').replace(/\r\n/g, '\n') : buf;
    assert.deepEqual(canonical(bytes), canonical(original), file + ' differs from the audited revision');
    const record = profiles.get(file)?.senses[0];
    if (kind === 'original') {
      assert.match(file, /^public\/symbols\/(mulberry|arasaac)\//);
      assert.equal(record?.source.provider, file.split('/')[2]);
    }
    const { url, svg } = readIcon({ file: path.join(root, file) });
    return {
      kind, path: file, sha256: sha(bytes), gitSha256: sha(original), source: record?.source || { provider: 'BoardTour' },
      url, svg, textMasks: masks[file] || []
    };
  }
  for (const [i, line] of audit.split(/\r?\n/).entries()) {
    if (!line.includes('| A |')) continue;
    const [, use, , alternative] = line.split(String.fromCharCode(96));
    const sample = use.startsWith(guide + 'BoardTour.js#sample');
    const current = sample ? guide + 'illustrations/want.svg' : use;
    const target = sample ? '我要喝水' : current.startsWith(guide)
      ? current.endsWith('/want.svg') ? '要' : '不要'
      : profiles.get(current)?.senses[0].labels.zh;
    assert.ok(target, 'Missing intended use: ' + use);
    pairs.push({
      auditLine: i + 1, use, target, note: line.split('|')[3].trim(),
      current: asset(current, 'current'), original: asset(alternative, 'original')
    });
  }
  assert.equal(pairs.length, 24);
  assert.equal(new Set(pairs.map(x => x.use)).size, 24);
  return pairs;
}

function randomize(pairs, seed) {
  // Balance the sides and keep repeated assets apart, independently of the
  // input sequence. The seed belongs in the answer key, never in the sheet.
  const ranked = salt => pairs.map(pair => ({ pair, key: sha(seed + ':' + salt + ':' + pair.use) }))
    .sort((a, b) => a.key.localeCompare(b.key)).map(x => x.pair);
  const currentOnLeft = new Set(ranked('side').slice(0, pairs.length / 2));
  for (let trial = 0; trial < 1000; trial++) {
    const order = ranked('order' + trial);
    const nearbyRepeat = order.some((pair, i) => order.slice(Math.max(0, i - 6), i).some(other =>
      pair.current.sha256 === other.current.sha256 || pair.original.sha256 === other.original.sha256));
    if (nearbyRepeat) continue;
    return order.map(({ current, original, ...info }, i) => ({
      row: Math.floor(i / layout.columns) + 1, column: i % layout.columns + 1, ...info,
      left: currentOnLeft.has(order[i]) ? current : original,
      right: currentOnLeft.has(order[i]) ? original : current
    }));
  }
  throw new Error('Could not separate repeated candidates');
}

async function draw({ cards, layout: l }) {
  const canvas = document.createElement('canvas');
  const width = 2 * l.half;
  canvas.width = 2 * l.margin + l.columns * width + (l.columns - 1) * l.gap;
  canvas.height = 2 * l.margin + l.rows * l.height + (l.rows - 1) * l.gap;
  const ctx = canvas.getContext('2d', { alpha: false, willReadFrequently: true });
  ctx.fillStyle = '#e1e8ed';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  const rendered = [];
  for (const [i, card] of cards.entries()) {
    const x = l.margin + (i % l.columns) * (width + l.gap);
    const y = l.margin + Math.floor(i / l.columns) * (l.height + l.gap);
    ctx.beginPath();
    ctx.roundRect(x, y, width, l.height, 18);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.strokeStyle = '#bac8d1';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = '#dce4eb';
    ctx.fillRect(x + l.half - 1, y + 20, 2, l.height - 40);
    for (const [j, icon] of card.entries()) {
      let url = icon.url, hiddenText = 0;
      if (icon.svg) {
        const doc = new DOMParser().parseFromString(icon.svg, 'image/svg+xml');
        if (doc.querySelector('parsererror')) throw new Error('Malformed source SVG');
        for (const node of Array.from(doc.getElementsByTagNameNS('*', 'text'))) {
          node.remove();
          hiddenText++;
        }
        if (hiddenText) url = 'data:image/svg+xml;charset=utf-8,' +
          encodeURIComponent(new XMLSerializer().serializeToString(doc.documentElement));
      }
      const img = new Image();
      img.src = url;
      await img.decode();
      const size = l.tile, scale = size / Math.max(img.naturalWidth, img.naturalHeight);
      const w = img.naturalWidth * scale, h = img.naturalHeight * scale;
      const cx = x + (j + 0.5) * l.half, top = y + 12;
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      let source = img;
      if (icon.textMasks.length) {
        source = document.createElement('canvas');
        source.width = img.naturalWidth;
        source.height = img.naturalHeight;
        const mask = source.getContext('2d');
        mask.drawImage(img, 0, 0);
        mask.fillStyle = '#fff';
        for (const polygon of icon.textMasks) {
          mask.beginPath();
          for (const [px, py] of polygon) mask.lineTo(px, py);
          mask.closePath();
          mask.fill();
          hiddenText++;
        }
      }
      ctx.drawImage(source, cx - w / 2, top + (size - h) / 2, w, h);
      const rect = { x: cx - size / 2, y: top, width: size, height: size };
      const data = ctx.getImageData(rect.x, rect.y, size, size).data;
      let visible = 0;
      for (let k = 0; k < data.length; k += 4) if (Math.min(data[k], data[k + 1], data[k + 2]) < 210) visible++;
      if (visible < 100) throw new Error('Blank or missing candidate ' + i);
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = '#657786';
      ctx.beginPath();
      ctx.roundRect(cx - 12, y + l.height - 39, 24, 24, 5);
      ctx.stroke();
      rendered.push({ rect, hiddenText, visible });
    }
  }
  return { png: canvas.toDataURL('image/png').split(',')[1], rendered, width: canvas.width, height: canvas.height };
}

function inspectPng(bytes) {
  assert.equal(bytes.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
  const chunks = [];
  let offset = 8;
  while (offset < bytes.length) {
    const type = bytes.toString('ascii', offset + 4, offset + 8);
    assert.ok(!['tEXt', 'iTXt', 'zTXt'].includes(type), 'PNG carries a text block');
    chunks.push(type);
    offset += bytes.readUInt32BE(offset) + 12;
  }
  assert.equal(offset, bytes.length);
  assert.equal(chunks[0], 'IHDR');
  assert.equal(chunks.at(-1), 'IEND');
  return [...new Set(chunks)];
}

async function main() {
  const { values: { audit, out, seed = randomBytes(16).toString('hex') } } = parseArgs({
    options: { audit: { type: 'string' }, out: { type: 'string' }, seed: { type: 'string' } }
  });
  assert.ok(audit && out, 'Pass --audit <wave-27A.md> --out <directory> [--seed <hex>]');
  assert.match(seed, /^[a-f0-9]{32}$/);
  const source = fs.readFileSync(audit);
  const profiles = new Map(buildProfiles().assets.map(asset => ['public' + asset.image, asset]));
  const pairs = randomize(readPairs(source.toString('utf8'), profiles), seed);
  const cards = pairs.map(pair => [pair.left, pair.right].map(({ url, svg, textMasks }) => ({ url, svg, textMasks })));
  const { png, rendered, width, height } = await withOfflinePage(page => page.evaluate(draw, { cards, layout }));
  const bytes = Buffer.from(png, 'base64');
  const chunks = inspectPng(bytes);
  for (const [i, side] of pairs.flatMap(pair => [pair.left, pair.right]).entries()) {
    delete side.url;
    delete side.svg;
    Object.assign(side, rendered[i]);
  }
  const sheet = { width, height, chunks, textChunks: 0, sha256: sha(bytes) };
  const manifest = {
    schema: 'aac-blind-pairs-v1', base, auditSha256: sha(source), seed, layout, sheet,
    instructions: '仅给参与者看 PNG。按行从左到右，先分别记首猜，再口述或演示目标，勾左、右、两边或都不勾（都不像）。按同一行列回查。识别险情或反读时暂停采用。',
    status: 'unscored',
    cautions: [
      '装满需要看见满的结果。fill-up.svg 有 16/19 的历史模型首义证据，不能预定替换。',
      '32085 只作对照。家庭医生、请叫医生含义不同，保留原始图中的标志供识别风险，未经准入。',
      '11595 也可能表示别碰。广义拒绝、拒绝喝水和停止须分别记录。',
      'want.svg 在引导样例和单独意愿卡上承担不同任务。'
    ],
    rendering: '原文件不变。渲染时隐藏 SVG 文字节点及两张 PNG 的内嵌字母。保留手势、原图符号和问号。原库候选只供比较，未批准采用。',
    pairs
  };
  fs.mkdirSync(out, { recursive: true });
  const targets = ['ab-24-blind-sheet.png', 'ab-24-manifest.json'].map(name => path.join(out, name));
  assert.ok(!targets.some(file => fs.existsSync(file)), 'Use a new output location to preserve an existing trial');
  fs.writeFileSync(targets[0], bytes, { flag: 'wx' });
  fs.writeFileSync(targets[1], JSON.stringify(manifest, null, 2) + '\n', { flag: 'wx' });
  console.log(JSON.stringify({ sheet, pairs: pairs.length, sides: rendered.length,
    hiddenText: rendered.reduce((n, item) => n + item.hiddenText, 0) }));
}

if (require.main === module) main().catch(error => { console.error(error); process.exitCode = 1; });
module.exports = { readPairs, randomize, inspectPng };
