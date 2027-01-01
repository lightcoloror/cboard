const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { inlineSvg, scanVisualInventory } = require('../../../scripts/verify-visual-inventory.cjs');

let root;
beforeEach(() => { root = fs.mkdtempSync(path.join(os.tmpdir(), 'visual-inventory-')); });
afterEach(() => { fs.rmSync(root, { recursive: true, force: true }); });

function put(file, data = '') {
  const target = path.join(root, file);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, data);
}

test('registered UI drawing and local public and webpack assets pass', () => {
  const svg = '<svg viewBox="0 0 12 12"><circle r="3" /></svg>';
  const file = 'src/Control.jsx';
  put(file, 'import guide from "./guide.svg"; export const control = ' + svg);
  put('src/guide.svg');
  put('src/api/boards.json', '{"caption":"/symbols/home.png"}');
  put('public/symbols/home.png');
  const allowed = { [file]: { kind: 'interface', hashes: inlineSvg(svg).map(x => x.hash) } };
  const { errors, counts } = scanVisualInventory(root, allowed);
  expect(errors).toEqual([]);
  expect(counts['图板管理']).toBe(1);
});

test('missing assets and newly copied inline drawings in an allowed file fail', () => {
  const svg = '<svg><path d="M0 0h12" /></svg>';
  put('src/api/boards.json', '{"caption":"/symbols/missing.png"}');
  put('src/Control.jsx', '[ ' + svg + ', ' + svg + ' ]');
  const allowed = { 'src/Control.jsx': { kind: 'interface', hashes: inlineSvg(svg).map(x => x.hash) } };
  const { errors } = scanVisualInventory(root, allowed);
  expect(errors).toHaveLength(2);
  expect(errors).toEqual(expect.arrayContaining([
    'src/Control.jsx:1 未登记的内联 <svg>',
    'src/api/boards.json 缺少本地视觉资源 caption /symbols/missing.png'
  ]));
});

test('CLI returns 1 for an unregistered SVG and 0 for a complete fixture', () => {
  const scripts = path.resolve(__dirname, '../../../scripts');
  fs.mkdirSync(path.join(root, 'scripts'));
  fs.copyFileSync(path.join(scripts, 'verify-visual-inventory.cjs'), path.join(root, 'scripts/verify-visual-inventory.cjs'));
  put('scripts/visual-inline-svg-allowlist.json', '{}');
  put('src/newCard.jsx', 'export default <svg />;');
  const run = () => spawnSync(process.execPath, [path.join(root, 'scripts/verify-visual-inventory.cjs')], { encoding: 'utf8' });
  expect(run().status).toBe(1);
  put('src/newCard.jsx', 'export default <img src="/symbols/card.svg" />;');
  put('public/symbols/card.svg');
  expect(run().status).toBe(0);
});
