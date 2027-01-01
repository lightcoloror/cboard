import { pdfExportAdapter } from './nativePrint';
import JSZip from 'jszip';
import axios from 'axios';
import moment from 'moment';
import { saveAs } from 'file-saver';
import {
  EXPORT_CONFIG_BY_TYPE,
  CBOARD_OBF_CONSTANTS,
  CBOARD_COLUMNS,
  CBOARD_ZIP_OPTIONS
} from './Export.constants';
import {
  isAndroid,
  isCordova,
  isIOS,
  requestCvaWritePermissions,
  writeCvaFile
} from '../../../cordova-util';
import * as _ from 'lodash';
import mime from 'mime-types';
import mongoose from 'mongoose';
import { getCboardOpenBoardExtensions } from './openBoardExtensions';


function getOBFButtonProps(tile = {}, intl) {
  const button = getCboardOpenBoardExtensions(tile);

  const label = tile.label || tile.labelKey || '';
  button.label = label.length ? intl.formatMessage({ id: label }) : label;

  if (tile.action) {
    button.action = tile.action;
  }

  if (tile.vocalization) {
    button.vocalization = tile.vocalization;
  }

  if (tile.borderColor) {
    button['border_color'] = tile.borderColor;
  }

  if (tile.backgroundColor) {
    button['background_color'] = tile.backgroundColor;
  }

  return button;
}

function getBase64Media(base64Str = '') {
  const [prefix, base64Data] = base64Str.split(',');
  const contentType = prefix.split(':')[1].split(';')[0];
  const byteString = atob(base64Data);

  // https://gist.github.com/fupslot/5015897
  const ab = new ArrayBuffer(byteString.length);
  const ia = new Uint8Array(ab);
  for (var i = 0; i < byteString.length; i++) {
    ia[i] = byteString.charCodeAt(i);
  }

  return {
    ab,
    data: base64Str,
    content_type: contentType
  };
}

function getSoundExtension(contentType) {
  const normalized = String(contentType || '')
    .split(';')[0]
    .trim()
    .toLocaleLowerCase();
  const extensionByType = {
    'audio/aac': 'aac',
    'audio/mp4': 'm4a',
    'audio/mpeg': 'mp3',
    'audio/mp3': 'mp3',
    'audio/ogg': 'ogg',
    'audio/wav': 'wav',
    'audio/webm': 'webm',
    'audio/x-m4a': 'm4a',
    'audio/x-wav': 'wav'
  };
  return extensionByType[normalized] || mime.extension(normalized) || 'mp3';
}

export async function getDataUri(url) {
  try {
    const result = await axios({
      method: 'get',
      url,
      responseType: 'arraybuffer'
    });

    // Convert the array buffer to a Base64-encoded string.
    const encodedImage = btoa(
      new Uint8Array(result.data).reduce(
        (data, byte) => data + String.fromCharCode(byte),
        ''
      )
    );
    const contentType = result.headers['content-type'];

    return {
      ab: result.data,
      content_type: contentType,
      data: `data:${contentType};base64,${encodedImage}`
    };
  } catch (e) {
    console.error(`Failed to get media at ${url}.`, e);
  }
}

/**
 * Generate the contents of an OBF file for a single board, and get the
 * associated images.
 *
 * @param boardsMap A map of boards by id.
 * @param board The board to export.
 * @param intl
 * @param embed Whether or not to embed images directly in the OBF file. Should
 *              be true when we're exporting a single board, as we won't generate
 *              an OBZ archive.
 */
export async function boardToOBF(
  boardsMap,
  board = {},
  intl,
  { embed = false, publicMediaOnly = false }
) {
  if (!Array.isArray(board.tiles)) {
    return { obf: null, images: null, sounds: null };
  }
  const columns =
    board.isFixed && board.grid ? board.grid.columns : CBOARD_COLUMNS;

  const images = {};
  const fetchedImages = {};
  const sounds = {};
  const fetchedSounds = {};
  const grid =
    board.isFixed && board.grid && board.grid.order
      ? board.grid.order.map(row => row.slice())
      : board.tiles.length ? new Array(Math.ceil(board.tiles.length / columns)) : [Array(columns).fill(null)];
  let currentRow = 0;
  const buttons = await Promise.all(
    board.tiles.map(async (tile, i) => {
      if (tile) {
        if (!board.isFixed) {
          currentRow =
            i >= (currentRow + 1) * columns ? currentRow + 1 : currentRow;
          grid[currentRow] = grid[currentRow] || [];
          grid[currentRow].push(tile.id);
        }

        const button = {
          id: tile.id,
          ...getOBFButtonProps(tile, intl)
        };

        if (tile.image && (!publicMediaOnly || (
          !tile.localOnly && !tile.private && tile.scope !== 'device-private' &&
          /^\/(?:symbols\/(?:mulberry|arasaac|cboard|tuyujia|picom|jellow)\/)\S+\.(?:svg|png|jpe?g|webp)$/i.test(tile.image) &&
          !/[?#%\\]/.test(tile.image) && !tile.image.split('/').includes('..')
        ))) {
          // Cordova path cannot be absolute
          const image =
            isCordova() && tile.image && tile.image.search('/') === 0
              ? `.${tile.image}`
              : tile.image;

          let imageResponse = null;
          try {
            imageResponse = image.startsWith('data:')
              ? getBase64Media(image)
              : await getDataUri(image);
          } catch (err) {
            console.warn(`Skipping image for tile ${tile.id}.`, err);
          }

          if (imageResponse) {
            // One key per asset. Labels are neither unique nor safe ZIP paths.
            // The OBF, manifest and physical ZIP entry must use the same name.
            const imageID = new mongoose.Types.ObjectId().toString();
            const extension =
              mime.extension(imageResponse['content_type']) || 'bin';
            const path = 'images/' + imageID + '.' + extension;
            fetchedImages[imageID] = _.defaults({ path }, imageResponse);
            button['image_id'] = imageID;
            images[imageID] = {
              id: imageID,
              // If images are embedded and we're generating a single OBF
              // file, the path is unnecessary.
              path: embed ? undefined : path,
              data: embed ? imageResponse.data : undefined,
              content_type: imageResponse['content_type'],
              width: 300,
              height: 300
            };
          }
        }

        if (!publicMediaOnly && tile.sound && tile.sound.length) {
          const sound = tile.sound;
          let soundResponse = null;
          try {
            soundResponse = sound.startsWith('data:')
              ? getBase64Media(sound)
              : await getDataUri(sound);
          } catch (err) {
            console.warn(`Could not embed sound for tile ${tile.id}.`, err);
          }

          if (soundResponse || /^https:\/\//i.test(sound)) {
            const soundID = new mongoose.Types.ObjectId().toString();
            const extension = getSoundExtension(
              soundResponse && soundResponse['content_type']
            );
            const path = `sounds/sound_${soundID}.${extension}`;
            button['sound_id'] = soundID;
            sounds[soundID] = {
              id: soundID,
              path: embed || !soundResponse ? undefined : path,
              data: embed && soundResponse ? soundResponse.data : undefined,
              url: sound.startsWith('data:') ? undefined : sound,
              content_type: soundResponse && soundResponse['content_type']
            };
            if (soundResponse) {
              fetchedSounds[soundID] = {
                path,
                ...soundResponse
              };
            }
          }
        }

        if (tile.loadBoard && boardsMap[tile.loadBoard]) {
          const loadBoardData = boardsMap[tile.loadBoard];
          button['load_board'] = {
            name: loadBoardData.nameKey
              ? intl.formatMessage({ id: loadBoardData.nameKey })
              : '',
            path: `boards/${tile.loadBoard}.obf`
          };
        }

        return button;
      }
    })
  );

  if (grid.length >= 1 && Array.isArray(grid[grid.length - 1])) {
    const lastGridRowDiff = columns - grid[grid.length - 1].length;
    if (lastGridRowDiff > 0) {
      const emptyButtons = new Array(lastGridRowDiff).map(() => null);
      grid[grid.length - 1] = grid[grid.length - 1].concat(emptyButtons);
    }

    const obf = {
      format: 'open-board-0.1',
      id: board.id,
      locale: intl.locale,
      name: board.name,
      url: `${CBOARD_OBF_CONSTANTS.URL}${board.id}`,
      license: CBOARD_OBF_CONSTANTS.LICENSE,
      images: Object.values(images),
      buttons,
      sounds: Object.values(sounds),
      grid: {
        rows: grid.length,
        columns: columns,
        order: grid
      },
      description_html: board.nameKey
        ? intl.formatMessage({ id: board.nameKey })
        : ''
    };

    Object.assign(
      obf,
      getCboardOpenBoardExtensions(board, { includeFalsy: true })
    );

    return {
      obf,
      images: fetchedImages,
      sounds: fetchedSounds
    };
  } else {
    return { obf: null, images: null, sounds: null };
  }
}

const getDatetimePrefix = () => moment().format('YYYY-MM-DD_HH-mm-ss-');

/**
 * Export one or several boards in the Open Board Format. If we specifically
 * want to export a single board, we generate a single OBF file, otherwise
 * we generate an OBZ archive.
 *
 * @param boardOrBoards A board, or an array of boards.
 * @param intl
 * @returns {Promise<void>} Nothing.
 */
export async function openboardExportAdapter(boardOrBoards, intl) {
  return _.isArray(boardOrBoards)
    ? openboardExportManyAdapter(boardOrBoards, intl)
    : openboardExportOneAdapter(boardOrBoards, intl);
}

export async function openboardExportOneAdapter(board, intl) {
  const { obf } = await boardToOBF({ [board.id]: board }, board, intl, {
    embed: true, publicMediaOnly: true
  });
  const content = new Blob([JSON.stringify(obf, null, 2)], {
    type: 'application/json'
  });

  if (content) {
    const safeName = Array.from(String(board.name || ''))
      .filter(ch => ch.charCodeAt(0) >= 32 && !'/\\:*?"<>|'.includes(ch))
      .join('').trim().replace(/[. ]+$/, '');
    const prefix = getDatetimePrefix() + (safeName || 'board') + ' ';
    if (isAndroid() || isIOS()) {
      requestCvaWritePermissions();
      writeCvaFile('Download/' + prefix + 'board.obf', content);
    } else {
      saveAs(content, prefix + 'board.obf');
    }
  }
}

export async function openboardExportManyAdapter(boards = [], intl) {
  const boardsLength = boards.length;
  const boardsForManifest = {};
  const imagesMap = {};
  const soundsMap = {};
  const zip = new JSZip();

  const boardsMap = boards.reduce((prev, current) => {
    prev[current.id] = current;
    return prev;
  }, {});

  for (let i = 0; i < boardsLength; i++) {
    const board = boards[i];
    const boardMapFilename = `boards/${board.id}.obf`;
    const result = await boardToOBF(boardsMap, board, intl, { embed: false, publicMediaOnly: true });

    const { obf, images, sounds } = result;
    if (!obf) throw new Error('Missing board document');

    zip.file(boardMapFilename, JSON.stringify(obf, null, 2));

    const imagesKeys = Object.keys(images);
    imagesKeys.forEach(key => {
      const image = images[key];
      const imageFilename = image.path;
      zip.file(imageFilename, image.ab);
      imagesMap[key] = imageFilename;
    });

    const soundsKeys = Object.keys(sounds);
    soundsKeys.forEach(key => {
      const sound = sounds[key];
      zip.file(sound.path, sound.ab);
      soundsMap[key] = sound.path;
    });

    boardsForManifest[board.id] = boardMapFilename;
  }

  if (!boardsLength) throw new Error('No boards to export');
  const root = boardsForManifest.root
    ? boardsForManifest.root
    : boardsForManifest[Object.keys(boardsMap)[0]];

  const manifest = {
    format: 'open-board-0.1',
    root,
    paths: {
      boards: boardsForManifest,
      images: imagesMap,
      sounds: soundsMap
    }
  };

  zip.file('manifest.json', JSON.stringify(manifest, null, 2));

  const content = await zip.generateAsync(CBOARD_ZIP_OPTIONS);
  if (content) {
    let prefix = getDatetimePrefix();
    if (boards.length === 1) {
      prefix = prefix + boards[0].name + ' ';
    } else {
      prefix = prefix + 'boardsset ';
    }
    if (isAndroid() || isIOS()) {
      requestCvaWritePermissions();
      const name =
        'Download/' + prefix + EXPORT_CONFIG_BY_TYPE.openboard.filename;
      writeCvaFile(name, content);
    } else {
      saveAs(content, prefix + EXPORT_CONFIG_BY_TYPE.openboard.filename);
    }
  }
  return content;
}

/**
 * For a given board, get the board and its subfolders. For example,
 * for the following structure and the root board A:
 *
 *     A
 *    / \
 *   B  C
 *     / \
 *    D   E
 *
 * The output should contain boards A, B, C, D, and E.
 *
 * @param allBoards An array of boards.
 * @param rootBoardId The id of the "main" board that we want to export.
 * @returns {Array<Object>} The board and its subfolders.
 */
function getNestedBoards(allBoards, rootBoardId) {
  const boardsMap = _.fromPairs(_.map(allBoards, b => [b.id, b]));

  const unseen = [rootBoardId];
  const nestedBoardIds = [rootBoardId];

  while (!_.isEmpty(unseen)) {
    const curr = unseen.pop();
    const tiles = _.get(boardsMap[curr], 'tiles');
    _.forEach(tiles, tile => {
      const id = tile.loadBoard;
      // The second check is necessary to handle cycles (for example,
      // A -> B -> A).
      if (id && !_.includes(nestedBoardIds, id)) {
        nestedBoardIds.push(id);
        unseen.push(id);
      }
    });
  }

  return _.map(nestedBoardIds, id => boardsMap[id]);
}

export async function cboardExportAdapter(allBoards = [], board) {
  const boards = board ? getNestedBoards(allBoards, board.id) : allBoards;

  const jsonData = new Blob([JSON.stringify(boards)], {
    type: 'text/json;charset=utf-8;'
  });

  if (jsonData) {
    let prefix = getDatetimePrefix();
    if (boards.length === 1) {
      prefix = prefix + boards[0].name + ' ';
    } else {
      prefix = prefix + 'boardsset ';
    }
    if (isAndroid() || isIOS()) {
      requestCvaWritePermissions();
      const name = 'Download/' + prefix + EXPORT_CONFIG_BY_TYPE.cboard.filename;
      writeCvaFile(name, jsonData).catch(error => {
        console.error(error);
      });
    }
    // TODO: Can we use `saveAs` here, like in the other adapters?
    // IE11 & Edge
    if (navigator.msSaveBlob) {
      navigator.msSaveBlob(
        jsonData,
        prefix + EXPORT_CONFIG_BY_TYPE.cboard.filename
      );
    } else {
      // In FF link must be added to DOM to be clicked
      const link = document.createElement('a');
      link.href = window.URL.createObjectURL(jsonData);
      link.setAttribute(
        'download',
        prefix + EXPORT_CONFIG_BY_TYPE.cboard.filename
      );
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    }
  }
}

export { pdfExportAdapter };
const exportHelpers = {
  openboardExportAdapter,
  cboardExportAdapter,
  pdfExportAdapter
};

export default exportHelpers;
