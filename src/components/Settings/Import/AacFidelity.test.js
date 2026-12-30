import JSZip from 'jszip';
import JSZipUtils from 'jszip-utils';
import { openboardExportManyAdapter } from '../Export/Export.helpers';
import {
  importConvertedAacDocuments,
  obzImportAdapter
} from './Import.helpers';
import { createBoardImportReview } from './Import.review';
import API from '../../../api';
import { ImportContainer } from './Import.container';
import boardReducer from '../../Board/Board.reducer';
import { addBoards } from '../../Board/Board.actions';

jest.unmock('react-intl');
jest.mock('pdfmake/build/pdfmake', () => ({ vfs: {} }));
jest.mock('../../../vfs_fonts', () => ({ pdfMake: { vfs: {} } }));
jest.mock('../../../store', () => ({ getStore: jest.fn() }));
jest.mock('file-saver', () => ({ saveAs: jest.fn() }));
jest.mock('jszip-utils', () => ({ getBinaryContent: jest.fn() }));
jest.mock('../../../api', () => ({ uploadFromDataURL: jest.fn() }));

const opts = { includeConflicts: true, deferMediaUpload: true };
const intl = { locale: 'zh-CN', formatMessage: ({ id }) => id };
const web = {
  importDocuments: docs =>
    importConvertedAacDocuments(JSON.parse(JSON.stringify(docs)), [], opts),
  review: createBoardImportReview,
  apply: async (review, boards) => {
    let state = { boards, syncMeta: {} };
    const container = new ImportContainer({
      boards,
      intl,
      userData: {},
      currentCommunicator: { boards: boards.map(b => b.id) },
      addBoards: incoming => {
        state = boardReducer(state, addBoards(incoming));
      },
      pushCommunicator: async () => {},
      switchBoard: () => {},
      showNotification: () => {}
    });
    await container.confirmImportReview(review);
    return state.boards;
  },
  archive: async boards => {
    const bytes = await openboardExportManyAdapter(boards, intl);
    const original = URL.createObjectURL;
    try {
      URL.createObjectURL = () => 'blob:local-test';
      JSZipUtils.getBinaryContent.mockImplementationOnce((_, cb) =>
        cb(null, bytes)
      );
      const zip = await JSZip.loadAsync(bytes);
      const manifest = JSON.parse(
        await zip.file('manifest.json').async('string')
      );
      const paths = Object.values(manifest.paths.images);
      const imported = await obzImportAdapter(
        new File([bytes], 'test.obz'),
        intl,
        [],
        opts
      );
      return { boards: imported, paths };
    } finally {
      if (original) URL.createObjectURL = original;
      else delete URL.createObjectURL;
    }
  }
};

// The extended offline run uses the paired API's installed native SQLite
// driver. Regular Web tests below do not depend on a second checkout.
// Node 22.17+, TYJ_AAC_API=<paired CBoard API checkout with installed deps>,
// TYJ_AAC_REPORT=<existing local output directory>. Use the normal watchdog
// with CRACO test --ci --watchAll=false --maxWorkers=2 --runTestsByPath
// src/components/Settings/Import/AacFidelity.test.js.
// TYJ_AAC_MODE=inject must fail on both invariants. Then verify (default)
// runs 1000 independent seeds per format. smoke uses five seeds. baseline
// also checks the unextended third-party writer and is expected to fail.
if (process.env.TYJ_AAC_API) {
  for (const format of ['accent', 'touchchat']) {
    test(
      'T07 offline ' + format,
      async () => {
        const builtin = process.getBuiltinModule;
        if (!process.env.TYJ_AAC_REPORT)
          throw Error('Missing local T07 report directory');
        const path = builtin('node:path');
        const load = builtin('node:module').createRequire(
          path.resolve('package.json')
        );
        const apiRoot = path.resolve(process.env.TYJ_AAC_API);
        const sharp = builtin('node:module').createRequire(
          path.join(apiRoot, 'package.json')
        )('sharp');
        const run = load('./scripts/aac-fidelity/check.cjs');
        const mode = process.env.TYJ_AAC_MODE || 'verify';
        const report = path.resolve(
          process.env.TYJ_AAC_REPORT,
          mode + '-' + format + '.json'
        );
        const socket = builtin('node:net').Socket.prototype;
        const original = socket.connect;
        const BrowserImage = window.Image;
        let requests = 0;
        const offline = () => {
          requests++;
          throw Error('T07 network denied');
        };
        const xhr = jest
          .spyOn(XMLHttpRequest.prototype, 'open')
          .mockImplementation(offline);
        try {
          socket.connect = offline;
          // jsdom has no raster decoder. Back the production onload/onerror
          // contract with an actual full decode, not a simulated success.
          window.Image = class {
            set src(uri) {
              sharp(Buffer.from(uri.split(',')[1], 'base64'))
                .raw()
                .toBuffer({ resolveWithObject: true })
                .then(
                  ({ info }) => {
                    this.naturalWidth = info.width;
                    this.naturalHeight = info.height;
                    if (this.onload) this.onload();
                  },
                  () => {
                    if (this.onerror) this.onerror();
                  }
                );
            }
          };
          const result = await run({ format, apiRoot, mode, report, web });
          expect(result.groups).toBe(
            { inject: 1, smoke: 5, baseline: 1000, verify: 1000 }[mode]
          );
        } finally {
          socket.connect = original;
          xhr.mockRestore();
          window.Image = BrowserImage;
          expect(API.uploadFromDataURL).not.toHaveBeenCalled();
          expect(requests).toBe(0);
        }
      },
      // On slow disks the native SQLite writer alone can take over 15 minutes
      // for 1,000 boards. Keep the default budget for every other run.
      format === 'touchchat' &&
      (process.env.TYJ_AAC_MODE || 'verify') === 'verify' &&
      process.env.TYJ_AAC_SLOW_DISK === '1'
        ? 1800000
        : 900000
    );
  }
}

const png = 'data:image/png;base64,';
const blue =
  png +
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGMQClsAAAGGAQmgNqejAAAAAElFTkSuQmCC';
const green =
  png +
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGMQaQ4DAAGcAO4/79R5AAAAAElFTkSuQmCC';

test('same labels on one or more boards cannot overwrite custom OBZ pictures', async () => {
  const make = (id, images) => ({
    id,
    name: '饮料',
    tiles: images.map((image, i) => ({
      id: String(i + 1),
      label: '水/杯',
      image
    }))
  });
  const { boards, paths } = await web.archive([
    make('one', [blue, green]),
    make('two', [green])
  ]);
  expect(new Set(paths).size).toBe(3);
  paths.forEach(name => expect(name).toMatch(/^images\/[a-z0-9]+\.png$/i));
  expect(boards.find(b => b.id === 'one').tiles.map(t => t.image)).toEqual([
    blue,
    green
  ]);
  expect(boards.find(b => b.id === 'two').tiles[0].image).toBe(green);
  expect(API.uploadFromDataURL).not.toHaveBeenCalled();
});

test('legacy slash-prefixed paths find the original normalized ZIP entry', async () => {
  const zip = new JSZip();
  zip.file(
    'boards/old.obf',
    JSON.stringify({
      id: 'old',
      name: 'Old',
      format: 'open-board-0.1',
      grid: { rows: 1, columns: 1, order: [['drink']] },
      buttons: [{ id: 'drink', label: 'Drink', image_id: 'i1' }],
      images: [
        { id: 'i1', path: '/custom/old/Drink.png', content_type: 'image/png' }
      ]
    })
  );
  zip.file('images//custom/old/Drink.png', blue.slice(png.length), {
    base64: true
  });
  const bytes = await zip.generateAsync({ type: 'blob' });
  const original = URL.createObjectURL;
  try {
    URL.createObjectURL = () => 'blob:offline';
    JSZipUtils.getBinaryContent.mockImplementationOnce((_, cb) =>
      cb(null, bytes)
    );
    const imported = await obzImportAdapter(
      new File([bytes], 'old.obz'),
      intl,
      [],
      opts
    );
    expect(imported[0].tiles[0].image).toBe(blue);
  } finally {
    if (original) URL.createObjectURL = original;
    else delete URL.createObjectURL;
  }
});

test('broken and ambiguous AAC pictures cannot replace a local photo or drop a key', async () => {
  const images = [
    { id: 'short', url: blue.slice(0, 46) },
    { id: 'duplicate', url: blue },
    { id: 'duplicate', url: green },
    { id: 'invalid', url: png + '!!!!' },
    { id: 'bad-body', url: blue.replace('SUhEUg', 'AAAAAA') },
    { id: 'ok', url: green }
  ];
  const buttons = [
    'missing',
    'short',
    'duplicate',
    'invalid',
    'bad-body',
    'ok'
  ].map(id => ({ id, label: id, image_id: id }));
  const board = { id: 'daily', buttons, images };
  const existing = {
    id: 'mine',
    prevId: 'daily',
    tiles: [{ id: 'missing', image: blue }]
  };
  const BrowserImage = window.Image;
  const decoded = [];
  // The ordinary jsdom run checks that a decode error is handled. The
  // extended test uses a real decoder for every generated PNG and JPEG.
  try {
    window.Image = class {
      set src(uri) {
        decoded.push(uri);
        this.naturalWidth = this.naturalHeight = 1;
        if (uri === green) this.onload();
        else this.onerror();
      }
    };
    const imported = await importConvertedAacDocuments(
      {
        sourceFormat: 'touchchat',
        documents: [{ board, path: 'boards/daily.obf' }]
      },
      [existing],
      opts
    );
    expect(imported[0].tiles.map(t => t.label)).toEqual(
      buttons.map(b => b.label)
    );
    expect(imported[0].tiles.map(t => t.image || null)).toEqual([
      null,
      null,
      null,
      null,
      null,
      green
    ]);
    expect(decoded).toEqual([images[4].url, green]);
    expect(imported.importDiagnostics.aacWarnings).toHaveLength(1);
    const review = web.review({ boards: imported, existingBoards: [existing] });
    expect(review.canApply).toBe(false);
    expect(review.applicableBoards).toEqual([]);
    expect(existing.tiles[0].image).toBe(blue);
    expect(API.uploadFromDataURL).not.toHaveBeenCalled();
  } finally {
    window.Image = BrowserImage;
  }
});
test('NuVoice activity stores PNG chunks in the file, with links independent of labels', () => {
  const mti = require('../../../../scripts/aac-fidelity/accent.cjs');
  const board = {
    name: 'Cards',
    tiles: [
      { id: '1', label: 'Drink', image: blue },
      { id: '2', label: 'Drink', image: green }
    ]
  };
  const file = mti.encode(board);
  expect(file.equals(mti.encode(board))).toBe(true);
  const decoded = mti.decode(Buffer.from(file)).documents[0].board;
  expect(
    decoded.buttons.map(b => decoded.images.find(i => i.id === b.image_id).url)
  ).toEqual([blue, green]);
  expect(() => mti.decode(file.subarray(0, file.length - 1))).toThrow();
  expect(() =>
    mti.encode({ ...board, tiles: [board.tiles[0], board.tiles[0]] })
  ).toThrow();
});
