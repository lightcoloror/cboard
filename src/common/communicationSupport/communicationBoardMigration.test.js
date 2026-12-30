import boards from '../../api/boards.json';
import {
  defaultsBeforeWave10Pictures,
  migrateDefaultMedicalLink
} from './defaultGalleryMigration';

const preWave10Advanced = defaultsBeforeWave10Pictures(boards.advanced);
const stock = preWave10Advanced.find(board => board.id === 'root');
const link = stock.tiles.find(tile => tile.id === 'tuyujia-home-medical');
const oldHome = { ...stock, tiles: stock.tiles.filter(tile => tile !== link) };
const medical = preWave10Advanced.find(board => board.id === link.loadBoard);
const migrate = state => migrateDefaultMedicalLink(state, preWave10Advanced);

test('adds the medical link once and shares the existing child board', () => {
  const body = preWave10Advanced.find(board => board.id === 'rJ3FTw2D6b');
  const state = { board: { boards: [oldHome, body, medical] } };
  const updated = migrate(state);

  expect(updated.board.boards[0]).toEqual(stock);
  expect(updated.board.boards[1]).toBe(body);
  expect(updated.board.boards[2]).toBe(medical);
  expect(body.tiles.find(tile => tile.loadBoard === medical.id)).toBeDefined();
  for (const symptom of ['headache', 'stomachAche']) {
    const labelKey = 'symbol.healthcareMedicalConditions.' + symptom;
    expect(
      medical.tiles.filter(tile => tile.labelKey === labelKey)
    ).toHaveLength(1);
    expect(body.tiles.some(tile => tile.labelKey === labelKey)).toBe(false);
  }
  expect(migrate(updated)).toBe(updated);
});

test('upgrades a version 9 stock home with the original desire aliases', () => {
  const tiles = oldHome.tiles.map(tile => {
    if (tile.id === 'pi-home-want') {
      return { ...tile, communicationSynonyms: '想要,需要' };
    }
    if (tile.id === 'pi-home-uncomfortable') {
      return { ...tile, image: '/symbols/arasaac/picinterpreter-care/32528.png',
        pictogramOriginalId: '32528' };
    }
    return tile;
  });
  const state = { board: { boards: [{ ...oldHome, tiles }, medical] } };
  const upgraded = migrate(state);

  expect(upgraded.board.boards[0]).toEqual(stock);
  expect(upgraded.board.boards[1]).toBe(medical);
});

test.each([
  { boards: [{ ...oldHome, isFixed: true }, medical] },
  { boards: [{ ...oldHome, grid: {} }, medical] },
  { boards: [{ ...oldHome, tiles: oldHome.tiles.slice(1) }, medical] },
  { boards: [oldHome, medical], syncMeta: { root: { isDeleted: true } } },
  {
    boards: [oldHome, medical],
    syncMeta: { [medical.id]: { isDeleted: true } }
  },
  { boards: [oldHome] }
])('preserves edited boards and skips unavailable destinations', board => {
  const state = { board };
  expect(migrate(state)).toBe(state);
});
