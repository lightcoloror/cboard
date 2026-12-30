const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { spawnSync } = require('node:child_process');
const { parseArgs } = require('node:util');
const rows = require('./fixtures/communication-regression.cjs');

const root = path.resolve(__dirname, '..');
const read = file => JSON.parse(fs.readFileSync(file, 'utf8'));
const ids = Array.from({ length: 26 }, (_, index) => 'H' + String(index + 1).padStart(2, '0'));
const evidenceKey = ({ layer, file, name }) => [layer, file, name].join('|');
const allChecks = registry => registry.flatMap(row => [
  ...row.scenarios.flatMap(scenario => scenario.tests),
  ...(row.knownFailures || [])
]);
const crossModule = [
  { file: 'privatePersonAi', name: 'wire contains ordered anonymous references, not photos, names or stable private IDs' },
  { file: 'communicationAi', name: 'builds a bounded current-request payload without previous conversations or feedback' },
  { file: 'publicBoardPublication', name: 'builds private placeholders before any board becomes public' },
  { file: 'historyManagement', name: 'exports a strict anonymized Open Board Logging archive for research' },
  { file: 'browserCommunicationShare.lifecycle', name: 'P03 long image defaults to hiding synthetic private pictures' },
  { file: 'repository.personalImagePreferences', name: 'keeps different patient preferences isolated in the same store' }
].map(item => ({
  layer: 'jest', file: 'src/common/communicationSupport/' + item.file + '.test.js', name: item.name
})).concat([
  { layer: 'jest', file: 'src/api/communicationApi.test.js',
    name: 'sends current expression without stored history at the API boundary' },
  { layer: 'full', file: 'e2e/specs/04-resilience-and-ux.spec.cjs', name: 'emergency-modal' },
  { layer: 'b1', file: 'e2e/run-receiver-b1.cjs', name: 'S02-offline' },
  { layer: 'jest', file: 'src/components/Board/CommunicationSupport/EmergencyCommunicationDialog.component.test.js',
    name: 'renders the fixed pictogram for every card without a board or punctuation fallback' }
]);

function validateRegistry(registry) {
  assert.deepEqual(registry.map(row => row.id), ids, 'Missing, duplicate or unordered requirement ID');
  for (const row of registry) {
    assert.deepEqual(row.scenarios.map(scenario => scenario.key), row.id === 'H24' ? ['a', 'b'] : ['main']);
    for (const scenario of row.scenarios) {
      assert.equal(Boolean(scenario.deferred), ['H21', 'H23', 'H25'].includes(row.id));
      assert(scenario.expected && scenario.tests.length, row.id + ' has no primary behavior check');
      assert.equal(new Set(scenario.tests.map(evidenceKey)).size, scenario.tests.length, row.id + ' has duplicate checks');
    }
  }
  for (const ref of [...allChecks(registry), ...crossModule]) {
    assert(['jest', 'full', 'b1'].includes(ref.layer) && ref.name &&
      fs.statSync(path.join(root, ref.file)).isFile(), 'Invalid reference: ' + evidenceKey(ref));
  }
}

function evaluate(registry, getEvidence) {
  validateRegistry(registry);
  const accepted = ({ status }) => status === 'passed';
  const verified = ref => {
    const actual = getEvidence(ref);
    return { ...ref, ...actual, status: actual.status || 'uncollected' };
  };
  const checks = registry.flatMap(row => row.scenarios.map(scenario => {
    const tests = scenario.tests.map(verified);
    return {
      id: row.id, subgroup: scenario.key, expected: scenario.expected, gap: scenario.gap, tests,
      status: scenario.deferred ? 'deferred' : tests.every(accepted) ? 'passed' : 'blocked',
      adjacentPassed: scenario.deferred ? tests.every(accepted) : undefined
    };
  }));
  const safety = crossModule.map(verified);
  const known = registry.flatMap(row => (row.knownFailures || []).map(ref => {
    const actual = verified(ref);
    const stillKnown = actual.status === 'failed' && actual.detail?.includes(ref.expectedFailure);
    return { id: row.id, ...actual, status: stillKnown ? 'known-failure' : 'requires-review' };
  }));
  const result = {
    registered: registry.length, recordedScenarios: checks.length,
    passed: checks.filter(row => row.status === 'passed').length,
    blocked: checks.filter(row => row.status === 'blocked').length,
    deferred: checks.filter(row => row.status === 'deferred').length,
    knownFailures: known.filter(item => item.status === 'known-failure').length,
    checks, safety, known
  };
  const required = [...new Map(checks.filter(row => row.status !== 'deferred')
    .flatMap(row => row.tests).map(ref => [evidenceKey(ref), ref])).values()];
  result.behaviorTests = {
    passed: required.filter(accepted).length,
    failed: required.filter(test => test.status === 'failed').length,
    uncollected: required.filter(test => !['passed', 'failed'].includes(test.status)).length
  };
  result.verdict = result.blocked || checks.some(row => row.adjacentPassed === false) ||
    safety.some(item => !accepted(item)) || known.some(item => item.status === 'requires-review') ? 'FAIL' : 'PASS';
  return result;
}

function selfTest() {
  const baseline = structuredClone(rows);
  baseline.forEach(row => { delete row.knownFailures; });
  const passed = () => ({ status: 'passed' });
  assert.equal(evaluate(baseline, passed).deferred, 3);
  assert.equal(evaluate(baseline, passed).passed, 24);
  assert.equal(evaluate(baseline, passed).verdict, 'PASS');
  assert.throws(() => evaluate(baseline.filter(row => row.id !== 'H08'), passed), /Missing/);
  const failed = evaluate(baseline, ref => ref.layer === 'b1' && ref.name === 'H04'
    ? { status: 'failed' } : passed());
  assert.equal(failed.verdict, 'FAIL');
  assert.equal(failed.blocked, 1);
  const skipped = evaluate(baseline, ref => ref.layer === 'b1' && ref.name === 'H04'
    ? { status: 'pending' } : passed());
  assert.equal(skipped.verdict, 'FAIL');
  console.log('Registry self-test: missing ID and failed or uncollected check blocked, three deferred items counted separately.');
}

function main() {
  const { values } = parseArgs({ options: {
    'build-dir': { type: 'string' }, 'output-dir': { type: 'string' },
    'full-report': { type: 'string' }, 'receiver-report': { type: 'string' },
    'self-test': { type: 'boolean' }
  } });
  selfTest();
  if (values['self-test']) return;
  const build = path.resolve(values['build-dir']);
  const out = path.resolve(values['output-dir']);
  fs.mkdirSync(out, { recursive: true });
  validateRegistry(rows);
  const checks = [...allChecks(rows), ...crossModule];
  const env = { ...process.env };
  delete env.CI;
  delete env.E2E_JUDGE_URL;
  delete env.E2E_JUDGE_TOKEN;
  const run = (name, args) => {
    const log = fs.openSync(path.join(out, name + '.log'), 'w');
    try {
      const child = spawnSync(process.execPath, args, { cwd: root, env, stdio: ['ignore', log, log] });
      if (child.error) throw child.error;
      console.log(name + ' exit ' + child.status);
      return child.status;
    } finally {
      fs.closeSync(log);
    }
  };
  const jestPath = path.join(out, 'jest.json');
  const files = [...new Set(checks.filter(ref => ref.layer === 'jest').map(ref => ref.file))];
  const craco = require.resolve('@craco/craco/dist/bin/craco.js');
  const jestExit = run('jest', [craco, 'test', '--watchAll=false', '--watch=false', '--runInBand', '--silent',
    '--json', '--outputFile=' + jestPath, '--runTestsByPath', ...files]);
  const browserExit = values['receiver-report'] ? null : run('receiver-b1', [
    path.join(__dirname, 'run-receiver-b1.cjs'), build, path.join(out, 'browser'), '--verify'
  ]);
  const fullExit = values['full-report'] ? null : run('full', [
    path.join(__dirname, 'run-e2e.cjs'), '--mode', 'full', '--build-dir', build, '--output-dir', path.join(out, 'full')
  ]);
  const fullPath = path.resolve(values['full-report'] || path.join(out, 'full/e2e-report.json'));
  const b1Path = path.resolve(values['receiver-report'] || path.join(out, 'browser/receiver-b1.json'));
  const jest = read(jestPath);
  const full = read(fullPath);
  const b1 = read(b1Path);
  const mainJs = read(path.join(build, 'asset-manifest.json')).files['main.js'];
  const hash = createHash('sha256').update(fs.readFileSync(path.join(build, mainJs))).digest('hex');

  const result = evaluate(rows, ref => {
    if (ref.layer === 'jest') {
      const matches = (jest.testResults.find(suite => path.relative(root, suite.name).split(path.sep).join('/') === ref.file)
        ?.assertionResults || []).filter(test => test.title === ref.name);
      if (matches.length !== 1) return { status: 'uncollected', evidence: jestPath };
      const [test] = matches;
      return { status: test.status, detail: test.failureMessages.join('\n'), evidence: jestPath, test: test.fullName };
    }
    const report = ref.layer === 'full' ? full : b1;
    const matches = report.rows.filter(row => row.id === ref.name && (ref.layer !== 'full' || row.spec === '04'));
    if (matches.length !== 1) return { status: 'uncollected', evidence: ref.layer === 'full' ? fullPath : b1Path };
    const [item] = matches;
    return {
      status: item.status === 'pass' && !item.pageErrors?.length &&
        !item.observations?.some(observation => observation.error) ? 'passed' : 'failed',
      detail: item.error, evidence: ref.layer === 'full' ? fullPath : b1Path
    };
  });
  const expectedFailures = result.known.filter(ref => ref.status === 'known-failure');
  const unexpected = jest.testResults.flatMap(suite => suite.assertionResults
    .filter(test => test.status === 'failed' && !expectedFailures.some(ref =>
      path.resolve(root, ref.file) === path.resolve(suite.name) && test.title === ref.name))
    .map(test => test.fullName));
  const artifactsMatch = full.artifact?.entrySha256 === hash && b1.sha256 === hash;
  if (unexpected.length || !artifactsMatch || !b1.portReleased || !full.portReleased ||
      full.verdict !== 'PASS' || (browserExit !== null && browserExit !== 0) || jest.numRuntimeErrorTestSuites ||
      (jestExit && !expectedFailures.length)) result.verdict = 'FAIL';
  Object.assign(result, { hash, artifactsMatch, jestExit, browserExit, fullExit, unexpected,
    evidence: { jestPath, fullPath, b1Path } });
  fs.writeFileSync(path.join(out, 'communication-regression.json'), JSON.stringify(result, null, 2) + '\n');
  console.log(result.verdict + ' · ' + result.passed + ' passed, ' + result.blocked + ' blocked, ' + result.deferred + ' deferred.');
  process.exitCode = result.verdict === 'PASS' ? 0 : 1;
}

main();
