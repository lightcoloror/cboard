import { sha256 } from '@noble/hashes/sha256';
import { bytesToHex } from '@noble/hashes/utils';

const DIMENSIONS = ['quantity', 'negation', 'direction'];

function nonEmptyString(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

function assetKey(asset) {
  if (
    !asset ||
    !nonEmptyString(asset.assetId) ||
    !(
      nonEmptyString(asset.reviewVersion) ||
      (Number.isSafeInteger(asset.reviewVersion) && asset.reviewVersion > 0)
    )
  )
    return null;
  return JSON.stringify([asset.assetId, asset.reviewVersion]);
}

function semanticKeys(evidence) {
  if (!evidence) return null;
  const { quantity, negation, direction } = evidence;
  // Explicit null means that the reviewer checked this dimension and found
  // it absent. Omitted or malformed evidence fails closed.
  if (
    quantity !== null &&
    (!quantity ||
      !Number.isFinite(quantity.value) ||
      quantity.value < 0 ||
      !nonEmptyString(quantity.unit) ||
      !nonEmptyString(quantity.scope))
  )
    return null;
  if (
    negation !== null &&
    (!negation ||
      !['prohibition', 'denial'].includes(negation.kind) ||
      !nonEmptyString(negation.scope))
  )
    return null;
  if (
    direction !== null &&
    (!direction ||
      !nonEmptyString(direction.action) ||
      !nonEmptyString(direction.agent) ||
      !nonEmptyString(direction.recipient))
  )
    return null;
  return {
    quantity:
      quantity &&
      JSON.stringify([quantity.value, quantity.unit, quantity.scope]),
    negation: negation && JSON.stringify([negation.kind, negation.scope]),
    direction:
      direction &&
      JSON.stringify([direction.action, direction.agent, direction.recipient])
  };
}

function indexRows(rows, keyFor, valueFor) {
  if (!Array.isArray(rows)) return null;
  const indexed = new Map();
  for (const row of rows) {
    const key = keyFor(row);
    const value = key && valueFor(row);
    if (!value || indexed.has(key)) return null;
    indexed.set(key, value);
  }
  return indexed;
}

function combinationKey(assets) {
  if (!Array.isArray(assets) || assets.length === 0) return null;
  const keys = assets.map(assetKey);
  return keys.every(Boolean) ? JSON.stringify(keys) : null;
}

// The caller supplies the trusted reviewed release, with independent
// exact-text evidence and evidence for each ordered asset/version sequence.
// Only the compiled snapshot is used after this call.
export function createPictogramReleaseGate(manifest) {
  const releaseId = manifest && manifest.releaseId;
  const assets = indexRows(manifest && manifest.assets, assetKey, asset =>
    typeof asset.sha256 === 'string' &&
    /^[a-f0-9]{64}$/i.test(asset.sha256) &&
    typeof asset.mediaType === 'string' &&
    /^image\/[a-z0-9.+-]+$/i.test(asset.mediaType) &&
    nonEmptyString(asset.reviewStatus)
      ? {
          sha256: asset.sha256.toLowerCase(),
          mediaType: asset.mediaType,
          reviewStatus: asset.reviewStatus
        }
      : null
  );
  const expressions = indexRows(
    manifest && manifest.expressions,
    row => row && nonEmptyString(row.text) && row.text,
    row => semanticKeys(row.semantics)
  );
  const combinations = indexRows(
    manifest && manifest.combinations,
    row => row && combinationKey(row.assets),
    row =>
      row.assets.every(asset => assets && assets.has(assetKey(asset))) &&
      semanticKeys(row.semantics)
  );

  return function evaluate({
    releaseId: requestedReleaseId,
    text,
    displayedAssets
  } = {}) {
    const preserveText = typeof text === 'string' ? text : '';
    const abstain = reason => ({ decision: 'abstain', reason, preserveText });

    if (
      !nonEmptyString(releaseId) ||
      !assets ||
      !expressions ||
      !combinations
    ) {
      return abstain('invalid_release_manifest');
    }
    if (requestedReleaseId !== releaseId) return abstain('release_mismatch');
    const key = combinationKey(displayedAssets);
    if (!key) return abstain('missing_asset_evidence');

    const verifiedAssets = [];
    for (const asset of displayedAssets) {
      const frozen = assets.get(assetKey(asset));
      if (!frozen) return abstain('asset_not_in_release');
      if (
        frozen.reviewStatus !== 'approved' ||
        asset.reviewStatus !== 'approved'
      ) {
        return abstain('asset_not_approved');
      }
      if (
        !(asset.displayBytes instanceof Uint8Array) ||
        !asset.displayBytes.length
      ) {
        return abstain('missing_display_bytes');
      }
      const bytes = new Uint8Array(asset.displayBytes);
      if (bytesToHex(sha256(bytes)) !== frozen.sha256)
        return abstain('asset_hash_mismatch');
      verifiedAssets.push({
        assetId: asset.assetId,
        reviewVersion: asset.reviewVersion,
        // Render this immutable snapshot, not a second fetch of the asset URL.
        displayBlob: new Blob([bytes], { type: frozen.mediaType })
      });
    }

    const expected = expressions.get(preserveText);
    const actual = combinations.get(key);
    if (!expected || !actual) return abstain('missing_semantic_evidence');
    for (const dimension of DIMENSIONS) {
      if (actual[dimension] !== expected[dimension])
        return abstain(`${dimension}_conflict`);
    }

    return { decision: 'adopt', releaseId, assets: verifiedAssets };
  };
}
