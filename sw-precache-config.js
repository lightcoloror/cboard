const fs = require('fs');
const path = require('path');
const boards = require('./src/api/boards.json');
const emergencyPictograms = require('./src/common/communicationSupport/emergencyPictograms.json');
const semanticPictograms = require('./src/common/communicationSupport/semanticPictograms.json');
const patientSemanticPictures = require('./src/common/communicationSupport/patientSemanticPictures.json');
const updates = require('./src/common/communicationSupport/reviewedPictureUpdates.json');
const corePicSeePal = require('./src/api/corePicSeePal.json');
const supplementalVectorSymbols = require('./src/common/communicationSupport/supplementalVectorSymbols.cjs');

const PRECACHE_LOCALE_PATTERN = /^(?:zh(?:-(?:CN|HK|TW|Hans|Hant))?|en(?:-US)?)$/i;
const TRANSLATION_ANCHORS = [
  '"./zh-CN.json":',
  '"./zh-HK.json":',
  '"./zh-TW.json":',
  '"./en-US.json":'
];

function normalizeBuildPath(rawBuildPath) {
  return rawBuildPath
    ? path
        .resolve(rawBuildPath)
        .split(path.sep)
        .join('/')
    : 'build';
}

function isPrecachedLocaleTag(rawTag) {
  if (!rawTag || typeof rawTag !== 'string') return false;
  const trimmed = rawTag.trim().replace(/^\.\//, '');
  if (!trimmed || trimmed.includes('/')) return false;
  const baseTag = trimmed.split('.')[0].replace(/_/g, '-');
  return PRECACHE_LOCALE_PATTERN.test(baseTag);
}

function sliceEnclosingObjectLiteral(source, anchorIndex) {
  let start = anchorIndex;
  while (start >= 0 && source[start] !== '{') {
    start -= 1;
  }
  if (start < 0) return null;

  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let i = start; i < source.length; i += 1) {
    const ch = source[i];
    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
    } else if (ch === '"') {
      inString = true;
    } else if (ch === '{') {
      depth += 1;
    } else if (ch === '}') {
      depth -= 1;
      if (depth === 0) {
        return source.slice(start, i + 1);
      }
    }
  }
  return null;
}

function parseTranslationContextEntries(objectLiteral) {
  try {
    const parsed = JSON.parse(objectLiteral);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return Object.entries(parsed).map(([key, value]) => {
        if (!Array.isArray(value)) return [key, []];
        const rawChunks = Array.isArray(value[1]) ? value[1] : value.slice(1);
        return [key, rawChunks];
      });
    }
  } catch (_) {
    // Fall back to entry-level extraction if minifier emitted non-JSON tokens.
  }

  const entries = [];
  const entryPattern = /"(\.\/[^"]+\.json)"\s*:\s*\[[^[\]]*(?:\[([^\]]*)\])?\]/g;
  let match = entryPattern.exec(objectLiteral);
  while (match) {
    const chunkList = match[2]
      ? match[2]
          .split(',')
          .map(token => token.trim().replace(/^"|"$/g, ''))
          .filter(Boolean)
      : [];
    entries.push([match[1], chunkList]);
    match = entryPattern.exec(objectLiteral);
  }
  return entries;
}

function extractForeignLocaleChunkIds(bundleSource) {
  const foreignChunkIds = new Set();
  if (!bundleSource || typeof bundleSource !== 'string') {
    return foreignChunkIds;
  }

  let anchorIndex = -1;
  for (const anchor of TRANSLATION_ANCHORS) {
    anchorIndex = bundleSource.indexOf(anchor);
    if (anchorIndex >= 0) break;
  }
  if (anchorIndex < 0) return foreignChunkIds;

  const objectLiteral = sliceEnclosingObjectLiteral(bundleSource, anchorIndex);
  if (!objectLiteral) return foreignChunkIds;

  const keptChunkIds = new Set();
  for (const [requestKey, chunkIds] of parseTranslationContextEntries(
    objectLiteral
  )) {
    const target = isPrecachedLocaleTag(requestKey)
      ? keptChunkIds
      : foreignChunkIds;
    for (const chunkId of chunkIds) {
      if (chunkId !== undefined && chunkId !== null && String(chunkId) !== '') {
        target.add(String(chunkId));
      }
    }
  }

  for (const keptId of keptChunkIds) {
    foreignChunkIds.delete(keptId);
  }
  return foreignChunkIds;
}

function listFilesRelative(dirPath, prefix = '') {
  if (!fs.existsSync(dirPath)) return [];
  const entries = fs
    .readdirSync(dirPath, { withFileTypes: true })
    .sort((a, b) => a.name.localeCompare(b.name));
  const files = [];
  for (const entry of entries) {
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
    const full = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      files.push(...listFilesRelative(full, rel));
    } else if (entry.isFile()) {
      files.push(rel);
    }
  }
  return files;
}

function shouldPrecacheStaticAsset(relFromStatic, foreignChunkIds) {
  const baseName = path.posix.basename(relFromStatic);
  if (/\.map$/i.test(baseName) || /\.license\.txt$/i.test(baseName)) {
    return false;
  }

  if (relFromStatic.startsWith('js/')) {
    const chunkPrefix = baseName.split('.')[0];
    if (foreignChunkIds.has(chunkPrefix)) {
      return false;
    }
    const namedLocale = baseName.match(
      /^(?:i18n[-_.])?([a-z]{2,3}[-_][a-z0-9]{2,6})\.[0-9a-f]+\.chunk\.js$/i
    );
    if (namedLocale && !isPrecachedLocaleTag(namedLocale[1])) {
      return false;
    }
    return true;
  }

  if (relFromStatic.startsWith('media/')) {
    if (/\.md$/i.test(baseName)) {
      return isPrecachedLocaleTag(baseName.split('.')[0]);
    }
    if (
      /^roboto-all-.*\.woff$/i.test(baseName) ||
      /^roboto-(?:cyrillic|greek|vietnamese)(?:-ext)?-.*\.woff2$/i.test(
        baseName
      )
    ) {
      return false;
    }
    return true;
  }

  return true;
}

function resolveStaticPrecacheGlobs(resolvedBuildPath, globPrefix) {
  const staticDir = path.join(resolvedBuildPath, 'static');
  if (!fs.existsSync(staticDir)) {
    return [
      `${globPrefix}static/css/*.css`,
      `${globPrefix}static/js/!(*.map|*.LICENSE.txt)`,
      `${globPrefix}static/media/@(zh-CN|zh-HK|zh-TW|en-US).*.md`,
      `${globPrefix}static/media/*latin*.woff2`
    ];
  }

  const manifestPath = path.join(resolvedBuildPath, 'asset-manifest.json');
  const manifest = fs.existsSync(manifestPath)
    ? JSON.parse(fs.readFileSync(manifestPath, 'utf8'))
    : null;
  const entries = new Set((manifest?.entrypoints || []).map(url => url.replace(/^\//, '')));
  const mainBundle = manifest?.files?.['main.js'] ||
    listFilesRelative(staticDir).find(file => /^js\/main\.[a-f0-9]+\.js$/.test(file));
  const foreignChunkIds = mainBundle
    ? extractForeignLocaleChunkIds(fs.readFileSync(
        path.join(resolvedBuildPath, manifest ? mainBundle : 'static/' + mainBundle), 'utf8'
      ))
    : new Set();
  return listFilesRelative(staticDir)
    .filter(file => {
      if (!shouldPrecacheStaticAsset(file, foreignChunkIds)) return false;
      if (!manifest || !file.startsWith('js/')) return true;
      return entries.has('static/' + file) ||
        /^js\/receiver-linguistics\.[a-f0-9]+\.chunk\.js$/.test(file) ||
        /^js\/(?:zh-[A-Z]{2}|en-US|settings|tile-editor)\.[a-f0-9]+\.chunk\.js$/.test(file);
    })
    .map(relFromStatic => `${globPrefix}static/${relFromStatic}`);
}

function mapImagesToGlobs(boardList, globPrefix) {
  const globs = [];
  Object.keys(boardList).forEach(boardId => {
    const tiles = boardList[boardId].tiles;
    Object.keys(tiles).forEach(tileId => {
      if (tiles[tileId].image) {
        const glob =
          globPrefix + String(tiles[tileId].image).replace(/^\/+/, '');
        if (globs.indexOf(glob) >= 0) {
          return;
        }
        globs.push(glob);
      }
    });
  });
  return globs;
}

function createSwPrecacheConfig(options = {}) {
  const rawBuildPath =
    options.buildPath !== undefined
      ? options.buildPath
      : process.env.BUILD_PATH;
  const currentBuildPath = normalizeBuildPath(rawBuildPath);
  const currentBuildPrefix = `${currentBuildPath}/`;

  const reviewedCore = corePicSeePal.map(board => ({
    tiles: board.tiles.filter(tile => updates[tile.id])
  }));
  const boardImages = mapImagesToGlobs(
    [...boards.advanced.filter(board => board.id === 'root'), ...reviewedCore],
    currentBuildPrefix
  );
  const staticAssetGlobs = resolveStaticPrecacheGlobs(
    currentBuildPath,
    currentBuildPrefix
  );

  return {
    stripPrefix: currentBuildPrefix,
    staticFileGlobs: [
      `${currentBuildPrefix}*.html`,
      `${currentBuildPrefix}manifest.json`,
      `${currentBuildPrefix}police-filing.png`,
      `${currentBuildPrefix}sensevoice-adapter.js`,
      `${currentBuildPrefix}action-motion/*.svg`,
      `${currentBuildPrefix}audio/ask-price.wav`,
      `${currentBuildPrefix}audio/ask-item-price.wav`,
      `${currentBuildPrefix}audio/ask-total-price.wav`,
      `${currentBuildPrefix}audio/zh-CN/manifest.json`,
      `${currentBuildPrefix}audio/zh-CN/*.mp3`,
      ...staticAssetGlobs,
      ...['me', 'you', 'no', 'water', 'was'].map(
        name => `${currentBuildPath}/symbols/arasaac/${name}.png`
      ),
      ...Object.values(require('./src/common/communicationSupport/cueFinderLocationPictures.json'))
        .map(image => currentBuildPath + image),
      ...[...new Set([...Object.values(emergencyPictograms),
        ...Object.values(semanticPictograms).map(card => card.image).filter(Boolean)])].map(
        image => `${currentBuildPath}${image}`
      ),
      ...patientSemanticPictures
        .map(([visual]) => visual)
        .filter(visual => visual.startsWith('/'))
        .map(image => `${currentBuildPath}${image}`),
      `${currentBuildPrefix}symbols/mulberry/tuyujia-b1-*.png`,
      `${currentBuildPrefix}symbols/tuyujia/**/*.svg`,
      `${currentBuildPrefix}symbols/tuyujia/**/*.webp`,
      `${currentBuildPrefix}symbols/tuyujia/help-me.png`,
      `${currentBuildPrefix}symbols/tuyujia/afraid.png`,
      `${currentBuildPrefix}symbols/mulberry/telephone_mobile_,_to.svg`,
      ...[
        'bring_,_to',
        'walking_frame',
        'same',
        'more',
        'nail_polish',
        'cooking_oil',
        'first',
        'next',
        'toilet_,_go_to_the',
        'confused_lady',
        'left_hand',
        'right_hand',
        'tea',
        'water'
      ].map(name => `${currentBuildPrefix}symbols/mulberry/${name}.svg`),
      `${currentBuildPrefix}symbols/arasaac/i_am_pain.png`,
      ...boardImages,
      ...Object.entries(require('./scripts/aac-symbol-ledger.json').records)
        .filter(([, record]) => record.wave27g?.outcome === 'original_preferred')
        .map(([file]) => currentBuildPrefix + file.replace(/^public\//, '')),
      ...Object.values(supplementalVectorSymbols)
        .filter(({ image }) => image)
        .map(({ image }) => currentBuildPath + image)
    ],
    // Include the main application bundle in a cold offline navigation.
    maximumFileSizeToCacheInBytes: 16 * 1024 * 1024,
    runtimeCaching: [
      {
        urlPattern: /\/symbols\/mulberry/,
        handler: 'cacheFirst',
        options: {
          cache: {
            name: 'symbols-mulberry'
          }
        }
      },
      {
        urlPattern: /\/symbols\/arasaac/,
        handler: 'cacheFirst',
        options: {
          cache: {
            name: 'symbols-arasaac'
          }
        }
      },
      {
        urlPattern: /\/symbols\/cboard/,
        handler: 'cacheFirst',
        options: {
          cache: {
            name: 'symbols-cboard'
          }
        }
      },
      {
        urlPattern: /\/symbols\/(?:tuyujia|picom|jellow)/,
        handler: 'cacheFirst',
        options: {
          cache: {
            name: 'symbols-tuyujia-extra'
          }
        }
      },
      {
        urlPattern: /\/action-motion\//,
        handler: 'cacheFirst',
        options: {
          cache: {
            name: 'action-motion'
          }
        }
      },
      {
        urlPattern: /\/static\/(?:js|css|media)\//,
        handler: 'cacheFirst',
        options: {
          cache: {
            name: 'static-on-demand'
          }
        }
      }
    ],
    navigateFallback: '/index.html',
    // A direct navigation to release metadata must also reach the host.
    navigateFallbackWhitelist: [/^\/(?!version\.json$|service-worker\.js$)/],
    dontCacheBustUrlsMatching: /\.\w{8}\./,
    dynamicUrlToDependencies: {
      '/': [`${currentBuildPrefix}index.html`]
    },
    swFilePath: `${currentBuildPrefix}service-worker.js`
  };
}

const defaultConfig = createSwPrecacheConfig();

Object.defineProperties(defaultConfig, {
  createSwPrecacheConfig: {
    value: createSwPrecacheConfig,
    enumerable: false
  },
  extractForeignLocaleChunkIds: {
    value: extractForeignLocaleChunkIds,
    enumerable: false
  },
  isPrecachedLocaleTag: {
    value: isPrecachedLocaleTag,
    enumerable: false
  },
  resolveStaticPrecacheGlobs: {
    value: resolveStaticPrecacheGlobs,
    enumerable: false
  }
});

module.exports = defaultConfig;
