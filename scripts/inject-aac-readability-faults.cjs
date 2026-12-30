'use strict';

// Exercise the real exit code and the specific reason in an isolated copy.
// No source, approved image or live ledger is ever edited in place.
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const project = path.resolve(__dirname, '..');
const parent = fs.realpathSync(os.tmpdir());
const dir = fs.mkdtempSync(path.join(parent, 'aac-injection-'));
const sample = 'src/components/Board/BoardTour/illustrations/want.svg';
const custom = 'public/symbols/tuyujia/w27-unregistered.svg';
const highRisk = 'public/symbols/tuyujia/call-doctor.svg';
const ledgerFile = 'scripts/aac-symbol-ledger.json';
const svg = content => '<svg xmlns="http://www.w3.org/2000/svg" width="60" height="60">' + content + '</svg>';
const control = '<circle cx="30" cy="30" r="19" fill="#233751"/>';
const env = { ...process.env, NODE_PATH: path.join(project, 'node_modules') };

function execute(reason) {
  const result = spawnSync(process.execPath, ['scripts/check-aac-readability.cjs'], {
    cwd: dir, env, encoding: 'utf8', windowsHide: true, timeout: 180000
  });
  if (result.error) throw result.error;
  const diagnostic = (result.stderr + result.stdout).trim();
  const line = reason ? diagnostic.split(/\r?\n/).find(s => s === reason || s.startsWith(reason + ' ')) : diagnostic;
  assert.equal(result.status, reason ? 1 : 0, diagnostic.slice(0, 1200));
  assert.ok(line, 'Missing expected failure ' + reason + ': ' + diagnostic.slice(0, 1200));
  console.log(JSON.stringify({ expected: reason || 'restored', exit: result.status, observed: line }));
}

function inject(file, replacement, reason) {
  const target = path.join(dir, file);
  const original = fs.existsSync(target) ? fs.readFileSync(target) : null;
  try {
    fs.writeFileSync(target, replacement);
    execute(reason);
  } finally {
    if (original) fs.writeFileSync(target, original);
    else fs.unlinkSync(target);
  }
}

try {
  for (const sub of ['public', 'scripts', 'src', 'package.json']) {
    fs.cpSync(path.join(project, sub), path.join(dir, sub), { recursive: true, errorOnExist: true, force: false });
  }
  const faults = [
    ['thin_lines', '<path d="M6 15.5h48M6 30.5h48M6 45.5h48" stroke="black" fill="none"/>'],
    ['blank', '<rect width="60" height="60" fill="white"/>'],
    ['low_contrast', '<circle cx="30" cy="30" r="23" fill="#ccc"/>'],
    ['svg_text', control + '<g><text x="4" y="30">A</text></g>'],
    ['red_cross', '<g fill="#d71920"><path d="M23 8h14v44H23zM8 23h44v14H8z"/></g>']
  ];
  for (const [reason, shape] of faults) inject(sample, svg(shape), reason);
  inject(custom, svg(control), 'unregistered_custom');
  const mutations = [
    ['unregistered_high_risk', records => { delete records[highRisk]; }],
    ['missing_risk_controls', records => { records[highRisk].requiresBlindAB = false; }],
    ['unverified_origin', records => {
      Object.assign(records[sample], { status: 'approved', source: 'original',
        humanReviewed: true, reviewRef: 'synthetic', originalPath: sample });
    }],
    ['unregistered_inventory_change', records => {
      records['public/symbols/arasaac/picinterpreter-care/32085.png'].blockReuse.push('blank');
    }]
  ];
  for (const [reason, mutate] of mutations) {
    const ledger = JSON.parse(fs.readFileSync(path.join(dir, ledgerFile), 'utf8'));
    mutate(ledger.records);
    inject(ledgerFile, JSON.stringify(ledger), reason);
  }
  execute(null);
  console.log('Rejected ' + (faults.length + mutations.length + 1) + ' faults. Restored check passed.');
} finally {
  const resolved = fs.realpathSync(dir);
  assert.equal(path.dirname(resolved), parent);
  assert.match(path.basename(resolved), /^aac-injection-[a-zA-Z0-9]+$/);
  fs.rmSync(resolved, { recursive: true, force: true, maxRetries: 3 });
}
