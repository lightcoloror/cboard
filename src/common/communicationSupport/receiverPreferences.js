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

export const RECEIVER_LANGUAGE_PERSISTENCE_MODES = Object.freeze({
  fixedDefault: 'fixed-default',
  rememberSwitch: 'remember-switch'
});

export const RECEIVER_LANGUAGE_PERSISTENCE_OPTIONS = Object.freeze([
  Object.freeze({
    value: RECEIVER_LANGUAGE_PERSISTENCE_MODES.fixedDefault,
    label: '固定默认语言（角标仅本次临时切换）',
    description: '下次打开恢复默认语言；接收端角标可临时切换，不覆盖默认设置'
  }),
  Object.freeze({
    value: RECEIVER_LANGUAGE_PERSISTENCE_MODES.rememberSwitch,
    label: '角标随切随记（每次切换自动记住）',
    description: '在接收端点击角标切换普通话或粤语时，自动保存为下次默认'
  })
]);

export const DEFAULT_RECEIVER_PREFERENCES = Object.freeze({
  weakVoiceSafeMode: false,
  slowSpeechPause: false,
  imageOcrEnabled: false,
  recognitionLanguage: 'zh-CN',
  languagePersistenceMode: RECEIVER_LANGUAGE_PERSISTENCE_MODES.fixedDefault
});

export function normalizeReceiverRecognitionLanguage(value) {
  return value === 'yue-HK' ? 'yue-HK' : 'zh-CN';
}

export function normalizeReceiverLanguagePersistenceMode(value) {
  return value === RECEIVER_LANGUAGE_PERSISTENCE_MODES.rememberSwitch
    ? RECEIVER_LANGUAGE_PERSISTENCE_MODES.rememberSwitch
    : RECEIVER_LANGUAGE_PERSISTENCE_MODES.fixedDefault;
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
    slowSpeechPause: input.slowSpeechPause === true,
    imageOcrEnabled: input.imageOcrEnabled === true,
    recognitionLanguage: normalizeReceiverRecognitionLanguage(
      input.recognitionLanguage
    ),
    languagePersistenceMode: normalizeReceiverLanguagePersistenceMode(
      input.languagePersistenceMode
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

export function applyReceiverCornerLanguageSwitch(
  nextLanguage,
  currentPreferences = loadReceiverPreferences()
) {
  const normalizedLang = normalizeReceiverRecognitionLanguage(nextLanguage);
  const current = normalizeReceiverPreferences(currentPreferences);
  if (
    current.languagePersistenceMode ===
    RECEIVER_LANGUAGE_PERSISTENCE_MODES.rememberSwitch
  ) {
    const saved = saveReceiverPreferences({
      ...current,
      recognitionLanguage: normalizedLang
    });
    return {
      persisted: saved.ok,
      sessionLanguage: saved.preferences.recognitionLanguage,
      preferences: saved.preferences
    };
  }
  return {
    persisted: false,
    sessionLanguage: normalizedLang,
    preferences: current
  };
}
