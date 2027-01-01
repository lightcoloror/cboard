'use strict';

const { createHash } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const allowlist = require('./visual-inline-svg-allowlist.json');

const root = path.resolve(__dirname, '..');
const imageName = /\.(?:svgz?|png|jpe?g|webp|gif|avif|ico|bmp)$/i;
const portable = file => file.split(path.sep).join('/');
const isFile = file => fs.statSync(file, { throwIfNoEntry: false })?.isFile();
const sourceFile = /\.(?:[cm]?[jt]sx?|json|snap|html?|css|scss|vue|svelte)$/i;

function inlineSvg(source) {
  // Include JSX, raw HTML, and SVG markup in JS strings/templates.
  const closing = /<\/svg\s*>/gi;
  const matches = [...source.matchAll(/<svg(?=[\s/>])/gi)];
  return matches.map((match, index) => {
    const limit = matches[index + 1]?.index ?? source.length;
    const candidate = source.slice(match.index, limit);
    const openingEnd = candidate.indexOf('>');
    closing.lastIndex = Math.max(0, openingEnd);
    const end = closing.exec(candidate);
    const markup = openingEnd < 0 ? candidate : candidate.slice(0,
      candidate[openingEnd - 1] === '/' ? openingEnd + 1 : end ? closing.lastIndex : candidate.length);
    return {
      line: source.slice(0, match.index).split('\n').length,
      hash: createHash('sha256').update(markup.replace(/\r\n/g, '\n')).digest('hex')
    };
  });
}

function scanVisualInventory(project, allowed = allowlist) {
  const errors = [];
  const counts = { '板面与词库': 0, '语义图卡': 0, '急救与打印': 0, '匹配与迁移': 0, '图板管理': 0, '导览、设置与护照': 0 };
  const references = new Set();
  function verify(file, value, local) {
    const target = path.resolve(project, local);
    const key = file + '\0' + value;
    if (references.has(key)) return;
    references.add(key);
    const category = /emergency|\/Export\//i.test(file) ? '急救与打印' :
      /\/Communicator\/|boards\.json|corePicSeePal\.json/i.test(file) && /caption/.test(value) ? '图板管理' :
      /\/BoardTour\/|\/Settings\/|passport/i.test(file) ? '导览、设置与护照' :
      /semanticpictograms|PatientVisualIcon/i.test(file) ? '语义图卡' :
      /\/communicationSupport\//i.test(file) ? '匹配与迁移' : '板面与词库';
    counts[category]++;
    const rel = path.relative(project, target);
    if (!rel || rel.startsWith('..' + path.sep) || path.isAbsolute(rel) || !isFile(target)) {
      errors.push(file + ' 缺少本地视觉资源 ' + value);
    }
  }

  for (const directory of ['src', 'public']) {
    if (!fs.existsSync(path.join(project, directory))) continue;
    for (const entry of fs.readdirSync(path.join(project, directory), { recursive: true, withFileTypes: true })) {
      if (!entry.isFile() || !sourceFile.test(entry.name)) continue;
      const absolute = path.join(entry.parentPath, entry.name);
      const file = portable(path.relative(project, absolute));
      if (directory === 'public' && !/\.html?$/i.test(entry.name)) continue;
      const source = fs.readFileSync(absolute, 'utf8');
      const budget = [...(allowed[file]?.hashes || [])];
      for (const { line, hash } of inlineSvg(source)) {
        const index = budget.indexOf(hash);
        if (index === -1) errors.push(file + ':' + line + ' 未登记的内联 <svg>');
        else budget.splice(index, 1);
      }
      if (budget.length) errors.push(file + ' 有过期的内联 SVG 白名单项');

      // Production literals include board captions, tile images, match/migration catalogues,
      // emergency and passport manifests, and relative imports of onboarding illustrations.
      if (/(?:^|\/)__[^/]*test[^/]*__\/|\.(?:test|spec)\.|\.snap$/i.test(file)) continue;
      const literals = /(["'\x60])((?:\/(?:symbols|images|action-motion)\/|\.{1,2}\/)[^"' \x60\r\n<>]+)\1/g;
      for (const match of source.matchAll(literals)) {
        const value = match[2];
        if (!imageName.test(value) || value.includes('${')) continue;
        const caption = /["']caption["']\s*:\s*$/.test(source.slice(Math.max(0, match.index - 32), match.index));
        const local = value.startsWith('/') ? 'public' + value :
          value.startsWith('./images/') && !isFile(path.resolve(project, path.dirname(file), value)) ? 'public/' + value.slice(2) :
          path.join(path.dirname(file), value);
        verify(file, caption ? 'caption ' + value : value, local);
      }
    }
  }
  for (const file of Object.keys(allowed)) {
    if (!isFile(path.join(project, file))) errors.push(file + ' 有过期的内联 SVG 白名单项');
  }
  return { errors, counts, references: references.size };
}

function checkVisualInventory(project = root) {
  const { errors, counts, references } = scanVisualInventory(project);
  if (errors.length) throw new Error(errors.join('\n'));
  return references + ' 个本地引用，' + Object.entries(counts).map(([kind, count]) => kind + ' ' + count).join('、');
}

if (require.main === module) {
  try {
    console.log('[visual-inventory] ' + checkVisualInventory());
  } catch (error) {
    console.error('[visual-inventory] ' + error.message);
    process.exitCode = 1;
  }
}

module.exports = { inlineSvg, scanVisualInventory, checkVisualInventory };
