const path = require('path');
const boards = require('./src/api/boards.json');

const buildPath = process.env.BUILD_PATH
  ? path
      .resolve(process.env.BUILD_PATH)
      .split(path.sep)
      .join('/')
  : 'build';
const buildPrefix = `${buildPath}/`;

function mapImagesToGlobs(boards, globPrefix) {
  let globs = [];
  Object.keys(boards).forEach(boardId => {
    const tiles = boards[boardId].tiles;
    Object.keys(tiles).forEach(tileId => {
      if (tiles[tileId].image) {
        const glob = globPrefix + tiles[tileId].image;
        if (globs.indexOf(glob) >= 0) {
          return;
        }
        globs.push(glob);
      }
    });
  });
  console.log(
    globs.forEach(glob => {
      console.log(glob);
    })
  );
  return globs;
}

const boardImages = mapImagesToGlobs(boards.advanced, buildPrefix);

module.exports = {
  stripPrefix: buildPrefix,
  staticFileGlobs: [
    `${buildPrefix}*.html`,
    `${buildPrefix}manifest.json`,
    `${buildPrefix}police-filing.png`,
    `${buildPrefix}audio/ask-price.wav`,
    `${buildPrefix}audio/ask-item-price.wav`,
    `${buildPrefix}audio/ask-total-price.wav`,
    `${buildPrefix}symbols/curated-v1/manifest.v1.json`,
    `${buildPrefix}symbols/curated-v1/assets/*`,
    `${buildPrefix}symbols/cboard/cold_water.svg`,
    `${buildPrefix}symbols/cboard/hot_water.svg`,
    `${buildPrefix}symbols/arasaac/no.png`,
    `${buildPrefix}symbols/mulberry/spill_,_to.svg`,
    `${buildPrefix}symbols/mulberry/point_,_to.svg`,
    `${buildPrefix}symbols/mulberry/who.svg`,
    `${buildPrefix}symbols/mulberry/tuyujia-today-tonight.png`,
    `${buildPrefix}symbols/mulberry/tuyujia-tomorrow-night.png`,
    `${buildPrefix}symbols/mulberry/tuyujia-water-no-extra.png`,
    `${buildPrefix}symbols/mulberry/next.svg`,
    `${buildPrefix}symbols/cboard/hand_over_right.svg`,
    `${buildPrefix}symbols/mulberry/first.svg`,
    `${buildPrefix}symbols/mulberry/pick_up_,_to.svg`,
    `${buildPrefix}symbols/mulberry/telephone_mobile_,_to.svg`,
    `${buildPrefix}static/**/!(*map*)`,
    ...boardImages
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
      urlPattern: /\/symbols\/curated-v1/,
      handler: 'cacheFirst',
      options: {
        cache: {
          name: 'symbols-curated-v1'
        }
      }
    }
  ],
  navigateFallback: '/index.html',
  dontCacheBustUrlsMatching: /\.\w{8}\./,
  dynamicUrlToDependencies: {
    '/': [`${buildPrefix}index.html`]
  },
  swFilePath: `${buildPrefix}service-worker.js`
};
