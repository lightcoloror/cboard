function findTransparencyIssue(data, w, h) {
  const alpha = (x, y) => data[(y * w + x) * 4 + 3];
  if ([[0, 0], [w - 1, 0], [0, h - 1], [w - 1, h - 1]].some(([x, y]) => alpha(x, y))) {
    return 'corners';
  }

  // Check the visible bounds as well, so a transparent border cannot hide a white matte.
  let left = w, right = -1, top = h, bottom = -1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (!alpha(x, y)) continue;
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = y;
    }
  }
  if (right < 0) return 'empty';
  const white = (x, y) => {
    const i = (y * w + x) * 4;
    return data[i + 3] === 255 && Math.min(data[i], data[i + 1], data[i + 2]) >= 245;
  };
  const whiteSpan = (start, end, sample) => {
    for (let i = start; i <= end; i++) if (!sample(i)) return false;
    return true;
  };
  if (right - left > 1 && bottom - top > 1 &&
      whiteSpan(left, right, x => white(x, top) && white(x, bottom)) &&
      whiteSpan(top, bottom, y => white(left, y) && white(right, y))) {
    return 'white-matte';
  }
  return null;
}

module.exports = { findTransparencyIssue };
