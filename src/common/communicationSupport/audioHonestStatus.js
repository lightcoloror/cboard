export const TEST_AUDIO_PHRASE = '听到了吗';
export const HOST_LOW_VOLUME_THRESHOLD = 0.1;

function normalizeUnitVolume(raw) {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return null;
  if (raw < 0) return 0;
  if (raw > 1) return 1;
  return raw;
}

/**
 * Only reads an explicit host-injected media volume bridge when available.
 * Standard browsers and WebViews return null instead of guessing system mute.
 */
export function readHostAudioVolume(
  win = typeof window === 'undefined' ? undefined : window
) {
  try {
    const getter = win?.__TUYUJIA_HOST_AUDIO__?.getMediaVolume;
    if (typeof getter !== 'function') return null;
    return normalizeUnitVolume(getter());
  } catch (_) {
    return null;
  }
}

/**
 * Evaluates honest, permission-free audio output readiness for patient UI.
 * Never fabricates system volume percentages or infers hardware mute state.
 */
export function evaluateHonestAudioStatus({
  appVolume = 1,
  appMuted = false,
  hostVolume = null,
  hasUsableVoices = true,
  speechFailed = false
} = {}) {
  const normalizedAppVolume = normalizeUnitVolume(appVolume);
  const safeAppVolume =
    normalizedAppVolume === null ? 1 : normalizedAppVolume;
  const normalizedHostVolume = normalizeUnitVolume(hostVolume);

  let systemVolumeState = 'unknown';
  if (normalizedHostVolume !== null) {
    if (normalizedHostVolume === 0) systemVolumeState = 'muted';
    else if (normalizedHostVolume <= HOST_LOW_VOLUME_THRESHOLD) {
      systemVolumeState = 'low';
    } else systemVolumeState = 'ok';
  }

  let appVolumeState = 'ok';
  if (appMuted || safeAppVolume === 0) appVolumeState = 'muted';
  else if (safeAppVolume <= HOST_LOW_VOLUME_THRESHOLD) appVolumeState = 'low';

  const shouldShowNotice = Boolean(
    speechFailed ||
      appVolumeState === 'muted' ||
      systemVolumeState === 'muted' ||
      systemVolumeState === 'low'
  );

  let headline = '可以点一下试听声音';
  let guidance = '按侧面音量+键或拨回响铃可调大声音，试听不会加入句栏。';

  if (appVolumeState === 'muted') {
    headline = '应用内声音已关小或静音，可先给对方看图';
    guidance = '请调高应用音量，或按侧面音量+键、拨回响铃后再试听一声。';
  } else if (systemVolumeState === 'muted' || systemVolumeState === 'low') {
    headline = '当前音量较低或已静音，请直接给对方看图';
    guidance = '请按侧面音量+键或拨回响铃，也可以点「试一下声音」听一声。';
  } else if (speechFailed) {
    headline = '暂时无法播放声音，可让身边的人看图';
    guidance = '请按侧面音量+键或拨回响铃，再点「试一下声音」确认是否能听见。';
  } else if (systemVolumeState === 'unknown') {
    headline = '浏览器无法读取手机音量开关，请点此试听';
    guidance = '请按侧面音量+键或拨回响铃，点「试一下声音」听一声，不会加入句栏。';
  }

  return {
    systemVolumeState,
    appVolumeState,
    appVolume: safeAppVolume,
    hostVolume: normalizedHostVolume,
    hasUsableVoices: Boolean(hasUsableVoices),
    speechFailed: Boolean(speechFailed),
    canReportSystemVolume: normalizedHostVolume !== null,
    shouldShowNotice,
    headline,
    guidance
  };
}
