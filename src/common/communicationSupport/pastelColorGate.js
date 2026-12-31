import { PREDICTION_ROLES, inferPictogramRole } from './predictionSlots';
import {
  PASTEL_FITZGERALD_SLOTS,
  PASTEL_FITZGERALD_COLORS,
  PASTEL_FOLDER_CONTAINER_HEX,
  FOLDER_TAB_BORDER_HEX,
  FOLDER_BADGE_ICON_HEX,
  CARD_SUBTLE_BORDER_HEX,
  PASTEL_COLOR_SWATCH_ITEMS,
  ALLOWED_PASTEL_CARD_HEX_SET,
  parseColorToRgb,
  normalizeHexColor,
  isMissingOrWhiteBackgroundColor,
  mapPredictionRoleToFitzgeraldSlot
} from './pastelPalette';
import { suggestPictureClassification } from './pictureDestination';
import { cardLabel } from './defaultGalleryV18.cjs';

export {
  PASTEL_FITZGERALD_SLOTS,
  PASTEL_FITZGERALD_COLORS,
  PASTEL_FOLDER_CONTAINER_HEX,
  FOLDER_TAB_BORDER_HEX,
  FOLDER_BADGE_ICON_HEX,
  CARD_SUBTLE_BORDER_HEX,
  PASTEL_COLOR_SWATCH_ITEMS,
  ALLOWED_PASTEL_CARD_HEX_SET,
  parseColorToRgb,
  normalizeHexColor,
  isMissingOrWhiteBackgroundColor,
  mapPredictionRoleToFitzgeraldSlot
};

export function relativeLuminance(color) {
  const rgb = parseColorToRgb(color);
  if (!rgb) return NaN;
  const linearize = channel => {
    const s = channel / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  const r = linearize(rgb.r);
  const g = linearize(rgb.g);
  const b = linearize(rgb.b);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastRatio(colorA, colorB) {
  const lumA = relativeLuminance(colorA);
  const lumB = relativeLuminance(colorB);
  if (Number.isNaN(lumA) || Number.isNaN(lumB)) return 0;
  const lighter = Math.max(lumA, lumB);
  const darker = Math.min(lumA, lumB);
  return (lighter + 0.05) / (darker + 0.05);
}

export function hexToHsl(color) {
  const rgb = parseColorToRgb(color);
  if (!rgb) return null;
  const r = rgb.r / 255;
  const g = rgb.g / 255;
  const b = rgb.b / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  const l = (max + min) / 2;
  let h = 0;
  let s = 0;
  if (d !== 0) {
    s = d / (1 - Math.abs(2 * l - 1));
    switch (max) {
      case r:
        h = ((g - b) / d + (g < b ? 6 : 0)) * 60;
        break;
      case g:
        h = ((b - r) / d + 2) * 60;
        break;
      default:
        h = ((r - g) / d + 4) * 60;
        break;
    }
  }
  return {
    h: Number(h.toFixed(1)),
    s: Number((s * 100).toFixed(1)),
    l: Number((l * 100).toFixed(1))
  };
}

export function hexToHsv(color) {
  const rgb = parseColorToRgb(color);
  if (!rgb) return null;
  const r = rgb.r / 255;
  const g = rgb.g / 255;
  const b = rgb.b / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  const v = max;
  const s = max === 0 ? 0 : d / max;
  let h = 0;
  if (d !== 0) {
    switch (max) {
      case r:
        h = ((g - b) / d + (g < b ? 6 : 0)) * 60;
        break;
      case g:
        h = ((b - r) / d + 2) * 60;
        break;
      default:
        h = ((r - g) / d + 4) * 60;
        break;
    }
  }
  return {
    h: Number(h.toFixed(1)),
    s: Number((s * 100).toFixed(1)),
    v: Number((v * 100).toFixed(1))
  };
}

export function validatePastelOpticalGate(bgColor, { isFolder = false } = {}) {
  const hex = normalizeHexColor(bgColor);
  const issues = [];
  if (!hex) {
    return { ok: false, hex: '', issues: ['missing-background-color'] };
  }
  if (hex === '#FFFFFF') {
    issues.push('pure-white-forbidden');
  }
  const blackContrast = contrastRatio(hex, '#000000');
  const inkContrast = contrastRatio(hex, '#111111');
  if (blackContrast < 14.0) {
    issues.push(`contrast-black-below-14:${blackContrast.toFixed(2)}`);
  }
  if (inkContrast < 12.5) {
    issues.push(`contrast-ink-below-12.5:${inkContrast.toFixed(2)}`);
  }
  const hsl = hexToHsl(hex);
  const hsv = hexToHsv(hex);
  if (!hsl || hsl.l < 85.0 || hsl.l > 96.5) {
    issues.push(`hsl-lightness-out-of-range:${hsl ? hsl.l : 'NaN'}`);
  }
  if (!hsv || hsv.s > 25.0) {
    issues.push(`hsv-saturation-above-25:${hsv ? hsv.s : 'NaN'}`);
  }
  if (isFolder) {
    if (hex !== PASTEL_FOLDER_CONTAINER_HEX) {
      issues.push(`folder-must-be-${PASTEL_FOLDER_CONTAINER_HEX}`);
    }
  } else if (!ALLOWED_PASTEL_CARD_HEX_SET.has(hex)) {
    issues.push(`card-color-outside-8-pastel-whitelist:${hex}`);
  }
  return {
    ok: issues.length === 0,
    hex,
    blackContrast,
    inkContrast,
    hsl,
    hsv,
    issues
  };
}

const URGENT_OR_NEGATION_LABELS = new Set([
  '不',
  '不要',
  '不对',
  '不是这个',
  '我不喜欢',
  '没有',
  '不是',
  '停止',
  '帮帮我',
  '我痛',
  '痛',
  '疼',
  '我这里疼',
  '我不舒服',
  '不舒服',
  '头痛',
  '肚子疼',
  '背痛',
  '腰背痛',
  '牙痛',
  '痒',
  '想吐',
  '皮疹',
  '伤口',
  '有些疼',
  '很疼',
  '非常疼',
  '洒了',
  '掉了',
  '找不到',
  '我说不出话',
  '坏'
]);

const SOCIAL_PRAGMATIC_LABELS = new Set([
  '是',
  '好',
  '好的',
  '对',
  '你好',
  '再见',
  '谢谢',
  '请',
  '再说一次',
  '说慢一点',
  '等一下',
  '一会儿',
  '说不清'
]);

const PRONOUN_PERSON_LABELS = new Set([
  '我',
  '你',
  '他',
  '她',
  '我们',
  '你们',
  '他们',
  '我是',
  '你是',
  '我有',
  '我的',
  '您的',
  '这是',
  '医生',
  '护士',
  '家人'
]);

const DESCRIPTOR_STATE_LABELS = new Set([
  '不疼',
  '有一点疼',
  '冷',
  '热',
  '物体热',
  '我饿了',
  '饿',
  '我渴了',
  '渴',
  '开心',
  '伤心',
  '生气',
  '害怕',
  '困惑',
  '兴奋',
  '放松',
  '一点'
]);

const MISC_NEUTRAL_LABELS = new Set([
  '和',
  '0',
  '1',
  '2',
  '3',
  '4',
  '5',
  '6',
  '7',
  '8',
  '9',
  '10'
]);

const PEOPLE_BOARDS = new Set(['SkUlYTw3wT-', 'ryLbKpv3PpZ', 'ryvbt6w2D6W']);
const DESCRIPTOR_BOARDS = new Set([
  'HkclK6DnDTb',
  'H1y-FaPnvaW',
  'HkfgYpv2vaW',
  'BJRtpPnP6b',
  'SkNbtaP3vaZ',
  'H1bgYTD2DaW',
  'HkYF6DnP6-'
]);

export function inferBuiltInTileFitzgeraldSlot(tile, boardId = '', resolvedLabel = '') {
  if (!tile || typeof tile !== 'object') {
    return PASTEL_FITZGERALD_SLOTS.misc_neutral;
  }
  const label = String(resolvedLabel || tile.label || '').trim();
  const key = String(tile.labelKey || tile.keyPath || '').trim().toLowerCase();

  if (key.startsWith('symbol.number.') || MISC_NEUTRAL_LABELS.has(label) || /^\d+$/.test(label)) {
    return PASTEL_FITZGERALD_SLOTS.misc_neutral;
  }
  if (key.startsWith('symbol.question.') || boardId === 'B1SWKaDhPpZ') {
    return PASTEL_FITZGERALD_SLOTS.question;
  }
  if (URGENT_OR_NEGATION_LABELS.has(label)) {
    return PASTEL_FITZGERALD_SLOTS.urgent_negation;
  }
  if (SOCIAL_PRAGMATIC_LABELS.has(label)) {
    return PASTEL_FITZGERALD_SLOTS.social_pragmatic;
  }
  if (DESCRIPTOR_STATE_LABELS.has(label)) {
    return PASTEL_FITZGERALD_SLOTS.descriptor_state;
  }
  if (
    PRONOUN_PERSON_LABELS.has(label) ||
    key.startsWith('symbol.peoplerelationship.') ||
    key.startsWith('symbol.peopleprofession.')
  ) {
    return PASTEL_FITZGERALD_SLOTS.pronoun_person;
  }

  const role = inferPictogramRole({ ...tile, label: label || tile.label }, boardId);
  if (
    PEOPLE_BOARDS.has(boardId) &&
    role !== PREDICTION_ROLES.verb_care &&
    role !== PREDICTION_ROLES.verb_eat &&
    role !== PREDICTION_ROLES.verb_drink
  ) {
    return PASTEL_FITZGERALD_SLOTS.pronoun_person;
  }
  if (boardId === 'HJgeKTv3vpW') {
    return PASTEL_FITZGERALD_SLOTS.misc_neutral;
  }
  if (
    DESCRIPTOR_BOARDS.has(boardId) &&
    role !== PREDICTION_ROLES.verb_care &&
    role !== PREDICTION_ROLES.negation
  ) {
    return PASTEL_FITZGERALD_SLOTS.descriptor_state;
  }
  if (role === PREDICTION_ROLES.unknown) {
    return PASTEL_FITZGERALD_SLOTS.noun_object;
  }
  return mapPredictionRoleToFitzgeraldSlot(role);
}

export function inferBuiltInTilePastelHex(tile, boardId = '', resolvedLabel = '') {
  if (tile && (tile.loadBoard || tile.loadBoardId || tile.type === 'folder')) {
    return PASTEL_FOLDER_CONTAINER_HEX;
  }
  const slot = inferBuiltInTileFitzgeraldSlot(tile, boardId, resolvedLabel);
  return PASTEL_FITZGERALD_COLORS[slot] || PASTEL_FITZGERALD_COLORS.misc_neutral;
}

export function resolveRuntimeTilePastelHex(tile, options = {}) {
  if (!tile || typeof tile !== 'object') {
    return PASTEL_FITZGERALD_COLORS.misc_neutral;
  }
  if (tile.loadBoard || tile.loadBoardId || tile.type === 'folder') {
    return PASTEL_FOLDER_CONTAINER_HEX;
  }
  const boardId = String(options.boardId || tile.boardId || '').trim();
  const label = String(
    options.resolvedLabel ||
      tile.label ||
      cardLabel(tile) ||
      tile.vocalization ||
      ''
  ).trim();
  const keyPath = String(tile.keyPath || tile.labelKey || '').trim();
  const category = String(
    tile.communicationCategory ||
      tile.categoryId ||
      tile.communication?.category ||
      ''
  ).trim();
  const synonyms =
    tile.communicationSynonyms || tile.communication?.synonyms || '';

  const classification = suggestPictureClassification({
    label,
    synonyms,
    category,
    keyPath
  });
  if (classification && classification.confidence !== 'low') {
    return classification.pastelHex || PASTEL_FITZGERALD_COLORS.misc_neutral;
  }

  const keyLower = keyPath.toLowerCase();
  if (keyLower.startsWith('symbol.question.') || boardId === 'B1SWKaDhPpZ') {
    return PASTEL_FITZGERALD_COLORS.question;
  }
  if (
    keyLower.startsWith('symbol.peoplerelationship.') ||
    keyLower.startsWith('symbol.peopleprofession.') ||
    PEOPLE_BOARDS.has(boardId)
  ) {
    return PASTEL_FITZGERALD_COLORS.pronoun_person;
  }
  if (DESCRIPTOR_BOARDS.has(boardId)) {
    return PASTEL_FITZGERALD_COLORS.descriptor_state;
  }
  return PASTEL_FITZGERALD_COLORS.misc_neutral;
}

export function ensureTilePastelBackgroundColor(tile, options = {}) {
  if (!tile || typeof tile !== 'object') {
    return tile;
  }
  if (!isMissingOrWhiteBackgroundColor(tile.backgroundColor)) {
    return tile;
  }
  return {
    ...tile,
    backgroundColor: resolveRuntimeTilePastelHex(tile, options)
  };
}
