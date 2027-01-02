import fs from 'fs';
import path from 'path';
import { BoardContainer } from '../../components/Board/Board.container';
import { createPersistenceContext } from '../../reducers';
import { DEFAULT_BOARDS } from '../../helpers';
import zh from '../../translations/zh-CN.communication';
import { searchExpressionPictograms } from './expressionPictogramSearch';
import { createExpressionPlaybackFrames } from './expressionPlayback';
import { getEmergencyCommunicationPhrase } from './emergencyCommunication';
import { resolveCommunicationTileLabel } from './resolvers';
import { createCommunicationOutputFromMatches, matchTextToCommunicationTiles } from './symbolMatching';
import updates from './reviewedPictureUpdates.json';

jest.mock('ogv', () => ({ OGVLoader: { base: '' }, OGVPlayer: jest.fn() }));
jest.mock('dom-to-image', () => ({}));
jest.mock('../../components/Board/Board.component', () => () => null);

const { advanced, picSeePal } = DEFAULT_BOARDS;
const intl = { messages: zh, formatMessage: ({ id }) => zh[id] || id };
const care = '/symbols/arasaac/picinterpreter-care';
const cases = [
  ['冷饮', 'tuyujia-builtin-cold-drink', '/symbols/picom/63000.png', '冷饮'],
  ['冷水', 'tuyujia-builtin-cold-water', '/symbols/tuyujia/cold-water.svg', '冷水'],
  ['冰水', 'tuyujia-builtin-ice-water', '/symbols/tuyujia/ice-water.svg', '冰水'],
  ['洗脸', 'tuyujia-builtin-wash-face', '/symbols/picom/59359.png', '洗脸'],
  ['不舒服', 'pi-home-uncomfortable', '/symbols/tuyujia/uncomfortable.svg', '我不舒服'],
  ['叫医生', 'pi-home-call-doctor', '/symbols/tuyujia/call-doctor.svg', '请叫医生'],
  ['叫家人', 'pi-home-call-family', '/symbols/tuyujia/call-family.svg', '请叫家人'],
  ['护士', 'S1SiXR9TXcFZ', '/symbols/jellow/6308.png', '护士']
];

function expectCurrentEntrypoints(defaults, term, id, image, vocalization) {
  const tiles = defaults.flatMap(board => board.tiles);
  const related = tiles.filter(tile => tile.id === id ||
    (id.startsWith('pi-home-') && tile.id === id.replace('pi-home-', 'pi-quick-')));
  expect(related.length).toBeGreaterThan(0);
  for (const tile of related) {
    expect(tile.image).toBe(image);
    const label = resolveCommunicationTileLabel(tile, intl);
    const props = {
      intl, output: [], navigationSettings: {},
      clickSymbol: jest.fn(), changeOutput: jest.fn(), speak: jest.fn()
    };
    new BoardContainer(props).handleTileClick(tile);
    expect(props.changeOutput).toHaveBeenCalledWith([expect.objectContaining({ id: tile.id, image })]);
    expect(props.speak).toHaveBeenCalledWith(vocalization);
    expect(createExpressionPlaybackFrames([{ ...tile, label }])).toEqual([
      { type: 'speech', text: vocalization }
    ]);
  }

  const boards = [...defaults, ...picSeePal];
  const { matches } = matchTextToCommunicationTiles(term, boards, { intl });
  const displayOutput = createCommunicationOutputFromMatches(matches, { preserveAutomaticSource: true });
  if (term === '叫医生' || term === '叫家人') {
    const expectedPersonImage =
      term === '叫医生'
        ? '/symbols/mulberry/doctor_1a.svg'
        : '/symbols/mulberry/family.svg';
    expect(matches).toHaveLength(2);
    expect(matches[0].tile.tile.image).toBe('/symbols/mulberry/call_out_,_to.svg');
    expect(matches[1].tile.tile.image).toBe(expectedPersonImage);
    expect(displayOutput.map(item => item.vocalization).join('')).toBe(term);
    expect(
      createExpressionPlaybackFrames(displayOutput)
        .map(f => f.text)
        .join('')
        .replace(/\s+/g, '')
    ).toBe(term);
  } else {
    expect(matches).toHaveLength(1);
    expect(matches[0].tile.tile).toMatchObject({ id, image });
    expect(displayOutput[0]).toMatchObject({ id, image, vocalization: term });
    expect(createExpressionPlaybackFrames(displayOutput)[0].text).toBe(term);
  }

  const suggestions = searchExpressionPictograms(boards, term, { intl }).matches;
  expect(suggestions[0].tile).toMatchObject({ id, image });
}

test.each(cases)('keeps the ID, image and speech in sync across default entries for %s',
  (term, id, image, vocalization) => {
    expect(fs.statSync(path.join(process.cwd(), 'public', image)).size).toBeGreaterThan(0);
    expectCurrentEntrypoints(advanced, term, id, image, vocalization);
  }
);

test('keeps emergency requests consistent with their board images and utterances', () => {
  for (const [entry, term] of [['uncomfortable', '不舒服'], ['doctor', '叫医生'], ['callFamily', '叫家人']]) {
    const [, , image, text] = cases.find(row => row[0] === term);
    expect(getEmergencyCommunicationPhrase(entry)).toMatchObject({ image, text });
  }
});

test('upgrades the original legacy bindings and preserves custom stock-ID edits and snapshots', async () => {
  const makeLegacy = (tile, image, priorFields = {}) => {
    const { pictogramOriginalId, pictogramProvider, ...prior } = tile;
    return { ...prior, image, ...priorFields };
  };
  const legacyBoards = advanced.map(board => ({
    ...board,
    tiles: board.tiles.map(tile => {
      if (tile.id === 'S1SiXR9TXcFZ') {
        return makeLegacy(tile, '/symbols/arasaac/picinterpreter-care/35271.png',
          { pictogramProvider: 'arasaac', pictogramOriginalId: '35271' });
      }
      const update = updates[tile.id];
      if (tile.id === 'tuyujia-builtin-wash-face' || update?.version === 11) {
        return makeLegacy(tile, update.previous, update.priorFields);
      }
      return tile;
    })
  }));
  const original = legacyBoards[0].tiles.find(tile => tile.id === 'pi-home-uncomfortable');
  const manual = { ...original, image: 'local-private://synthetic/chosen', vocalization: '我选的朗读' };
  const manualBoard = { id: 'synthetic-board', tiles: [manual] };
  const state = { _persist: { version: 2 }, board: {
    boards: [...legacyBoards, manualBoard],
    output: [original]
  }};
  const { rootConfig } = createPersistenceContext({ demoMode: true });
  const migrated = await rootConfig.migrate(state, rootConfig.version);
  for (const row of cases) expectCurrentEntrypoints(migrated.board.boards.slice(0, -1), ...row);
  expect(migrated.board.boards.find(board => board.id === manualBoard.id)).toBe(manualBoard);
  expect(migrated.board.output).toBe(state.board.output);
  expect(migrated.board.output[0].image).toBe(`${care}/32528.png`);
  const latest = { _persist: { version: rootConfig.version }, board: migrated.board };
  expect(await rootConfig.migrate(latest, rootConfig.version)).toBe(latest);
});
test('v11 changes only exact old stock discomfort cards on their original boards', async () => {
  const stock = advanced[0];
  const restoreOld = tile => tile.id === 'pi-home-uncomfortable' ? {
    ...tile,
    image: updates[tile.id].previous,
    pictogramProvider: 'arasaac',
    pictogramOriginalId: '32528'
  } : tile;
  const original = { ...stock, tiles: stock.tiles.map(restoreOld) };
  const old = original.tiles.find(tile => tile.id === 'pi-home-uncomfortable');
  const variants = [
    { ...original, tiles: original.tiles.map(tile => tile === old ? { ...tile, image: 'local-private://synthetic/chosen' } : tile) },
    { ...original, tiles: original.tiles.map(tile => tile === old ? { ...tile, vocalization: '合成的手选朗读' } : tile) },
    { ...original, tiles: original.tiles.filter(tile => tile !== old) }
  ];
  const { rootConfig } = createPersistenceContext({ demoMode: true });
  for (const board of variants) {
    const state = { _persist: { version: 10 }, board: { boards: [board] } };
    expect(await rootConfig.migrate(state, rootConfig.version)).toBe(state);
  }
  const state = { _persist: { version: 10 }, board: { boards: [original] } };
  const upgraded = await rootConfig.migrate(state, rootConfig.version);
  expect(upgraded.board.boards).toEqual([stock]);
});

test.each([
  ['冷饮', '冷饮料', '冰饮', '冰饮料'],
  ['冷水', '凉水', '凉白开', '常温水'],
  ['冰水', '冰开水', '加冰水'],
  ['不舒服', '我不舒服', '难受']
])('uses the confirmed core image for aliases of %s', (term, ...aliases) => {
  const [, id, image] = cases.find(row => row[0] === term);
  for (const alias of aliases) {
    const { matches } = matchTextToCommunicationTiles(alias, advanced, { intl });
    expect(matches.map(match => match.token).join('')).toBe(alias);
    expect(matches.map(match => match.tile?.tile)).toContainEqual(expect.objectContaining({ id, image }));
    expect(searchExpressionPictograms(advanced, alias, { intl }).matches[0].tile).toMatchObject({ id, image });
  }
});

test('restores the cold drink card to an untouched v4 drinks board only', async () => {
  const [term, id, image, vocalization] = cases[0];
  const stock = advanced.find(board => board.tiles.some(tile => tile.id === id));
  const prior = { ...stock, tiles: stock.tiles.filter(tile => tile.id !== id) };
  const { rootConfig } = createPersistenceContext({ demoMode: true });
  const migrate = board => rootConfig.migrate({
    _persist: { version: 4 }, board: { boards: [board] }
  }, rootConfig.version);
  const restored = await migrate(prior);
  expectCurrentEntrypoints(restored.board.boards, term, id, image, vocalization);
  const custom = { ...prior, isFixed: true };
  expect((await migrate(custom)).board.boards[0]).toBe(custom);
});

test.each(['发烧', '洗手', '医生', '家人', '热水'])('keeps %s out of the corrected request or symptom cards', term => {
  const matches = matchTextToCommunicationTiles(term, advanced, { intl }).matches;
  const protectedIds = new Set(cases.map(row => row[1]));
  expect(matches.every(match => !protectedIds.has(match.tile?.id))).toBe(true);
});
