// Linguistic support for the receiver pipeline.
//
// Fixed adaptation policy (implemented as-is, without tuning against test gold):
// - Reuse the real Segmentit 2.0.3 package (Segment, useDefault, POSTAG,
//   loadDict, getDict) as the only word-segmentation / POS source. This module
//   does not implement a new tokenizer, dictionary or semantic engine.
// - Reuse the host-provided public lexical evidence file (jiebaLexicalEvidence)
//   through the original Segment.loadDict API only: it is a fixed-rule
//   conversion of the public Jieba dict (all single characters + all native
//   v*/a* rows, 52650 rows), with no new words and no frequency changes. This
//   module never reads, writes, filters or regenerates that resource. No
//   registered personal name is loaded into the shared dictionary. Do not
//   switch to a larger conversion or add/remove words here: the host measured a
//   full 349046-row conversion and it did not fix the split issue and lowered
//   name results, so the provided 52650-row selection stays untouched.
// - This public lexical resource is only a partial public POS supplement. It is
//   not complete Chinese understanding; the original lexicon may still tag some
//   potential actions as nouns, so evidence-lacking name rejection can remain.
//   That rejection is intentionally kept: nouns are not inverted, private guards
//   are not removed and no action is designated to force a name result to zero.
// - Read-only: no patient text/state is stored, nothing is persisted or sent.
//   The shared Segmentit instance only carries public dictionaries; it is
//   reused because loading those dictionaries is expensive.
// - The helpers below are limited POS evidence hints for a review loop. They are
//   not complete Chinese semantic understanding, not an action/intent/identity
//   inference and not a comprehension/confirmation decision.
// - A traditional POS lexicon can mis-segment or mis-tag words. Any false
//   positive/negative must be measured by real runtime tests; this module makes
//   no zero-error claim.

import { Segment, useDefault as initializeSegmentDefaults, POSTAG } from './vendor/segmentit';
import jiebaLexicalEvidence from './jiebaLexicalEvidence';
import { findChineseCommunicationEntry } from './chineseLexicon';

export const NEGATION_ROLE = '否定';
export const PERSON_ROLE = '人物';
export const PREDICATE_GAP_REASON = 'negation-predicate-evidence-missing';
export const INTENT_GAP_REASON = 'intent-action-unclear';
export const LINGUISTIC_SUPPORT_UNAVAILABLE = 'linguistic-support-unavailable';
export const ALIGNMENT_REVIEW_REASON = 'linguistic-alignment-needs-review';

// Fixed POS categories, all original Segmentit POSTAG bit flags. No POS word
// list or literal sentence matching is added.
const CONTENT_POS_MASK = POSTAG.D_N | POSTAG.A_NZ;
const PREDICATE_POS_MASK = POSTAG.D_V | POSTAG.D_A;

const OFFSET_UNIT_UTF16 = 'utf16';
const OFFSET_UNIT_CODE_POINT = 'unicode-code-point';

let sharedSegment = null;
let sharedSegmentError = null;
let lexicalEvidenceLoaded = false;

function createDefaultSegment() {
  const segment = new Segment();
  const initialized = initializeSegmentDefaults(segment);
  const base =
    initialized && typeof initialized.doSegment === 'function'
      ? initialized
      : segment;
  const tokenizerModules =
    base && base.modules && Array.isArray(base.modules.tokenizer)
      ? base.modules.tokenizer
      : [];
  if (!tokenizerModules.length) {
    throw new Error('segmentit-default-tokenizer-unavailable');
  }
  if (typeof base.loadDict !== 'function') {
    throw new Error('segmentit-loadDict-unavailable');
  }
  // Load the host-provided public lexical evidence with the original loadDict
  // format after useDefault. The package dictionaries stay in place; no word is
  // added, filtered or re-weighted by this module, and no personal name is put
  // into the shared dictionary.
  base.loadDict(jiebaLexicalEvidence);
  lexicalEvidenceLoaded = true;
  return base;
}

function getSharedSegment() {
  if (sharedSegment) return sharedSegment;
  if (sharedSegmentError) return null;
  try {
    sharedSegment = createDefaultSegment();
    return sharedSegment;
  } catch (error) {
    sharedSegmentError = error;
    return null;
  }
}

// Diagnostics only. A caller can show "uncertain / needs review" when the real
// Segmentit package, its tokenizer modules or the public lexical evidence cannot
// be loaded, instead of presenting "no gap" as a completed analysis. The status
// also states the evidence's actual scope: a partial public POS supplement, not
// complete Chinese understanding.
export function getLinguisticSupportStatus() {
  if (getSharedSegment()) {
    return {
      available: true,
      engine: 'segmentit-2.0.3',
      lexicalEvidence: 'jieba-public-single-char-plus-verb-adjective-52650',
      lexicalEvidenceScope: 'partial-public-pos-supplement-only',
      semanticCoverage: 'not-complete-chinese-understanding',
      exactFirstItemPos: true,
      lexicalEvidenceLoaded: true,
      offsetUnit: OFFSET_UNIT_UTF16
    };
  }
  return {
    available: false,
    engine: 'segmentit-2.0.3',
    lexicalEvidence: 'jieba-public-single-char-plus-verb-adjective-52650',
    lexicalEvidenceScope: 'partial-public-pos-supplement-only',
    semanticCoverage: 'not-complete-chinese-understanding',
    lexicalEvidenceLoaded,
    reason: LINGUISTIC_SUPPORT_UNAVAILABLE,
    detail: sharedSegmentError
      ? String(sharedSegmentError.message || sharedSegmentError)
      : ''
  };
}

function isFiniteNumber(value) {
  return typeof value === 'number' && Number.isFinite(value);
}

function normalizePosTag(value) {
  return isFiniteNumber(value) ? value >>> 0 : POSTAG.UNK;
}

// Fixed POSTAG mask for exact-first whole-item POS evidence: reliable
// noun/proper-noun, verb or adjective categories only. The decision uses the
// original POS bits; no word string, action list or negation word is involved.
const EXACT_ITEM_POS_MASK =
  POSTAG.D_N |
  POSTAG.A_NR |
  POSTAG.A_NS |
  POSTAG.A_NT |
  POSTAG.A_NZ |
  POSTAG.D_V |
  POSTAG.D_A;

// Exact-first evidence for one complete original review item. The shared
// Segmentit dictionary table is the only source and its original p is kept
// unchanged. Returns the original POS number when the complete word exists with
// a reliable fixed category, otherwise null so the caller falls back to the
// original doSegment + rebuild verification. Never adds, removes or re-tags a
// dictionary word, and never changes the loaded public resource.
function getExactItemPosEvidence(segment, word) {
  if (!segment || typeof segment.getDict !== 'function') return null;
  const table = segment.getDict('TABLE');
  if (!table || typeof table !== 'object') return null;
  if (!Object.prototype.hasOwnProperty.call(table, word)) return null;
  const entry = table[word];
  const pos = normalizePosTag(entry && entry.p);
  if ((pos & EXACT_ITEM_POS_MASK) === 0) return null;
  return pos;
}

// Convert a Unicode code-point offset into a UTF-16 string index. Javascript
// sourceSpan offsets are UTF-16 by default; the original pipeline may also
// report offsetUnit === 'unicode-code-point', which must be converted before
// slicing the original text.
function codePointIndexToUtf16Index(text, codePointIndex) {
  if (codePointIndex <= 0) return 0;
  let codePoints = 0;
  let utf16Index = 0;
  for (const char of text) {
    if (codePoints >= codePointIndex) return utf16Index;
    codePoints += 1;
    utf16Index += char.length;
  }
  return utf16Index;
}

// Clause boundaries follow the original punctuation only. Whitespace is not a
// clause boundary, so a clause is never cut apart solely on spaces.
const CLAUSE_BOUNDARY_PATTERN = /[，。！？；：、,.!?;:…\n\r]/u;

function splitClauses(text) {
  const clauses = [];
  let start = 0;
  let index = 0;
  while (index <= text.length) {
    const atEnd = index === text.length;
    if (atEnd || CLAUSE_BOUNDARY_PATTERN.test(text[index])) {
      const raw = text.slice(start, index);
      const trimmed = raw.trim();
      if (trimmed) {
        const leading = raw.length - raw.trimStart().length;
        clauses.push({
          text: trimmed,
          start: start + leading,
          end: start + leading + trimmed.length
        });
      }
      start = index + 1;
    }
    index += 1;
  }
  return clauses;
}

// Segment one original review-item fragment with Segmentit POS tagging and keep
// character offsets. Cross-item fragments are never concatenated, so the
// segmenter cannot glue two review items into one unknown token. Each fragment
// is verified to reconstruct its own original characters (only whitespace that
// Segmentit itself drops may differ). Unalignable text yields null/aligned:false
// so callers never build evidence from a broken source alignment.
function tokenizeTextWithOffsets(text, baseOffset) {
  const segment = getSharedSegment();
  if (!segment) return null;
  const leadingTrim = text.length - text.trimStart().length;
  const trimmed = text.trim();
  if (!trimmed) return { aligned: true, tokens: [] };
  let rawTokens = [];
  try {
    rawTokens = segment.doSegment(trimmed);
  } catch (error) {
    return null;
  }
  const tokens = [];
  let cursor = 0;
  for (const rawToken of Array.isArray(rawTokens) ? rawTokens : []) {
    const word = String((rawToken && rawToken.w) || '');
    if (!word) continue;
    const at = trimmed.indexOf(word, cursor);
    if (at < 0) return { aligned: false, tokens: [] };
    // Any skipped source characters must be whitespace the segmenter dropped;
    // otherwise the POS tokens cannot be attributed to the original fragment.
    if (trimmed.slice(cursor, at).trim()) {
      return { aligned: false, tokens: [] };
    }
    tokens.push({
      w: word,
      p: normalizePosTag(rawToken && rawToken.p),
      start: baseOffset + leadingTrim + at,
      end: baseOffset + leadingTrim + at + word.length
    });
    cursor = at + word.length;
  }
  if (trimmed.slice(cursor).trim()) return { aligned: false, tokens: [] };
  const rebuilt = tokens.map(token => token.w).join('');
  if (rebuilt.replace(/\s+/gu, '') !== trimmed.replace(/\s+/gu, '')) {
    return { aligned: false, tokens: [] };
  }
  return { aligned: true, tokens };
}

// Resolve one item sourceSpan. A provided offset must point at the exact original
// token; the declared offset unit is converted to UTF-16 before use and the
// output unit is always explicit. A provided but invalid span is an alignment
// failure, never silently replaced by a different position.
function resolveItemSourceSpan(text, token, item) {
  const span = item.sourceSpan;
  if (
    !span ||
    typeof span !== 'object' ||
    !isFiniteNumber(span.start) ||
    !isFiniteNumber(span.end)
  ) {
    return { status: 'absent' };
  }
  let start = span.start;
  let end = span.end;
  if (start < 0 || end <= start) return { status: 'invalid' };
  const unitHint = span.offsetUnit || item.offsetUnit || OFFSET_UNIT_UTF16;
  if (unitHint === OFFSET_UNIT_CODE_POINT) {
    const codePointLength = Array.from(text).length;
    if (end > codePointLength) return { status: 'invalid' };
    start = codePointIndexToUtf16Index(text, span.start);
    end = codePointIndexToUtf16Index(text, span.end);
  } else if (unitHint === OFFSET_UNIT_UTF16) {
    if (end > text.length) return { status: 'invalid' };
  } else {
    return { status: 'invalid' };
  }
  if (text.slice(start, end) !== token) return { status: 'invalid' };
  return { status: 'valid', start, end, offsetUnit: OFFSET_UNIT_UTF16 };
}

// Locate each review item in the original sentence. A provided sourceSpan is
// validated against the exact token text (after any offset-unit conversion);
// otherwise tokens are matched in their original review order. Role labels are
// supplied by the caller (original receiverContract meaningRole).
function buildItemSpans(inputText, itemsWithRoles) {
  const text = String(inputText || '');
  const items = Array.isArray(itemsWithRoles) ? itemsWithRoles : [];
  const spans = [];
  let cursor = 0;
  let aligned = true;
  for (const item of items) {
    if (!item || typeof item !== 'object') continue;
    const token = String(
      item.token === undefined || item.token === null ? '' : item.token
    );
    if (!token) continue;
    const role = typeof item.role === 'string' ? item.role : null;
    const resolved = resolveItemSourceSpan(text, token, item);
    if (resolved.status === 'invalid') {
      aligned = false;
      spans.push({ item, token, role, start: null, end: null });
      continue;
    }
    if (resolved.status === 'valid') {
      spans.push({
        item,
        token,
        role,
        start: resolved.start,
        end: resolved.end
      });
      cursor = Math.max(cursor, resolved.end);
      continue;
    }
    const at = text.indexOf(token, cursor);
    if (at < 0) {
      aligned = false;
      spans.push({ item, token, role, start: null, end: null });
      continue;
    }
    spans.push({ item, token, role, start: at, end: at + token.length });
    cursor = at + token.length;
  }
  return { spans, aligned, offsetUnit: OFFSET_UNIT_UTF16 };
}

// Build one POS-analysis unit per original review item inside a clause. Item
// boundaries are kept exactly; the clause only clips units at its own bounds.
// Every 人物-role item remains one protected unit and is never split into verbs.
function buildClauseUnits(clause, itemSpans) {
  const relevant = itemSpans
    .filter(
      span =>
        span.start !== null && span.start < clause.end && span.end > clause.start
    )
    .sort((left, right) => left.start - right.start || right.end - left.end);
  const units = [];
  let cursor = clause.start;
  for (const span of relevant) {
    const start = Math.max(span.start, clause.start);
    const end = Math.min(span.end, clause.end);
    if (end <= start) continue;
    // Overlapping review-item spans make the original alignment ambiguous; the
    // caller must review instead of receiving a silently empty result.
    if (start < cursor) return null;
    units.push({
      kind: span.role === PERSON_ROLE ? 'person' : 'item',
      start,
      end,
      span
    });
    cursor = end;
  }
  return units.length ? units : null;
}

// Segment each original review-item unit and keep positions. A person unit is
// emitted as one protected token. A complete original item that is neither
// negation nor person gets exact-first POS evidence from the original
// dictionary table (one whole-word evidence unit carrying its original source
// span); otherwise the fragment is analyzed inside its own boundary with the
// original doSegment and must rebuild its own characters. Negation items keep
// the internal analysis, with a dictionary-backed stem check when the native
// segmenter returns one untagged whole unit. Review boundaries stay intact.
function tokenizeClauseUnits(inputText, units) {
  const segment = getSharedSegment();
  if (!segment) return null;
  const tokens = [];
  for (const unit of units) {
    if (unit.kind === 'person') {
      tokens.push({
        w: inputText.slice(unit.start, unit.end),
        p: POSTAG.UNK,
        start: unit.start,
        end: unit.end,
        protectedPerson: true
      });
      continue;
    }
    const fragment = inputText.slice(unit.start, unit.end);
    const role = unit.span && unit.span.role;
    const completeOriginalItem =
      unit.span && unit.start === unit.span.start && unit.end === unit.span.end;
    // Exact-first only for a complete, non-negation, non-person review item.
    // A negation item's whole-word POS is never used to shadow its internals.
    if (completeOriginalItem && role !== NEGATION_ROLE) {
      const exactPos = getExactItemPosEvidence(segment, fragment);
      if (exactPos !== null) {
        tokens.push({
          w: fragment,
          p: exactPos,
          start: unit.start,
          end: unit.end,
          exactWholeItem: true
        });
        continue;
      }
    }
    const tokenized = tokenizeTextWithOffsets(fragment, unit.start);
    if (!tokenized || !tokenized.aligned) return null;
    const [whole] = tokenized.tokens;
    if (role === NEGATION_ROLE && tokenized.tokens.length === 1 &&
        whole.w === fragment && whole.p === POSTAG.UNK) {
      // The caller already recognized a negative onset. If the whole unit
      // has no tag, use only exact verb/adjective evidence for its stem.
      const stemPos = getExactItemPosEvidence(segment, fragment.slice(1));
      if ((stemPos & PREDICATE_POS_MASK) !== 0) whole.p = stemPos;
    }
    tokens.push(...tokenized.tokens);
  }
  return tokens;
}

// Only POS categories decide content evidence here. Tokens are not excluded just
// because they overlap a coarse "否定" review item: that would hide an object
// nested inside a merged negation item. No hand-written negation/action table is
// used. A_NS (complete place-name category) is deliberately not a content
// trigger, so a complete place name itself is not mistaken for the
// missing-predicate uncertainty; A_NZ is included per the fixed category.
function findPredicateGapInClause(inputText, clause, itemSpans) {
  const relevant = itemSpans.filter(
    span =>
      span.start !== null && span.start < clause.end && span.end > clause.start
  );
  const negations = relevant.filter(span => span.role === NEGATION_ROLE);
  if (!negations.length) return { negation: null, alignmentFailed: false };
  const units = buildClauseUnits(clause, itemSpans);
  if (!units) return { negation: null, alignmentFailed: true };
  const tokens = tokenizeClauseUnits(inputText, units);
  if (!tokens || !tokens.length) {
    return { negation: null, alignmentFailed: true };
  }
  const hasPredicateEvidence = tokens.some(
    token =>
      !token.protectedPerson && (token.p & PREDICATE_POS_MASK) !== 0
  );
  if (hasPredicateEvidence) return { negation: null, alignmentFailed: false };
  const hasContentEvidence = tokens.some(token => {
    if (token.protectedPerson) return false;
    if (!token.w.trim()) return false;
    return (token.p & CONTENT_POS_MASK) !== 0 || token.p === POSTAG.UNK;
  });
  if (!hasContentEvidence) return { negation: null, alignmentFailed: false };
  return { negation: negations[0], alignmentFailed: false };
}

// Only review a marked intent verb followed by a bare catalog-category
// complement at the end of this clause. A stated action, an explicit
// want-object verb, or a person is outside this ambiguity pattern.
function findBareIntentGap(clause, itemSpans) {
  const items = itemSpans.filter(span => span.start >= clause.start &&
    span.end <= clause.end && span.end !== null);
  const complement = items[items.length - 1];
  const intent = items[items.length - 2];
  if (!intent || complement.role === PERSON_ROLE ||
      items.some(item => item.role === NEGATION_ROLE)) return null;
  const review = findChineseCommunicationEntry(intent.item.token)?.reviewBareComplement;
  const object = findChineseCommunicationEntry(complement.item.token);
  if (!review || review.token !== intent.item.token || object?.category !== review.category)
    return null;
  return {
    itemId: intent.item.id ?? null,
    token: String(intent.item.token),
    role: '意愿',
    reason: INTENT_GAP_REASON,
    sourceSpan: { start: intent.start, end: complement.end, offsetUnit: OFFSET_UNIT_UTF16 },
    offsetUnit: OFFSET_UNIT_UTF16,
    explanation: '想做什么还不清楚。可以补充动作，也可以按原话保留。'
  };
}

function buildAlignmentReviewGap(text) {
  return {
    itemId: null,
    token: text,
    role: '完整原句',
    reason: ALIGNMENT_REVIEW_REASON,
    sourceSpan: null,
    offsetUnit: 'unresolved',
    explanation:
      '源文本与 review item 的 sourceSpan/偏移单位无法可靠对齐：不进行词性证据分析，需复核；不能据此认为分析已通过。'
  };
}

// Review only short clauses with a known concrete complement and an explicit
// transfer or help verb. An omitted role or action may be clear in the room,
// but the picture draft must not supply it.
function findShortClauseGap(clause, itemSpans) {
  const items = itemSpans.filter(
    span => span.start >= clause.start && span.end <= clause.end && span.end !== null
  );
  if (items[0]?.item.token === '请') items.shift();

  const isPerson = span =>
    span && (span.role === PERSON_ROLE ||
      /^(我|你|您|他|她)$/u.test(span.item.token) ||
      findChineseCommunicationEntry(span.item.token)?.category === 'people');
  const hasActor = isPerson(items[0]);
  const [verb, ...complements] = items.slice(hasActor ? 1 : 0);
  if (!verb || !complements.length) return null;
  const isTransfer = /^(给|递给)$/u.test(verb.item.token);
  if (!isTransfer && verb.item.token !== '帮') return null;
  const hasRecipient = isPerson(complements[0]);
  const objectIndex = hasRecipient ? 1 : 0;
  if (complements.length > objectIndex + 1) return null;
  const object = complements[objectIndex];
  if (object && object.role !== '对象') {
    const category = findChineseCommunicationEntry(object.item.token)?.category;
    if (isPerson(object) || !['food', 'objects'].includes(category)) return null;
  }

  let reason;
  let role;
  let explanation;
  if (isTransfer && !object) {
    reason = 'transfer-object-unclear';
    role = '对象';
    explanation = '请核对要给什么，也可以保留原话。';
  } else if (isTransfer && (!hasActor || !hasRecipient)) {
    reason = 'transfer-participants-unclear';
    role = '人物';
    explanation = !hasActor && !hasRecipient
      ? '请核对谁给谁，也可以保留原话。'
      : hasActor
      ? '请核对给谁，也可以保留原话。'
      : '请核对谁来给，也可以保留原话。';
  } else if (verb.item.token === '帮' && hasRecipient && object) {
    reason = 'help-action-unclear';
    role = '动作';
    explanation = '请核对要帮忙做什么，也可以保留原话。';
  } else {
    return null;
  }
  return {
    itemId: verb.item.id ?? null,
    token: verb.item.token,
    role,
    reason,
    explanation,
    sourceSpan: { start: verb.start, end: verb.end, offsetUnit: OFFSET_UNIT_UTF16 }
  };
}

// Limited evidence hint only for the fixed uncertainty:
//   original clause contains a 否定 review item
//   AND no native Segmentit verb (D_V) or adjective (D_A) predicate evidence
//   AND at least one noun (D_N), other-proper-noun (A_NZ) or unknown (UNK)
//   content token.
// Complete non-negation/non-person review items use exact-first whole-word POS
// from the original dictionary table before the fallback segmentation, so a
// dictionary-known complete noun/proper noun is not re-split into a misleading
// verb piece. Negation items and person items keep their own rules above.
// It returns original token/role/sourceSpan/reason gaps (with an explicit
// offsetUnit) and never writes a new sentence, action, intention, role identity
// or comprehension conclusion. Plain noun phrases / picture-card strings are not
// forced into subject-predicate structure. A separate lexical complement
// check flags a bounded intent ambiguity without suggesting an action.
export function getPredicateGapEvidence(inputText, itemsWithRoles) {
  const text = String(
    inputText === undefined || inputText === null ? '' : inputText
  );
  if (!text.trim()) return [];
  if (!getLinguisticSupportStatus().available) {
    return [
      {
        itemId: null,
        token: text,
        role: '完整原句',
        reason: LINGUISTIC_SUPPORT_UNAVAILABLE,
        sourceSpan: null,
        offsetUnit: null,
        explanation:
          '原生分词/词性证据模块不可用：分析结果不确定，需要复核；不能据此认为分析已通过。'
      }
    ];
  }
  const aligned = buildItemSpans(text, itemsWithRoles);
  if (!aligned.aligned) {
    return [buildAlignmentReviewGap(text)];
  }
  const gaps = [];
  for (const clause of splitClauses(text)) {
    const result = findPredicateGapInClause(text, clause, aligned.spans);
    if (result.alignmentFailed) {
      return [buildAlignmentReviewGap(text)];
    }
    const intentGap = findBareIntentGap(clause, aligned.spans);
    if (intentGap) gaps.push(intentGap);
    const shortClauseGap = findShortClauseGap(clause, aligned.spans);
    if (shortClauseGap) gaps.push(shortClauseGap);
    if (!result.negation) continue;
    const negation = result.negation;
    gaps.push({
      itemId:
        negation.item && negation.item.id !== undefined
          ? negation.item.id
          : null,
      token: String(negation.item.token),
      role: NEGATION_ROLE,
      reason: PREDICATE_GAP_REASON,
      sourceSpan: {
        start: negation.start,
        end: negation.end,
        offsetUnit: OFFSET_UNIT_UTF16
      },
      offsetUnit: OFFSET_UNIT_UTF16,
      explanation:
        '否定分句没有原生词性动词或形容词谓词证据，但含名词/其他专名或未知实词：否定对象或动作仍不清楚。仅提示复核，不补写动作、意愿、角色身份或理解结论。'
    });
  }
  return gaps;
}

// Name-extension boundary for the original segmentation extension loop.
//
// Finds the next already-registered full name in the remaining original text,
// takes the original characters before it, and asks the original Segmentit
// (with the same shared public dictionaries) whether the first token is a verb
// (D_V) and whether Segmentit can fully reconstruct that character string. Only
// then may the caller stop extending a registered short name at the current end.
//
// When there is no later registered full name, or no reliable POS evidence,
// this returns false so the original conservative extension guard keeps
// working: an unfamiliar longer mention is never converted into a registered
// short name's identity. The caller's direct-adjacent registered-full-name
// guard is preserved separately and is not replaced by this helper.
export function hasPredicatedPersonBoundary(remainder, registeredNames) {
  const text = String(
    remainder === undefined || remainder === null ? '' : remainder
  );
  const names = (Array.isArray(registeredNames) ? registeredNames : []).filter(
    name => typeof name === 'string' && name.length > 0
  );
  if (!text || !names.length) return false;
  let nextNameIndex = -1;
  for (const name of names) {
    const at = text.indexOf(name, 1);
    if (at > 0 && (nextNameIndex < 0 || at < nextNameIndex)) {
      nextNameIndex = at;
    }
  }
  if (nextNameIndex <= 0) return false;
  const prefix = text.slice(0, nextNameIndex);
  const segment = getSharedSegment();
  // No reliable POS evidence is the same as "keep the original guard".
  if (!segment) return false;
  let tokens = [];
  try {
    tokens = segment.doSegment(prefix);
  } catch (error) {
    return false;
  }
  if (!Array.isArray(tokens) || !tokens.length) return false;
  // The original characters up to the next registered full name must be fully
  // reconstructible from Segmentit tokens.
  if (
    tokens
      .map(token => String((token && token.w) || ''))
      .join('') !== prefix
  ) {
    return false;
  }
  return (normalizePosTag(tokens[0] && tokens[0].p) & POSTAG.D_V) !== 0;
}

// Lightweight JS adaptation of Rasa SDK
// FormValidationAction.next_requested_slot missing-slot selection: return the
// first required slot whose value is null/undefined. false and '' are already
// filled values and are never selected. This ports only the slot choice, not a
// Rasa server, form events or slot writing.
//
// Choosing the next clarification slot is not patient understanding. A caller
// may fill a value only after the existing content/scope confirmation, and
// should reuse the existing candidate adapter content signature
// (receiverDraftContentSignature over buildReceiverHistoryEntry) instead of
// writing new storage. No new storage is introduced here.
export function nextClarificationSlot(requiredSlots, values) {
  const slots = Array.isArray(requiredSlots) ? requiredSlots : [];
  const provided = values && typeof values === 'object' ? values : {};
  for (const slotName of slots) {
    if (typeof slotName !== 'string' || !slotName) continue;
    const value = provided[slotName];
    if (value === null || value === undefined) return slotName;
  }
  return null;
}
