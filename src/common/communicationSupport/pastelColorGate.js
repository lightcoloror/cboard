import { PREDICTION_ROLES, inferPictogramRole } from './predictionSlots';

export const PASTEL_FITZGERALD_SLOTS = Object.freeze({
  pronoun_person: 'pronoun_person',
  verb_action: 'verb_action',
  noun_object: 'noun_object',
  descriptor_state: 'descriptor_state',
  social_pragmatic: 'social_pragmatic',
  urgent_negation: 'urgent_negation',
  question: 'question',
  misc_neutral: 'misc_neutral'
});

export const PASTEL_FITZGERALD_COLORS = Object.freeze({
  pronoun_person: '#FAF3C0',
  verb_action: '#DCF2E1',
  noun_object: '#FDE8D0',
  descriptor_state: '#E2EEFB',
  social_pragmatic: '#FCE4F0',
  urgent_negation: '#FADAD8',
  question: '#EDE4FA',
  misc_neutral: '#F4F5F2'
});

export const PASTEL_FOLDER_CONTAINER_HEX = '#E3ECE9';
export const FOLDER_TAB_BORDER_HEX = '#6E8B83';
export const FOLDER_BADGE_ICON_HEX = '#3D5A52';
export const CARD_SUBTLE_BORDER_HEX = '#76828A';

export const PASTEL_COLOR_SWATCH_ITEMS = Object.freeze([
  Object.freeze({
    slot: PASTEL_FITZGERALD_SLOTS.pronoun_person,
    hex: PASTEL_FITZGERALD_COLORS.pronoun_person,
    label: '淡鹅黄：代词与人物'
  }),
  Object.freeze({
    slot: PASTEL_FITZGERALD_SLOTS.verb_action,
    hex: PASTEL_FITZGERALD_COLORS.verb_action,
    label: '淡薄荷绿：动作词'
  }),
  Object.freeze({
    slot: PASTEL_FITZGERALD_SLOTS.noun_object,
    hex: PASTEL_FITZGERALD_COLORS.noun_object,
    label: '淡杏橙：物品与身体'
  }),
  Object.freeze({
    slot: PASTEL_FITZGERALD_SLOTS.descriptor_state,
    hex: PASTEL_FITZGERALD_COLORS.descriptor_state,
    label: '淡雾蓝：形容与状态'
  }),
  Object.freeze({
    slot: PASTEL_FITZGERALD_SLOTS.social_pragmatic,
    hex: PASTEL_FITZGERALD_COLORS.social_pragmatic,
    label: '淡樱粉：应答与礼貌'
  }),
  Object.freeze({
    slot: PASTEL_FITZGERALD_SLOTS.urgent_negation,
    hex: PASTEL_FITZGERALD_COLORS.urgent_negation,
    label: '淡珊瑚红：否定与疼痛'
  }),
  Object.freeze({
    slot: PASTEL_FITZGERALD_SLOTS.question,
    hex: PASTEL_FITZGERALD_COLORS.question,
    label: '淡薰衣草紫：疑问词'
  }),
  Object.freeze({
    slot: PASTEL_FITZGERALD_SLOTS.misc_neutral,
    hex: PASTEL_FITZGERALD_COLORS.misc_neutral,
    label: '暖米白：数字与通用'
  })
]);

export const ALLOWED_PASTEL_CARD_HEX_SET = new Set(
  Object.values(PASTEL_FITZGERALD_COLORS)
);

export function parseColorToRgb(input) {
  if (typeof input !== 'string') return null;
  const trimmed = input.trim();
  const hex6 = /^#([0-9a-fA-F]{6})$/.exec(trimmed);
  if (hex6) {
    const raw = hex6[1];
    return {
      r: parseInt(raw.slice(0, 2), 16),
      g: parseInt(raw.slice(2, 4), 16),
      b: parseInt(raw.slice(4, 6), 16)
    };
  }
  const hex3 = /^#([0-9a-fA-F]{3})$/.exec(trimmed);
  if (hex3) {
    const [r, g, b] = hex3[1].split('');
    return {
      r: parseInt(r + r, 16),
      g: parseInt(g + g, 16),
      b: parseInt(b + b, 16)
    };
  }
  const rgbMatch = /^rgb\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*\)$/i.exec(
    trimmed
  );
  if (rgbMatch) {
    const r = Number(rgbMatch[1]);
    const g = Number(rgbMatch[2]);
    const b = Number(rgbMatch[3]);
    if (r <= 255 && g <= 255 && b <= 255) {
      return { r, g, b };
    }
  }
  return null;
}

export function normalizeHexColor(input) {
  const rgb = parseColorToRgb(input);
  if (!rgb) return '';
  const toHex = n => n.toString(16).padStart(2, '0').toUpperCase();
  return `#${toHex(rgb.r)}${toHex(rgb.g)}${toHex(rgb.b)}`;
}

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

export function mapPredictionRoleToFitzgeraldSlot(role) {
  switch (role) {
    case PREDICTION_ROLES.subject:
      return PASTEL_FITZGERALD_SLOTS.pronoun_person;
    case PREDICTION_ROLES.modal:
    case PREDICTION_ROLES.verb_drink:
    case PREDICTION_ROLES.verb_eat:
    case PREDICTION_ROLES.verb_care:
    case PREDICTION_ROLES.complete_need:
      return PASTEL_FITZGERALD_SLOTS.verb_action;
    case PREDICTION_ROLES.object_drink:
    case PREDICTION_ROLES.object_food:
    case PREDICTION_ROLES.object_med:
    case PREDICTION_ROLES.body_part:
    case PREDICTION_ROLES.object_care:
      return PASTEL_FITZGERALD_SLOTS.noun_object;
    case PREDICTION_ROLES.modifier:
      return PASTEL_FITZGERALD_SLOTS.descriptor_state;
    case PREDICTION_ROLES.pragmatic:
      return PASTEL_FITZGERALD_SLOTS.social_pragmatic;
    case PREDICTION_ROLES.negation:
    case PREDICTION_ROLES.symptom:
      return PASTEL_FITZGERALD_SLOTS.urgent_negation;
    case PREDICTION_ROLES.question:
      return PASTEL_FITZGERALD_SLOTS.question;
    default:
      return PASTEL_FITZGERALD_SLOTS.misc_neutral;
  }
}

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
  if (tile && tile.loadBoard) {
    return PASTEL_FOLDER_CONTAINER_HEX;
  }
  const slot = inferBuiltInTileFitzgeraldSlot(tile, boardId, resolvedLabel);
  return PASTEL_FITZGERALD_COLORS[slot] || PASTEL_FITZGERALD_COLORS.misc_neutral;
}
