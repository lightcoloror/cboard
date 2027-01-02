export const SPOTLIGHT_NEGATION_TOKENS = new Set([
  '不',
  '不要',
  '别',
  '没',
  '没有',
  '不是',
  '否',
  '勿',
  '莫',
  '未',
  '禁止',
  '唔',
  '冇',
  '唔好',
  '唔要',
  '唔想',
  '不用',
  '不需要'
]);

const SPOTLIGHT_MODIFIER_TOKENS = new Set([
  '很',
  '太',
  '好',
  '非常',
  '有点',
  '有些',
  '一点',
  '少少',
  '只',
  '再',
  '先',
  '慢慢',
  '快'
]);

export const SPOTLIGHT_DRAG_THRESHOLD_PX = 8;

function isClausePauseItem(entry) {
  return entry?.item?.image === '/symbols/tuyujia/clause-pause.svg';
}

function getEntryToken(entry) {
  return String(
    entry?.row?.originalToken ||
      entry?.item?.originalToken ||
      entry?.item?.label ||
      ''
  ).trim();
}

/**
 * Partition visible receiver items into coherent meaning groups for fullscreen
 * spotlighting. Negation tokens and degree modifiers stay bound to the
 * immediately following predicate/target card so meaning is never split.
 */
export function buildMeaningGroups(visibleItems = []) {
  const groups = [];
  const itemIndexToGroup = new Map();
  const list = Array.isArray(visibleItems) ? visibleItems : [];

  let cursor = 0;
  while (cursor < list.length) {
    const current = list[cursor];
    if (!current || isClausePauseItem(current)) {
      cursor += 1;
      continue;
    }

    const members = [current];
    const token = getEntryToken(current);
    const next = list[cursor + 1];

    if (
      next &&
      !isClausePauseItem(next) &&
      (SPOTLIGHT_NEGATION_TOKENS.has(token) ||
        SPOTLIGHT_MODIFIER_TOKENS.has(token))
    ) {
      members.push(next);
      cursor += 2;
    } else {
      cursor += 1;
    }

    const groupIndex = groups.length;
    const itemIndices = members.map(entry => entry.index);
    const label = members.map(getEntryToken).filter(Boolean).join('');
    groups.push({
      groupIndex,
      itemIndices,
      label
    });
    itemIndices.forEach(itemIndex => {
      itemIndexToGroup.set(itemIndex, groupIndex);
    });
  }

  return { groups, itemIndexToGroup };
}

export function getNextSpotlightGroupIndex(
  currentGroupIndex,
  delta,
  groupCount
) {
  if (!Number.isInteger(groupCount) || groupCount <= 0) return null;
  if (!Number.isInteger(currentGroupIndex)) {
    return delta < 0 ? groupCount - 1 : 0;
  }
  return Math.max(0, Math.min(groupCount - 1, currentGroupIndex + delta));
}
