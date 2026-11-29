// Add a reviewed supplement through redux-persist's existing migration. Never
// merge a default tile over a user's same-ID tile or rewrite a saved record.
export const REVIEWED_GALLERY_BOARD_ID = 'tuyujia-reviewed-common-v1';
const LINK_ID = 'tuyujia-reviewed-common-link';
const copy = value => JSON.parse(JSON.stringify(value));

export function migrateReviewedDefaultGallery(state, defaultBoards) {
  if (!state?.board || !Array.isArray(state.board.boards)) return state;
  const template = defaultBoards.find(
    board => board.id === REVIEWED_GALLERY_BOARD_ID
  );
  if (!template || state.board.syncMeta?.[REVIEWED_GALLERY_BOARD_ID]?.isDeleted)
    return state;
  // A collision could be a prior or user-edited board. Respect it unchanged;
  // replaying this migration never resurrects deleted cards or duplicates data.
  if (state.board.boards.some(board => board.id === REVIEWED_GALLERY_BOARD_ID))
    return state;
  const supplement = copy(template);
  const rootTemplate = defaultBoards.find(board => board.id === 'root');
  const link = rootTemplate?.tiles?.find(tile => tile.id === LINK_ID);
  const boards = state.board.boards.map(board => {
    // Keep fixed/custom roots' geometry unchanged. The supplement is still in
    // the catalogue and available from the existing picture search/board list.
    if (
      board.id !== 'root' ||
      board.isFixed ||
      board.grid ||
      !Array.isArray(board.tiles) ||
      !link ||
      state.board.syncMeta?.root?.isDeleted ||
      board.tiles.some(tile => tile.id === LINK_ID)
    )
      return board;
    return { ...board, tiles: [...board.tiles, copy(link)] };
  });
  return {
    ...state,
    board: { ...state.board, boards: [...boards, supplement] }
  };
}
