// A standalone utterance belongs to speech playback and supplies no match label.
export function getCommunicationMatchingVocalization(tile) {
  return tile?.standaloneVocalization === true ? undefined : tile?.vocalization;
}

export function resolveCommunicationBoardName(board = {}, intl) {
  if (/^zh(?:-|$)/i.test(intl?.locale || '')) {
    if (board.name === 'Cboard Classic Home') return '经典通用主图板';
    if (board.name === 'Universal Core 11x6') return '通用核心 11×6 词板';
  }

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
