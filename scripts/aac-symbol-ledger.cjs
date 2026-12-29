'use strict';

const { createHash } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { analyzeLabel } = require('../src/common/communicationSupport/aacPictogramPolicy');

const guide = 'src/components/Board/BoardTour/illustrations/';
const extraUses = new Map([
  ['want.svg', ['要', '我要喝水']], ['decline.svg', ['不要']], ['rest-in-bed.svg', ['卧床休息']],
  ['say-again.svg', ['再说一次']], ['stop-palm.svg', ['停止']], ['turn-in-bed.svg', ['翻身']],
  ['express.svg', ['表达']], ['generate.svg', ['生成']], ['keyboard.svg', ['键盘']],
  ['receive.svg', ['接收']], ['voice.svg', ['语音']]
]);
const digest = data => createHash('sha256').update(data).digest('hex');
const isProjectAsset = name => name.startsWith('public/symbols/tuyujia/') ||
  name.startsWith(guide) || name.startsWith('public/action-motion/');
const isDetachedTrial = name => name.startsWith('public/symbols/mulberry/tuyujia-b1-');

// Discover physical files independently. A missing catalog row must not exclude
// a file from raster checks, and extra SVGs cannot hide outside the symbol tree.
function collectImages(root) {
  const result = new Map();
  for (const dir of ['public', 'src']) {
    for (const entry of fs.readdirSync(path.join(root, dir), { recursive: true, withFileTypes: true })) {
      const file = path.join(entry.parentPath, entry.name);
      const name = path.relative(root, file).split(path.sep).join('/');
      if (entry.isSymbolicLink()) throw new Error('symlink_not_allowed ' + name);
      if (!entry.isFile() || /^public\/images\/logo-(?:violet|white)\.svg$/.test(name)) continue;
      if (/\.svg$/i.test(name) || ((isProjectAsset(name) || name.startsWith('public/symbols/')) &&
          /\.(?:png|webp|gif|avif|jpe?g|bmp|ico|svgz)$/i.test(name))) result.set(name, file);
    }
  }
  return result;
}

function describeImage(name, file, asset) {
  const bytes = fs.readFileSync(file);
  const sha256 = digest(/\.svg$/i.test(name) ? bytes.toString('utf8').replace(/\r\n/g, '\n') : bytes);
  const senses = asset?.senses || [];
  const bindings = senses.map(s => [s.usage, s.boardId, s.tileId, s.labels.zh, s.vocalization || '',
    s.category, s.source.provider, s.source.originalId, s.source.license]);
  const labels = [...new Set(senses.flatMap(s => [s.labels.zh, s.vocalization].filter(Boolean)))];
  if (!senses.length && isProjectAsset(name) && !name.startsWith('public/symbols/')) {
    labels.push(...(extraUses.get(path.basename(name)) || []));
  }
  const meanings = senses.length ? senses.flatMap(s => [s.labels.zh, s.vocalization]
    .filter(Boolean).map(label => analyzeLabel(label, s.category))) : labels.map(label => analyzeLabel(label));
  const risks = [...new Set(meanings.flatMap(s => s.risks))].sort();
  if (name.startsWith('public/symbols/tuyujia/clinic/') && !risks.includes('medical')) {
    risks.push('medical');
    risks.sort();
  }
  const needsScene = meanings.some(s => s.needsScene);
  const usageSha256 = digest(JSON.stringify(bindings.length ? bindings : labels));
  const project = isProjectAsset(name);
  const detached = isDetachedTrial(name) && senses.length > 0 && senses.every(s => s.usage === 'retained');
  return { name, sha256, usageSha256, labels, risks, project, detached, asset, needsScene };
}

function inventory(files, profiles) {
  const catalog = new Map(profiles.assets.map(a => ['public' + a.image, a]));
  return new Map([...files].map(([name, file]) => [name, describeImage(name, file, catalog.get(name))]));
}

function historicalStamp(info, record) {
  // The list of historical findings is also immutable. Appending an exception
  // to an unchanged image must never make a newly detected problem disappear.
  return digest(JSON.stringify([info.name, info.sha256, info.usageSha256, record?.blockReuse || []]));
}

// This is an inventory commitment, not a blanket exemption for a directory.
// An approved replacement may retain its previous stamp, never its old score.
function baselineDigest(items, records) {
  const stamps = [];
  for (const [name, item] of items) {
    const record = records[name];
    if (record?.status === 'approved') {
      if (record.previousStamp) stamps.push([name, record.previousStamp]);
    } else stamps.push([name, historicalStamp(item, record)]);
  }
  return digest(JSON.stringify(stamps.sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)));
}

const nonEmpty = text => typeof text === 'string' && Boolean(text.trim());
const isDigest = text => typeof text === 'string' && /^[a-f0-9]{64}$/.test(text);
function validScore(score) {
  return score && ['model', 'human'].includes(score.kind) &&
    Number.isSafeInteger(score.trials) && score.trials > 0 &&
    Number.isSafeInteger(score.firstHits) && score.firstHits >= 0 && score.firstHits <= score.trials &&
    Number.isSafeInteger(score.size) && score.size > 0 && nonEmpty(score.evidence);
}

function validateRecord(info, record, items, records) {
  const issues = [];
  const { name, sha256, usageSha256, labels, risks, project, detached, needsScene } = info;
  if (!record) {
    if (project || detached || !info.asset) issues.push('unregistered_custom');
    if (risks.length) issues.push('unregistered_high_risk');
    return issues;
  }
  if (!['original', 'generation_pipeline', 'pending_remake'].includes(record.source) ||
      !['original', 'generate', 'scene', 'blind_ab'].includes(record.bucket) ||
      !['retained', 'approved'].includes(record.status) ||
      typeof record.humanReviewed !== 'boolean' || (record.blindScore !== null && !validScore(record.blindScore))) {
    issues.push('invalid_metadata');
  }
  if (record.sha256 !== sha256) issues.push('changed_image');
  if (!labels.length || record.usageSha256 !== usageSha256 || JSON.stringify(labels) !== JSON.stringify(record.labels)) {
    issues.push('changed_usage');
  }
  if (!Array.isArray(record.risks) || risks.some(tag => !record.risks.includes(tag)) ||
      typeof record.requiresBlindAB !== 'boolean' || typeof record.requiresHumanReview !== 'boolean' ||
      ((risks.length || record.risks?.length || record.bucket === 'blind_ab') &&
        !(record.bucket === 'blind_ab' && record.requiresBlindAB && record.requiresHumanReview))) {
    issues.push('missing_risk_controls');
  }
  if (record.status !== 'approved') {
    // No historic human A/B outcomes accompanied this catalog. Never turn a
    // model vote, file attribution or retention decision into a human review.
    if (record.humanReviewed !== false || record.blindScore?.kind === 'human' ||
        record.source === 'generation_pipeline') issues.push('unverified_legacy_claim');
    if (project && info.asset?.senses?.[0]?.source?.provider !== 'wikimedia-commons' &&
        record.source !== 'pending_remake') issues.push('unverified_origin');
    return issues;
  }
  if (record.source === 'pending_remake') issues.push('remake_not_admissible');
  if (record.blockReuse) issues.push('historical_exception_on_approval');
  if (record.source === 'original' && record.bucket === 'generate' ||
      record.source === 'generation_pipeline' && !['generate', 'blind_ab'].includes(record.bucket)) {
    issues.push('inconsistent_source_bucket');
  }
  // The ledger may add evidence, never supersede the actual card's license or
  // identity. Check every use, including those following the first binding.
  const sources = info.asset?.senses?.map(s => s.source) || [];
  if (info.asset && (!sources.length || sources.some(s => !nonEmpty(s?.provider) ||
      !nonEmpty(s.originalId) || !nonEmpty(s.license) || s.provider === 'device-private'))) {
    issues.push('source_conflict');
  }
  if (record.source === 'original') {
    const origin = items.get(record.originalPath);
    const reference = origin?.asset?.senses?.[0]?.source;
    if (!origin || origin.project || origin.detached || !reference ||
        reference.provider !== origin.name.split('/')[2] || !nonEmpty(reference.originalId) ||
        !nonEmpty(reference.license) ||
        records[origin.name]?.status === 'approved' || records[origin.name]?.blockReuse || origin.sha256 !== sha256 ||
        !/^public\/symbols\/(?:arasaac|mulberry)\//.test(origin.name)) {
      issues.push('unverified_origin');
    } else if (sources.some(s => s?.provider !== reference.provider ||
        s.originalId !== reference.originalId || s.license !== reference.license)) {
      issues.push('source_conflict');
    }
  }
  if (record.source === 'generation_pipeline') {
    if (sources.some(s => !['tuyujia', 'tuyujia-curated'].includes(s?.provider)) &&
        !issues.includes('source_conflict')) issues.push('source_conflict');
    const proof = record.pipeline;
    if (!/\.png$/i.test(name) || proof?.producer !== 'pictogramRegenPipeline' ||
        proof.finalSha256 !== sha256 || !isDigest(proof.rawSha256) ||
        !nonEmpty(proof.generationId) || proof.scope !== 'licensed_for_bundle' || !nonEmpty(proof.licenseRef)) {
      issues.push('invalid_pipeline_provenance');
    }
    if (needsScene || risks.includes('opposite_action')) issues.push('requires_scene_or_dual_state');
  }
  if (record.humanReviewed !== true || !nonEmpty(record.reviewRef)) issues.push('human_review_required');
  if (record.requiresBlindAB && (!validScore(record.blindScore) || record.blindScore.kind !== 'human' ||
      !record.blindScore.firstHits || record.blindScore.size !== 60 || record.blindScore.dangerousReversals !== 0 ||
      !isDigest(record.blindScore.comparatorSha256) ||
      record.blindScore.comparatorSha256 === sha256)) issues.push('blind_ab_required');
  return issues;
}

// Read-only aid. It reports what the files actually contain, never invents
// provenance, a previous stamp for a new file, a trial or a human decision.
function describeRegistration(info, record) {
  if (!info) throw new Error('Expected an existing catalog path relative to the repository');
  const { name, sha256, usageSha256, labels, risks, needsScene } = info;
  return {
    name, sha256, usageSha256, labels, risks, needsScene,
    requiresBlindAB: risks.length > 0, requiresHumanReview: true,
    observedStamp: historicalStamp(info, record),
    registered: record || null
  };
}

if (require.main === module) {
  const root = path.resolve(__dirname, '..');
  const [flag, name] = process.argv.slice(2);
  if (flag !== '--describe' || !name) throw new Error('Usage: node scripts/aac-symbol-ledger.cjs --describe <path>');
  const items = inventory(collectImages(root), require('./symbol-profiles.cjs').buildProfiles());
  const ledger = require('./aac-symbol-ledger.json');
  console.log(JSON.stringify(describeRegistration(items.get(name), ledger.records[name]), null, 2));
}

module.exports = { collectImages, describeImage, inventory, historicalStamp, baselineDigest,
  validateRecord, describeRegistration };
