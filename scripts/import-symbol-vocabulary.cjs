const fs = require('fs');
const path = require('path');
// Import only reusable semantic fields. A standalone web build uses the
// checked-in snapshot and never needs access to a sibling checkout.
const input = process.argv[2];
if (!input) throw new Error('Pass the path to mulberryPartSenseOverrides.json');
const { version, overrides } = JSON.parse(fs.readFileSync(input, 'utf8'));
const files = new Set(require('../src/api/mulberry-symbols.json').map(x => x.src.split('/').pop()));
const entries = {};
for (const [file, rule] of Object.entries(overrides)) {
  if (!files.has(file) || !rule.zh) throw new Error('Unknown or incomplete override: ' + file);
  const { zh, synonymsZh, excludeQueries, partRoleOverride } = rule;
  entries[file] = { zh, synonymsZh, excludeQueries, partRoleOverride };
}
fs.writeFileSync(path.join(__dirname, '../src/common/communicationSupport/mulberryVocabulary.json'),
  JSON.stringify({ version, entries }, null, 2) + '\n');
