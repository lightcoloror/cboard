import { startPatientBoardScroll, trackPatientBoardScroll } from '../patientBoardScroll';

function scroll(positions, initial = startPatientBoardScroll(), maxTop = 200) {
  return positions.reduce((state, top) => trackPatientBoardScroll(state, top, maxTop), initial);
}

it('collapses after more than 32px from the top and at least 16px of downward motion', () => {
  expect(scroll([16, 32]).collapsed).toBe(false);
  expect(scroll([16, 32, 33]).collapsed).toBe(true);
  expect(scroll([24, 23, 33]).collapsed).toBe(false);
  expect(scroll([24, 23, 33, 39]).collapsed).toBe(true);
});

it('ignores short direction changes and reverses after 16px of upward motion', () => {
  const collapsed = scroll([12, 51]);
  expect(scroll([45, 46, 40, 42, 35], collapsed).collapsed).toBe(true);
  expect(scroll([45, 40, 35], collapsed).collapsed).toBe(false);
});

it('expands at the top and ignores overscroll and a layout-induced bottom clamp', () => {
  const collapsed = scroll([80, 200]);
  expect(scroll([220, 204, 200], collapsed)).toEqual(collapsed);
  expect(scroll([165], collapsed, 165).collapsed).toBe(true);
  expect(scroll([10, -4, 8], startPatientBoardScroll(10, true)).collapsed).toBe(false);
});

it('keeps the header expanded when the grid does not overflow', () => {
  expect(scroll([0], startPatientBoardScroll(), 0).collapsed).toBe(false);
});
