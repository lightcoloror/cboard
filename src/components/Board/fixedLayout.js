import { DEFAULT_COLUMNS_NUMBER, DEFAULT_ROWS_NUMBER } from './Board.constants';

export function toggleFixedLayout(board) {
  const next = { ...board, isFixed: !board.isFixed };
  if (!next.isFixed || board.grid?.order?.length) return next;
  const tiles = board.tiles || [];
  const columns = board.grid?.columns || DEFAULT_COLUMNS_NUMBER;
  const rows = Math.max(board.grid?.rows || DEFAULT_ROWS_NUMBER, Math.ceil(tiles.length / columns));
  const order = Array.from({ length: rows }, (_, row) =>
    Array.from({ length: columns }, (_, column) => tiles[row * columns + column]?.id ?? null)
  );
  return { ...next, grid: { rows, columns, order } };
}
