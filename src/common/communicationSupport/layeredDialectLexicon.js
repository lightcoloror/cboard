export const DIALECT_LEXICON_LAYERS = Object.freeze([
  'public_exact',
  'public_variant_bridge',
  'regional_fuzzy',
  'family_private',
  'session_context',
  'protected_spans'
]);

const NEGATION = /不|没|沒|无|無|勿|别|別|莫|未|唔|冇|咪|毋|忌|禁止|避免|拒绝|拒絕|\b(?:no|not|never|avoid|stop|hold|don['’]t|can['’]t|cannot|without|withhold|discontinue)\b/i;
const MEDICATION = /[药藥]|[剂劑]量|用[剂劑]|服用|[处處]方|胰[岛島]素|注射|打[针針]|吸入[剂劑]|阿司匹林|布洛芬|对乙酰氨基酚|對乙醯氨基酚|二甲[双雙]胍|阿莫西林|青霉素|抗生素|[维維]生素|停服|加量|[减減]量|\b(?:medicines?|medications?|doses?|dosages?|prescriptions?|insulin|aspirin|ibuprofen|acetaminophen|paracetamol|metformin|amoxicillin|penicillin|antibiotics?|vitamins?)\b/i;
const QUANTITY = /[0-9０-９零〇一二三四五六七八九十百千万萬亿億两兩半壹贰貳叁參肆伍陆陸柒捌玖拾廿卅]+\s*(?:[.．点點]\s*[0-9０-９零〇一二三四五六七八九]+)?\s*(?:毫升|公升|升|毫克|微克|公斤|千克|克|毫摩尔|毫摩爾|国际单位|國際單位|片|粒|颗|顆|支|滴|勺|匙|杯|瓶|樽|罐|碗|袋|包|份|毫克每毫升|个|個|口|次|倍|%|％|ml|mg|mcg|μg|µg|kg|iu|g|l)/i;
const DIGIT = /[0-9０-９]/;
const FAMILY_BOOST_LIMIT = 0.25;
const FAMILY_BOOST_HALF_LIFE_MS = 30 * 24 * 60 * 60 * 1000;
const FUZZ_PENALTY = 0.25;

export function findProtectedDialectSpans(text) {
  // Lock the whole clause when a marker is found, including its arguments.
  // Keep comma-separated arguments in the same lock.
  const clauses = /[^。！？!?；;\r\n]+/g;
  const spans = [];
  let match;
  while ((match = clauses.exec(text))) {
    const clause = match[0];
    const kinds = [];
    if (NEGATION.test(clause)) kinds.push('negation');
    if (MEDICATION.test(clause)) kinds.push('medication');
    if (DIGIT.test(clause) || QUANTITY.test(clause)) kinds.push('quantity');
    if (kinds.length) {
      spans.push({ start: match.index, end: clauses.lastIndex, kinds });
    }
  }
  return spans;
}

export function overlapsProtectedDialectSpan(spans, start, end) {
  return spans.some(span => start < span.end && end > span.start);
}

function rows(value) {
  return Array.isArray(value) ? value : [];
}

function occurrenceStarts(text, phrase) {
  const starts = [];
  for (
    let start = text.indexOf(phrase);
    start !== -1;
    start = text.indexOf(phrase, start + 1)
  ) {
    starts.push(start);
  }
  return starts;
}

function familyBoost(entry, now) {
  if (!Number.isFinite(entry.updatedAt) || !Number.isFinite(entry.boost))
    return 0;
  const age = Math.max(0, now - entry.updatedAt);
  const boost = Math.min(FAMILY_BOOST_LIMIT, Math.max(0, entry.boost));
  return boost * Math.pow(0.5, age / FAMILY_BOOST_HALF_LIFE_MS);
}

function regionalLookup(sourceText, rules) {
  const lookups = [];
  rows(rules).forEach(rule => {
    if (
      !rule ||
      !rule.from ||
      typeof rule.from !== 'string' ||
      !rule.to ||
      typeof rule.to !== 'string' ||
      rule.from === rule.to ||
      !['derive', 'fuzz'].includes(rule.type)
    )
      return;
    occurrenceStarts(sourceText, rule.from).forEach(start => {
      const text =
        sourceText.slice(0, start) +
        rule.to +
        sourceText.slice(start + rule.from.length);
      lookups.push({ text, type: rule.type });
    });
  });
  return lookups;
}

// Source offsets are UTF-16 offsets. A regional rule derives one whole lookup
// key from the original input. Its result is never fed back into the rules.
export function recallLayeredDialectCandidates(sourceText, options = {}) {
  if (typeof sourceText !== 'string' || !sourceText) return [];
  const spans = findProtectedDialectSpans(sourceText);
  const candidates = [];
  const now = Number.isFinite(options.now) ? options.now : Date.now();

  function add(entry, layer, start, end, evidenceType, penalty = 0, boost = 0) {
    if (overlapsProtectedDialectSpan(spans, start, end)) return;
    candidates.push({
      text: entry.text,
      pictogramIds: rows(entry.pictogramIds).slice(),
      semanticSignature: entry.semanticSignature || entry.text,
      start,
      end,
      layer,
      evidenceType,
      penalty,
      boost
    });
  }

  const regional = options.regionalFuzzy;
  DIALECT_LEXICON_LAYERS.slice(0, -1).forEach(layer => {
    const isRegional = layer === 'regional_fuzzy';
    if (isRegional && (!regional || regional.enabled !== true || spans.length))
      return;
    const lookups = isRegional
      ? regionalLookup(sourceText, regional.rules)
      : [];
    const entries = isRegional ? regional.entries : options[layer];
    rows(entries).forEach(entry => {
      if (
        !entry ||
        typeof entry.source !== 'string' ||
        !entry.source.trim() ||
        typeof entry.text !== 'string' ||
        !entry.text.trim()
      )
        return;
      if (
        entry.pictogramIds !== undefined &&
        (!Array.isArray(entry.pictogramIds) ||
          entry.pictogramIds.some(id => typeof id !== 'string' || !id.trim()))
      )
        return;
      if (
        entry.semanticSignature !== undefined &&
        (typeof entry.semanticSignature !== 'string' ||
          !entry.semanticSignature.trim())
      )
        return;
      if (layer === 'public_variant_bridge' && entry.reviewed !== true) return;
      if (
        layer === 'family_private' &&
        (entry.authorized !== true ||
          entry.risk !== 'low' ||
          findProtectedDialectSpans(entry.text).length ||
          findProtectedDialectSpans(entry.source).length)
      )
        return;

      if (isRegional) {
        lookups
          .filter(lookup => lookup.text === entry.source)
          .forEach(lookup => {
            add(
              entry,
              layer,
              0,
              sourceText.length,
              lookup.type,
              lookup.type === 'fuzz' ? FUZZ_PENALTY : 0
            );
          });
        return;
      }

      const boost = layer === 'family_private' ? familyBoost(entry, now) : 0;
      occurrenceStarts(sourceText, entry.source).forEach(start => {
        add(
          entry,
          layer,
          start,
          start + entry.source.length,
          'literal',
          0,
          boost
        );
      });
    });
  });

  spans.forEach(({ start, end, kinds }) => {
    candidates.push({
      text: sourceText.slice(start, end),
      pictogramIds: [],
      semanticSignature: kinds.join('+'),
      start,
      end,
      layer: 'protected_spans',
      evidenceType: 'locked',
      penalty: 0,
      boost: 0
    });
  });

  const seen = new Set();
  return candidates
    .sort(
      (a, b) =>
        DIALECT_LEXICON_LAYERS.indexOf(a.layer) -
          DIALECT_LEXICON_LAYERS.indexOf(b.layer) ||
        a.penalty - b.penalty ||
        b.boost - a.boost ||
        a.start - b.start
    )
    .filter(candidate => {
      const { text, pictogramIds, semanticSignature, start, end } = candidate;
      const key = JSON.stringify([
        text,
        pictogramIds,
        semanticSignature,
        start,
        end
      ]);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
}
