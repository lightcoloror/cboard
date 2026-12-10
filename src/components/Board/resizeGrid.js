export default function resizeGrid(grid, [rows, columns], fill) {
  return Array.from({ length: rows }, (_, row) =>
    Array.from({ length: columns }, (_, column) =>
      row < grid.length && column < grid[row].length ? grid[row][column] : fill
    )
  );
}
