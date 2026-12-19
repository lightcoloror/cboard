export function startPatientBoardScroll(top = 0, collapsed = false) {
  return { top, distance: 0, collapsed };
}

export function trackPatientBoardScroll(previous, top, maxTop) {
  // Safari reports offsets outside the scroll range during rubber-banding.
  if (top < 0 || top > maxTop + 0.5) return previous;
  if (top <= 8 || maxTop <= 0) return startPatientBoardScroll(top);

  // A growing viewport can clamp the offset at the bottom without a gesture.
  const delta = top - Math.min(previous.top, maxTop);
  if (!delta) return { ...previous, top };
  const distance = Math.sign(delta) === Math.sign(previous.distance)
    ? previous.distance + delta
    : delta;

  if (!previous.collapsed && top > 32 && distance >= 16) {
    return startPatientBoardScroll(top, true);
  }
  if (previous.collapsed && distance <= -16) {
    return startPatientBoardScroll(top);
  }
  return { top, distance, collapsed: previous.collapsed };
}
