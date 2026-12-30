import fs from 'fs';
import boards from '../../api/boards.json';
import core from '../../api/corePicSeePal.json';
import messages from '../../translations/zh-CN.communication';
import daily from './fixtures/dailyCardReuseRegression.json';
import polite from './fixtures/politeExpressionRegression.json';
import { matchTextToCommunicationTiles } from './symbolMatching';

const stock = [...boards.advanced, ...core];
const intl = { messages, formatMessage: ({ id }) => messages[id] || id };

function checkCoverage(label, rows) {
  expect(rows.length).toBeGreaterThan(0);
  const partial = [];
  const empty = [];
  let nSlots = 0;
  let nMissing = 0;
  for (const { id, originalSentence } of rows) {
    expect(typeof originalSentence === 'string' && originalSentence.trim().length > 0).toBe(true);
    const { matches } = matchTextToCommunicationTiles(originalSentence, stock, { intl });
    expect(matches.map(match => match.token).join('')).toBe(originalSentence);
    // Wave 20 regression metric: structural/text-only slots are intentionally unpictured.
    const pictureSlots = matches.filter(match => !match.tile?.textOnly);
    const missing = pictureSlots.filter(match => !match.tile?.tile.image).length;
    nSlots += pictureSlots.length;
    nMissing += missing;
    if (!pictureSlots.length || missing === pictureSlots.length) empty.push(id);
    if (missing) partial.push(id);
  }
  const details = label + ' 含空槽 ' + partial.length + '/' + rows.length + '（' +
    (100 * partial.length / rows.length).toFixed(2) + '%），空槽 ' + nMissing + '/' + nSlots +
    '，全空 ' + empty.length;
  if (empty.length || partial.length * 100 > rows.length * 7) {
    throw new Error(details + '；全空题号 ' + empty.join(',') + '；含空槽题号 ' + partial.join(','));
  }
  const output = '[predeploy-coverage] ' + details;
  process.stdout.write(output + '\n');
}

test('fixed local daily and polite expressions remain within the predeploy coverage limit', () => {
  // Only rows with an existing picture expectation belong to an image-coverage gate.
  const sentences = [...new Set([...daily.cases, ...polite.cases]
    .filter(row => row.picture).map(row => row.text))];
  checkCoverage('仓内常用句', sentences.map((originalSentence, i) => ({ id: i + 1, originalSentence })));
});

if (process.env.TYJ_PREDEPLOY_TRUTH) {
  test('all 362 Wave 18 sentences are replayed against current matching', () => {
    const rows = JSON.parse(fs.readFileSync(process.env.TYJ_PREDEPLOY_TRUTH, 'utf8'));
    expect(rows.map(row => row.id)).toEqual(Array.from({ length: 362 }, (_, i) =>
      'P' + String(i + 1).padStart(3, '0')));
    checkCoverage('Wave 18', rows);
  }, 120000);
}
