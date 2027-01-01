import path from 'path';
import { spawnSync } from 'child_process';
import pictograms from './emergencyPictograms.json';

const checker = path.resolve('scripts/verify-predeploy.cjs');
const fixture = {
  '/index.html': '<script defer src="/static/js/main.js"></script>',
  '/static/js/main.js': 'console.log("fixture");',
  '/static/js/receiver-linguistics.abc12345.chunk.js': 'lexical-fixture',
  '/audio/zh-CN/manifest.json': '{}',
  ...Object.fromEntries(Object.values(pictograms).map(url => [url, 'image-fixture']))
};
const manifest = { files: { 'main.js': '/static/js/main.js' }, entrypoints: ['static/js/main.js'] };

function measure(assets, cached, limits) {
  const input = JSON.stringify({ assets, cached, limits, manifest });
  const script = `
    const fs = require('node:fs');
    const { assets, cached, limits, manifest } = JSON.parse(fs.readFileSync(0, 'utf8'));
    const { checkBundleBudget } = require(process.argv[1]);
    require(require('node:path').resolve('src/common/communicationSupport/emergencyPictograms.json'));
    const root = require('node:path').resolve('virtual-build');
    const values = {
      ...assets,
      '/asset-manifest.json': JSON.stringify(manifest),
      '/service-worker.js': 'var precacheConfig = ' +
        JSON.stringify(cached.map(url => [url, 'hash'])) + ';'
    };
    const key = target => '/' + require('node:path').relative(root, target).split(require('node:path').sep).join('/');
    fs.readFileSync = (target, encoding) => {
      if (!(key(target) in values)) throw Error('missing ' + key(target));
      return encoding ? values[key(target)] : Buffer.from(values[key(target)]);
    };
    fs.statSync = target => ({
      isFile: () => key(target) in values,
      size: Buffer.byteLength(values[key(target)] || '')
    });
    try {
      console.log(JSON.stringify(checkBundleBudget(root, limits)));
    } catch (error) {
      console.log(JSON.stringify({ error: error.message }));
    }
  `;
  const result = spawnSync(process.execPath, ['-e', script, checker], { input, encoding: 'utf8' });
  expect(result.stderr).toBe('');
  expect(result.status).toBe(0);
  return JSON.parse(result.stdout);
}

test('counts unique synchronous URLs and both homepage responses', () => {
  const totals = measure(fixture, ['/', ...Object.keys(fixture)]);
  const size = Buffer.byteLength(fixture['/static/js/main.js']);
  expect(totals.main).toBe(size);
  expect(totals.entrypoints).toBe(size);
  expect(totals.precache).toBe(Object.values(fixture).reduce((sum, body) =>
    sum + Buffer.byteLength(body), Buffer.byteLength(fixture['/index.html'])));
});

test('rejects a missing emergency asset, invalid path and excess entry bytes', () => {
  const urls = ['/', ...Object.keys(fixture)];
  expect(measure(fixture, urls.filter(url => url !== pictograms.stop)).error)
    .toContain('缺少核心预缓存');
  expect(measure(fixture, [...urls, '/../outside.js']).error).toContain('路径不合法');
  expect(measure(fixture, urls, { main: 1 }).error).toContain('main');
});
