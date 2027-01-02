import { boardPreferenceStorage } from '../../demoMode';

export const AI_ASSISTANCE_PREFERENCES_STORAGE_KEY =
  'tuyujia-ai-assistance-preferences';
export const AI_ASSISTANCE_PREFERENCES_CHANGED_EVENT =
  'tuyujia-ai-assistance-preferences-changed';

export const AI_CONTEXT_DATA_MODES = Object.freeze({
  off: 'off',
  redacted: 'redacted',
  raw: 'raw'
});

export const AI_CONTEXT_DATA_MODE_OPTIONS = Object.freeze([
  Object.freeze({
    value: AI_CONTEXT_DATA_MODES.off,
    label: '不提供上下文（默认）',
    shortLabel: '不提供',
    description: '仅发送当前选中的图卡词，不附带历史对话上下文。'
  }),
  Object.freeze({
    value: AI_CONTEXT_DATA_MODES.redacted,
    label: '脱敏后提供最近 1–3 句',
    shortLabel: '脱敏 1–3 句',
    description:
      '自动隐去姓名、手机号、房号等隐私信息后，附带最近 1–3 句辅助澄清与推荐。'
  }),
  Object.freeze({
    value: AI_CONTEXT_DATA_MODES.raw,
    label: '原样不脱敏提供（保留姓名称呼）',
    shortLabel: '原样（含称呼）',
    description:
      '保留最近 1–3 句中的姓名称呼以提升理解准确度；需知情确认后记住，私有照片仍绝不随文本上传。'
  })
]);

export const COMMUNICATION_FONT_SIZES = Object.freeze([
  'normal',
  'large',
  'extra-large'
]);
export const COMMUNICATION_GRID_COLUMNS = Object.freeze([2, 3, 4]);
export const COMMUNICATION_PICTOGRAM_SORT_MODES = Object.freeze([
  'manual',
  'popularity'
]);
export const COMMUNICATION_CANDIDATE_AUTOPLAY_DELAYS = Object.freeze([
  0,
  5,
  10,
  15,
  30
]);
export const SELECTED_TILE_AUTO_READ_DELAYS = Object.freeze([5, 10, 15, 30]);
export const DEFAULT_SELECTED_TILE_AUTO_READ_DELAY_SECONDS = 15;
export const DEFAULT_COMMUNICATION_PREFERENCES = Object.freeze({
  highContrast: false,
  fontSize: 'normal',
  gridColumns: 3,
  speechRate: 1,
  speechVoice: '',
  candidateAutoplayDelaySeconds: 15,
  selectedTileAutoReadEnabled: false,
  selectedTileAutoReadDelaySeconds: DEFAULT_SELECTED_TILE_AUTO_READ_DELAY_SECONDS,
  onlinePictogramSearchEnabled: true,
  aiContextDataMode: AI_CONTEXT_DATA_MODES.off,
  aiClarificationContextEnabled: false,
  aiRecommendPrivateTileNames: false,
  aiSentencePolishEnabled: true,
  aiTileRecommendationEnabled: true,
  aiResegmentationEnabled: true,
  pictogramSortMode: 'manual',
  hiddenBoardIds: Object.freeze([]),
  onboardingComplete: false
});

export function normalizeAiContextDataMode(value, legacyContextEnabled) {
  if (
    value === AI_CONTEXT_DATA_MODES.off ||
    value === AI_CONTEXT_DATA_MODES.redacted ||
    value === AI_CONTEXT_DATA_MODES.raw
  ) {
    return value;
  }
  return legacyContextEnabled === true
    ? AI_CONTEXT_DATA_MODES.redacted
    : AI_CONTEXT_DATA_MODES.off;
}

export function extractAiAssistancePreferences(value) {
  const normalized = normalizeCommunicationPreferences(value);
  return {
    aiContextDataMode: normalized.aiContextDataMode,
    aiClarificationContextEnabled: normalized.aiClarificationContextEnabled,
    aiRecommendPrivateTileNames: normalized.aiRecommendPrivateTileNames,
    aiSentencePolishEnabled: normalized.aiSentencePolishEnabled,
    aiTileRecommendationEnabled: normalized.aiTileRecommendationEnabled,
    aiResegmentationEnabled: normalized.aiResegmentationEnabled,
    onlinePictogramSearchEnabled: normalized.onlinePictogramSearchEnabled
  };
}

export function loadAiAssistancePreferences() {
  try {
    const raw = boardPreferenceStorage().getItem(
      AI_ASSISTANCE_PREFERENCES_STORAGE_KEY
    );
    if (!raw) return extractAiAssistancePreferences(null);
    return extractAiAssistancePreferences(JSON.parse(raw));
  } catch (_) {
    return extractAiAssistancePreferences(null);
  }
}

export function saveAiAssistancePreferences(value) {
  const normalized = extractAiAssistancePreferences(value);
  try {
    boardPreferenceStorage().setItem(
      AI_ASSISTANCE_PREFERENCES_STORAGE_KEY,
      JSON.stringify(normalized)
    );
  } catch (_) {
    return { ok: false, preferences: normalized };
  }
  if (
    typeof window !== 'undefined' &&
    typeof window.dispatchEvent === 'function' &&
    typeof window.CustomEvent === 'function'
  ) {
    window.dispatchEvent(
      new window.CustomEvent(AI_ASSISTANCE_PREFERENCES_CHANGED_EVENT, {
        detail: normalized
      })
    );
  }
  return { ok: true, preferences: normalized };
}

export function updateAiAssistancePreferences(changes) {
  const current = loadAiAssistancePreferences();
  const nextChanges = changes && typeof changes === 'object' ? { ...changes } : {};
  if (
    Object.prototype.hasOwnProperty.call(
      nextChanges,
      'aiClarificationContextEnabled'
    ) &&
    !Object.prototype.hasOwnProperty.call(nextChanges, 'aiContextDataMode')
  ) {
    nextChanges.aiContextDataMode =
      nextChanges.aiClarificationContextEnabled === true
        ? current.aiContextDataMode === AI_CONTEXT_DATA_MODES.raw
          ? AI_CONTEXT_DATA_MODES.raw
          : AI_CONTEXT_DATA_MODES.redacted
        : AI_CONTEXT_DATA_MODES.off;
  }
  return saveAiAssistancePreferences({
    ...current,
    ...nextChanges
  });
}

function normalizeIdList(value) {
  const seen = new Set();
  return (Array.isArray(value) ? value : [])
    .map(item => String(item || '').trim())
    .filter(item => {
      if (!item || seen.has(item)) return false;
      seen.add(item);
      return true;
    })
    .slice(0, 100);
}

function normalizeSpeechRate(value) {
  const rate = Number(value);
  if (!Number.isFinite(rate))
    return DEFAULT_COMMUNICATION_PREFERENCES.speechRate;
  return Math.round(Math.max(0.5, Math.min(2, rate)) * 10) / 10;
}

function normalizeSpeechVoice(value) {
  return typeof value === 'string' ? value.trim().slice(0, 80) : '';
}

function normalizeCandidateAutoplayDelaySeconds(value) {
  const delay = Number(value);
  return COMMUNICATION_CANDIDATE_AUTOPLAY_DELAYS.includes(delay)
    ? delay
    : DEFAULT_COMMUNICATION_PREFERENCES.candidateAutoplayDelaySeconds;
}

function normalizeSelectedTileAutoReadDelaySeconds(value, legacyDelay) {
  if (value === undefined || value === null || value === '') {
    const legacy = Number(legacyDelay);
    if (SELECTED_TILE_AUTO_READ_DELAYS.includes(legacy)) return legacy;
    return DEFAULT_SELECTED_TILE_AUTO_READ_DELAY_SECONDS;
  }
  const delay = Number(value);
  return SELECTED_TILE_AUTO_READ_DELAYS.includes(delay)
    ? delay
    : DEFAULT_SELECTED_TILE_AUTO_READ_DELAY_SECONDS;
}

export function normalizeCommunicationPreferences(value) {
  const input = value && typeof value === 'object' ? value : {};
  const fontSize = COMMUNICATION_FONT_SIZES.includes(input.fontSize)
    ? input.fontSize
    : DEFAULT_COMMUNICATION_PREFERENCES.fontSize;
  const gridColumns = COMMUNICATION_GRID_COLUMNS.includes(
    Number(input.gridColumns)
  )
    ? Number(input.gridColumns)
    : DEFAULT_COMMUNICATION_PREFERENCES.gridColumns;

  const aiContextDataMode = normalizeAiContextDataMode(
    input.aiContextDataMode,
    input.aiClarificationContextEnabled
  );

  return {
    highContrast: Boolean(input.highContrast),
    fontSize,
    gridColumns,
    speechRate: normalizeSpeechRate(input.speechRate),
    speechVoice: normalizeSpeechVoice(input.speechVoice),
    candidateAutoplayDelaySeconds: normalizeCandidateAutoplayDelaySeconds(
      input.candidateAutoplayDelaySeconds
    ),
    // S05: Always default off; legacy candidateAutoplayDelaySeconds is reference-only.
    selectedTileAutoReadEnabled: input.selectedTileAutoReadEnabled === true,
    selectedTileAutoReadDelaySeconds: normalizeSelectedTileAutoReadDelaySeconds(
      input.selectedTileAutoReadDelaySeconds,
      input.candidateAutoplayDelaySeconds
    ),
    onlinePictogramSearchEnabled:
      typeof input.onlinePictogramSearchEnabled === 'boolean'
        ? input.onlinePictogramSearchEnabled
        : DEFAULT_COMMUNICATION_PREFERENCES.onlinePictogramSearchEnabled,
    aiContextDataMode,
    aiClarificationContextEnabled:
      aiContextDataMode !== AI_CONTEXT_DATA_MODES.off,
    aiRecommendPrivateTileNames: input.aiRecommendPrivateTileNames === true,
    aiSentencePolishEnabled:
      typeof input.aiSentencePolishEnabled === 'boolean'
        ? input.aiSentencePolishEnabled
        : DEFAULT_COMMUNICATION_PREFERENCES.aiSentencePolishEnabled,
    aiTileRecommendationEnabled:
      typeof input.aiTileRecommendationEnabled === 'boolean'
        ? input.aiTileRecommendationEnabled
        : DEFAULT_COMMUNICATION_PREFERENCES.aiTileRecommendationEnabled,
    aiResegmentationEnabled:
      typeof input.aiResegmentationEnabled === 'boolean'
        ? input.aiResegmentationEnabled
        : DEFAULT_COMMUNICATION_PREFERENCES.aiResegmentationEnabled,
    pictogramSortMode: COMMUNICATION_PICTOGRAM_SORT_MODES.includes(
      input.pictogramSortMode
    )
      ? input.pictogramSortMode
      : DEFAULT_COMMUNICATION_PREFERENCES.pictogramSortMode,
    hiddenBoardIds: normalizeIdList(input.hiddenBoardIds),
    onboardingComplete: Boolean(input.onboardingComplete)
  };
}

export function updateCommunicationPreferences(current, changes) {
  const base = normalizeCommunicationPreferences(current);
  const nextChanges =
    changes && typeof changes === 'object' ? { ...changes } : {};
  if (
    Object.prototype.hasOwnProperty.call(
      nextChanges,
      'aiClarificationContextEnabled'
    ) &&
    !Object.prototype.hasOwnProperty.call(nextChanges, 'aiContextDataMode')
  ) {
    nextChanges.aiContextDataMode =
      nextChanges.aiClarificationContextEnabled === true
        ? base.aiContextDataMode === AI_CONTEXT_DATA_MODES.raw
          ? AI_CONTEXT_DATA_MODES.raw
          : AI_CONTEXT_DATA_MODES.redacted
        : AI_CONTEXT_DATA_MODES.off;
  }
  return normalizeCommunicationPreferences({
    ...base,
    ...nextChanges
  });
}

export function toggleCommunicationBoardVisibility(current, boardId) {
  const preferences = normalizeCommunicationPreferences(current);
  const id = String(boardId || '').trim();
  if (!id) return preferences;
  const hidden = new Set(preferences.hiddenBoardIds);
  if (hidden.has(id)) hidden.delete(id);
  else hidden.add(id);
  return { ...preferences, hiddenBoardIds: [...hidden] };
}

function getCommunicationBoardNavigationTargetId(tile) {
  if (!tile || typeof tile !== 'object') return '';
  const target = tile.loadBoardId || tile.loadBoard;
  if (target && typeof target === 'object') {
    return String(target.id || '').trim();
  }
  return String(target || '').trim();
}

export function projectVisibleCommunicationBoards(boards, hiddenBoardIds) {
  if (!Array.isArray(boards)) return [];
  const hidden = new Set(normalizeIdList(hiddenBoardIds));
  if (!hidden.size) return boards;

  let changed = false;
  const visibleBoards = [];
  boards.forEach(board => {
    if (!board || typeof board !== 'object') {
      changed = true;
      return;
    }
    if (hidden.has(String(board.id || '').trim())) {
      changed = true;
      return;
    }
    if (!Array.isArray(board.tiles)) {
      visibleBoards.push(board);
      return;
    }

    const visibleTiles = board.tiles.filter(
      tile => !hidden.has(getCommunicationBoardNavigationTargetId(tile))
    );
    if (visibleTiles.length !== board.tiles.length) {
      changed = true;
      const visibleTileIds = new Set(
        visibleTiles
          .map(tile => String((tile && tile.id) || '').trim())
          .filter(Boolean)
      );
      const nextBoard = { ...board, tiles: visibleTiles };
      if (
        board.layout &&
        typeof board.layout === 'object' &&
        Array.isArray(board.layout.tileIds)
      ) {
        nextBoard.layout = {
          ...board.layout,
          tileIds: board.layout.tileIds.filter(tileId =>
            visibleTileIds.has(String(tileId || '').trim())
          )
        };
      }
      if (
        board.grid &&
        typeof board.grid === 'object' &&
        Array.isArray(board.grid.order)
      ) {
        nextBoard.grid = {
          ...board.grid,
          order: board.grid.order.map(row =>
            Array.isArray(row)
              ? row.filter(tileId =>
                  visibleTileIds.has(String(tileId || '').trim())
                )
              : row
          )
        };
      }
      visibleBoards.push(nextBoard);
      return;
    }
    visibleBoards.push(board);
  });

  return changed ? visibleBoards : boards;
}
