export const EMERGENCY_COMMUNICATION_PHRASES = Object.freeze([
  Object.freeze({
    id: 'help',
    image: '/symbols/arasaac/picinterpreter-care/32648.png',
    label: '帮帮我',
    text: '帮帮我',
    tone: 'critical'
  }),
  Object.freeze({
    id: 'pain',
    image: '/symbols/arasaac/picinterpreter-care/2367.png',
    label: '我很痛',
    text: '我很痛',
    tone: 'warning'
  }),
  Object.freeze({
    id: 'doctor',
    image: '/symbols/arasaac/picinterpreter-care/32085.png',
    label: '叫医生',
    text: '请叫医生',
    tone: 'critical'
  }),
  Object.freeze({
    id: 'scared',
    image: '/symbols/mulberry/afraid_man.svg',
    label: '我害怕',
    text: '我害怕',
    tone: 'fear'
  }),
  Object.freeze({
    id: 'uncomfortable',
    image: '/symbols/arasaac/picinterpreter-care/32528.png',
    label: '不舒服',
    text: '我不舒服',
    tone: 'warning'
  }),
  Object.freeze({
    id: 'quiet',
    image: '/symbols/mulberry/quiet.svg',
    label: '请安静',
    text: '请安静',
    tone: 'calm'
  }),
  Object.freeze({
    id: 'water',
    image: '/symbols/arasaac/picinterpreter-care/37207.png',
    label: '要喝水',
    text: '我要喝水',
    tone: 'need'
  }),
  Object.freeze({
    id: 'toilet',
    image: '/symbols/arasaac/picinterpreter-care/37331.png',
    label: '上厕所',
    text: '我要上厕所',
    tone: 'need'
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
