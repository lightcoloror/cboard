import { getCommunicationStorageScopeKey } from './localData';
import { getCommunicationMethodPassportTips } from './communicationMethodPreferences';

export const PASSPORT_STORAGE_PREFIX = 'tuyujia-communication-passport:';

export const PASSPORT_EMERGENCY_FIELD_LIMITS = Object.freeze({
  contactLabel: 20,
  contactNumber: 24,
  careCaution: 40
});

export const PASSPORT_PRIVACY_GUARD_MESSAGE =
  '为保护隐私，请勿填写身份证号或详细病历，仅保留简短称谓与照护提醒';

const ID_CARD_GUARD_RE = /(?:^|[^\dA-Za-z])\d{17}[\dXx](?:$|[^\dA-Za-z])/;

export const PASSPORT_PRESET_TIPS = Object.freeze([
  Object.freeze({
    id: 'speak-slowly',
    iconKind: 'passportSlow',
    tone: 'green',
    title: '请慢一点说',
    subtitle: '正常音量就可以，不用大声喊',
    spokenText: '我心里明白，只是说话有困难。请慢一点跟我说。',
    defaultEnabled: true
  }),
  Object.freeze({
    id: 'one-question',
    iconKind: 'passportOneQuestion',
    tone: 'peach',
    title: '一次只问一件事',
    subtitle: '可以用「是不是」或「要不要」问我',
    spokenText: '请一次只问我一件事。',
    defaultEnabled: true
  }),
  Object.freeze({
    id: 'wait-pointing',
    iconKind: 'passportPointCard',
    tone: 'pink',
    title: '请等我指图或点头',
    subtitle: '找图需要一点时间，请先别替我猜',
    spokenText: '请等我指图卡或者点头。',
    defaultEnabled: true
  }),
  Object.freeze({
    id: 'repeat-confirm',
    iconKind: 'passportConfirm',
    tone: 'lavender',
    title: '请把我的意思复述确认',
    subtitle: '猜对了我会点头或点确认键',
    spokenText: '请把我的意思复述一遍，跟我确认。',
    defaultEnabled: true
  }),
  Object.freeze({
    id: 'write-keywords',
    iconKind: 'passportWrite',
    tone: 'yellow',
    title: '听不清时请写几个关键词',
    subtitle: '写大字或指给我看更容易懂',
    spokenText: '如果没听懂，请写几个关键词给我看。',
    defaultEnabled: false
  }),
  Object.freeze({
    id: 'quiet-space',
    iconKind: 'passportQuiet',
    tone: 'neutral',
    title: '环境太吵时请凑近一点',
    subtitle: '安静一点我更容易听清',
    spokenText: '周围太吵我听不清，请安静一点再说。',
    defaultEnabled: false
  })
]);

const DEFAULT_ENABLED_TIP_IDS = Object.freeze(
  PASSPORT_PRESET_TIPS.filter(tip => tip.defaultEnabled).map(tip => tip.id)
);

const VALID_TIP_ID_SET = new Set(PASSPORT_PRESET_TIPS.map(tip => tip.id));

export const DEFAULT_COMMUNICATION_PASSPORT = Object.freeze({
  schemaVersion: 1,
  headline: '我心里明白，只是说话有困难',
  subheadline: '请看我的屏幕或等我指图',
  enabledTipIds: DEFAULT_ENABLED_TIP_IDS,
  optionalEmergency: Object.freeze({
    contactLabel: '',
    contactNumber: '',
    careCaution: ''
  })
});

function resolveBrowserStorage(storage) {
  if (storage) return storage;
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch (_) {
    return null;
  }
}

function clampString(value, maxLength) {
  const clean = String(value === undefined || value === null ? '' : value)
    .replace(/\s+/g, ' ')
    .trim();
  return Array.from(clean).slice(0, maxLength).join('');
}

export function getCommunicationPassportStorageKey(
  scopeKey = getCommunicationStorageScopeKey()
) {
  const safeScope = String(scopeKey || 'local').trim() || 'local';
  return `${PASSPORT_STORAGE_PREFIX}${safeScope}`;
}

export function containsSensitiveIdNumber(text) {
  return ID_CARD_GUARD_RE.test(String(text || '').trim());
}

export function normalizeCommunicationPassport(raw) {
  if (!raw || typeof raw !== 'object') {
    return {
      schemaVersion: 1,
      headline: DEFAULT_COMMUNICATION_PASSPORT.headline,
      subheadline: DEFAULT_COMMUNICATION_PASSPORT.subheadline,
      enabledTipIds: [...DEFAULT_ENABLED_TIP_IDS],
      optionalEmergency: {
        contactLabel: '',
        contactNumber: '',
        careCaution: ''
      }
    };
  }

  const enabledTipIds = Array.isArray(raw.enabledTipIds)
    ? Array.from(
        new Set(raw.enabledTipIds.filter(id => VALID_TIP_ID_SET.has(id)))
      )
    : [];

  const emergency =
    raw.optionalEmergency && typeof raw.optionalEmergency === 'object'
      ? raw.optionalEmergency
      : {};

  const rawContactLabel = String(emergency.contactLabel || '');
  const rawContactNumber = String(emergency.contactNumber || '');
  const rawCareCaution = String(emergency.careCaution || '');
  const blocked =
    containsSensitiveIdNumber(rawContactLabel) ||
    containsSensitiveIdNumber(rawContactNumber) ||
    containsSensitiveIdNumber(rawCareCaution);

  return {
    schemaVersion: 1,
    headline: DEFAULT_COMMUNICATION_PASSPORT.headline,
    subheadline: DEFAULT_COMMUNICATION_PASSPORT.subheadline,
    enabledTipIds:
      enabledTipIds.length > 0 ? enabledTipIds : [...DEFAULT_ENABLED_TIP_IDS],
    optionalEmergency: blocked
      ? { contactLabel: '', contactNumber: '', careCaution: '' }
      : {
          contactLabel: clampString(
            rawContactLabel,
            PASSPORT_EMERGENCY_FIELD_LIMITS.contactLabel
          ),
          contactNumber: clampString(
            rawContactNumber,
            PASSPORT_EMERGENCY_FIELD_LIMITS.contactNumber
          ),
          careCaution: clampString(
            rawCareCaution,
            PASSPORT_EMERGENCY_FIELD_LIMITS.careCaution
          )
        }
  };
}

export function validateCommunicationPassportDraft(draft = {}) {
  const emergency =
    draft && typeof draft.optionalEmergency === 'object' && draft.optionalEmergency
      ? draft.optionalEmergency
      : {};

  const rawFields = [
    String(emergency.contactLabel || '').trim(),
    String(emergency.contactNumber || '').trim(),
    String(emergency.careCaution || '').trim()
  ];

  if (rawFields.some(containsSensitiveIdNumber)) {
    return {
      ok: false,
      code: 'SENSITIVE_ID_NUMBER',
      error: PASSPORT_PRIVACY_GUARD_MESSAGE
    };
  }

  const enabled = Array.isArray(draft.enabledTipIds)
    ? draft.enabledTipIds.filter(id => VALID_TIP_ID_SET.has(id))
    : DEFAULT_ENABLED_TIP_IDS;

  if (enabled.length === 0) {
    return {
      ok: false,
      code: 'EMPTY_TIPS',
      error: '请至少保留一张沟通提示卡片'
    };
  }

  return {
    ok: true,
    value: normalizeCommunicationPassport({
      ...draft,
      enabledTipIds: enabled
    })
  };
}

export function loadCommunicationPassport({ storage, scopeKey } = {}) {
  const store = resolveBrowserStorage(storage);
  if (!store || typeof store.getItem !== 'function') {
    return normalizeCommunicationPassport(null);
  }
  try {
    const raw = store.getItem(getCommunicationPassportStorageKey(scopeKey));
    if (!raw) return normalizeCommunicationPassport(null);
    return normalizeCommunicationPassport(JSON.parse(raw));
  } catch (_) {
    return normalizeCommunicationPassport(null);
  }
}

export function saveCommunicationPassport(draft, { storage, scopeKey } = {}) {
  const validation = validateCommunicationPassportDraft(draft);
  if (!validation.ok) {
    return validation;
  }

  const store = resolveBrowserStorage(storage);
  const cleanPayload = {
    schemaVersion: 1,
    headline: validation.value.headline,
    subheadline: validation.value.subheadline,
    enabledTipIds: validation.value.enabledTipIds,
    optionalEmergency: validation.value.optionalEmergency
  };

  if (store && typeof store.setItem === 'function') {
    try {
      store.setItem(
        getCommunicationPassportStorageKey(scopeKey),
        JSON.stringify(cleanPayload)
      );
    } catch (_) {
      return {
        ok: false,
        code: 'STORAGE_UNAVAILABLE',
        error: '本机存储暂时不可用，请稍后重试'
      };
    }
  }

  return {
    ok: true,
    value: cleanPayload
  };
}

export function clearCommunicationPassport({
  storage,
  scopeKey,
  allScopes = false
} = {}) {
  const store = resolveBrowserStorage(storage);
  if (!store) return;
  try {
    if (!allScopes) {
      store.removeItem?.(getCommunicationPassportStorageKey(scopeKey));
      return;
    }
    if (typeof store.length === 'number' && typeof store.key === 'function') {
      const keysToDelete = [];
      for (let i = 0; i < store.length; i += 1) {
        const key = store.key(i);
        if (typeof key === 'string' && key.startsWith(PASSPORT_STORAGE_PREFIX)) {
          keysToDelete.push(key);
        }
      }
      keysToDelete.forEach(key => store.removeItem?.(key));
    } else {
      store.removeItem?.(getCommunicationPassportStorageKey(scopeKey));
      store.removeItem?.(getCommunicationPassportStorageKey('local'));
    }
  } catch (_) {}
}

export function hasOptionalEmergencyInfo(passport) {
  const em = passport?.optionalEmergency;
  if (!em || typeof em !== 'object') return false;
  return Boolean(
    String(em.contactLabel || '').trim() ||
      String(em.contactNumber || '').trim() ||
      String(em.careCaution || '').trim()
  );
}

/**
 * Builds spoken text strictly from universal de-identified communication tips.
 * NEVER includes optionalEmergency contactLabel / contactNumber / careCaution.
 */
export function buildCommunicationPassportSpokenText(
  passport,
  methodPreferences = null
) {
  const normalized = normalizeCommunicationPassport(passport);
  const enabledSet = new Set(normalized.enabledTipIds);
  const activeTips = PASSPORT_PRESET_TIPS.filter(tip => enabledSet.has(tip.id));
  const methodTips = methodPreferences
    ? getCommunicationMethodPassportTips(methodPreferences)
    : [];
  const firstIncludesIntro =
    activeTips.length > 0 && activeTips[0].id === 'speak-slowly';
  const parts = [];
  if (!firstIncludesIntro) {
    parts.push(`${normalized.headline}。${normalized.subheadline}。`);
  }
  activeTips.forEach(tip => {
    if (tip.spokenText) parts.push(tip.spokenText);
  });
  methodTips.forEach(tip => {
    if (tip.spokenText) parts.push(tip.spokenText);
  });
  return parts.join('');
}
