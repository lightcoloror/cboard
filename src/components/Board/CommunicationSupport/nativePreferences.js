import {
  DISPLAY_SIZE_EXTRALARGE,
  DISPLAY_SIZE_LARGE,
  DISPLAY_SIZE_STANDARD
} from '../../Settings/Display/Display.constants';
import API from '../../../api';
import { loadCommunicationPreferences, saveCommunicationPreferences } from '../../../common/communicationSupport/localData';

const COMMUNICATION_FONT_TO_CBOARD = {
  normal: DISPLAY_SIZE_STANDARD,
  large: DISPLAY_SIZE_LARGE,
  'extra-large': DISPLAY_SIZE_EXTRALARGE
};
const CBOARD_FONT_TO_COMMUNICATION = {
  [DISPLAY_SIZE_STANDARD]: 'normal',
  [DISPLAY_SIZE_LARGE]: 'large',
  [DISPLAY_SIZE_EXTRALARGE]: 'extra-large'
};
const COMMUNICATION_GRID_TO_CBOARD = {
  2: DISPLAY_SIZE_EXTRALARGE,
  3: DISPLAY_SIZE_LARGE,
  4: DISPLAY_SIZE_STANDARD
};
const CBOARD_GRID_TO_COMMUNICATION = {
  [DISPLAY_SIZE_STANDARD]: 4,
  [DISPLAY_SIZE_LARGE]: 3,
  [DISPLAY_SIZE_EXTRALARGE]: 2
};

export function mergeCboardPreferences(
  localPreferences,
  speechRate,
  displayFontSize,
  displayUiSize
) {
  return {
    ...localPreferences,
    speechRate: Number.isFinite(Number(speechRate))
      ? Number(speechRate)
      : localPreferences.speechRate,
    fontSize:
      CBOARD_FONT_TO_COMMUNICATION[displayFontSize] ||
      localPreferences.fontSize,
    gridColumns:
      CBOARD_GRID_TO_COMMUNICATION[displayUiSize] ||
      localPreferences.gridColumns
  };
}

// Apply only fields touched in this dialog. Native display/speech own their values.
export async function commitPreferences(previous, next, {
  displaySettings = {}, speechSettings = {}, isLogged, careMode, demoMode,
  onChangeDisplaySettings, onChangeSpeechRate
}, apply, notify) {
  const changes = {};
  Object.keys(next).forEach(key => {
    if (next[key] !== previous[key]) changes[key] = next[key];
  });
  let saved;
  try {
    saved = saveCommunicationPreferences({ ...loadCommunicationPreferences(), ...changes });
  } catch (_) {
    notify('偏好未保存，请重试', 'local-save-failed');
    return;
  }
  const patch = {};
  if ('fontSize' in changes || 'gridColumns' in changes) {
    const display = { ...displaySettings };
    if ('fontSize' in changes) display.fontSize = COMMUNICATION_FONT_TO_CBOARD[saved.fontSize];
    if ('gridColumns' in changes) display.uiSize = COMMUNICATION_GRID_TO_CBOARD[saved.gridColumns];
    patch.display = display;
    onChangeDisplaySettings(display);
  }
  if ('speechRate' in changes) {
    patch.speech = { ...speechSettings, rate: saved.speechRate };
    onChangeSpeechRate(saved.speechRate);
  }
  apply(mergeCboardPreferences(saved, patch.speech?.rate ?? speechSettings.rate,
    (patch.display || displaySettings).fontSize, (patch.display || displaySettings).uiSize));
  if (isLogged && !careMode && !demoMode && Object.keys(patch).length) {
    try {
      await API.updateSettings(patch);
    } catch (_) {
      notify('偏好已在本机生效，尚未同步');
    }
  }
}
