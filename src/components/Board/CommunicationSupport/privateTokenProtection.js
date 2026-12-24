import {
  applyCommunicationContextGuards,
  buildCommunicationTileCatalog,
  createTextCommunicationCatalogItem,
  matchTextToCommunicationTiles
} from '../../../common/communicationSupport/symbolMatching';
import { getReceiverShareImageKind } from '../../../common/communicationSupport/receiverSharePrivacy';
import {
  getPersonalPersonTerms,
  isPrivatePerson
} from '../../../common/communicationSupport/personalPeople';
import {
  projectReceiverSource,
  receiverStructuralToken
} from '../../../common/communicationSupport/receiverSource';
import {
  receiverConstructionSegments,
  receiverQualifierPicture
} from '../../../common/communicationSupport/receiverQualifiers';
import {
  applyMissingTokenResolutions,
  filterMissingTokenResolutionsByCorrectionMemory
} from '../../../common/communicationSupport/missingTokens';
import {
  buildReceiverOutputPreview,
  buildReceiverReviewItems,
  createReceiverReviewId,
  getReceiverMissingTokens
} from '../../../common/communicationSupport/receiverPipeline';

/**
 * Collect ONLY real private terms actually backed by private tiles in `boards`.
 * Never inject unbacked default kinship terms that could split real words (e.g. 老伴 vs 伴侣).
 */
export function collectProtectedPrivateTerms(boards, intl) {
  const catalog = buildCommunicationTileCatalog(boards || [], intl);
  const terms = new Set();

  catalog.forEach(item => {
    const shareKind = item?.tile ? getReceiverShareImageKind(item.tile) : 'none';
    if (isPrivatePerson(item) || shareKind === 'private') {
      [item.displayLabel, ...(item.labels || []), ...(item.synonyms || [])].forEach(
        label => {
          const clean = String(label || '').trim();
          if (clean.length >= 1) terms.add(clean);
        }
      );
    }
  });

  return Array.from(terms).sort(
    (a, b) => Array.from(b).length - Array.from(a).length
  );
}

function resolveReviewItemSpans(sourcePoints, reviewItems) {
  if (!Array.isArray(reviewItems) || !reviewItems.length) return null;

  // Prefer authoritative Unicode code-point sourceSpans from receiverPipeline when valid.
  const canUseSourceSpans = reviewItems.every((item, idx) => {
    const span = item?.sourceSpan;
    if (
      !span ||
      !Number.isInteger(span.start) ||
      !Number.isInteger(span.end) ||
      span.start < 0 ||
      span.end > sourcePoints.length ||
      span.end < span.start
    ) {
      return false;
    }
    if (idx > 0 && span.start < reviewItems[idx - 1].sourceSpan.end) {
      return false;
    }
    return true;
  });

  if (canUseSourceSpans) {
    return reviewItems.map((item, index) => ({
      item,
      token: String(item.token || ''),
      index,
      start: item.sourceSpan.start,
      end: item.sourceSpan.end,
      matched: Boolean(item.tile && !item.tile.textOnly)
    }));
  }

  // Fallback: align tokens sequentially against code points, tolerating whitespace gaps.
  const ranges = [];
  let cursor = 0;
  for (let index = 0; index < reviewItems.length; index += 1) {
    const item = reviewItems[index];
    const token = String(item?.token || '');
    const tokenPoints = Array.from(token);
    if (!tokenPoints.length) {
      ranges.push({
        item,
        token,
        index,
        start: cursor,
        end: cursor,
        matched: Boolean(item?.tile && !item?.tile?.textOnly)
      });
      continue;
    }
    let found = -1;
    for (let pos = cursor; pos <= sourcePoints.length - tokenPoints.length; pos += 1) {
      let ok = true;
      for (let j = 0; j < tokenPoints.length; j += 1) {
        if (sourcePoints[pos + j] !== tokenPoints[j]) {
          ok = false;
          break;
        }
      }
      if (ok) {
        // Only skip pure whitespace between tokens so alignment never drifts across sentences.
        const skipped = sourcePoints.slice(cursor, pos).join('');
        if (/^\s*$/u.test(skipped)) {
          found = pos;
        }
        break;
      }
    }
    if (found < 0) return null;
    ranges.push({
      item,
      token,
      index,
      start: found,
      end: found + tokenPoints.length,
      matched: Boolean(item?.tile && !item?.tile?.textOnly)
    });
    cursor = found + tokenPoints.length;
  }

  return ranges;
}

function findUnprotectedPrivateRanges(sourcePoints, tokenRanges, privateTerms) {
  const termEntries = privateTerms.map(term => ({
    term,
    points: Array.from(term)
  }));

  const protectedRanges = [];
  let cursor = 0;
  while (cursor < sourcePoints.length) {
    const matched = termEntries.find(entry => {
      if (cursor + entry.points.length > sourcePoints.length) return false;
      for (let j = 0; j < entry.points.length; j += 1) {
        if (sourcePoints[cursor + j] !== entry.points[j]) return false;
      }
      return true;
    });
    if (matched) {
      protectedRanges.push({
        start: cursor,
        end: cursor + matched.points.length,
        term: matched.term
      });
      cursor += matched.points.length;
    } else {
      cursor += 1;
    }
  }

  if (!protectedRanges.length) return [];

  // Keep only occurrences that were genuinely torn across tokens or swallowed in an unmatched span.
  // Never tear apart a longer already-matched real word.
  return protectedRanges.filter(range => {
    const exactToken = tokenRanges.find(
      tr => tr.start === range.start && tr.end === range.end
    );
    if (exactToken) return false;

    const enclosingMatched = tokenRanges.find(
      tr =>
        tr.matched &&
        tr.start <= range.start &&
        tr.end >= range.end &&
        tr.end - tr.start > range.end - range.start
    );
    if (enclosingMatched) return false;

    // Ensure at least one token actually overlaps this private occurrence.
    return tokenRanges.some(
      tr => tr.end > range.start && tr.start < range.end
    );
  });
}

function matchProjectedSlice(sliceText, sliceStartOffset, fullSourceText, boards, options) {
  const names = getPersonalPersonTerms(
    buildCommunicationTileCatalog(boards || [], options?.intl)
  );
  const projected = projectReceiverSource(sliceText, names);
  const preSegmented = receiverConstructionSegments(projected.matchedText);
  const matchOptions = preSegmented
    ? { ...options, preSegmented, preserveSegments: true }
    : options;
  const result = matchTextToCommunicationTiles(
    projected.matchedText,
    boards || [],
    matchOptions
  );

  const matches = [];
  for (const item of result.matches || []) {
    const span = item.sourceSpan;
    if (
      !span ||
      projected.bounds[span.start] == null ||
      projected.bounds[span.end] == null
    ) {
      const fallback = matchTextToCommunicationTiles(
        sliceText,
        boards || [],
        options
      );
      return (fallback.matches || []).map(match => ({
        ...match,
        ...(match.sourceSpan
          ? {
              sourceSpan: {
                ...match.sourceSpan,
                start: sliceStartOffset + match.sourceSpan.start,
                end: sliceStartOffset + match.sourceSpan.end
              }
            }
          : {})
      }));
    }
    const localStart = projected.bounds[span.start];
    const localEnd = projected.bounds[span.end];
    const globalStart = sliceStartOffset + localStart;
    const globalEnd = sliceStartOffset + localEnd;
    const token = projected.points.slice(localStart, localEnd).join('');
    const structural = receiverStructuralToken(
      fullSourceText,
      token,
      globalStart
    );
    const qualifier =
      !structural &&
      !item.personalReference &&
      !['manual', 'corrected'].includes(item.source) &&
      receiverQualifierPicture(item.token, projected.matchedText);
    const tile = structural
      ? createTextCommunicationCatalogItem(
          token,
          'receiver-relation-' + globalStart
        )
      : qualifier || item.tile;
    matches.push({
      ...item,
      token,
      tile,
      ...(structural
        ? { matchType: 'exact' }
        : qualifier
        ? { matchType: 'exact' }
        : {}),
      ...(item.token !== token ? { lookupToken: item.token } : {}),
      sourceSpan: {
        ...span,
        start: globalStart,
        end: globalEnd,
        offsetUnit: 'unicode-code-point'
      }
    });
  }
  return matches;
}

function matchExactPrivateSlice(term, startOffset, endOffset, boards, options) {
  const result = matchTextToCommunicationTiles(term, boards || [], {
    ...options,
    preSegmented: [term],
    preserveSegments: true
  });
  const first = (result.matches || [])[0];
  if (!first) {
    return [
      {
        token: term,
        tile: null,
        matchType: 'unmatched',
        sourceSpan: {
          start: startOffset,
          end: endOffset,
          offsetUnit: 'unicode-code-point'
        }
      }
    ];
  }
  return [
    {
      ...first,
      token: term,
      sourceSpan: {
        ...(first.sourceSpan || {}),
        start: startOffset,
        end: endOffset,
        offsetUnit: 'unicode-code-point'
      }
    }
  ];
}

/**
 * Lookahead protection returning re-sliced segments for callers that only need segment lists.
 * Returns null when no real private term was torn or swallowed.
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

  const sourcePoints = Array.from(source);
  const tokenRanges = resolveReviewItemSpans(sourcePoints, reviewItems);
  if (!tokenRanges) {
    return null;
  }

  const unprotected = findUnprotectedPrivateRanges(
    sourcePoints,
    tokenRanges,
    privateTerms
  );
  if (!unprotected.length) {
    return null;
  }

  const nextSegments = [];
  let idx = 0;
  while (idx < tokenRanges.length) {
    const tr = tokenRanges[idx];
    const overlapping = unprotected.filter(
      range => range.end > tr.start && range.start < tr.end
    );
    if (!overlapping.length) {
      if (tr.token) nextSegments.push(tr.token);
      idx += 1;
      continue;
    }

    // Expand to contiguous group of tokens overlapping any of these unprotected ranges.
    let groupEndIdx = idx;
    let groupStart = tr.start;
    let groupEnd = tr.end;
    let groupRanges = unprotected.filter(
      range => range.end > groupStart && range.start < groupEnd
    );
    let expanded = true;
    while (expanded) {
      expanded = false;
      for (const r of groupRanges) {
        if (r.start < groupStart) groupStart = r.start;
        if (r.end > groupEnd) groupEnd = r.end;
      }
      while (
        groupEndIdx + 1 < tokenRanges.length &&
        tokenRanges[groupEndIdx + 1].start < groupEnd
      ) {
        groupEndIdx += 1;
        if (tokenRanges[groupEndIdx].end > groupEnd) {
          groupEnd = tokenRanges[groupEndIdx].end;
          expanded = true;
        }
      }
      const nextGroupRanges = unprotected.filter(
        range => range.end > groupStart && range.start < groupEnd
      );
      if (nextGroupRanges.length > groupRanges.length) {
        groupRanges = nextGroupRanges;
        expanded = true;
      }
    }

    let cursor = groupStart;
    groupRanges
      .slice()
      .sort((a, b) => a.start - b.start)
      .forEach(range => {
        if (range.start > cursor) {
          const prefix = sourcePoints.slice(cursor, range.start).join('');
          if (prefix) nextSegments.push(prefix);
        }
        nextSegments.push(range.term);
        cursor = range.end;
      });
    if (cursor < groupEnd) {
      const tail = sourcePoints.slice(cursor, groupEnd).join('');
      if (tail) nextSegments.push(tail);
    }

    idx = groupEndIdx + 1;
  }

  const existingTokens = reviewItems.map(item => String(item.token || ''));
  const cleaned = nextSegments.filter(Boolean);
  if (
    cleaned.length === existingTokens.length &&
    cleaned.every((seg, i) => seg === existingTokens[i])
  ) {
    return null;
  }
  return cleaned;
}

/**
 * Surgically protects real private terms in an existing `buildReceiverLoopState` result.
 * Untouched spans keep their exact original projection, negation normalization, structural
 * markers, and qualifiers; affected spans re-run through `projectReceiverSource` around
 * the protected private term.
 */
export function applyPrivateTokenProtection(baseResult, text, boards, options = {}) {
  const source = String(baseResult?.inputText || text || '');
  const reviewItems = Array.isArray(baseResult?.reviewItems)
    ? baseResult.reviewItems
    : [];
  if (!source.trim() || !reviewItems.length) {
    return null;
  }

  const privateTerms = collectProtectedPrivateTerms(boards, options.intl).filter(
    term => source.includes(term)
  );
  if (!privateTerms.length) {
    return null;
  }

  const sourcePoints = Array.from(source);
  const tokenRanges = resolveReviewItemSpans(sourcePoints, reviewItems);
  if (!tokenRanges) {
    return null;
  }

  const unprotected = findUnprotectedPrivateRanges(
    sourcePoints,
    tokenRanges,
    privateTerms
  );
  if (!unprotected.length) {
    return null;
  }

  const createId =
    typeof options.createId === 'function'
      ? options.createId
      : createReceiverReviewId;

  const mergedReviewItems = [];
  const mergedMatches = [];
  let idx = 0;

  while (idx < tokenRanges.length) {
    const tr = tokenRanges[idx];
    const overlapping = unprotected.filter(
      range => range.end > tr.start && range.start < tr.end
    );
    if (!overlapping.length) {
      mergedReviewItems.push(tr.item);
      if (baseResult?.matches?.[idx]) {
        mergedMatches.push(baseResult.matches[idx]);
      } else {
        mergedMatches.push({
          token: tr.item.token,
          tile: tr.item.tile,
          matchType: tr.item.matchType,
          ...(tr.item.lookupToken ? { lookupToken: tr.item.lookupToken } : {}),
          ...(tr.item.sourceSpan ? { sourceSpan: tr.item.sourceSpan } : {})
        });
      }
      idx += 1;
      continue;
    }

    let groupEndIdx = idx;
    let groupStart = tr.start;
    let groupEnd = tr.end;
    let groupRanges = unprotected.filter(
      range => range.end > groupStart && range.start < groupEnd
    );
    let expanded = true;
    while (expanded) {
      expanded = false;
      for (const r of groupRanges) {
        if (r.start < groupStart) groupStart = r.start;
        if (r.end > groupEnd) groupEnd = r.end;
      }
      while (
        groupEndIdx + 1 < tokenRanges.length &&
        tokenRanges[groupEndIdx + 1].start < groupEnd
      ) {
        groupEndIdx += 1;
        if (tokenRanges[groupEndIdx].end > groupEnd) {
          groupEnd = tokenRanges[groupEndIdx].end;
          expanded = true;
        }
      }
      const nextGroupRanges = unprotected.filter(
        range => range.end > groupStart && range.start < groupEnd
      );
      if (nextGroupRanges.length > groupRanges.length) {
        groupRanges = nextGroupRanges;
        expanded = true;
      }
    }

    const groupMatches = [];
    let cursor = groupStart;
    groupRanges
      .slice()
      .sort((a, b) => a.start - b.start)
      .forEach(range => {
        if (range.start > cursor) {
          const prefixText = sourcePoints.slice(cursor, range.start).join('');
          if (prefixText) {
            groupMatches.push(
              ...matchProjectedSlice(
                prefixText,
                cursor,
                source,
                boards,
                options
              )
            );
          }
        }
        groupMatches.push(
          ...matchExactPrivateSlice(
            range.term,
            range.start,
            range.end,
            boards,
            options
          )
        );
        cursor = range.end;
      });
    if (cursor < groupEnd) {
      const tailText = sourcePoints.slice(cursor, groupEnd).join('');
      if (tailText) {
        groupMatches.push(
          ...matchProjectedSlice(tailText, cursor, source, boards, options)
        );
      }
    }

    mergedMatches.push(...groupMatches);
    mergedReviewItems.push(...buildReceiverReviewItems(groupMatches, createId));
    idx = groupEndIdx + 1;
  }

  const missingTokenRecords = Array.isArray(options.missingTokenRecords)
    ? options.missingTokenRecords
    : [];
  const applicableMissingTokenRecords = filterMissingTokenResolutionsByCorrectionMemory(
    missingTokenRecords,
    options.correctionMemory
  );
  const catalog = missingTokenRecords.length
    ? buildCommunicationTileCatalog(boards || [], options.intl)
    : [];
  const finalReviewItems = missingTokenRecords.length
    ? applyCommunicationContextGuards(
        applyMissingTokenResolutions(
          mergedReviewItems,
          applicableMissingTokenRecords,
          catalog,
          source
        ),
        catalog
      )
    : mergedReviewItems;
  const matchedCount = finalReviewItems.filter(item => item.tile).length;

  return {
    ...baseResult,
    inputText: source,
    matches: mergedMatches,
    reviewItems: finalReviewItems,
    segmentation: {
      ...(baseResult?.segmentation || {}),
      segments: finalReviewItems.map(item => item.token)
    },
    missingTokens: getReceiverMissingTokens(finalReviewItems),
    outputPreview: buildReceiverOutputPreview(finalReviewItems),
    matchRate: finalReviewItems.length
      ? matchedCount / finalReviewItems.length
      : baseResult?.matchRate || 0
  };
}
