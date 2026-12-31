'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { parseArgs } = require('node:util');
const { buildProfiles } = require('./symbol-profiles.cjs');
const { collectImages, inventory, baselineDigest, validateRecord } = require('./aac-symbol-ledger.cjs');
const { boardMeaningIssues, meaningImages, oneMeaningIssues } = require('./aac-one-meaning.cjs');
const { defaultsBeforeGalleryV18, migrateDefaultGalleryV18 } =
  require('../src/common/communicationSupport/defaultGalleryV18.cjs');
const { inspectAssets } = require('./aac-raster.cjs');

const root = path.resolve(__dirname, '..');
const base = 'dadcff7e6722f68537c784c7189b231b77a5dad1';
// Includes path, content, use, label, speech, attribution and slot. It works
// without Git history in a shallow clone. New approvals have separate checks.
const frozenCatalog = '2f7e093744f13e4f275be9e111352e586e70bc9e8f7ee8612a3e5fd3a90f3f2b';

function artifactIssues(files, profiles, build) {
  const failures = [];
  const index = JSON.parse(fs.readFileSync(path.join(build, 'symbol-profiles.json'), 'utf8'));
  if (JSON.stringify(index.assets) !== JSON.stringify(profiles.assets)) failures.push('build_catalog_drift');
  const manifest = JSON.parse(fs.readFileSync(path.join(build, 'asset-manifest.json'), 'utf8')).files;
  for (const [name, file] of files) {
    const asset = name.startsWith('public/') ? name.slice(7) :
      manifest['static/media/' + path.basename(name)]?.replace(/^\/+/, '');
    const target = asset && path.resolve(build, asset);
    if (!target || !target.startsWith(path.resolve(build) + path.sep) || !fs.existsSync(target) ||
        !fs.readFileSync(file).equals(fs.readFileSync(target))) failures.push('build_image_drift ' + name);
  }
  for (const dir of ['symbols', 'action-motion']) {
    for (const rel of fs.readdirSync(path.join(build, dir), { recursive: true })) {
      const name = 'public/' + dir + '/' + rel.split(path.sep).join('/');
      if (/\.(svgz?|png|gif|webp|jpe?g|avif|ico|bmp)$/i.test(name) && !files.has(name)) {
        failures.push('unregistered_build_image ' + name);
      }
    }
  }
  return failures;
}

function evaluateInventory(items, ledger, measured) {
  const failures = [], blockedForReuse = [];
  const records = ledger.records;
  if (ledger.version !== 1 || ledger.base !== base || !records || Array.isArray(records)) {
    throw new Error('invalid_ledger');
  }
  if (!items.size || items.size !== measured.size) throw new Error('incomplete_inventory');
  const baseline = baselineDigest(items, records);
  if (baseline !== frozenCatalog) failures.push('unregistered_inventory_change');
  for (const name of Object.keys(records)) if (!items.has(name)) failures.push('orphan_record ' + name);
  let highRisk = 0, project = 0, approved = 0;
  for (const [name, info] of items) {
    const record = records[name];
    if (info.risks.length) highRisk++;
    if (info.project) project++;
    if (record?.status === 'approved') approved++;
    for (const code of validateRecord(info, record, items, records)) failures.push(code + ' ' + name);
    const issues = measured.get(name)?.issues;
    if (!Array.isArray(issues)) throw new Error('missing_raster ' + name);
    // Historic library originals are immutable comparisons. The flag blocks
    // reuse, never a grant to publish a new drawing or a changed binding.
    const frozenOnly = !info.project && record?.status === 'retained' &&
      (record.source === 'original' || info.detached) &&
      info.sha256 === record.sha256 && info.usageSha256 === record.usageSha256 &&
      Array.isArray(record.blockReuse);
    if (frozenOnly) blockedForReuse.push({ name, issues: record.blockReuse });
    for (const code of issues) {
      if (!frozenOnly || code === 'decode_failed' || !record.blockReuse.includes(code)) {
        failures.push(code + ' ' + name);
      }
    }
  }
  return { checked: items.size, registered: Object.keys(records).length, project, approved, highRisk,
    baseline, blockedForReuse, failures };
}

async function checkAacReadability({ build, strictLibrary = false } = {}) {
  const files = collectImages(root);
  const ledger = JSON.parse(fs.readFileSync(path.join(root, 'scripts/aac-symbol-ledger.json'), 'utf8'));
  let profiles;
  try {
    profiles = buildProfiles();
  } catch (error) {
    // Catalog generation can fail on a brand-new file. Report that admission
    // failure explicitly, without pretending that pixel checks succeeded.
    const unknown = [...files.keys()].filter(name =>
      name.startsWith('public/symbols/tuyujia/') && !ledger.records?.[name]);
    throw new Error([error.message, ...unknown.map(name => 'unregistered_custom ' + name)].join('\n'));
  }
  const items = inventory(files, profiles);
  const measured = await inspectAssets(files);
  const result = evaluateInventory(items, ledger, measured);
  const boards = [...require('../src/api/boards.json').advanced, ...require('../src/api/corePicSeePal.json')];
  const oldState = { board: { boards: defaultsBeforeGalleryV18(boards) } };
  const migrated = migrateDefaultGalleryV18(oldState, boards).board.boards;
  const meanings = meaningImages(items, boards);
  result.failures.push(...oneMeaningIssues(meanings));
  result.failures.push(...boardMeaningIssues(boards, items).map(issue => 'template ' + issue));
  result.failures.push(...boardMeaningIssues(migrated, items).map(issue => 'migration ' + issue));
  result.legacyMeaningGroups = [...meanings.values()].filter(files => files.size > 1).length;
  if (strictLibrary) {
    for (const { name } of result.blockedForReuse) {
      for (const issue of measured.get(name).issues) result.failures.push(issue + ' ' + name);
    }
  }
  if (build) result.failures.push(...artifactIssues(files, profiles, build));
  return { ...result, measurements: Object.fromEntries(measured) };
}

function report(result) {
  if (result.failures.length) throw new Error(result.failures.join('\n'));
  return '60×60 实测 ' + result.checked + ' 张，项目图 ' + result.project + ' 张，登记 ' +
    result.registered + ' 张，高风险 ' + result.highRisk + ' 张，历史库存禁止复用 ' +
    result.blockedForReuse.length + ' 张，新增准入 ' + result.approved +
    ' 张，同义禁多图通过，存量冲突 ' + result.legacyMeaningGroups + ' 组，失败 0';
}

async function main() {
  const { values } = parseArgs({ options: {
    json: { type: 'boolean' }, build: { type: 'string' }, 'strict-library': { type: 'boolean' }
  } });
  const result = await checkAacReadability({
    build: values.build && path.resolve(values.build), strictLibrary: values['strict-library']
  });
  if (values.json) console.log(JSON.stringify(result));
  else console.log(report(result));
  process.exitCode = result.failures.length ? 1 : 0;
}

if (require.main === module) main().catch(error => { console.error(error.message); process.exitCode = 1; });
module.exports = { artifactIssues, evaluateInventory, checkAacReadability, report };
