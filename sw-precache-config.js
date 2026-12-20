const path = require('path');
const boards = require('./src/api/boards.json');
const emergencyPictograms = require('./src/common/communicationSupport/emergencyPictograms.json');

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

const updates = require('./src/common/communicationSupport/reviewedPictureUpdates.json');
const reviewedCore = require('./src/api/corePicSeePal.json').map(board => ({
  tiles: board.tiles.filter(tile => updates[tile.id])
}));
const boardImages = mapImagesToGlobs([...boards.advanced, ...reviewedCore], buildPrefix);

module.exports = {
  stripPrefix: buildPrefix,
  staticFileGlobs: [
    `${buildPrefix}*.html`,
    `${buildPrefix}manifest.json`,
    `${buildPrefix}police-filing.png`,
    `${buildPrefix}audio/ask-price.wav`,
    `${buildPrefix}audio/ask-item-price.wav`,
    `${buildPrefix}audio/ask-total-price.wav`,
    `${buildPrefix}static/**/!(*map*)`,
    ...['me', 'you', 'no', 'water'].map(name => buildPath + '/symbols/arasaac/' + name + '.png'),
    ...Object.values(emergencyPictograms).map(image => `${buildPath}${image}`),
    `${buildPrefix}symbols/mulberry/tuyujia-b1-*.png`,
    `${buildPrefix}symbols/tuyujia/hold-phone.svg`,
    `${buildPrefix}symbols/tuyujia/hand-to-me.svg`,
    `${buildPrefix}symbols/mulberry/telephone_mobile_,_to.svg`,
    ...['first', 'next', 'toilet_,_go_to_the', 'confused_lady', 'left_hand', 'right_hand', 'tea', 'water']
      .map(name => `${buildPrefix}symbols/mulberry/${name}.svg`),
    `${buildPrefix}symbols/arasaac/i_am_pain.png`,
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
    }
  ],
  navigateFallback: '/index.html',
  // A direct navigation to release metadata must also reach the host.
  navigateFallbackWhitelist: [/^\/(?!version\.json$|service-worker\.js$)/],
  dontCacheBustUrlsMatching: /\.\w{8}\./,
  dynamicUrlToDependencies: {
    '/': [`${buildPrefix}index.html`]
  },
  swFilePath: `${buildPrefix}service-worker.js`
};
