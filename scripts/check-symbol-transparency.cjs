const fs = require('node:fs');
const path = require('node:path');
const { hasRedCrossOnLightGround } = require('./red-cross-on-light-ground.cjs');
const { parseArgs } = require('node:util');
const { findTransparencyIssue } = require('../src/common/symbolTransparency.js');

const projectRoot = path.resolve(__dirname, '..');
const imageExtension = /\.(svg|png|webp|jpe?g|gif|avif|bmp|ico)$/i;
function collectAssets(root, { boardFiles }) {
  const publicDir = path.join(root, 'public');
  const symbolsDir = path.join(publicDir, 'symbols');
  const assets = new Map();

  function addLocal(image) {
    const file = path.resolve(publicDir, '.' + image);
    if (!file.startsWith(publicDir + path.sep)) throw new Error('图标路径超出 public：' + image);
    assets.set(image, { file });
  }

  for (const entry of fs.readdirSync(symbolsDir, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile() || !imageExtension.test(entry.name)) continue;
    const image = '/' + path.relative(publicDir, path.join(entry.parentPath, entry.name))
      .split(path.sep).join('/');
    addLocal(image);
  }

  for (const boardFile of boardFiles) {
    const board = JSON.parse(fs.readFileSync(path.join(root, boardFile), 'utf8'));
    function visit(node, location) {
      if (!node || typeof node !== 'object') return;
      if (typeof node.image === 'string') {
        const source = node.image;
        if (/^data:image\//i.test(source)) {
          assets.set(boardFile + '#' + location, { source });
        } else if (/^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(source)) {
          assets.set(boardFile + '#' + location, { external: true });
        } else if (source) {
          const image = '/' + decodeURIComponent(source.split(/[?#]/, 1)[0]).replace(/^(?:\.\/|\/)/, '');
          addLocal(image);
        }
      }
      for (const [key, value] of Object.entries(node)) visit(value, location + '/' + key);
    }
    visit(board, '');
  }
  return assets;
}

function readIcon({ file, source, external }) {
  if (external) throw new Error('图卡须使用可离线检查的本地或内嵌图片');
  let mime;
  let bytes;
  if (source) {
    const match = /^data:(image\/[\w.+-]+)(;base64)?,(.*)$/is.exec(source);
    if (!match) throw new Error('无效的内嵌图片');
    mime = match[1].toLowerCase();
    bytes = Buffer.from(decodeURIComponent(match[3]), match[2] ? 'base64' : 'utf8');
  } else {
    mime = {
      '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp'
    }[path.extname(file).toLowerCase()];
    if (!mime) throw new Error('仅支持透明 SVG、PNG 或 WEBP');
    bytes = fs.readFileSync(file);
  }

  const png = mime === 'image/png' && bytes.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'));
  const webp = mime === 'image/webp' && bytes.toString('ascii', 0, 4) === 'RIFF' &&
    bytes.toString('ascii', 8, 12) === 'WEBP';
  const svg = mime === 'image/svg+xml';
  if (!png && !webp && !svg) {
    throw new Error('仅支持透明 SVG、PNG 或 WEBP，且文件内容必须与格式匹配');
  }
  return {
    url: 'data:' + mime + ';base64,' + bytes.toString('base64'),
    ...(svg && { svg: bytes.toString('utf8') })
  };
}

async function withOfflinePage(callback) {
  const { chromium } = require('@playwright/test');
  const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH;
  const options = executablePath ? { executablePath } :
    fs.existsSync(chromium.executablePath()) ? { channel: 'chromium' } :
      process.platform === 'win32' ? { channel: 'msedge' } : {};
  const browser = await chromium.launch(options);
  try {
    const page = await browser.newPage({ offline: true, serviceWorkers: 'block' });
    return await callback(page);
  } finally {
    await browser.close();
  }
}

async function inspectIcons(icons, { strictSvg = false } = {}) {
  return withOfflinePage(async page => {
    const reasons = {
      corners: '四角必须完全透明',
      'white-matte': '可见范围有不透明白底矩形',
      empty: '图片没有可见主体',
      text: 'SVG 包含 <text>',
      'red-cross': 'SVG 包含浅底红十字'
    };
    await page.evaluate(sources => {
      for (const source of sources) {
        const script = document.createElement('script');
        script.textContent = source;
        document.head.appendChild(script);
      }
    }, [findTransparencyIssue.toString(), hasRedCrossOnLightGround.toString()]);
    const results = [];
    for (let start = 0; start < icons.length; start += 100) {
      const batch = await page.evaluate(async ({ icons, strictSvg }) => {
        const results = [];
        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        for (const { url, svg, allowBackground } of icons) {
          try {
            if (svg !== undefined) {
              const doc = new DOMParser().parseFromString(svg, 'image/svg+xml');
              if (doc.documentElement.localName !== 'svg' ||
                  doc.documentElement.namespaceURI !== 'http://www.w3.org/2000/svg' ||
                  doc.querySelector('parsererror')) throw new Error('无效 SVG');
              if (strictSvg && doc.getElementsByTagNameNS('*', 'text').length) {
                results.push('text');
                continue;
              }
            }
            const img = new Image();
            img.src = url;
            await img.decode();
            const { naturalWidth: w, naturalHeight: h } = img;
            if (!w || !h || w * h > 16777216 || Math.max(w, h) > 8192) {
              throw new Error('图片尺寸无效或超过检查上限');
            }
            if (allowBackground) {
              results.push(null);
              continue;
            }
            canvas.width = w;
            canvas.height = h;
            ctx.drawImage(img, 0, 0);
            const { data } = ctx.getImageData(0, 0, w, h);
            const transparencyIssue = window.findTransparencyIssue(data, w, h);
            const redCross = strictSvg && window.hasRedCrossOnLightGround(data, w, h);
            results.push(redCross ? 'red-cross' : transparencyIssue);
          } catch (error) {
            results.push(error.message);
          }
        }
        return results;
      }, { icons: icons.slice(start, start + 100), strictSvg });
      results.push(...batch.map(issue => reasons[issue] || issue));
    }
    return results;
  });
}

async function checkSymbols(root = projectRoot) {
  const config = JSON.parse(fs.readFileSync(path.join(root, 'scripts/symbol-transparency.json'), 'utf8'));
  const assets = collectAssets(root, config);
  return checkAssets(assets, config.exceptions);
}

async function checkAssets(assets, configuredExceptions = {}, options) {
  const exceptions = Object.entries(configuredExceptions);
  const exempt = new Set();
  const failures = [];
  const icons = [];
  const names = [];
  for (const [name, reason] of exceptions) {
    if (!assets.has(name) || typeof reason !== 'string' || !reason.trim()) {
      failures.push({ name, error: '特例必须匹配实际图标并填写理由' });
    } else {
      exempt.add(name);
    }
  }
  for (const [name, asset] of [...assets].sort(([a], [b]) => a.localeCompare(b))) {
    try {
      icons.push({ ...readIcon(asset), allowBackground: exempt.has(name) });
      names.push(name);
    } catch (error) {
      failures.push({ name, error: error.message });
    }
  }
  if (icons.length) {
    const results = await inspectIcons(icons, options);
    results.forEach((error, i) => {
      if (error) failures.push({ name: names[i], error });
    });
  }
  return { assets: [...assets.keys()].sort(), exceptions: Object.fromEntries(exceptions), failures };
}

async function main() {
  const { values } = parseArgs({ options: {
    root: { type: 'string' },
    directory: { type: 'string' },
    json: { type: 'boolean' }
  } });
  let result;
  if (values.directory !== undefined) {
    if (values.root !== undefined) throw new Error('--directory 和 --root 不能同时使用');
    const directory = path.resolve(values.directory);
    const assets = new Map(fs.readdirSync(directory, { withFileTypes: true })
      .filter(entry => entry.isFile() && imageExtension.test(entry.name))
      .map(entry => [entry.name, { file: path.join(directory, entry.name) }]));
    if (!assets.size) throw new Error('目录中没有可检查的图标');
    result = await checkAssets(assets);
  } else {
    result = await checkSymbols(values.root ? path.resolve(values.root) : projectRoot);
  }
  if (values.json) console.log(JSON.stringify(result, null, 2));
  else {
    for (const { name, error } of result.failures) console.error(name + ' ' + error);
    console.log('图标透明检查 ' + result.assets.length + ' 项，特例 ' +
      Object.keys(result.exceptions).length + ' 项，失败 ' + result.failures.length + ' 项');
  }
  process.exitCode = result.failures.length ? 1 : 0;
}

if (require.main === module) {
  main().catch(error => {
    console.error('图标透明检查失败', error.message);
    process.exitCode = 1;
  });
}

module.exports = { checkAssets, readIcon, withOfflinePage };
