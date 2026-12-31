import { boardPreferenceStorage } from '../../demoMode';

export const RECEIVER_PREFERENCES_STORAGE_KEY = 'tuyujia-receiver-preferences';
export const RECEIVER_PREFERENCES_CHANGED_EVENT =
  'tuyujia-receiver-preferences-changed';

export const RECEIVER_LANGUAGE_OPTIONS = Object.freeze([
  Object.freeze({
    value: 'zh-CN',
    label: '普通话优先',
    shortLabel: '普通话'
  }),
  Object.freeze({
    value: 'yue-HK',
    label: '粤语优先',
    shortLabel: '粤语'
  })
]);

export const DEFAULT_RECEIVER_PREFERENCES = Object.freeze({
  weakVoiceSafeMode: false,
  imageOcrEnabled: false,
  recognitionLanguage: 'zh-CN'
});

export function normalizeReceiverRecognitionLanguage(value) {
  return value === 'yue-HK' ? 'yue-HK' : 'zh-CN';
}

export function getReceiverLanguageShortLabel(value) {
  return normalizeReceiverRecognitionLanguage(value) === 'yue-HK'
    ? '粤语'
    : '普通话';
}

export function normalizeReceiverPreferences(value) {
  const input = value && typeof value === 'object' ? value : {};
  return {
    weakVoiceSafeMode: input.weakVoiceSafeMode === true,
    imageOcrEnabled: input.imageOcrEnabled === true,
    recognitionLanguage: normalizeReceiverRecognitionLanguage(
      input.recognitionLanguage
    )
  };
}

export function loadReceiverPreferences() {
  try {
    const raw = boardPreferenceStorage().getItem(
      RECEIVER_PREFERENCES_STORAGE_KEY
    );
    if (!raw) return { ...DEFAULT_RECEIVER_PREFERENCES };
    return normalizeReceiverPreferences(JSON.parse(raw));
  } catch (_) {
    return { ...DEFAULT_RECEIVER_PREFERENCES };
  }
}

export function saveReceiverPreferences(value) {
  const normalized = normalizeReceiverPreferences(value);
  try {
    boardPreferenceStorage().setItem(
      RECEIVER_PREFERENCES_STORAGE_KEY,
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
      new window.CustomEvent(RECEIVER_PREFERENCES_CHANGED_EVENT, {
        detail: normalized
      })
    );
  }
  return { ok: true, preferences: normalized };
}

export function updateReceiverPreferences(changes) {
  return saveReceiverPreferences({
    ...loadReceiverPreferences(),
    ...(changes && typeof changes === 'object' ? changes : {})
  });
}
