'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const fixture = require('../src/common/communicationSupport/fixtures/ptdsValidationPairs.json');
const { evaluateReportPass } = require('./comparePtdsRegression.cjs');

test('comparePtdsRegression writes deterministic semantic output and fails if AAC-PTDS-02 final selections are swapped', () => {
  const dirA = fs.mkdtempSync(path.join(os.tmpdir(), 'ptds-cmp-a-'));
  const dirB = fs.mkdtempSync(path.join(os.tmpdir(), 'ptds-cmp-b-'));
  try {
    const script = path.join(__dirname, 'comparePtdsRegression.cjs');
    execFileSync(process.execPath, [script, '--out-dir', dirA], { stdio: 'pipe' });
    execFileSync(process.execPath, [script, '--out-dir', dirB], { stdio: 'pipe' });

    const reportA = JSON.parse(
      fs.readFileSync(path.join(dirA, 'ptds-baseline-vs-draft-report.json'), 'utf8')
    );
    const reportB = JSON.parse(
      fs.readFileSync(path.join(dirB, 'ptds-baseline-vs-draft-report.json'), 'utf8')
    );

    assert.equal(reportA.pass, true);
    assert.deepEqual(evaluateReportPass(reportA, fixture), {
      pass: true,
      probesPass: true,
      regression: false,
      ptds01Ok: true,
      ptds02Ok: true,
      ptds03Ok: true,
      ptds04Ok: true
    });

    // Deterministic IDs/values across independent runs when timestamp is normalized
    assert.deepEqual(
      { ...reportA, evaluatedAt: null },
      { ...reportB, evaluatedAt: null }
    );

    // W5 counterexample: swapping the two AAC-PTDS-02 finalPictogram values must FAIL the gate
    const swapped = JSON.parse(JSON.stringify(reportA));
    const draft02 = swapped.cases['AAC-PTDS-02'].draft;
    const orig0 = draft02[0].evaluation.finalPictogram;
    const orig1 = draft02[1].evaluation.finalPictogram;
    draft02[0].evaluation.finalPictogram = orig1;
    draft02[1].evaluation.finalPictogram = orig0;
    const swappedGate = evaluateReportPass(swapped, fixture);
    assert.equal(swappedGate.ptds02Ok, false);
    assert.equal(swappedGate.probesPass, false);
    assert.equal(swappedGate.pass, false);

    // W5 counterexample: cross-context leak on cold-water must FAIL even though it is index 1
    const leakedColdWater = JSON.parse(JSON.stringify(reportA));
    const coldWaterCase = leakedColdWater.cases['AAC-PTDS-01'].cases.find(
      c => c.id === 'cold-water'
    );
    coldWaterCase.draft.matches[3].tileId = 'custom-person-cold';
    const leakedGate = evaluateReportPass(leakedColdWater, fixture);
    assert.equal(leakedGate.ptds01Ok, false);
    assert.equal(leakedGate.pass, false);
  } finally {
    fs.rmSync(dirA, { recursive: true, force: true });
    fs.rmSync(dirB, { recursive: true, force: true });
  }
});
