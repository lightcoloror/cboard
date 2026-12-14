import { DEVICE_PRIVATE_PICTOGRAM_PROVIDER } from './pictogramAttribution';

// Only bind built-in artwork. A device URI, private photo or expiring URL
// must not be duplicated into the occurrence metadata.
const PACKAGED_IMAGE = /^\/symbols\/(?:arasaac|cboard|curated-v1|mulberry|tuyujia)\/(?:[a-z0-9_,.-]+\/)*[a-z0-9_,.-]+\.(?:svg|png|jpe?g|gif|webp)$/i;

export function canBindReceiverImage(image, row, card) {
  return (
    row.pictogramId &&
    !row.textOnly &&
    !row.personId &&
    !card?.personId &&
    row.source !== 'user' &&
    row.source !== DEVICE_PRIVATE_PICTOGRAM_PROVIDER &&
    row.scope !== DEVICE_PRIVATE_PICTOGRAM_PROVIDER &&
    row.attribution?.provider !== DEVICE_PRIVATE_PICTOGRAM_PROVIDER &&
    row.boardId !== 'device-private-pictograms' &&
    !/^device_private_/i.test(row.pictogramId) &&
    typeof image === 'string' &&
    PACKAGED_IMAGE.test(image) &&
    !/\/\.{1,2}\//.test(image)
  );
}

// Missing draft cards and blank text are not emitted into the output list.
function emitsOutput(row) {
  return Boolean(
    row.pictogramId ||
      (row.textOnly && String(row.originalToken || row.label || '').trim())
  );
}

export function prepareReceiverSequence(sequence, output) {
  let cursor = 0;
  return sequence.map(row => {
    if (!emitsOutput(row)) return row;
    const index = cursor++;
    const card = output[index];
    return {
      ...row,
      preparedOutputIndex: index,
      ...(canBindReceiverImage(card?.image, row, card)
        ? { preparedImage: card.image }
        : {})
    };
  });
}

// Match by the emitted order. Never use a stored index as a lookup key:
// repeated IDs can refer to different pictures. Keep a separate, read-only
// projection for the original archive even when a correction is in effect.
export function readReceiverSnapshot(entry) {
  const sequence = (Array.isArray(entry?.pictogramSequence)
    ? entry.pictogramSequence
    : []
  ).filter(item => item && (item.originalToken || item.label));
  const output = Array.isArray(entry?.output) ? entry.output : [];
  const indexed = sequence.some(row => row.preparedOutputIndex !== undefined);
  const hasImages = sequence.some(row => row.preparedImage !== undefined);
  const bound =
    indexed || hasImages || sequence.some(row => row.preparedOutputMismatch);
  const snapshotItems = output.slice();
  let needsReview = false;
  let cursor = 0;
  const aligned = sequence.map(row => {
    const id = String(row.pictogramId || '').trim();
    const token = String(row.originalToken || row.label || '');
    if (!emitsOutput(row)) return null;
    const index = cursor++;
    const saved = output[index];
    // Index-only favorites and older records never carried image paths.
    // A single missing path among other bound packaged pictures is different.
    const packaged = canBindReceiverImage(saved?.image, row, saved);
    const imageMatches =
      row.preparedImage === undefined
        ? !hasImages || !packaged
        : packaged && row.preparedImage === saved.image;
    if (
      saved &&
      !row.preparedOutputMismatch &&
      (!indexed || row.preparedOutputIndex === index) &&
      imageMatches &&
      (row.textOnly
        ? saved.textOnly && saved.label === token
        : !saved.textOnly && String(saved.id) === id)
    )
      return saved;

    if (bound) {
      needsReview = true;
      if (saved) snapshotItems[index] = { label: token, textOnly: true };
    }
    return null;
  });
  if (bound && cursor < output.length) {
    // An extra, unbound card cannot be attributed to any original word.
    needsReview = true;
    snapshotItems.length = cursor;
  }
  return {
    sequence,
    aligned,
    needsReview,
    allowCatalog: !bound && !output.length,
    snapshotItems: snapshotItems.filter(
      item => item && typeof item.label === 'string'
    )
  };
}
