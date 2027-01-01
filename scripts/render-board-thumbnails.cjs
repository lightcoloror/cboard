const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('@playwright/test');
const { readIcon } = require('./check-symbol-transparency.cjs');

const symbols = path.resolve(__dirname, '../public/symbols');
const covers = [
  {
    name: 'cboardRoot', columns: 3, cell: 78, background: '#e7eef7',
    images: ['tuyujia/help-me.png', 'tuyujia/pain-general.svg', 'tuyujia/call-doctor.svg',
      'tuyujia/call-family.svg', 'arasaac/picinterpreter-care/37207.png',
      'arasaac/picinterpreter-care/37331.png']
  },
  {
    name: 'picseepal', columns: 4, cell: 70, background: '#e2f0ec',
    images: ['tuyujia/communicate-yes.svg', 'tuyujia/communicate-no.svg', 'tuyujia/want.svg',
      'tuyujia/point-show.svg', 'arasaac/I.png', 'tuyujia/you.png', 'tuyujia/question.svg', 'arasaac/family.png']
  }
];

async function render(output) {
  const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH;
  const browser = await chromium.launch(executablePath ? { executablePath } :
    fs.existsSync(chromium.executablePath()) ? { channel: 'chromium' } : { channel: 'msedge' });
  try {
    const page = await browser.newPage({ deviceScaleFactor: 3, offline: true });
    for (const { name, columns, cell, background, images } of covers) {
      const step = cell + 10;
      await page.setViewportSize({ width: columns * step, height: 2 * step });
      await page.setContent(`<style>
        body { margin: 0; padding: 5px; background: ${background}; display: grid;
          grid-template-columns: repeat(${columns}, ${cell}px); gap: 10px; }
        img { box-sizing: border-box; width: ${cell}px; height: ${cell}px;
          object-fit: contain; padding: 6px; background: white; }
        </style>`);
      const urls = images.map(image => readIcon({ file: path.join(symbols, image) }).url);
      await page.evaluate(async sources => {
        await Promise.all(sources.map(async src => {
          const image = document.createElement('img');
          image.alt = '';
          image.src = src;
          document.body.append(image);
          await image.decode();
        }));
      }, urls);
      const target = path.join(output, `${name}.png`);
      await page.screenshot({ path: target });
      console.log(target);
    }
  } finally {
    await browser.close();
  }
}

render(process.argv[2] || path.join(symbols, 'cboard')).catch(error => {
  console.error(error);
  process.exitCode = 1;
});
