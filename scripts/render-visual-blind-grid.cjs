'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { readIcon, withOfflinePage } = require('./check-symbol-transparency.cjs');

async function renderGrid(output, assets) {
  if (!output || !assets.length || !output.toLowerCase().endsWith('.png')) {
    throw new Error('Usage: npm run visual:blind-grid -- <output.png> <icon.svg|icon.png|icon.webp> [...]');
  }
  const urls = assets.map(file => readIcon({ file }).url);
  await withOfflinePage(async page => {
    await page.setViewportSize({ width: Math.min(urls.length, 8) * 112, height: 160 });
    await page.addStyleTag({ content: [
      'body{margin:0;display:grid;grid-template-columns:repeat(' + Math.min(urls.length, 8) + ',112px);background:white}',
      'figure{margin:0;height:112px;box-sizing:border-box;border:1px solid #ddd;text-align:center;font:14px system-ui;color:#333}',
      'img{display:block;width:72px;height:72px;margin:8px auto 4px;object-fit:contain}'
    ].join('\n') });
    await page.evaluate(async images => {
      await Promise.all(images.map(async (url, index) => {
        const cell = document.body.appendChild(document.createElement('figure'));
        const picture = cell.appendChild(document.createElement('img'));
        picture.alt = '';
        picture.src = url;
        cell.append('#' + (index + 1));
        await picture.decode();
      }));
    }, urls);
    fs.mkdirSync(path.dirname(path.resolve(output)), { recursive: true });
    if (fs.existsSync(output)) throw new Error('Output already exists: ' + output);
    await page.screenshot({ path: output, fullPage: true });
  });
}

renderGrid(process.argv[2], process.argv.slice(3)).catch(error => {
  console.error('[visual-blind-grid] ' + error.message);
  process.exitCode = 1;
});
