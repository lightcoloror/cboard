import boards from './api/boards.json';
import picSeePal from './api/corePicSeePal.json';

export const DEFAULT_BOARDS = {
  advanced: boards.advanced,
  picSeePal: picSeePal
};

export const deepCopy = obj => JSON.parse(JSON.stringify(obj));

export const isDataURL = str =>
  typeof str === 'string' && str.startsWith('data:');

export const isLocalFileURL = str =>
  typeof str === 'string' && /^(file|cdvfile):/i.test(str);

export const tileSoundFileExtension = source => {
  if (/^data:audio\/(?:x-)?wav[;,]/i.test(source)) return 'wav';
  if (/^data:audio\/(?:mp4|x-m4a)[;,]/i.test(source)) return 'm4a';
  return 'mp3';
};

export const dataURLtoBlob = dataurl => {
  const arr = dataurl.split(',');
  const type = arr[0].match(/:(.*?);/)[1];
  const bstr = atob(arr[1]);
  let n = bstr.length;
  const u8arr = new Uint8Array(n);

  while (n--) {
    u8arr[n] = bstr.charCodeAt(n);
  }

  return new Blob([u8arr], { type });
};

export const resolveBoardName = ({ name, nameKey }, intl) => {
  if (name) return name;
  if (nameKey && intl?.messages?.[nameKey]) {
    return intl.formatMessage({ id: nameKey });
  }
  return '';
};

export const resolveTileLabel = (tile, intl) => {
  if (!tile) {
    return '';
  }

  const { label, labelKey } = tile;

  if (label) return label;
  if (labelKey && intl?.messages?.[labelKey]) {
    return intl.formatMessage({ id: labelKey });
  }
  return '';
};
