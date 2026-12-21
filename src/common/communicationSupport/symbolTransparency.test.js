const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const checker = path.resolve(__dirname, '../../../scripts/check-symbol-transparency.cjs');
const svg = content => '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16">' + content + '</svg>';
const icon = svg('<circle cx="8" cy="8" r="3" fill="white"/>');
const matte = svg('<rect width="100%" height="100%" fill="white"/><circle cx="8" cy="8" r="3"/>');
const insetMatte = svg('<rect x="1" y="1" width="14" height="14" fill="white"/><circle cx="8" cy="8" r="3"/>');

// 5×5 images with a black center pixel and transparent or opaque margins.
const transparentPng = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAUAAAAFCAYAAACNbyblAAAAHElEQVR4nGP8//8/AzpgwhBBFmRkZIRrYSRaOwDhGgcFpGKLJQAAAABJRU5ErkJggg==',
  'base64'
);
const opaquePng = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAUAAAAFCAIAAAACDbGyAAAAHUlEQVR4nGP8//8/AxJgYkAFUD4jIyMKH64LXT0AMzUGB0h3NTQAAAAASUVORK5CYII=',
  'base64'
);
const transparentWebp = Buffer.from('UklGRiIAAABXRUJQVlA4TBUAAAAvBAABEA8QEfMfQkHaBizKTkT/gwMA', 'base64');

function runChecker(...args) {
  const result = spawnSync(process.execPath, [checker, '--json', ...args], {
    encoding: 'utf8', timeout: 75000
  });
  if (result.error) throw result.error;
  if (!result.stdout) throw new Error(result.stderr || 'Symbol checker returned no audit');
  return { status: result.status, ...JSON.parse(result.stdout) };
}

test('shipped custom and imported symbols pass the transparency check', () => {
  const { status, failures, assets } = runChecker();
  expect(failures).toEqual([]);
  expect(status).toBe(0);
  expect(assets).toEqual(expect.arrayContaining([
    '/symbols/tuyujia/help-me.png',
    '/symbols/arasaac/was.png',
    '/symbols/cboard/cboardRoot.png',
    '/symbols/mulberry/body_outline.svg'
  ]));
});

test('rejects opaque formats and mattes, checks board imports and supports reasoned exceptions', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'symbol-transparency-'));
  function write(relative, data) {
    const file = path.join(root, relative);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, data);
  }

  try {
    write('scripts/symbol-transparency.json', JSON.stringify({
      boardFiles: ['boards.json'],
      exceptions: {
        '/symbols/tuyujia/intentional.svg': 'Printed white board backing',
        '/symbols/tuyujia/blank-reason.svg': ' ',
        '/symbols/tuyujia/removed.svg': 'An expired exception'
      }
    }));
    write('public/symbols/tuyujia/intentional.svg', matte);
    write('public/symbols/tuyujia/blank-reason.svg', icon);
    write('public/symbols/tuyujia/white-art.svg', icon);
    write('public/symbols/tuyujia/transparent.png', transparentPng);
    write('public/symbols/tuyujia/transparent.webp', transparentWebp);
    write('public/symbols/tuyujia/full-matte.svg', matte);
    write('public/symbols/tuyujia/inset-matte.svg', insetMatte);
    write('public/symbols/tuyujia/flat.png', opaquePng);
    write('public/symbols/tuyujia/mislabeled.webp', opaquePng);
    write('public/symbols/mulberry/stock.png', opaquePng);
    write('public/images/old-photo.jpg', 'unsupported format');
    write('public/symbols/imported/bundled.png', opaquePng);
    write('boards.json', JSON.stringify([{ tiles: [
      { image: '/images/old-photo.jpg?version=1' },
      { image: '/images/missing.png' },
      { image: 'data:image/svg+xml,' + encodeURIComponent(matte) },
      { image: 'https://example.invalid/opaque.png' }
    ] }]));
    const result = runChecker('--root', root);
    expect(result.status).toBe(1);
    expect(Object.fromEntries(result.failures.map(({ name, error }) => [name, error]))).toEqual({
      '/symbols/tuyujia/blank-reason.svg': expect.stringContaining('理由'),
      '/symbols/tuyujia/removed.svg': expect.stringContaining('理由'),
      '/symbols/tuyujia/full-matte.svg': expect.stringContaining('四角'),
      '/symbols/tuyujia/inset-matte.svg': expect.stringContaining('白底矩形'),
      '/symbols/tuyujia/flat.png': expect.stringContaining('四角'),
      '/symbols/tuyujia/mislabeled.webp': expect.stringContaining('格式'),
      '/symbols/imported/bundled.png': expect.stringContaining('四角'),
      '/symbols/mulberry/stock.png': expect.stringContaining('四角'),
      '/images/old-photo.jpg': expect.stringContaining('仅支持'),
      '/images/missing.png': expect.stringContaining('ENOENT'),
      'boards.json#/0/tiles/2': expect.stringContaining('四角'),
      'boards.json#/0/tiles/3': expect.stringContaining('离线')
    });
  } finally {
    // The fixture directory was created under os.tmpdir() for this test.
    fs.rmSync(root, { recursive: true, force: true });
  }
});
