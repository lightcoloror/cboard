const { spawnSync } = require('child_process');
const { createHash } = require('crypto');
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '../../..');
const gate = path.join(root, 'scripts/runHoldoutRedlineGate.cjs');
const casesName = 'holdout-redline-cases.jsonl';
const manifestName = 'holdout-redline-manifest.json';
const fixtures = path.join(root, 'scripts/fixtures');

function runGate(args = []) {
  const result = spawnSync(process.execPath, [gate, ...args], {
    encoding: 'utf8',
    timeout: 10000
  });
  if (result.error) throw result.error;
  return { code: result.status, report: JSON.parse(result.stdout) };
}

function withFixture(change, verify) {
  const directory = fs.mkdtempSync(path.join(fixtures, 'holdout-test-'));
  const manifest = JSON.parse(fs.readFileSync(path.join(fixtures, manifestName), 'utf8'));
  const rows = fs.readFileSync(path.join(fixtures, casesName), 'utf8')
    .trimEnd().split('\n').map(line => JSON.parse(line));
  try {
    change(rows, manifest);
    const data = rows.map(row => JSON.stringify(row)).join('\n') + '\n';
    manifest.caseCount = rows.length;
    if (manifest.casesSha256 !== 'tampered') {
      manifest.casesSha256 = createHash('sha256').update(data).digest('hex');
    }
    fs.writeFileSync(path.join(directory, casesName), data);
    fs.writeFileSync(path.join(directory, manifestName), JSON.stringify(manifest));
    verify(runGate(['--fixtures', directory]));
  } finally {
    for (const name of [casesName, manifestName]) {
      const file = path.join(directory, name);
      if (fs.existsSync(file)) fs.unlinkSync(file);
    }
    fs.rmdirSync(directory);
  }
}

test('the frozen suite passes in every required mode', () => {
  const { code, report } = runGate();
  expect(code).toBe(0);
  expect(report.cases).toHaveLength(15);
  expect(report.cases.every(row => row.transition === 'pass->pass')).toBe(true);
});

test('one redline regression fails the entire gate and reports its exact difference', () => {
  withFixture(rows => { rows[0].expected.tiles[1] = 'drink-water'; }, ({ code, report }) => {
    expect(code).toBe(1);
    expect(report.cases.filter(row => row.status === 'fail')).toEqual([
      expect.objectContaining({
        caseId: 'negation-intent',
        runMode: 'learning_off',
        transition: 'pass->fail',
        differences: [expect.objectContaining({ field: 'tiles' })]
      })
    ]);
  });
});

test('reports recovery and persistent failures independently', () => {
  withFixture(rows => {
    rows[0].baseline = 'fail';
    rows[1].baseline = 'fail';
    rows[1].expected.tiles[1] = 'take-medicine';
  }, ({ code, report }) => {
    expect(code).toBe(1);
    expect(report.cases.slice(0, 2).map(row => row.transition)).toEqual(['fail->pass', 'fail->fail']);
  });
});

test('a changed manifest digest blocks evaluation', () => {
  withFixture((rows, manifest) => { manifest.casesSha256 = 'tampered'; }, ({ code, report }) => {
    expect(code).toBe(1);
    expect(report.integrityErrors).toEqual(['Manifest SHA-256 mismatch']);
    expect(report.cases).toEqual([]);
  });
});

test.each([
  ['missing mode', rows => rows.shift(), /Missing run mode/],
  ['missing case', rows => rows.splice(0, 3), /Missing or unexpected frozen case/],
  ['duplicate mode', rows => rows.push(rows[0]), /Duplicate run key/]
])('%s fails even with the digest updated', (_label, mutate, message) => {
  withFixture(mutate, ({ code, report }) => {
    expect(code).toBe(1);
    expect(report.integrityErrors[0]).toMatch(message);
  });
});
