import boardReducer from '../Board.reducer';
import { CHANGE_BOARD, UPDATE_BOARD } from '../Board.constants';

const BODY = 'rJ3FTw2D6b';
const MEDICAL = 'SkmWY6DhwpW';

test('root and medical entries both open the same edited default body board', () => {
  const defaults = boardReducer(undefined, {});
  const boardById = (state, id) => state.boards.find(board => board.id === id);
  const entryFrom = (state, parent) =>
    boardById(state, parent).tiles.find(tile => tile.loadBoard === BODY);
  const direct = entryFrom(defaults, 'root');
  const viaMedical = entryFrom(defaults, MEDICAL);
  expect(direct.id).not.toBe(viaMedical.id);
  expect(viaMedical.image).toBe(direct.image);
  expect(defaults.boards.filter(board => board.id === BODY)).toHaveLength(1);

  const before = boardById(defaults, BODY);
  const editedTile = { ...before.tiles[0], label: '合成编辑', image: '/synthetic-body.svg' };
  const updated = boardReducer(defaults, {
    type: UPDATE_BOARD,
    boardData: { ...before, tiles: [editedTile, ...before.tiles.slice(1)] }
  });
  for (const parent of ['root', MEDICAL]) {
    const current = boardReducer(updated, { type: CHANGE_BOARD, boardId: parent });
    const opened = boardReducer(current, {
      type: CHANGE_BOARD,
      boardId: entryFrom(current, parent).loadBoard
    });
    expect(opened.activeBoardId).toBe(BODY);
    expect(boardById(opened, opened.activeBoardId).tiles[0]).toEqual(editedTile);
  }
});

test('U3-T02 default body board includes 6 pastel pain-scale cards right after H15lXC96m9Yb via both root and medical entries', () => {
  const { ALLOWED_PASTEL_CARD_HEX_SET } = require('../../../common/communicationSupport/pastelColorGate');
  const defaults = boardReducer(undefined, {});
  const boardById = (state, id) => state.boards.find(board => board.id === id);
  const bodyBoard = boardById(defaults, BODY);
  const anchorIdx = bodyBoard.tiles.findIndex(tile => tile.id === 'H15lXC96m9Yb');
  expect(anchorIdx).toBeGreaterThanOrEqual(0);

  const expectedIds = [
    'tyj-pain-level-1',
    'tyj-pain-level-2',
    'tyj-pain-level-3',
    'tyj-pain-level-4',
    'tyj-pain-level-5',
    'tyj-pain-level-unsure'
  ];
  const painSlice = bodyBoard.tiles.slice(anchorIdx + 1, anchorIdx + 1 + expectedIds.length);
  expect(painSlice.map(t => t.id)).toEqual(expectedIds);
  for (const tile of painSlice) {
    expect(ALLOWED_PASTEL_CARD_HEX_SET.has(tile.backgroundColor)).toBe(true);
    expect(tile.image).toMatch(/^\/symbols\/tuyujia\/pain-scale-.*\.svg$/);
  }

  for (const parent of ['root', MEDICAL]) {
    const entry = boardById(defaults, parent).tiles.find(t => t.loadBoard === BODY);
    const opened = boardReducer(defaults, { type: CHANGE_BOARD, boardId: entry.loadBoard });
    const activeBody = boardById(opened, opened.activeBoardId);
    expect(
      activeBody.tiles
        .filter(t => expectedIds.includes(t.id))
        .map(t => t.id)
    ).toEqual(expectedIds);
  }
});
