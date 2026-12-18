const fs = require('node:fs');
const path = require('node:path');

const defaultDir = path.resolve(__dirname, '../../../../outputs/tuyujia-round12-20261215/profiles');

function assetKey(value) {
  if (!value || /^(?:data|blob):/i.test(value)) return null;
  return decodeURIComponent(new URL(value, 'http://127.0.0.1').pathname);
}

function loadCatalog(file) {
  try {
    const data = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (!Array.isArray(data.assets)) throw new Error('缺少 assets 数组');
    return { file, assets: data.assets, version: data.version };
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    return { file, assets: [], missing: true };
  }
}

function indexCatalog({ assets }) {
  const byId = new Map();
  const byPath = new Map();
  for (const asset of assets) {
    byPath.set(assetKey(asset.image), asset);
    for (const sense of asset.senses || []) {
      if (sense.tileId) byId.set(sense.tileId, asset);
    }
  }
  return { byId, byPath };
}

function createProfileLookup(build, profileDir = process.env.E2E_PROFILES_DIR || defaultDir) {
  const catalog = loadCatalog(path.join(profileDir, 'catalog.json'));
  const buildCatalog = loadCatalog(path.join(build, 'symbol-profiles.json'));
  const profiles = indexCatalog(catalog);
  const buildProfiles = indexCatalog(buildCatalog);

  function resolveTileId(tile) {
    const asset = buildProfiles.byPath.get(assetKey(tile.assetPath || tile.imgSrc));
    const ids = new Set((asset?.senses || []).filter(sense => sense.labels?.zh === tile.label)
      .map(sense => sense.tileId).filter(Boolean));
    return ids.size === 1 ? [...ids][0] : null;
  }

  function describe(tile) {
    const key = assetKey(tile.assetPath || tile.imgSrc);
    const byId = tile.tileId && profiles.byId.get(tile.tileId);
    const asset = key ? profiles.byPath.get(key) : byId;
    const matching = (asset?.senses || []).filter(sense => sense.tileId === tile.tileId ||
      sense.labels?.zh === tile.label);
    const descriptions = [...new Set(matching.map(sense => sense.visualDescription?.trim()).filter(Boolean))];
    const description = asset?.visualDescription?.trim() || (descriptions.length === 1 ? descriptions[0] : null);
    return description
      ? { label: tile.label, visual_description: description, profile_status: 'matched' }
      : { label: tile.label, visual_description: null, profile_status: 'profile_missing' };
  }

  return { resolveTileId, describe, catalog: {
    path: catalog.file, version: catalog.version, assets: catalog.assets.length, missing: Boolean(catalog.missing)
  } };
}

module.exports = { createProfileLookup };
