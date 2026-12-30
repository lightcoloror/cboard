import fs from 'fs';
import path from 'path';
import boardsFixture from '../../api/boards.json';

const ROOT = path.resolve(__dirname, '../../..');
const TRADEMARK_RE = /wong[\s_-]*baker|faces\s*®|\bwbfs\b/i;
const EVEN_SCORE_RE = /\b(?:0\s*[/\-~]\s*2\s*[/\-~]\s*4|2\s*分|4\s*分|6\s*分|8\s*分|10\s*分)\b/;

describe('U3-T01 Pain scale trademark & clinical naming compliance gate', () => {
  const filesToScan = [
    'src/api/boards.json',
    'src/translations/zh-CN.json',
    'src/translations/zh-CN.aac-review.json',
    'src/common/communicationSupport/defaultGalleryMigration.js',
    'src/common/communicationSupport/predictionSlots.js',
    'src/common/communicationSupport/pastelColorGate.js',
    'src/common/communicationSupport/pictureDestination.js',
    'public/symbols/tuyujia/pain-scale-1-none.svg',
    'public/symbols/tuyujia/pain-scale-2-mild.svg',
    'public/symbols/tuyujia/pain-scale-3-moderate.svg',
    'public/symbols/tuyujia/pain-scale-4-severe.svg',
    'public/symbols/tuyujia/pain-scale-5-extreme.svg',
    'public/symbols/tuyujia/pain-scale-unsure.svg'
  ];

  test('contains zero Wong-Baker / FACES® / WBFS trademark strings across boards, translations, code, and SVGs', () => {
    for (const rel of filesToScan) {
      const content = fs.readFileSync(path.join(ROOT, rel), 'utf8');
      expect(TRADEMARK_RE.test(content)).toBe(false);
    }
  });

  test('ships strictly 5 subjective pain intensity cards + 1 unsure skip card without 0/2/4/6/8/10 clinical score labels', () => {
    const bodyBoard = boardsFixture.advanced.find(b => b.id === 'rJ3FTw2D6b');
    expect(bodyBoard).toBeDefined();

    const painTiles = bodyBoard.tiles.filter(t =>
      String(t.id || '').startsWith('tyj-pain-level-')
    );
    expect(painTiles).toHaveLength(6);
    expect(painTiles.map(t => t.label)).toEqual([
      '不疼',
      '有一点疼',
      '有些疼',
      '很疼',
      '非常疼',
      '说不清'
    ]);

    painTiles.forEach(tile => {
      const serialized = JSON.stringify(tile);
      expect(TRADEMARK_RE.test(serialized)).toBe(false);
      expect(EVEN_SCORE_RE.test(serialized)).toBe(false);
    });
  });
});
