import fs from 'fs';
import os from 'os';
import path from 'path';

const swPrecacheConfig = require('../../sw-precache-config');
const emergencyPictograms = require('../common/communicationSupport/emergencyPictograms.json');
const patientSemanticPictures = require('../common/communicationSupport/patientSemanticPictures.json');
const symbolBackgroundEdits = require('../../scripts/symbol-background-edits.json');

const {
  createSwPrecacheConfig,
  extractForeignLocaleChunkIds,
  isPrecachedLocaleTag
} = swPrecacheConfig;

describe('sw-precache-config slimming and offline completeness', () => {
  const projectRoot = path.resolve(__dirname, '..', '..');

  it('keeps Chinese variants and en-US fallback while rejecting foreign locales', () => {
    for (const allowed of [
      'zh',
      'zh-CN',
      'zh-HK',
      'zh-TW',
      'zh_TW',
      'zh-Hans',
      'zh-Hant',
      './zh-CN.json',
      './zh-HK.json',
      './zh-TW.json',
      './zh-CN.aac-review.json',
      'en',
      'en-US',
      './en-US.json'
    ]) {
      expect(isPrecachedLocaleTag(allowed)).toBe(true);
    }

    for (const excluded of [
      'ar-SA',
      'de-DE',
      'en-GB',
      'es-ES',
      'fr-FR',
      'ja-JP',
      'ko-KR',
      'ru-RU',
      'zu-ZA',
      './ar-EG.json',
      './src/cboard.json',
      ''
    ]) {
      expect(isPrecachedLocaleTag(excluded)).toBe(false);
    }
  });

  it('excludes 60+ foreign locale JS chunks, foreign markdown, maps, and LICENSE files while keeping core chunks', () => {
    const tmpRoot = fs.mkdtempSync(
      path.join(os.tmpdir(), 'tuyujia-sw-precache-cfg-')
    );

    try {
      const jsDir = path.join(tmpRoot, 'static', 'js');
      const cssDir = path.join(tmpRoot, 'static', 'css');
      const mediaDir = path.join(tmpRoot, 'static', 'media');
      fs.mkdirSync(jsDir, { recursive: true });
      fs.mkdirSync(cssDir, { recursive: true });
      fs.mkdirSync(mediaDir, { recursive: true });

      const foreignLocales = Array.from(
        { length: 64 },
        (_, idx) => `xx-F${String(idx).padStart(2, '0')}`
      );
      const contextMap = {
        './zh-CN.aac-review.json': [24786, []],
        './zh-CN.json': [74138, [4138]],
        './zh-HK.json': [74139, [4139]],
        './zh-TW.json': [74140, [4140]],
        './en-US.json': [79832, [9832]],
        './en-GB.json': [71885, [1885]],
        './src/cboard.json': [56550, [6550]]
      };
      foreignLocales.forEach((tag, idx) => {
        const chunkId = 2000 + idx;
        contextMap[`./${tag}.json`] = [80000 + idx, [chunkId]];
        fs.writeFileSync(
          path.join(jsDir, `${chunkId}.deadbeef.chunk.js`),
          '/* foreign locale */'
        );
        fs.writeFileSync(
          path.join(mediaDir, `${tag}.11223344556677889900.md`),
          '# Foreign help'
        );
      });

      for (const keptId of [4138, 4139, 4140, 9832]) {
        fs.writeFileSync(
          path.join(jsDir, `${keptId}.cafebabe.chunk.js`),
          '/* kept locale */'
        );
      }
      for (const excludedId of [1885, 6550]) {
        fs.writeFileSync(
          path.join(jsDir, `${excludedId}.badc0ffe.chunk.js`),
          '/* excluded locale */'
        );
      }

      // Non-locale chunks (e.g. symbol JSON index 1610 and lazy feature chunk 5553) must stay.
      fs.writeFileSync(
        path.join(jsDir, '1610.4b28c88e.chunk.js'),
        '/* symbol index json chunk */'
      );
      fs.writeFileSync(
        path.join(jsDir, '5553.e4abc423.chunk.js'),
        '/* feature chunk */'
      );
      fs.writeFileSync(
        path.join(jsDir, '5553.e4abc423.chunk.js.LICENSE.txt'),
        '/* license */'
      );

      const mainSource = `var map=${JSON.stringify(contextMap)};`;
      fs.writeFileSync(path.join(jsDir, 'main.e25c6657.js'), mainSource);
      fs.writeFileSync(path.join(jsDir, 'main.e25c6657.js.map'), '{}');
      fs.writeFileSync(
        path.join(jsDir, 'main.e25c6657.js.LICENSE.txt'),
        '/* license */'
      );

      fs.writeFileSync(path.join(cssDir, 'main.5b3af72d.css'), 'body{}');
      fs.writeFileSync(path.join(cssDir, 'main.5b3af72d.css.map'), '{}');

      for (const keptMd of [
        'zh-CN.58748829c5d5e68fd687.md',
        'zh-HK.58748829c5d5e68fd687.md',
        'zh-TW.58748829c5d5e68fd687.md',
        'en-US.4b4fbccb613cb331c903.md'
      ]) {
        fs.writeFileSync(path.join(mediaDir, keptMd), '# Kept help');
      }
      fs.writeFileSync(
        path.join(mediaDir, 'en-GB.4b4fbccb613cb331c903.md'),
        '# Excluded en-GB help'
      );
      fs.writeFileSync(
        path.join(
          mediaDir,
          'roboto-latin-400-normal.176f8f5bd5f02b3abfcf.woff2'
        ),
        'font'
      );
      fs.writeFileSync(
        path.join(
          mediaDir,
          'roboto-cyrillic-400-normal.3605d18d8a4ce5bd39c3.woff2'
        ),
        'font'
      );
      fs.writeFileSync(
        path.join(mediaDir, 'roboto-all-400-normal.b5a0a0df312d3423493b.woff'),
        'font'
      );

      const extractedForeign = extractForeignLocaleChunkIds(mainSource);
      expect(extractedForeign.size).toBe(66);
      expect(extractedForeign.has('4138')).toBe(false);
      expect(extractedForeign.has('4139')).toBe(false);
      expect(extractedForeign.has('4140')).toBe(false);
      expect(extractedForeign.has('9832')).toBe(false);

      const config = createSwPrecacheConfig({ buildPath: tmpRoot });
      const stripped = new Set(
        config.staticFileGlobs.map(entry =>
          entry.startsWith(config.stripPrefix)
            ? entry.slice(config.stripPrefix.length)
            : entry
        )
      );

      expect(stripped.has('static/css/main.5b3af72d.css')).toBe(true);
      expect(stripped.has('static/js/main.e25c6657.js')).toBe(true);
      expect(stripped.has('static/js/1610.4b28c88e.chunk.js')).toBe(true);
      expect(stripped.has('static/js/5553.e4abc423.chunk.js')).toBe(true);
      expect(stripped.has('static/js/4138.cafebabe.chunk.js')).toBe(true);
      expect(stripped.has('static/js/4139.cafebabe.chunk.js')).toBe(true);
      expect(stripped.has('static/js/4140.cafebabe.chunk.js')).toBe(true);
      expect(stripped.has('static/js/9832.cafebabe.chunk.js')).toBe(true);
      expect(stripped.has('static/media/zh-CN.58748829c5d5e68fd687.md')).toBe(
        true
      );
      expect(stripped.has('static/media/zh-HK.58748829c5d5e68fd687.md')).toBe(
        true
      );
      expect(stripped.has('static/media/zh-TW.58748829c5d5e68fd687.md')).toBe(
        true
      );
      expect(stripped.has('static/media/en-US.4b4fbccb613cb331c903.md')).toBe(
        true
      );
      expect(
        stripped.has(
          'static/media/roboto-latin-400-normal.176f8f5bd5f02b3abfcf.woff2'
        )
      ).toBe(true);

      // Excluded items
      expect(stripped.has('static/js/2000.deadbeef.chunk.js')).toBe(false);
      expect(stripped.has('static/js/1885.badc0ffe.chunk.js')).toBe(false);
      expect(stripped.has('static/js/6550.badc0ffe.chunk.js')).toBe(false);
      expect(stripped.has('static/js/main.e25c6657.js.map')).toBe(false);
      expect(stripped.has('static/js/main.e25c6657.js.LICENSE.txt')).toBe(
        false
      );
      expect(stripped.has('static/js/5553.e4abc423.chunk.js.LICENSE.txt')).toBe(
        false
      );
      expect(stripped.has('static/media/xx-F00.11223344556677889900.md')).toBe(
        false
      );
      expect(stripped.has('static/media/en-GB.4b4fbccb613cb331c903.md')).toBe(
        false
      );
      expect(
        stripped.has(
          'static/media/roboto-cyrillic-400-normal.3605d18d8a4ce5bd39c3.woff2'
        )
      ).toBe(false);
      expect(
        stripped.has(
          'static/media/roboto-all-400-normal.b5a0a0df312d3423493b.woff'
        )
      ).toBe(false);
    } finally {
      fs.rmSync(tmpRoot, { recursive: true, force: true });
    }
  });

  it('includes sensevoice-adapter.js (deferred in index.html), all 5 action-motion SVGs, was.png, emergency pictograms, and all 25 transparent PNGs', () => {
    const config = createSwPrecacheConfig({ buildPath: 'build' });
    const stripped = config.staticFileGlobs.map(entry =>
      entry.startsWith(config.stripPrefix)
        ? entry.slice(config.stripPrefix.length)
        : entry
    );
    const strippedSet = new Set(stripped);

    expect(strippedSet.has('sensevoice-adapter.js')).toBe(true);
    expect(strippedSet.has('action-motion/*.svg')).toBe(true);
    expect(strippedSet.has('symbols/arasaac/was.png')).toBe(true);

    for (const motion of [
      'express',
      'generate',
      'keyboard',
      'receive',
      'voice'
    ]) {
      expect(
        fs.existsSync(
          path.join(projectRoot, 'public', 'action-motion', `${motion}.svg`)
        )
      ).toBe(true);
    }

    for (const emergencyImg of Object.values(emergencyPictograms)) {
      expect(strippedSet.has(emergencyImg.replace(/^\//, ''))).toBe(true);
    }
    for (const [visual] of patientSemanticPictures.filter(([kind]) => kind.startsWith('/'))) {
      expect(strippedSet.has(visual.slice(1))).toBe(true);
    }

    const transparentPngs = Object.keys(symbolBackgroundEdits)
      .filter(key => key.endsWith('.png'))
      .map(key => key.replace(/^\//, ''));
    expect(transparentPngs).toHaveLength(25);
    for (const pngPath of transparentPngs) {
      const coveredDirectly = strippedSet.has(pngPath);
      const coveredByMulberryB1Glob =
        pngPath.startsWith('symbols/mulberry/tuyujia-b1-') &&
        strippedSet.has('symbols/mulberry/tuyujia-b1-*.png');
      expect(coveredDirectly || coveredByMulberryB1Glob).toBe(true);
    }

    const indexHtml = fs.readFileSync(
      path.join(projectRoot, 'public', 'index.html'),
      'utf8'
    );
    expect(indexHtml).toMatch(
      /<script\s+defer\s+src="%PUBLIC_URL%\/sensevoice-adapter\.js"\s*><\/script>/
    );
  });
});
