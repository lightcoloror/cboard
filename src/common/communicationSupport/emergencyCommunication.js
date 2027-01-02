import { boardPreferenceStorage } from '../../demoMode';
import pictograms from './emergencyPictograms.json';

export const EMERGENCY_CUSTOM_SLOT_ID = 'custom';
export const EMERGENCY_CUSTOM_SLOT_STORAGE_KEY = 'tuyujia-emergency-custom-slot';
export const EMERGENCY_SHEET_META_STORAGE_KEY = 'tuyujia-emergency-sheet-meta';
export const EMERGENCY_CUSTOM_SLOT_CHANGED_EVENT =
  'tuyujia-emergency-custom-slot-changed';
export const EMERGENCY_CUSTOM_SLOT_MAX_LENGTH = 40;

export function formatEmergencySheetDate(date = new Date()) {
  const target = date instanceof Date ? date : new Date(date);
  if (Number.isNaN(target.getTime())) return '';
  const year = target.getFullYear();
  const month = String(target.getMonth() + 1).padStart(2, '0');
  const day = String(target.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function loadEmergencySheetMeta() {
  try {
    const raw = boardPreferenceStorage().getItem(
      EMERGENCY_SHEET_META_STORAGE_KEY
    );
    if (!raw) return { version: 1, updatedAt: '' };
    const parsed = JSON.parse(raw);
    const version =
      Number.isInteger(parsed?.version) && parsed.version >= 1
        ? parsed.version
        : 1;
    const updatedAt =
      typeof parsed?.updatedAt === 'string' ? parsed.updatedAt.trim() : '';
    return { version, updatedAt };
  } catch (_) {
    return { version: 1, updatedAt: '' };
  }
}

export const FIXED_EMERGENCY_COMMUNICATION_PHRASES = Object.freeze([
  Object.freeze({
    id: 'breath',
    image: pictograms.breath,
    label: '呼吸困难',
    text: '我呼吸困难',
    tone: 'critical'
  }),
  Object.freeze({
    id: 'help',
    image: pictograms.help,
    label: '帮帮我',
    text: '帮帮我',
    tone: 'critical'
  }),
  Object.freeze({
    id: 'pain',
    image: pictograms.pain,
    label: '我很痛',
    text: '我很痛',
    tone: 'warning'
  }),
  Object.freeze({
    id: 'doctor',
    image: pictograms.doctor,
    label: '叫医生',
    text: '请叫医生',
    tone: 'critical'
  }),
  Object.freeze({
    id: 'stop',
    image: pictograms.stop,
    label: '停下来',
    text: '停下来',
    tone: 'warning'
  }),
  Object.freeze({
    id: 'callFamily',
    image: pictograms.callFamily,
    label: '叫家人',
    text: '请叫家人',
    tone: 'need'
  }),
  Object.freeze({
    id: 'uncomfortable',
    image: pictograms.uncomfortable,
    label: '不舒服',
    text: '我不舒服',
    tone: 'warning'
  }),
  Object.freeze({
    id: 'scared',
    image: pictograms.scared,
    label: '我害怕',
    text: '我害怕',
    tone: 'fear'
  })
]);

export const EMERGENCY_CUSTOM_SLOT_PRESETS = Object.freeze({
  home: Object.freeze({
    mode: 'home',
    title: '居家预设',
    label: '快打 120',
    text: '快打 120，请帮我叫救护车',
    image: pictograms.custom,
    tone: 'need'
  }),
  hospital: Object.freeze({
    mode: 'hospital',
    title: '医院预设',
    label: '叫护士吸痰',
    text: '请叫护士，帮我吸痰',
    image: pictograms.hospitalCustom,
    tone: 'need'
  })
});

export const DEFAULT_EMERGENCY_CUSTOM_SLOT = Object.freeze({
  mode: 'home',
  customText: ''
});

export function normalizeEmergencyCustomSlot(value) {
  const input = value && typeof value === 'object' ? value : {};
  const mode =
    input.mode === 'hospital' || input.mode === 'custom' ? input.mode : 'home';
  const customText = String(input.customText || '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, EMERGENCY_CUSTOM_SLOT_MAX_LENGTH);
  return { mode, customText };
}

export function loadEmergencyCustomSlot() {
  try {
    const raw = boardPreferenceStorage().getItem(
      EMERGENCY_CUSTOM_SLOT_STORAGE_KEY
    );
    if (!raw) return { ...DEFAULT_EMERGENCY_CUSTOM_SLOT };
    return normalizeEmergencyCustomSlot(JSON.parse(raw));
  } catch (_) {
    return { ...DEFAULT_EMERGENCY_CUSTOM_SLOT };
  }
}

export function saveEmergencyCustomSlot(value) {
  const normalized = normalizeEmergencyCustomSlot(value);
  let nextMeta = loadEmergencySheetMeta();
  try {
    const storage = boardPreferenceStorage();
    storage.setItem(
      EMERGENCY_CUSTOM_SLOT_STORAGE_KEY,
      JSON.stringify(normalized)
    );
    nextMeta = {
      version: nextMeta.version + 1,
      updatedAt: formatEmergencySheetDate()
    };
    storage.setItem(
      EMERGENCY_SHEET_META_STORAGE_KEY,
      JSON.stringify(nextMeta)
    );
  } catch (_) {
    return { ok: false, slot: normalized };
  }
  if (
    typeof window !== 'undefined' &&
    typeof window.dispatchEvent === 'function' &&
    typeof window.CustomEvent === 'function'
  ) {
    window.dispatchEvent(
      new window.CustomEvent(EMERGENCY_CUSTOM_SLOT_CHANGED_EVENT, {
        detail: normalized
      })
    );
  }
  return { ok: true, slot: normalized, meta: nextMeta };
}

export function buildEmergencyCustomLabel(text) {
  const normalized = String(text || '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!normalized) return EMERGENCY_CUSTOM_SLOT_PRESETS.home.label;
  if (normalized.length <= 8) return normalized;
  const firstClause = normalized.split(/[，,。！!；;]/)[0].trim();
  if (firstClause && firstClause.length <= 8) return firstClause;
  return normalized.slice(0, 8);
}

export function buildEmergencyCustomPhrase(slot = loadEmergencyCustomSlot()) {
  const normalized = normalizeEmergencyCustomSlot(slot);
  if (normalized.mode === 'hospital') {
    const preset = EMERGENCY_CUSTOM_SLOT_PRESETS.hospital;
    return Object.freeze({
      id: EMERGENCY_CUSTOM_SLOT_ID,
      image: preset.image,
      label: preset.label,
      text: preset.text,
      tone: preset.tone,
      presetMode: 'hospital'
    });
  }
  if (normalized.mode === 'custom' && normalized.customText) {
    return Object.freeze({
      id: EMERGENCY_CUSTOM_SLOT_ID,
      label: buildEmergencyCustomLabel(normalized.customText),
      text: normalized.customText,
      tone: 'need',
      presetMode: 'custom'
    });
  }
  const preset = EMERGENCY_CUSTOM_SLOT_PRESETS.home;
  return Object.freeze({
    id: EMERGENCY_CUSTOM_SLOT_ID,
    image: preset.image,
    label: preset.label,
    text: preset.text,
    tone: preset.tone,
    presetMode: 'home'
  });
}

export const EMERGENCY_COMMUNICATION_PHRASES = Object.freeze([
  ...FIXED_EMERGENCY_COMMUNICATION_PHRASES,
  buildEmergencyCustomPhrase(DEFAULT_EMERGENCY_CUSTOM_SLOT)
]);

export function getEmergencyCommunicationPhrases(
  slot = loadEmergencyCustomSlot()
) {
  return [
    ...FIXED_EMERGENCY_COMMUNICATION_PHRASES,
    buildEmergencyCustomPhrase(slot)
  ];
}

export function getEmergencyCommunicationPhrase(
  id,
  slot = loadEmergencyCustomSlot()
) {
  const normalizedId = String(id || '').trim();
  return (
    getEmergencyCommunicationPhrases(slot).find(
      phrase => phrase.id === normalizedId
    ) || null
  );
}

export function buildEmergencyCommunicationFallback(
  id,
  slot = loadEmergencyCustomSlot()
) {
  const phrase = getEmergencyCommunicationPhrase(id, slot);
  return phrase
    ? {
        text: phrase.text,
        ariaLabel: `紧急求助：${phrase.text}`,
        visibleDurationMs: 5000
      }
    : null;
}
