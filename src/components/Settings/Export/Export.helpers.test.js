import JSZip from 'jszip';
import { getCboardOpenBoardExtensions } from './openBoardExtensions';
import { boardToOBF, openboardExportManyAdapter } from './Export.helpers';

jest.mock('pdfmake/build/pdfmake', () => ({ vfs: {} }));
jest.mock('../../../vfs_fonts', () => ({ pdfMake: { vfs: {} } }));
jest.mock('../../../store', () => ({ getStore: jest.fn() }));
jest.mock('file-saver', () => ({ saveAs: jest.fn() }));

jest.mock('jszip-utils', () => ({ getBinaryContent: jest.fn() }));
jest.mock('../../../api', () => ({ uploadFromDataURL: jest.fn() }));

for (const format of ['obf', 'obz']) {
  test('W20 ' + format + ' preserves identity, Unicode, speech and fixed layout', () =>
    require('../../../testProperty')(format === 'obf' ? 20108 : 20109, 24,
      pick => Array.from({ length: 1 + pick(4) }, () => ['水', 'a&b', '🥛', '引"号', 'é'][pick(5)]),
      async labels => {
        if (!labels.length) return; // An empty board has no export document.
        const { obfImportAdapter, obzImportAdapter } = require('../Import/Import.helpers');
        const tiles = labels.map((label, i) => ({ id: 't' + i, label, vocalization: '说' + label }));
        const grid = { rows: 1, columns: tiles.length, order: [tiles.map(t => t.id).reverse()] };
        const board = { id: 'daily', name: '日常', isFixed: true, grid, tiles };
        const intl = { locale: 'zh-CN', formatMessage: ({ id }) => id };
        let result;
        if (format === 'obf') {
          const { obf } = await boardToOBF({ daily: board }, board, intl, { embed: true });
          result = await obfImportAdapter(new File([JSON.stringify(obf)], 'a.obf'), {}, []);
        } else {
          const bytes = await openboardExportManyAdapter([board], intl);
          require('jszip-utils').getBinaryContent.mockImplementation((url, cb) => cb(null, bytes));
          const original = URL.createObjectURL;
          try {
            URL.createObjectURL = jest.fn(() => 'blob:fixture');
            result = await obzImportAdapter(new File([bytes], 'a.obz'), {}, []);
          } finally {
            if (original) URL.createObjectURL = original;
            else delete URL.createObjectURL;
          }
        }
        expect(result).toHaveLength(1);
        expect(result[0]).toMatchObject({ id: 'daily', name: '日常', grid });
        expect(result[0].tiles).toHaveLength(tiles.length);
        tiles.forEach(t => expect(result[0].tiles).toContainEqual(expect.objectContaining(t)));
      }), 30000);
}

describe('Open Board communication metadata export', () => {
  test('exports neutral matching and curation fields as CBoard extensions', () => {
    const result = getCboardOpenBoardExtensions({
      communicationSynonyms: '大夫',
      communicationRelatedTerms: '医院,护士',
      communicationExcludeTokens: '博士',
      communicationCategory: 'medical'
    });

    expect(result).toEqual({
      ext_cboard_communication_synonyms: '大夫',
      ext_cboard_communication_related_terms: '医院,护士',
      ext_cboard_communication_exclude_tokens: '博士',
      ext_cboard_communication_category: 'medical'
    });
  });

  test('exports personalized tile recordings through standard OBF sound fields', async () => {
    const board = {
      id: 'daily-needs',
      name: '日常需求',
      isFixed: true,
      grid: {
        rows: 1,
        columns: 1,
        order: [['water']]
      },
      tiles: [
        {
          id: 'water',
          label: '喝水',
          sound: 'data:audio/mpeg;base64,SUQz'
        }
      ]
    };
    const intl = {
      locale: 'zh-CN',
      formatMessage: ({ id }) => id
    };

    const embedded = await boardToOBF({ [board.id]: board }, board, intl, {
      embed: true
    });
    const archived = await boardToOBF({ [board.id]: board }, board, intl, {
      embed: false
    });
    const embeddedSound = embedded.obf.sounds[0];
    const archivedSound = archived.obf.sounds[0];
    const archivedBinary = Object.values(archived.sounds)[0];

    expect(embedded.obf.buttons[0].sound_id).toBe(embeddedSound.id);
    expect(embeddedSound).toEqual(
      expect.objectContaining({
        data: 'data:audio/mpeg;base64,SUQz',
        content_type: 'audio/mpeg'
      })
    );
    expect(embeddedSound.path).toBeUndefined();
    expect(archived.obf.buttons[0].sound_id).toBe(archivedSound.id);
    expect(archivedSound.path).toMatch(/^sounds\/sound_.+\.mp3$/);
    expect(archivedBinary.path).toBe(archivedSound.path);
    expect(archivedBinary.ab.byteLength).toBe(3);
  });

  test('omits device media from OBZ and preserves the original expression', async () => {
    const board = {
      id: 'daily-needs',
      name: '日常需求',
      tiles: [
        {
          id: 'water',
          label: '不要喝水',
          image: 'data:image/jpeg;base64,cHJpdmF0ZS1waG90bw==',
          sound: 'data:audio/mpeg;base64,SUQz',
          localOnly: true,
          privateNote: 'fixture-identity'
        }
      ]
    };
    const content = await openboardExportManyAdapter([board], {
      locale: 'zh-CN',
      formatMessage: ({ id }) => id
    });
    const archive = await JSZip.loadAsync(content);
    const manifest = JSON.parse(
      await archive.file('manifest.json').async('text')
    );
    const boardDocument = JSON.parse(
      await archive.file('boards/daily-needs.obf').async('text')
    );
    expect(boardDocument.buttons[0].label).toBe('不要喝水');
    expect(boardDocument.buttons[0].sound_id).toBeUndefined();
    expect(boardDocument.buttons[0].image_id).toBeUndefined();
    expect(boardDocument.sounds).toEqual([]);
    expect(boardDocument.images).toEqual([]);
    expect(Object.keys(manifest.paths.sounds || {})).toHaveLength(0);
    expect(Object.keys(archive.files).some(name => /^(sounds|images)\//.test(name))).toBe(false);
    expect(JSON.stringify(boardDocument)).not.toMatch(/fixture-identity|cHJpdmF0ZS1waG90bw|SUQz/);
  });
});

test('single board download keeps Unicode without filename punctuation', async () => {
  const name = '喝水/\\:*?"<>|家人';
  await require('./Export.helpers').openboardExportOneAdapter(
    { id: 'daily', name, tiles: [{ id: 't', label: '水' }] },
    { locale: 'zh-CN', formatMessage: ({ id }) => id }
  );
  expect(require('file-saver').saveAs.mock.calls.at(-1)[1]).toMatch(/喝水家人 board\.obf$/);
});

test('all-board export writes labeled boards and a valid manifest root', async () => {
  const { ExportContainer } = require('./Export.container');
  const { saveAs } = require('file-saver');
  saveAs.mockClear();
  const boards = ['root', 'daily'].map(id => ({
    id, name: id, tiles: [{ id: 'a', label: '水' }]
  }));
  const intl = { locale: 'zh-CN', formatMessage: ({ id }) => id };
  const view = new ExportContainer({ boards, intl, showNotification: jest.fn() });
  await view.handleExportClick('openboard', '', 16, jest.fn());
  const zip = await JSZip.loadAsync(saveAs.mock.calls[0][0]);
  const manifest = JSON.parse(await zip.file('manifest.json').async('string'));
  expect(Object.keys(manifest.paths.boards)).toEqual(['root', 'daily']);
  expect(zip.file(manifest.root)).toBeTruthy();
});
jest.mock('./Export.messages', () => ({ boardDownloaded: {}, boardDownloadError: {} }));
