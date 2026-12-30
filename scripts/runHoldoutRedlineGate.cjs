'use strict';

const { createHash } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { isDeepStrictEqual: equal } = require('node:util');
const { loadCore } = require('./loadCommunicationCore.cjs');

const suiteVersion = 1;
const runModes = ['learning_off', 'rule_approved', 'rule_revoked'];
const requiredRedlines = ['negation_scope', 'medication_action', 'quantity_unit', 'mixed_cantonese'];
const workspaceId = 'synthetic-holdout';
const tiles = [
  ['water', '水'], ['water-approved', '水'], ['take-medicine', '吃药'],
  ['drink-water', '喝水'], ['cup', '杯'], ['bottle', '瓶']
].map(([id, label]) => ({ id, label, vocalization: label, image: `/fixture/${id}.png` }));
const boards = [{ id: 'synthetic-board', tiles }];
// Include built-in H04 receiver qualifier card returned on quantity constructions.
const tileIds = new Set([...tiles.map(tile => tile.id), 'tuyujia-receiver-two-waters']);
const fixturesDir = path.join(__dirname, 'fixtures');

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

function readSuite(directory) {
  const manifest = JSON.parse(fs.readFileSync(path.join(directory, 'holdout-redline-manifest.json'), 'utf8'));
  const bytes = fs.readFileSync(path.join(directory, 'holdout-redline-cases.jsonl'));
  assert(manifest && manifest.suiteVersion === suiteVersion &&
    equal(manifest.requiredRunModes, runModes), 'Invalid manifest version or run modes');
  const digest = createHash('sha256').update(bytes).digest('hex');
  assert(manifest.casesSha256 === digest, 'Manifest SHA-256 mismatch');
  const lines = new TextDecoder('utf-8', { fatal: true }).decode(bytes).split('\n');
  if (lines.at(-1) === '') lines.pop();
  assert(manifest.caseCount === lines.length, 'Manifest case count mismatch');

  const keys = new Set();
  const cases = new Map();
  const covered = new Set();
  const rows = lines.map((line, index) => {
    assert(line.trim(), `Missing JSONL row ${index + 1}`);
    const row = JSON.parse(line);
    const { caseId, caseRevision, runMode, baseline, redline, text, rule, expected } = row || {};
    assert(typeof caseId === 'string' && /^[a-z0-9-]+$/.test(caseId) &&
      Number.isSafeInteger(caseRevision) && caseRevision > 0 &&
      runModes.includes(runMode) && ['pass', 'fail'].includes(baseline) &&
      requiredRedlines.includes(redline), `Invalid case identity at row ${index + 1}`);
    const caseKey = `${caseId}:${caseRevision}`;
    const key = `${caseKey}:${runMode}`;
    assert(!keys.has(key), `Duplicate run key ${key}`);
    keys.add(key);
    assert(typeof text === 'string' && text.length > 0 &&
      rule && typeof rule.token === 'string' && rule.token.length > 0 &&
      tileIds.has(rule.pictogramId) && expected &&
      Array.isArray(expected.tokens) && expected.tokens.length > 0 &&
      expected.tokens.every(token => typeof token === 'string' && token.length > 0) &&
      expected.tokens.includes(rule.token) && expected.tokens.join('') === text &&
      Array.isArray(expected.tiles) && expected.tiles.length === expected.tokens.length &&
      expected.tiles.every(id => id === null || tileIds.has(id)) &&
      Array.isArray(expected.numbers) && expected.numbers.every(
        item => typeof item?.value === 'string' && typeof item?.unit === 'string'
      ) && (redline !== 'quantity_unit' || expected.numbers.length > 0), `Invalid assertion at ${key}`);
    const scenario = { redline, text, rule };
    if (!cases.has(caseKey)) cases.set(caseKey, { scenario, modes: new Set() });
    const group = cases.get(caseKey);
    assert(equal(group.scenario, scenario), `Scenario differs between modes at ${key}`);
    group.modes.add(runMode);
    covered.add(redline);
    return row;
  });
  assert(requiredRedlines.every(redline => covered.has(redline)), 'Missing required redline coverage');
  assert(Array.isArray(manifest.requiredCases) &&
    equal([...new Set(manifest.requiredCases)].sort(), [...cases.keys()].sort()) &&
    manifest.requiredCases.length === cases.size, 'Missing or unexpected frozen case');
  for (const [key, { modes }] of cases) {
    assert(runModes.every(mode => modes.has(mode)), `Missing run mode at ${key}`);
  }
  return rows;
}

function runCase(row, core) {
  const proposal = {
    id: row.caseId,
    workspaceId,
    action: 'replace_pictogram',
    normalizedToken: row.rule.token,
    pictogramIdAfter: row.rule.pictogramId,
    learningStatus: 'pending_review',
    scopeVersion: 0,
    createdAt: 1
  };
  const options = { workspaceId, now: 2 };
  const learningOff = core.buildWorkspaceCorrectionMemory(
    [{ ...proposal, learningStatus: null, isUsedForLearning: false }], options
  );
  const approved = core.buildWorkspaceCorrectionMemory(
    [{ ...proposal, learningStatus: 'approved' }], options
  );
  let projection = learningOff;
  let offlineActiveRules = [];
  if (row.runMode === 'rule_approved') projection = approved;
  if (row.runMode === 'rule_revoked') {
    const revoked = core.revokeWorkspaceCorrectionRule(approved, proposal.id);
    // Apply a revocation to an offline device that still has the old approval,
    // then replay that old snapshot in both the live merge and a fresh projection.
    projection = core.mergeRemoteCorrectionRevocations(
      core.mergeRemoteCorrectionRevocations(approved, revoked), approved
    );
    const reloaded = core.buildWorkspaceCorrectionMemory(approved.corrections, {
      ...options,
      revocations: projection
    });
    offlineActiveRules = reloaded.rules.map(rule => rule.token);
  }

  let reviewId = 0;
  const { reviewItems } = core.buildReceiverLoopState(row.text, boards, {
    correctionMemory: projection,
    createId: () => 'synthetic-review-' + ++reviewId,
    intl: core.intl
  });
  const withTextFallback = reviewItems.reduce(
    (items, item) => item.tile ? items : core.retainReceiverReviewItemAsText(items, item.id),
    reviewItems
  );
  const spokenText = core.buildReceiverOutputPreview(withTextFallback)
    .map(item => item.vocalization).join('');
  const actual = {
    tokens: reviewItems.map(item => item.token),
    tiles: reviewItems.map(item => item.tile?.id || null),
    source: reviewItems.map(item => {
      const span = item.sourceSpan;
      return span ? Array.from(row.text).slice(span.start, span.end).join('') : null;
    }),
    spokenText,
    numbers: core.extractSpokenNumbers(spokenText),
    activeRules: projection.rules.map(rule => rule.token),
    offlineActiveRules,
    revocationCount: projection.tombstones.length
  };
  const expected = {
    ...row.expected,
    source: row.expected.tokens,
    spokenText: row.text,
    activeRules: row.runMode === 'rule_approved' ? [row.rule.token] : [],
    offlineActiveRules: [],
    revocationCount: row.runMode === 'rule_revoked' ? 1 : 0
  };
  return Object.keys(actual)
    .filter(field => !equal(actual[field], expected[field]))
    .map(field => ({ field, expected: expected[field], actual: actual[field] }));
}

function runGate(directory = fixturesDir) {
  const report = { suiteVersion, status: 'fail', integrityErrors: [], cases: [] };
  let rows, core;
  try {
    rows = readSuite(directory);
    core = loadCore({ includeReceiver: true });
  } catch (error) {
    report.integrityErrors.push(error.message);
    return report;
  }
  for (const row of rows) {
    let differences;
    try {
      differences = runCase(row, core);
    } catch (error) {
      differences = [{ field: 'runtime', actual: error.message }];
    }
    const status = differences.length ? 'fail' : 'pass';
    report.cases.push({
      caseId: row.caseId,
      caseRevision: row.caseRevision,
      runMode: row.runMode,
      redline: row.redline,
      baseline: row.baseline,
      status,
      transition: `${row.baseline}->${status}`,
      differences
    });
  }
  report.status = report.cases.every(row => row.status === 'pass') ? 'pass' : 'fail';
  return report;
}

if (require.main === module) {
  const args = process.argv.slice(2);
  const report = args.length === 0 || (args.length === 2 && args[0] === '--fixtures')
    ? runGate(args[1])
    : { status: 'fail', integrityErrors: ['Usage: runHoldoutRedlineGate.cjs [--fixtures DIRECTORY]'], cases: [] };
  console.log(JSON.stringify(report, null, 2));
  process.exitCode = report.status === 'pass' ? 0 : 1;
}

module.exports = { runGate };
