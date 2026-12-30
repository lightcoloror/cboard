import fs from 'fs';
import path from 'path';
import { XMLParser } from 'fast-xml-parser';

const SYMBOLS_DIR = path.resolve(__dirname, '../../../public/symbols/tuyujia');
const PAIN_SVG_FILES = [
  'pain-scale-1-none.svg',
  'pain-scale-2-mild.svg',
  'pain-scale-3-moderate.svg',
  'pain-scale-4-severe.svg',
  'pain-scale-5-extreme.svg',
  'pain-scale-unsure.svg',
  'folder-supplement.svg'
];

describe('U3-T04 Bundled pain-scale & folder-supplement SVG integrity and transparent canvas gate', () => {
  const parser = new XMLParser({
    ignoreAttributes: false,
    attributeNamePrefix: '@_'
  });

  test.each(PAIN_SVG_FILES)(
    '%s exists, parses as valid 256x256 SVG, has zero opaque background rect, and has zero scripts/external refs',
    filename => {
      const fullPath = path.join(SYMBOLS_DIR, filename);
      expect(fs.existsSync(fullPath)).toBe(true);

      const raw = fs.readFileSync(fullPath, 'utf8');
      expect(raw).not.toMatch(/<script\b/i);
      expect(raw).not.toMatch(/<foreignObject\b/i);
      expect(raw).not.toMatch(/<text\b/i);
      expect(raw).not.toMatch(/\bon[a-z]+\s*=/i);
      expect(raw).not.toMatch(/xlink:href/i);

      const parsed = parser.parse(raw);
      expect(parsed.svg).toBeDefined();
      expect(parsed.svg['@_xmlns']).toBe('http://www.w3.org/2000/svg');
      expect(parsed.svg['@_viewBox']).toBe('0 0 256 256');

      // Ensure no full-bleed background <rect> covering 256x256 corners
      const fullCanvasRectRe = /<rect\b[^>]*(?:width\s*=\s*["'](?:256|100%)["'][^>]*height\s*=\s*["'](?:256|100%)["']|height\s*=\s*["'](?:256|100%)["'][^>]*width\s*=\s*["'](?:256|100%)["'])/i;
      expect(fullCanvasRectRe.test(raw)).toBe(false);
    }
  );
});
