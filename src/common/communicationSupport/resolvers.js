export const HANDOVER_IMAGE = '/symbols/cboard/hand_over_right.svg';

const boardUtterancesByReceivedConcept = new Map([
  ['上厕所', '我想上厕所'],
  ['不舒服', '我不舒服'],
  ['叫医生', '请叫医生']
]);

export function receiverConceptTile(token, item) {
  if (!item) return null;
  if (
    !boardUtterancesByReceivedConcept.has(token) ||
    item.displayLabel !== boardUtterancesByReceivedConcept.get(token)
  )
    return item;
  return {
    ...item,
    displayLabel: token,
    tile: { ...item.tile, label: token, vocalization: token }
  };
}

export function resolveCommunicationBoardName(board = {}, intl) {
  if (board.name) {
    return board.name;
  }

  if (board.nameKey && intl && intl.messages && intl.messages[board.nameKey]) {
    return intl.formatMessage({ id: board.nameKey });
  }

  return '';
}

export function resolveCommunicationTileLabel(tile = {}, intl) {
  if (tile.label) {
    return tile.label;
  }

  if (tile.labelKey && intl && intl.messages && intl.messages[tile.labelKey]) {
    return intl.formatMessage({ id: tile.labelKey });
  }

  return '';
}
