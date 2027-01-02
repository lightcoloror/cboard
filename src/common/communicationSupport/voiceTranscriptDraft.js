import { buildLocalDialectNormalization } from './dialectNormalization';

// These pauses and repetitions have a reviewed reading as complete utterances.
// Hard sentence boundaries and other repetitions can change meaning.
const PAUSE_REPAIRS = new Map([
  ['我，嗯，想，喝水', '我想喝水'],
  ['我，嗯，想，饮水', '我想喝水'],
  ['我，嗯，想，飲水', '我想喝水'],
  ['我想，喝水', '我想喝水'],
  ['那个，不要，不要冷水', '不要冷水'],
  ['我想，我想上厕所', '我想上厕所']
]);

const HOMOPHONE_REPAIRS = [
  [/^((?:我)?(?:想|不想))合水$/, '$1喝水'],
  [/^((?:我)?(?:想|不想|要|想要|不要)?)上[测測]所$/, '$1上厕所'],
  [/^((?:我)?)度子[疼痛]$/, '$1肚子疼'],
  [/^((?:我)?)不[药藥]([冷热温]水)$/, '$1不要$2']
];

const POSSIBLY_MISHEARD = /合水|上[测測]所|度子[疼痛]|不[药藥]|[饮飲]水[机機]/;
const AMBIGUOUS_WATER = /^(?:我?(?:不想|想|要))?(?:河水|[药藥]水)$/;

// The general dialect lexicon uses substring replacements. Only use its
// output automatically when the entire transcript consists of known clauses.
const SAFE_DIALECT_CLAUSES = [
  /^(?:我|你)?(?:[系係]唔[系係]|是不是)?(?:想|要|不想|唔想|不要|唔要)?[饮飲喝][冷凍冻热熱温溫]?水$/,
  /^(?:我|你)?(?:想|要|不想|唔想|不要|唔要)?(?:(?:去|上)[厕廁]所|[食吃][饭飯]|返屋企|回家|[冲沖][凉涼]|瞓[觉覺])$/,
  /^(?:我|你)?(?:(?:不|唔)舒服|肚痛|肚子疼|(?:不要|唔要|要)[冷凍冻热熱温溫]?水)$/,
  /^(?:[系係]唔[系係]|唔要|[凍冻]水)$/
];

export function buildVoiceTranscriptDraft(sourceText) {
  const original = { text: sourceText, kind: 'original' };
  const text = sourceText.trim();
  const [, phrase, punctuation] = text.match(/^([\s\S]*?)([。！？.!?]*)$/);
  const pauseRepair = PAUSE_REPAIRS.get(phrase.replace(/\s*[,，]\s*/g, '，'));
  if (pauseRepair) return { text: pauseRepair + punctuation, kind: 'repair' };

  for (const [pattern, replacement] of HOMOPHONE_REPAIRS) {
    if (pattern.test(phrase)) {
      return { text: phrase.replace(pattern, replacement) + punctuation, kind: 'repair' };
    }
  }

  const needsReview = { text: sourceText, kind: 'review' };
  if (POSSIBLY_MISHEARD.test(text) || AMBIGUOUS_WATER.test(phrase)) return needsReview;

  let changed = false;
  let allClausesKnown = true;
  const parts = sourceText.split(/([，,。！？.!?；;\r\n]+)/);
  const dialectText = parts.map((part, index) => {
    if (index % 2 !== 0 || !part.trim()) return part;
    const clause = part.trim();
    allClausesKnown =
      allClausesKnown && SAFE_DIALECT_CLAUSES.some(pattern => pattern.test(clause));
    const result = buildLocalDialectNormalization(clause);
    if (!result?.changed) return part;
    changed = true;
    return part.replace(clause, () => result.normalizedText);
  }).join('');

  if (!changed) return original;
  return allClausesKnown ? { text: dialectText, kind: 'dialect' } : needsReview;
}
