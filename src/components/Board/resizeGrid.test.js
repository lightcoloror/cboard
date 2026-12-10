import resizeGrid from './resizeGrid';

test('resizes a grid without mutating it', () => {
  const grid = [[1, 2], [3, 4]];
  expect(resizeGrid(grid, [3, 3], null)).toEqual([
    [1, 2, null],
    [3, 4, null],
    [null, null, null]
  ]);
  expect(resizeGrid(grid, [1, 1], null)).toEqual([[1]]);
  expect(grid).toEqual([[1, 2], [3, 4]]);
});
