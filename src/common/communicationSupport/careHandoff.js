// Only deliberate notes belong to the shared profile. Communication history
// must stay in its device-local repository, including during shift changes.
export function careHandoffs(snapshot) {
  if (!snapshot || snapshot.locked || snapshot.relationship?.role === 'patient')
    return [];
  return Object.values(snapshot.resources)
    .filter(r => r.kind === 'handoff' && !r.deleted)
    .sort((a, b) => b.value.turn - a.value.turn || (a.id < b.id ? -1 : 1));
}

export async function addCareHandoff(engine, id, text) {
  const message = text.trim();
  if (!message || message.length > 500)
    throw new Error('请填写 1 到 500 字的交接留言。');
  const snapshot = engine.view();
  const previous = snapshot.resources['handoff:' + id];
  if (previous && previous.value?.message === message) return;
  if (previous) throw new Error('这条留言已经保存，请另写一条。');
  const latest = careHandoffs(snapshot)[0];
  const turn = Math.min(Number.MAX_SAFE_INTEGER, (latest?.value.turn || 0) + 1);
  await engine.edit('handoff', id, { message, turn });
}

// Invert the selected swap, never restore an entire old board. New photos and
// unrelated moves keep their slots. A repeated undo or deletion cannot revive a card.
export async function undoCareMove(engine, { boardId, left, right }) {
  const { resources } = engine.view();
  const board = resources['board:' + boardId];
  const ids = board?.value?.tileIds?.slice() || [];
  const a = ids.indexOf(left);
  const b = ids.indexOf(right);
  if (
    a < 0 ||
    b < 0 ||
    resources['tile:' + left]?.deleted ||
    resources['tile:' + right]?.deleted
  )
    throw new Error('原图卡已不在此图板上，保留当前顺序。');
  if (a < b) return;
  [ids[a], ids[b]] = [ids[b], ids[a]];
  await engine.edit('board', boardId, { ...board.value, tileIds: ids }, 'put', {
    baseVersion: board.version
  });
}
