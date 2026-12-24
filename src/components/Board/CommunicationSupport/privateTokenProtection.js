import { buildCommunicationTileCatalog } from '../../../common/communicationSupport/symbolMatching';
import { getReceiverShareImageKind } from '../../../common/communicationSupport/receiverSharePrivacy';
import { isPrivatePerson } from '../../../common/communicationSupport/personalPeople';

const DEFAULT_PRIVATE_KINSHIP_TERMS = [
  '全家福',
  '爸爸',
  '妈妈',
  '爷爷',
  '奶奶',
  '外公',
  '外婆',
  '老伴',
  '儿子',
  '女儿',
  '家人'
];

export function collectProtectedPrivateTerms(boards, intl) {
  const catalog = buildCommunicationTileCatalog(boards || [], intl);
  const terms = new Set();

  catalog.forEach(item => {
    const shareKind = item?.tile ? getReceiverShareImageKind(item.tile) : 'none';
    if (isPrivatePerson(item) || shareKind === 'private') {
      [item.displayLabel, ...(item.labels || []), ...(item.synonyms || [])].forEach(
        label => {
          const clean = String(label || '').trim();
          if (clean.length >= 2) terms.add(clean);
        }
      );
    }
  });

  DEFAULT_PRIVATE_KINSHIP_TERMS.forEach(term => {
    if (
      catalog.some(item => {
        const shareKind = item?.tile ? getReceiverShareImageKind(item.tile) : 'none';
        const isPrivate = isPrivatePerson(item) || shareKind === 'private';
        return (
          isPrivate &&
          (item.displayLabel === term ||
            (item.labels || []).includes(term) ||
            (item.synonyms || []).includes(term))
        );
      })
    ) {
      terms.add(term);
    }
  });

  // Always protect core family kinship terms from being torn apart inside unknown spans
  // (e.g., "看爸爸独角兽" -> never tear "爸爸" into "看爸"+"爸独角兽").
  DEFAULT_PRIVATE_KINSHIP_TERMS.forEach(term => terms.add(term));

  return Array.from(terms).sort((a, b) => b.length - a.length);
}

/**
 * Lookahead protection for private / family terms inside receiver segments.
 * Only intervenes when an intact private term in the input text was swallowed
 * or torn apart across unmatched/merged tokens (e.g. "看爸爸独角兽" -> "看" / "爸爸" / "独角兽").
 * Leaves normal well-segmented utterances untouched.
 */
export function buildPrivateProtectedSegments(text, reviewItems, boards, intl) {
  const source = String(text || '');
  if (!source.trim() || !Array.isArray(reviewItems) || !reviewItems.length) {
    return null;
  }

  const privateTerms = collectProtectedPrivateTerms(boards, intl).filter(term =>
    source.includes(term)
  );
  if (!privateTerms.length) {
    return null;
  }

  const existingTokens = reviewItems.map(item => String(item.token || ''));
  const rebuilt = existingTokens.join('');
  if (rebuilt !== source) {
    return null;
  }

  // Check whether every occurrence of a private term already appears intact as a standalone token.
  let needsProtection = false;
  const protectedRanges = [];
  let cursor = 0;

  while (cursor < source.length) {
    const matchedTerm = privateTerms.find(term => source.startsWith(term, cursor));
    if (matchedTerm) {
      protectedRanges.push({ start: cursor, end: cursor + matchedTerm.length, term: matchedTerm });
      cursor += matchedTerm.length;
    } else {
      cursor += 1;
    }
  }

  if (!protectedRanges.length) {
    return null;
  }

  // Build token ranges from current reviewItems
  const tokenRanges = [];
  let offset = 0;
  existingTokens.forEach((token, index) => {
    tokenRanges.push({
      token,
      index,
      start: offset,
      end: offset + token.length,
      matched: Boolean(reviewItems[index]?.tile && !reviewItems[index]?.tile?.textOnly)
    });
    offset += token.length;
  });

  for (let i = 0; i < protectedRanges.length; i += 1) {
    const range = protectedRanges[i];
    const exactToken = tokenRanges.find(
      tr => tr.start === range.start && tr.end === range.end
    );
    if (!exactToken) {
      needsProtection = true;
      break;
    }
  }

  if (!needsProtection) {
    return null;
  }

  // Re-slice only the token boundaries overlapping any torn/swallowed private range
  // while preserving intact non-overlapping tokens around them.
  const nextSegments = [];
  let pos = 0;

  for (let i = 0; i < protectedRanges.length; i += 1) {
    const range = protectedRanges[i];
    if (range.start > pos) {
      const prefix = source.slice(pos, range.start);
      // Keep original sub-tokens that fall cleanly inside [pos, range.start]
      let subPos = pos;
      tokenRanges.forEach(tr => {
        if (tr.end <= pos || tr.start >= range.start) return;
        const sliceStart = Math.max(tr.start, pos);
        const sliceEnd = Math.min(tr.end, range.start);
        if (sliceStart > subPos) {
          nextSegments.push(source.slice(subPos, sliceStart));
        }
        const piece = source.slice(sliceStart, sliceEnd);
        if (piece) nextSegments.push(piece);
        subPos = sliceEnd;
      });
      if (subPos < range.start) {
        const tail = prefix.slice(subPos - pos);
        if (tail) nextSegments.push(tail);
      }
    }
    nextSegments.push(range.term);
    pos = range.end;
  }

  if (pos < source.length) {
    let subPos = pos;
    tokenRanges.forEach(tr => {
      if (tr.end <= pos) return;
      const sliceStart = Math.max(tr.start, pos);
      const sliceEnd = tr.end;
      if (sliceStart > subPos) {
        nextSegments.push(source.slice(subPos, sliceStart));
      }
      const piece = source.slice(sliceStart, sliceEnd);
      if (piece) nextSegments.push(piece);
      subPos = sliceEnd;
    });
    if (subPos < source.length) {
      nextSegments.push(source.slice(subPos));
    }
  }

  const cleaned = nextSegments.filter(Boolean);
  if (
    cleaned.length === existingTokens.length &&
    cleaned.every((seg, idx) => seg === existingTokens[idx])
  ) {
    return null;
  }
  return cleaned;
}
