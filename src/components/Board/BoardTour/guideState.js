import { getCommunicationStoragePort } from '../../../common/communicationSupport/localData';

const key = 'tuyujia-board-guide-v1';

export const learning = step => ['first', 'family', 'practice', 'demo'].includes(step);

export function readGuide() {
  try {
    const data = JSON.parse(getCommunicationStoragePort().getItem(key) || '{}');
    return {
      patient: ['spoken', 'dismissed'].includes(data.patient) ? data.patient : null,
      family: ['photo', 'simple', 'done'].includes(data.family) ? data.family : null
    };
  } catch (_) {
    return {};
  }
}

export function recordGuide(update) {
  // Only state, never a label, a selected file, a picture or a sentence.
  try {
    getCommunicationStoragePort().setItem(key, JSON.stringify({ ...readGuide(), ...update }));
  } catch (_) {
    // Keep communication available when storage is full or disabled.
  }
}
