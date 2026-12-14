// Reading is a projection of confirmed source positions, never a new match.
export const RECEIVER_READING_FALLBACK =
  '图片与原文暂时无法可靠分段，请保留整句，或请伙伴手动说短一点。';

// A manual caption may differ from the original word. Only accept it when
// the sequence also identifies that exact output card.
function matchesOutput(row, output, index, indexed) {
  if (!output || (indexed && row.preparedOutputIndex !== index)) return false;
  if (row.pictogramId != null) {
    if (String(row.pictogramId) !== String(output.id) || output.textOnly) return false;
    if (row.preparedImage && row.preparedImage !== output.image) return false;
  } else if (row.pictogramId !== undefined && !row.textOnly) {
    return false;
  }
  if (row.textOnly && !output.textOnly) return false;
  if (output.originalToken != null && output.originalToken !== row.originalToken) return false;
  return output.label === row.originalToken ||
    Boolean(row.pictogramId && output.label === row.label);
}

// Both reading modes must agree on the same ordered projection. An ID alone
// cannot distinguish two occurrences of the same card.
export function receiverSourceSpans(points, sequence, items) {
  if (!points.length || !Array.isArray(sequence) || !Array.isArray(items) ||
      !sequence.length || sequence.length !== items.length) return null;
  const indexed = sequence.some(row => row?.preparedOutputIndex !== undefined);
  let cursor = 0;
  const spans = [];
  for (const [index, item] of sequence.entries()) {
    const span = item && item.sourceSpan;
    const output = items[index];
    if (!span || span.offsetUnit !== 'unicode-code-point' ||
        !Number.isInteger(span.start) || !Number.isInteger(span.end) ||
        span.start < cursor || span.end <= span.start || span.end > points.length ||
        points.slice(cursor, span.start).join('').trim() ||
        points.slice(span.start, span.end).join('') !== item.originalToken ||
        !matchesOutput(item, output, index, indexed)) return null;
    spans.push(span);
    cursor = span.end;
  }
  return points.slice(cursor).join('').trim() ? null : spans;
}

export function buildReceiverReading(inputText, sequence = [], items = []) {
  const points = Array.from(String(inputText || ''));
  const spans = receiverSourceSpans(points, sequence, items);
  if (!spans) return { segments: [], canSegment: false, reason: RECEIVER_READING_FALLBACK };
  const ends = [];
  points.forEach((point, index) => {
    // A decimal point is not a clause boundary. Never cut a confirmed card.
    if (/[，。！？；、,!?;\n]/.test(point) &&
        !spans.some(span => span.start < index + 1 && span.end > index + 1)) ends.push(index + 1);
  });
  ends.push(points.length);
  let start = 0;
  const segments = [];
  [...new Set(ends)].forEach(end => {
    const text = points.slice(start, end).join('');
    const indices = spans.flatMap((span, index) =>
      span.start >= start && span.end <= end ? [index] : []);
    if (text.trim()) segments.push({ text, start, end, itemIndices: indices });
    start = end;
  });
  // Punctuation-only tails belong to their preceding segment.
  const merged = [];
  segments.forEach(segment => {
    if (/^[\s，。！？；、,!?;]+$/.test(segment.text) && merged.length) {
      const previous = merged[merged.length - 1];
      previous.text += segment.text;
      previous.end = segment.end;
      previous.itemIndices.push(...segment.itemIndices);
    } else merged.push(segment);
  });
  const { indices, spans: retractedSourceSpans, needsWhole } = resolveCorrections(points.join(''), merged, sequence, items);
  // An isolated replay is unsafe even when the evidence is too weak to
  // withdraw a particular picture. Keep the original wording intact.
  const projected = needsWhole
    ? [{ text: points.join(''), start: 0, end: points.length, itemIndices: items.map((_, i) => i) }]
    : merged;
  return {
    segments: projected,
    retractedPictureIndices: indices,
    retractedSourceSpans,
    canSegment: projected.length > 1,
    reason: needsWhole
      ? '请一起核对完整原句和改口内容。'
      : projected.length > 1 ? '' : '这句话保持整句展示，可请伙伴手动说短一点。'
  };
}

const requestPrefix = /^(我|你|您|佢)?(?:想要|想(?!要)|要)\s*(\S.*)$/u;

// Accept either a string with JS offsets or a code point array with source
// offsets. The finite A-not-A vocabulary contains only BMP characters.
export function isQuestionNegationAt(source, index) {
  const before = source[index - 1];
  return (
    /^[不没沒唔]$/u.test(source[index]) &&
    before === source[index + 1] &&
    /^[有要能可需是係想喝吃食饮飲冷热熱疼痛饿餓渴好行去回拿给递用让讓叫请]$/u.test(before)
  );
}

export function hasReceiverQuestion(text) {
  if (/[？?吗嗎么麼呢]|能否|可否|是否|可以请|还是|還是|定[係系]/u.test(text)) return true;
  for (const match of text.matchAll(/[不没沒唔]/gu)) {
    if (isQuestionNegationAt(text, match.index)) return true;
  }
  return false;
}

const correctionMarker = /^\s*(?:唔[係系]|不是)\s*[,，]\s*$/u;
const uncertainChoice = /^[不唔别没沒莫勿]|如果|假如|除非|的[话話]|要是|[和与與或]|同埋|还有|以及|然后|再给/u;
const questionTail = /^(?:还是|還是|定[係系]|好不好|行不行|可以吗|对吗|能否|可否|是否)/u;

function withdrawnRequest(previous, next, following, sequence, items) {
  const priorText = previous.text.replace(/[,，]\s*$/u, '').trimEnd();
  const prior = priorText.trimStart();
  const earlier = requestPrefix.exec(prior);
  const replacement = next?.text.trim() || '';
  const request = requestPrefix.exec(replacement.replace(/[,，。.!！]\s*$/u, ''));
  if (
    !request ||
    (request[1] && request[1] !== (earlier?.[1] || '我')) ||
    hasReceiverQuestion(prior) ||
    hasReceiverQuestion(replacement) ||
    uncertainChoice.test(request[2]) ||
    (/[,，]$/u.test(replacement) && questionTail.test(following?.text.trim() || ''))
  ) return null;

  // Bind the request body to its exact source range, not to a label or ID.
  // Prefix-only cards stay in place. A fused card is always indivisible.
  const body = earlier ? earlier[2] : prior;
  if (!body || uncertainChoice.test(body) || /^(?:我|你|您|佢)?(?:不|没|唔|别)/u.test(prior))
    return null;
  const end = previous.start + Array.from(priorText).length;
  const start = end - Array.from(body).length;
  const indices = previous.itemIndices.filter(index => {
    const row = sequence[index];
    const picture = items[index];
    // Without an explicit request prefix allow only the original, unambiguous
    // one-card choice. Do not withdraw a different speaker's entire clause.
    if (!earlier && row.originalToken.trim() !== prior) return false;
    return row.sourceSpan.start < end && row.sourceSpan.end > start &&
      !picture.textOnly && (picture.image || picture.video);
  });
  return indices.length ? { start, end, indices } : null;
}

function resolveCorrections(text, segments, sequence, items) {
  const indices = [];
  const spans = [];
  // Count in the original too: a confirmed token can straddle a comma and
  // hide the marker from the segment pass. Never split that token to guess.
  const markers = text.match(/[,，]\s*(?:唔[係系]|不是)\s*(?=[,，])/gu);
  if (!markers) return { indices, spans, needsWhole: false };
  let resolved = 0;
  for (let i = 1; i < segments.length; i++) {
    const previous = segments[i - 1];
    if (!correctionMarker.test(segments[i].text) || !/[,，]\s*$/u.test(previous.text))
      continue;
    const withdrawn = withdrawnRequest(previous, segments[i + 1], segments[i + 2], sequence, items);
    if (!withdrawn) continue;
    resolved++;
    indices.push(...withdrawn.indices);
    spans.push({ start: withdrawn.start, end: withdrawn.end });
  }
  return { indices, spans, needsWhole: resolved !== markers.length };
}

export function getReceiverRetractedPictureIndices(reading) {
  return new Set(reading.retractedPictureIndices || []);
}
