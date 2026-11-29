import { hasCommunicationClockCue } from './segmentation';
import {
  buildPictogramSemantics,
  getPictogramConcept
} from './pictogramSemantics';

const degreeCue = /(?:安静|轻声|大声|小声|快|慢|轻|重|冷|热|高|低|远|近|清楚|舒服|亮|暗|紧|松)$/u;
const amountCue = /(?:加|放|倒|拿|喝|吃|取|再来|再要|给我)$/u;
const senseLabels = {
  degree: /^(?:稍微|略微|稍许程度|slightly|somewhat|a little more|a little less)$/iu,
  amount: /^(?:少许|少量|少量的|一点点|a small amount|a little bit)$/iu,
  clock: /^(?:[零〇一二两三四五六七八九十\d]+点(?:整|钟|半)?|\d{1,2}:\d{2}|(?:[\w-]+|\d{1,2})\s+o['’]clock)$/iu
};

function expectedSense(prefix, previousTile) {
  const text = String(prefix || '').trim();
  const key = previousTile?.labelKey || previousTile?.keyPath || '';
  const kind =
    previousTile?.communicationCategory ||
    previousTile?.communication?.category;
  // An adjective/descriptor immediately before the modifier is stronger
  // evidence than a time cue earlier in the sentence.
  if (degreeCue.test(text)) return 'degree';
  if (hasCommunicationClockCue(text)) return 'clock';
  if (
    /^symbol\.(?:peopleDescriptive|descriptive)/.test(key) ||
    kind === 'description'
  )
    return 'degree';
  if (amountCue.test(text)) return 'amount';
  return null;
}

export function isPictogramAllowedInContext(
  token,
  candidate,
  { prefix, previousTile, sourceText, label } = {}
) {
  const labels = [
    label,
    candidate?.label,
    ...(candidate?.pictogramSemantics?.sourceLabels ||
      candidate?.semantics?.sourceLabels ||
      [])
  ]
    .filter(value => typeof value === 'string')
    .map(value => value.trim());
  const concept = getPictogramConcept(token);
  if (
    concept &&
    ['aac:help', 'aac:financial-assistance'].includes(concept.id) &&
    buildPictogramSemantics({ token, sourceLabels: labels }).relation ===
      'conflict'
  )
    return false;
  if (!/^(?:一点|一点点|有点)$/.test(token)) return true;
  const expected = new Set();
  if (prefix !== undefined) {
    expected.add(expectedSense(prefix, previousTile));
  } else if (sourceText) {
    for (
      let index = sourceText.indexOf(token);
      index >= 0;
      index = sourceText.indexOf(token, index + token.length)
    )
      expected.add(expectedSense(sourceText.slice(0, index)));
  }
  expected.delete(null);
  if (!expected.size) return true;
  const actual = Object.keys(senseLabels).filter(sense =>
    labels.some(value => senseLabels[sense].test(value))
  );
  return expected.size === 1 && actual.length === 1 && expected.has(actual[0]);
}
