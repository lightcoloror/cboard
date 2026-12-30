import { reviewCue, transferTemplate, visualHint } from './pictureReviewPolicy';
import { getMissingTokenSuggestions, rejectSuggestion, reviewMissingTokenRecord,
  recordMissingTokenOccurrences, applyMissingTokenResolutions } from './missingTokens';
import { normalizeCommunicationMissingTokens } from './storage';

function candidate(index, visualReview) {
  return { id: 'runtime_' + index, label: '水杯', visualReview,
    image: 'https://api.example.test/pictograms/arasaac/' + index + '/image',
    source: { provider: 'arasaac', originalId: String(index), name: 'ARASAAC',
      license: 'CC BY-NC-SA 4.0', sourceUrl: 'https://arasaac.org/pictograms/' + index } };
}

test('prioritizes legible candidates without adopting and remembers only explicit rejection', () => {
  const choices = [candidate(1, 'ambiguous'), candidate(2, 'clear'), candidate(3, 'uncertain')];
  const record = { id: 'missing', normalizedToken: '水杯', status: 'suggested',
    libraryChecked: true, suggestedPictograms: choices };
  const items = [{ token: '水杯', tile: null }];
  expect(applyMissingTokenResolutions(items, [record], [])[0].tile).toBeNull();
  const [first] = getMissingTokenSuggestions(record);
  expect(first.id).toBe('runtime_2');
  const updated = reviewMissingTokenRecord([record], record.id, rejectSuggestion(record, first));
  const [restored] = normalizeCommunicationMissingTokens(JSON.parse(JSON.stringify(updated)));
  expect(restored.libraryChecked).toBe(true);
  expect(restored.rejectedPictureIds).toEqual([first.id]);
  const [next] = recordMissingTokenOccurrences([restored], ['水杯']);
  expect(getMissingTokenSuggestions({ ...next, suggestedPictograms: choices }).map(p => p.id))
    .toEqual(['runtime_1', 'runtime_3']);
  expect(getMissingTokenSuggestions(record)).toHaveLength(3);
});

test('last rejection goes back to a gap and cannot silently resolve', () => {
  const picture = candidate(5, 'clear');
  const record = { id: 'id', normalizedToken: '水杯', status: 'suggested', suggestedPictograms: [picture] };
  const [updated] = reviewMissingTokenRecord([record], 'id', rejectSuggestion(record, picture));
  expect(updated.status).toEqual('new');
  expect(updated.resolvedPictogram).toBeNull();
  expect(getMissingTokenSuggestions(updated)).toHaveLength(0);
});

test('direction, negation and symptoms have distinct review cues', () => {
  expect(transferTemplate('给我水')).toBeNull();
  expect(transferTemplate('你给我水').outgoing).toBe(false);
  expect(transferTemplate('我给你水').outgoing).toBe(true);
  expect(transferTemplate('不要给我水')).toBeNull();
  expect(transferTemplate('不要你给我水')).toMatchObject({ negative: true, outgoing: false });
  expect(transferTemplate('请把水递给我。')).toBeNull();
  expect(transferTemplate('请你把水递给我。').outgoing).toBe(false);
  expect(transferTemplate('给我水吗？')).toBeNull();
  expect(transferTemplate('他给我水')).toBeNull();
  expect(reviewCue('不要喝水')).toContain('否定');
  expect(reviewCue('不舒服')).toContain('感受');
  expect(reviewCue('给我水')).toContain('方向');
  expect(visualHint('unchecked')).toContain('未经');
});
