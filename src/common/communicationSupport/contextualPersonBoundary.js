// Contextual person-boundary adapter for the original segmentation extension
// loop.
//
// Fixed adaptation policy (implemented as-is, without tuning against test gold):
// - This module is a pure orchestration adapter. It does not tokenize, tag,
//   infer identity, decide an action, contact the network or persist state. It
//   only asks the current synchronous LTP evidence scope for one record through
//   lookupContextualEvidence(inputText, registeredNames) and validates that
//   record's original POS/DEP fields.
// - A true result is only native boundary-syntax evidence for one already
//   registered full-name mention. It is not a name identity, not a new person,
//   not an action/intent and not Chinese understanding or a comprehension
//   confirmation.
// - Any missing record, malformed field, text/name-set/offset mismatch or model
//   anomaly returns false, so the original conservative extension guard takes
//   over. No model evidence is never treated as a normal analysis.
// - No word, name, action or sentence list is used. The only accepted predicate
//   evidence is a fixed LTP verb POS tag; dependency labels are only the
//   original LTP labels. No new tokenizer, dictionary or semantic engine is
//   added here.

import { lookupContextualEvidence } from './contextualEvidenceProvider';

const MODEL_ID = 'LTP/small';
const OFFSET_UNIT_UTF16 = 'utf16';
const POLICY_POS = 'pos';
const POLICY_DEP = 'dep';

// Fixed LTP verb POS categories. LTP/small reports the original tag string; only
// these fixed verb word-class tags count as native predicate evidence. No action
// word is written or inferred from the surface text.
const LTP_VERB_POS = new Set(['v']);

// Original LTP dependency labels used for the fixed subject/object evidence. No
// translated, mapped or invented label is accepted.
const DEP_LABEL_SUBJECT = 'SBV';
const DEP_LABEL_OBJECT = 'VOB';
const DEP_LABEL_INDIRECT_OBJECT = 'IOB';

const WHITESPACE_PATTERN = /\s/gu;

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isNonEmptyString(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

function isInteger(value) {
  return typeof value === 'number' && Number.isInteger(value);
}

// The caller's registered-name set is authoritative for this call only. A
// malformed entry makes the whole set unusable: names are never silently
// filtered, trimmed or re-created here, because that would change the identity
// set used for the host lookup and the record comparison.
function getRegisteredNames(value) {
  if (!Array.isArray(value)) return null;
  const names = [];
  for (const name of value) {
    if (typeof name !== 'string' || name.length === 0) return null;
    names.push(name);
  }
  return names;
}

// The record must describe exactly the current full text and the current
// registered-name set. Set equality is used because the record is compared as
// an identity set; order and duplicates in the host record do not add names.
function hasSameRegisteredNameSet(recordNames, names) {
  if (!Array.isArray(recordNames)) return false;
  const expected = new Set(names);
  const actual = new Set();
  for (const name of recordNames) {
    if (typeof name !== 'string' || name.length === 0) return false;
    actual.add(name);
  }
  if (actual.size !== expected.size) return false;
  for (const name of expected) {
    if (!actual.has(name)) return false;
  }
  return true;
}

// If a longer registered full name starts at the same position, this mention is
// that longer name, not the shorter candidate. The short-name identity guard is
// never weakened: the unknown long-name case keeps falling back to the original
// conservative extension loop.
function hasLongerRegisteredNameAt(
  inputText,
  candidateStart,
  candidateName,
  names
) {
  return names.some(
    name =>
      name.length > candidateName.length &&
      inputText.startsWith(name, candidateStart)
  );
}

// Nearest registered full name starting at or after candidateEnd. Start
// position is the only "nearest" measure; a tie at the same start prefers the
// longer registered full name. Searching from candidateEnd itself (not + 1) lets
// an adjacent full name be found and rejected by the non-empty-gap guard, so the
// helper itself keeps clause 1's "adjacent full name uses the original branch"
// rule. A repeated occurrence of the same registered full name is still another
// registered mention and may serve as the second name; only the exact registered
// spans are accepted later.
function findNextRegisteredName(inputText, candidateEnd, names) {
  let next = null;
  for (const name of names) {
    const start = inputText.indexOf(name, candidateEnd);
    if (start < 0) continue;
    if (!next || start < next.start) {
      next = { name, start, end: start + name.length };
    } else if (start === next.start && name.length > next.name.length) {
      next = { name, start, end: start + name.length };
    }
  }
  return next;
}

// Validate every original token without dropping, padding or reordering it:
// integer UTF-16 offsets, valid ranges, ascending non-overlapping spans, exact
// source slices and non-empty original POS tags. The concatenation of the tokens
// must rebuild the non-whitespace original text exactly, so no token, padding or
// trailing character can be silently lost.
function normalizeOriginalTokens(rawTokens, inputText) {
  if (!Array.isArray(rawTokens) || !rawTokens.length) return null;
  const tokens = [];
  let cursor = 0;
  for (const rawToken of rawTokens) {
    if (!isPlainObject(rawToken)) return null;
    const text = rawToken.text;
    const start = rawToken.start;
    const end = rawToken.end;
    const pos = rawToken.pos;
    if (typeof text !== 'string' || text.length === 0) return null;
    if (!isInteger(start) || !isInteger(end)) return null;
    if (start < 0 || end <= start || end > inputText.length) return null;
    if (start < cursor) return null;
    if (inputText.slice(start, end) !== text) return null;
    if (!isNonEmptyString(pos)) return null;
    tokens.push({ text, start, end, pos });
    cursor = end;
  }
  const rebuilt = tokens
    .map(token => token.text)
    .join('')
    .replace(WHITESPACE_PATTERN, '');
  const source = inputText.replace(WHITESPACE_PATTERN, '');
  if (rebuilt !== source) return null;
  return tokens;
}

function findExactTokenIndex(tokens, start, end, text) {
  for (let index = 0; index < tokens.length; index += 1) {
    const token = tokens[index];
    if (token.start === start && token.end === end && token.text === text) {
      return index;
    }
  }
  return -1;
}

// First non-whitespace token immediately after candidateEnd. The search never
// skips an unknown name suffix to find a later verb: the first non-whitespace
// token is the only candidate, and it must not cross the next registered name
// start. Whitespace-only tokens are tolerated because the original LTP token
// stream may keep them; any other token ends the search.
function findTargetTokenIndex(tokens, candidateEnd, nextNameStart) {
  for (let index = 0; index < tokens.length; index += 1) {
    const token = tokens[index];
    if (token.start < candidateEnd) continue;
    if (!token.text.trim()) continue;
    if (token.end > nextNameStart) return -1;
    return index;
  }
  return -1;
}

// Complete original dependency evidence. Array lengths must match the token
// count, every head must be an integer in the original 1-based range (0 for the
// root) and every label must be an original non-empty label. The current
// registered name must point directly at the predicate with SBV; the next
// registered name must point directly at the same predicate with VOB or IOB.
function hasOriginalDependencyEvidence(
  dep,
  tokenCount,
  candidateIndex,
  targetIndex,
  nextIndex
) {
  if (!isPlainObject(dep)) return false;
  const heads = dep.head;
  const labels = dep.label;
  if (!Array.isArray(heads) || !Array.isArray(labels)) return false;
  if (heads.length !== tokenCount || labels.length !== tokenCount) return false;
  for (const head of heads) {
    if (!isInteger(head)) return false;
    if (head < 0 || head > tokenCount) return false;
  }
  for (const label of labels) {
    if (!isNonEmptyString(label)) return false;
  }
  const predicateHead = targetIndex + 1;
  if (heads[candidateIndex] !== predicateHead) return false;
  if (labels[candidateIndex] !== DEP_LABEL_SUBJECT) return false;
  if (heads[nextIndex] !== predicateHead) return false;
  if (
    labels[nextIndex] !== DEP_LABEL_OBJECT &&
    labels[nextIndex] !== DEP_LABEL_INDIRECT_OBJECT
  )
    return false;
  return true;
}

function hasBoundaryEvidence(record, inputText, names, candidate) {
  if (!isPlainObject(record)) return false;
  if (record.inputText !== inputText) return false;
  if (!hasSameRegisteredNameSet(record.registeredNames, names)) return false;
  if (record.modelId !== MODEL_ID) return false;
  if (!isNonEmptyString(record.modelRevision)) return false;
  if (record.offsetUnit !== OFFSET_UNIT_UTF16) return false;
  if (record.policy !== POLICY_POS && record.policy !== POLICY_DEP)
    return false;
  const tokens = normalizeOriginalTokens(record.tokens, inputText);
  if (!tokens) return false;
  const candidateIndex = findExactTokenIndex(
    tokens,
    candidate.start,
    candidate.end,
    candidate.name
  );
  if (candidateIndex < 0) return false;
  const nextIndex = findExactTokenIndex(
    tokens,
    candidate.next.start,
    candidate.next.end,
    candidate.next.name
  );
  if (nextIndex < 0) return false;
  const targetIndex = findTargetTokenIndex(
    tokens,
    candidate.end,
    candidate.next.start
  );
  if (targetIndex < 0) return false;
  if (!(candidateIndex < targetIndex && targetIndex < nextIndex)) return false;
  const target = tokens[targetIndex];
  if (!LTP_VERB_POS.has(target.pos)) return false;
  if (record.policy === POLICY_DEP) {
    return hasOriginalDependencyEvidence(
      record.dep,
      tokens.length,
      candidateIndex,
      targetIndex,
      nextIndex
    );
  }
  return true;
}

// Pure contextual boundary check for the original segmentation extension loop.
//
// context has exactly the five caller-supplied fields:
//   inputText        whole original source text (UTF-16 offsets)
//   candidateName    one complete registered full name from registeredNames
//   candidateStart   UTF-16 start of that mention in inputText
//   candidateEnd     UTF-16 tentative end of that mention
//   registeredNames  current call-scoped registered full-name list
//
// True is returned only when the candidate mention is exactly the registered
// full name (no extra suffix yet), another registered full name exists after a
// non-empty gap, the host LTP record matches the exact original text and
// registered-name set, the predicate token between the two name tokens carries
// the fixed LTP verb POS tag and (for policy 'dep') the original dependency
// evidence points both names at that predicate as SBV and VOB/IOB. Everything
// else returns false; no action, identity or text is written here.
export function hasContextualPersonBoundary(context) {
  if (!isPlainObject(context)) return false;

  const inputText = context.inputText;
  const candidateName = context.candidateName;
  const candidateStart = context.candidateStart;
  const candidateEnd = context.candidateEnd;
  const names = getRegisteredNames(context.registeredNames);
  if (typeof inputText !== 'string' || inputText.length === 0) return false;
  if (!names || !names.length) return false;
  if (!isNonEmptyString(candidateName)) return false;
  if (!names.includes(candidateName)) return false;
  if (!isInteger(candidateStart) || !isInteger(candidateEnd)) return false;
  if (candidateStart < 0 || candidateEnd <= candidateStart) return false;
  if (candidateEnd > inputText.length) return false;
  // The helper only speaks about a still-unextended registered full name. A
  // loop that already swallowed an extra suffix can never use this evidence to
  // recover the short-name identity.
  if (candidateEnd !== candidateStart + candidateName.length) return false;
  if (inputText.slice(candidateStart, candidateEnd) !== candidateName) {
    return false;
  }
  if (
    hasLongerRegisteredNameAt(inputText, candidateStart, candidateName, names)
  ) {
    return false;
  }
  const next = findNextRegisteredName(inputText, candidateEnd, names);
  if (!next) return false;
  // Adjacent full names are handled by the original branch. This helper only
  // adds evidence when there is an actual non-empty gap for the predicate.
  if (next.start - candidateEnd <= 0) return false;

  let record = null;
  try {
    record = lookupContextualEvidence(inputText, names.slice());
  } catch (error) {
    // A provider failure is missing evidence, never a normal analysis.
    return false;
  }
  if (!record) return false;

  return hasBoundaryEvidence(record, inputText, names, {
    name: candidateName,
    start: candidateStart,
    end: candidateEnd,
    next
  });
}

// Negative evidence only: independently segmented original source contains a
// longer person entity followed by a separate native predicate. Requiring that
// predicate avoids blindly accepting NER spans which swallowed the actual verb.
// No entity is added to the directory or used to choose a picture.
export function findContextualLongPersonSpan({
  inputText,
  candidateName,
  candidateStart,
  registeredNames
}) {
  const names = getRegisteredNames(registeredNames);
  if (
    !names ||
    !names.includes(candidateName) ||
    !Number.isInteger(candidateStart) ||
    candidateStart < 0 ||
    typeof inputText !== 'string' ||
    !inputText.startsWith(candidateName, candidateStart)
  )
    return null;
  let record;
  try {
    record = lookupContextualEvidence(inputText, names.slice());
  } catch (_) {
    return null;
  }
  if (
    !isPlainObject(record) ||
    record.inputText !== inputText ||
    !hasSameRegisteredNameSet(record.registeredNames, names) ||
    record.modelId !== MODEL_ID ||
    !isNonEmptyString(record.modelRevision) ||
    record.offsetUnit !== OFFSET_UNIT_UTF16 ||
    ![POLICY_POS, POLICY_DEP].includes(record.policy) ||
    !isPlainObject(record.rawAnalysis)
  )
    return null;
  const tokens = normalizeOriginalTokens(record.rawAnalysis.tokens, inputText);
  const entities = record.rawAnalysis.entities;
  if (!tokens || !Array.isArray(entities)) return null;
  for (const entity of entities) {
    if (
      !isPlainObject(entity) ||
      entity.type !== 'Nh' ||
      !Number.isInteger(entity.start) ||
      entity.start < 0 ||
      entity.start > candidateStart ||
      !Number.isInteger(entity.end) ||
      entity.end < candidateStart + candidateName.length ||
      (entity.start === candidateStart &&
        entity.end === candidateStart + candidateName.length) ||
      entity.end > inputText.length ||
      inputText.slice(entity.start, entity.end) !== entity.text ||
      !Number.isInteger(entity.firstToken) ||
      !Number.isInteger(entity.lastToken)
    )
      continue;
    const first = tokens[entity.firstToken],
      last = tokens[entity.lastToken],
      next = tokens[entity.lastToken + 1];
    if (
      !first ||
      !last ||
      !next ||
      entity.firstToken > entity.lastToken ||
      first.start > entity.start ||
      last.end < entity.end ||
      inputText.slice(first.start, last.end).trim() !== entity.text ||
      !LTP_VERB_POS.has(next.pos)
    )
      continue;
    // Never consume a separate registered mention inside an inferred entity.
    if (
      names.some(name => {
        let at = inputText.indexOf(name, entity.start);
        while (at >= 0 && at + name.length <= entity.end) {
          if (at !== candidateStart || name !== candidateName) return true;
          at = inputText.indexOf(name, at + 1);
        }
        return false;
      })
    )
      continue;
    return { start: entity.start, end: entity.end, text: entity.text };
  }
  return null;
}
