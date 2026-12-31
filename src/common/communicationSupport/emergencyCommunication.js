import pictograms from './emergencyPictograms.json';

export const EMERGENCY_COMMUNICATION_PHRASES = Object.freeze([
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
    id: 'scared',
    image: pictograms.scared,
    label: '我害怕',
    text: '我害怕',
    tone: 'fear'
  }),
  Object.freeze({
    id: 'uncomfortable',
    image: pictograms.uncomfortable,
    label: '不舒服',
    text: '我不舒服',
    tone: 'warning'
  }),
  Object.freeze({
    id: 'quiet',
    image: pictograms.quiet,
    label: '请安静',
    text: '请安静',
    tone: 'calm'
  }),
  Object.freeze({
    id: 'water',
    image: pictograms.water,
    label: '要喝水',
    text: '我要喝水',
    tone: 'need'
  }),
  Object.freeze({
    id: 'toilet',
    image: pictograms.toilet,
    label: '上厕所',
    text: '我要上厕所',
    tone: 'need'
  }),
  Object.freeze({
    id: 'callFamily',
    image: pictograms.callFamily,
    label: '叫家人',
    text: '请叫家人',
    tone: 'need'
  }),
  Object.freeze({
    id: 'breath',
    label: '呼吸困难',
    text: '我呼吸困难',
    tone: 'critical'
  })
]);

export function getEmergencyCommunicationPhrase(id) {
  const normalizedId = String(id || '').trim();
  return (
    EMERGENCY_COMMUNICATION_PHRASES.find(
      phrase => phrase.id === normalizedId
    ) || null
  );
}

export function buildEmergencyCommunicationFallback(id) {
  const phrase = getEmergencyCommunicationPhrase(id);
  return phrase
    ? {
        text: phrase.text,
        ariaLabel: `紧急求助：${phrase.text}`,
        visibleDurationMs: 5000
      }
    : null;
}
