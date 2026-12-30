import { buildRuntimeCommunicationCatalogItem, normalizeRuntimePictogram } from './runtimePictogram';
import { createPictogramLibraryDTO, pictogramLibraryDTOToBoards } from './pictogramLibrary';
import { createSemanticRecord } from './semanticRecord';
import evidence from './reviewedCardEvidence.json';

const source = { provider: 'arasaac', originalId: '123', name: 'ARASAAC',
  license: 'CC BY-NC-SA', sourceUrl: 'https://arasaac.org/pictograms/123' };
const item = { id: 'test', image: 'test.png', source, labels: { zh: ['水', '饮用水'], en: ['water'] } };
const library = tile => createPictogramLibraryDTO([{ id: 'root', name: '测试', columns: 1, tiles: [tile] }]);

test('keeps both languages through search normalization, board export and reimport', () => {
  const normalized = normalizeRuntimePictogram(item);
  const card = buildRuntimeCommunicationCatalogItem(normalized).tile;
  const dto = library(card);
  const again = pictogramLibraryDTOToBoards(dto)[0].tiles[0];
  for (const data of [normalized, card, dto.boardItems[0], again]) {
    expect(data.semanticRecord.labels).toEqual({ zh: '水', en: 'water' });
    expect(data.semanticRecord.synonyms.zh).toEqual(['饮用水']);
  }
});
test('missing translations and unverified pictures stay marked', () => {
  const record = createSemanticRecord({ zh: '图' });
  expect(record.review.missing).toEqual(expect.arrayContaining(['en', 'visualDescription', 'source']));
  expect(record.review.blindTest).toBeNull();
  const normalized = normalizeRuntimePictogram(item);
  const other = normalizeRuntimePictogram({ ...normalized, source: { ...source, originalId: '456' } });
  expect(other.semanticRecord.labels.en).toBe('');
});
test('stock evidence does not replace the personal utterance', () => {
  const dto = library({ id: 'box', image: '/symbols/tuyujia/open-box.png', label: '我的盒子' });
  expect(dto.boardItems[0].semanticRecord.labels.en).toBe('open the box');
  const sourceCard = evidence['/symbols/tuyujia/open-box.png'];
  expect(sourceCard.sourceBlindTest.valid).toBe(18);
  expect(sourceCard.sourceBlindTest.imageSha256).not.toBe(sourceCard.sha256);
  expect(dto.boardItems[0].semanticRecord.review.blindTest).toBeNull();
  expect(dto.boardItems[0].vocalization).toBe('我的盒子');
});
