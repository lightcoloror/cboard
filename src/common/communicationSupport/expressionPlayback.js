import { dedupeOverlappingLabelPrefixes } from './phraseSuggestions';

export const EXPRESSION_PLAYBACK_FRAME_TYPES = {
  speech: 'speech',
  audio: 'audio'
};

function normalizeText(value) {
  return String(value === undefined || value === null ? '' : value).trim();
}

export function getTileSpeechText(tile, inSequence = false) {
  if (!tile) return '';
  const action = normalizeText(tile.action);
  if (action.startsWith('+')) return action.slice(1).trim();

  const label = normalizeText(tile.label);
  if (tile.standaloneVocalization === true && label) {
    // Localized stock labels can also be displayed in a non-Chinese locale.
    if (!/[\u3400-\u9fff]/.test(label)) return label;
    if (inSequence) return label === '我痛' ? '疼' : label;
  }
  return normalizeText(tile.vocalization) || label;
}

function createFrame(type) {
  return type === EXPRESSION_PLAYBACK_FRAME_TYPES.audio
    ? { type, clips: [] }
    : { type, textParts: [] };
}

export function getTileSoundBindingText(tile) {
  if (!tile) return '';
  return normalizeText(tile.vocalization) || normalizeText(tile.label);
}

export function isTileSoundValid(tile) {
  if (!tile || !normalizeText(tile.sound)) return false;
  if (tile.soundInvalidated === true) return false;
  if (tile.soundBoundText === undefined || tile.soundBoundText === null) {
    return true;
  }
  return normalizeText(tile.soundBoundText) === getTileSoundBindingText(tile);
}

export function createExpressionPlaybackFrames(output) {
  const frames = [];

  const tiles = (Array.isArray(output) ? output : []).filter(
    tile => getTileSpeechText(tile) || isTileSoundValid(tile)
  );
  tiles.forEach(tile => {
    const sound = isTileSoundValid(tile) ? normalizeText(tile.sound) : '';
    const speechText = getTileSpeechText(tile, tiles.length > 1);
    if (!sound && !speechText) return;

    const type = sound
      ? EXPRESSION_PLAYBACK_FRAME_TYPES.audio
      : EXPRESSION_PLAYBACK_FRAME_TYPES.speech;
    let frame = frames[frames.length - 1];
    if (!frame || frame.type !== type) {
      frame = createFrame(type);
      frames.push(frame);
    }

    if (type === EXPRESSION_PLAYBACK_FRAME_TYPES.audio) {
      frame.clips.push({ source: sound, fallbackText: speechText });
    } else if (speechText) {
      frame.textParts.push(speechText);
    }
  });

  return frames.map(frame =>
    frame.type === EXPRESSION_PLAYBACK_FRAME_TYPES.audio
      ? frame
      : {
          type: frame.type,
          text: dedupeOverlappingLabelPrefixes(frame.textParts).join(' ').trim()
        }
  );
}

function normalizeSentence(value) {
  return normalizeText(value)
    .replace(/[\s，。！？、,.!?;；:：]+/g, '')
    .toLocaleLowerCase();
}

export function canUseTileAudioForSentence(output, sentence) {
  const tiles = Array.isArray(output) ? output : [];
  if (!tiles.some(tile => isTileSoundValid(tile))) return false;
  const rawLabels = tiles.map(tile => normalizeText(tile && tile.label));
  const labelSentence = rawLabels.join('');
  const dedupedSentence = dedupeOverlappingLabelPrefixes(rawLabels).join('');
  const target = normalizeSentence(sentence);
  return Boolean(
    target &&
      (normalizeSentence(labelSentence) === target ||
        normalizeSentence(dedupedSentence) === target)
  );
}
