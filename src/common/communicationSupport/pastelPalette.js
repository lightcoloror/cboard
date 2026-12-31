import { PREDICTION_ROLES } from './predictionSlots';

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

const INVALID_OR_TRANSPARENT_KEYWORDS = new Set([
  '',
  'transparent',
  'none',
  'white',
  'inherit',
  'initial',
  'unset'
]);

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

export function isMissingOrWhiteBackgroundColor(input) {
  if (input === undefined || input === null || typeof input !== 'string') {
    return true;
  }
  const trimmed = input.trim();
  const lower = trimmed.toLowerCase();
  if (INVALID_OR_TRANSPARENT_KEYWORDS.has(lower)) {
    return true;
  }
  const hex4 = /^#([0-9a-f]{3})([0-9a-f])$/.exec(lower);
  if (hex4) {
    return hex4[2] === '0' || hex4[1] === 'fff';
  }
  const hex8 = /^#([0-9a-f]{6})([0-9a-f]{2})$/.exec(lower);
  if (hex8) {
    return hex8[2] === '00' || hex8[1] === 'ffffff';
  }
  const rgbaMatch = /^rgba\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*([0-9.]+)\s*\)$/.exec(
    lower
  );
  if (rgbaMatch) {
    const r = Number(rgbaMatch[1]);
    const g = Number(rgbaMatch[2]);
    const b = Number(rgbaMatch[3]);
    const a = Number(rgbaMatch[4]);
    if (a === 0) return true;
    if (r === 255 && g === 255 && b === 255) return true;
    return false;
  }
  const hslaMatch = /^hsla\(\s*[^,]+,\s*[^,]+,\s*[^,]+,\s*([0-9.]+)\s*\)$/.exec(
    lower
  );
  if (hslaMatch && Number(hslaMatch[1]) === 0) {
    return true;
  }
  const hex = normalizeHexColor(trimmed);
  if (hex === '#FFFFFF') {
    return true;
  }
  return false;
}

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
