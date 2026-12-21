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
