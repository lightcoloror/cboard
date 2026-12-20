/** Serialized by Playwright. Keep the DOM and geometry checks self-contained. */
function inspectActionLabel(label, text) {
  const actionable = 'button, a, [role="button"], [role="menuitem"]';
  const icon = 'svg, img, [role="img"]';
  const owner = label.closest(actionable);
  if (!owner) return { error: '文字在可操作容器外' };
  const graphics = Array.from(owner.querySelectorAll(icon));
  if (!graphics.some(node => node.closest(actionable) === owner))
    return { error: '图标与文字未共用可操作容器' };

  const walker = document.createTreeWalker(label, NodeFilter.SHOW_TEXT);
  let node;
  while ((node = walker.nextNode())) {
    if (node.textContent.trim().replace(/\s+/g, ' ') !== text) continue;
    const range = document.createRange();
    const start = node.textContent.search(/\S/u);
    range.setStart(node, start);
    range.setEnd(node, node.textContent.trimEnd().length);
    const rect = Array.from(range.getClientRects())
      .filter(box => box.width && box.height)
      .sort((left, right) => right.width * right.height - left.width * left.height)[0];
    if (!rect) continue;
    const x = rect.left + rect.width / 2;
    const y = rect.top + rect.height / 2;
    if (owner.matches(':disabled, [aria-disabled="true"]')) return { x, y, disabled: true };
    const hit = document.elementFromPoint(x, y);
    if (!label.contains(hit) || hit.closest(actionable) !== owner || hit.closest(icon))
      return { error: '文字中心被其他元素遮挡' };
    return { x, y };
  }
  return { error: '文字没有可点击的几何区域' };
}

module.exports = { inspectActionLabel };
