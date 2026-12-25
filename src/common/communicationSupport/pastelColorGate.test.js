import fs from 'fs';
import path from 'path';
import {
  CARD_SUBTLE_BORDER_HEX,
  FOLDER_BADGE_ICON_HEX,
  FOLDER_TAB_BORDER_HEX,
  PASTEL_FITZGERALD_COLORS,
  PASTEL_FOLDER_CONTAINER_HEX,
  contrastRatio,
  hexToHsl,
  hexToHsv,
  validatePastelOpticalGate
} from './pastelColorGate';

describe('U6-T01 8+1 Pastel Fitzgerald palette WCAG 2.1 & optical gate', () => {
  test('Tile.css folder flap ::after uses border-bottom: 0 without hardcoded #e3ece9 seam or interactive cross-cut line', () => {
    const tileCssPath = path.resolve(
      __dirname,
      '../../components/Board/Tile/Tile.css'
    );
    const css = fs.readFileSync(tileCssPath, 'utf8');
    const flapMatch = css.match(
      /(?:^|\r?\n\r?\n)\.TileShape--folder::after\s*\{([^}]*)\}/
    );
    expect(flapMatch).not.toBeNull();
    const flapBody = flapMatch[1];
    expect(flapBody).toMatch(/border-bottom:\s*0\s*;/);
    expect(flapBody).not.toMatch(/border-bottom-color/i);
    expect(flapBody).not.toMatch(/#e3ece9/i);
    expect(css).not.toMatch(/border-bottom-color/i);
  });

  test('all 8 word-class pastel colors and folder #E3ECE9 pass contrast >= 14:1 on black, HSL L in [85%, 96.5%], and HSV S <= 25%', () => {
    const entries = Object.entries(PASTEL_FITZGERALD_COLORS);
    expect(entries).toHaveLength(8);
    expect(new Set(Object.values(PASTEL_FITZGERALD_COLORS)).size).toBe(8);
    expect(
      Object.values(PASTEL_FITZGERALD_COLORS).includes(
        PASTEL_FOLDER_CONTAINER_HEX
      )
    ).toBe(false);

    for (const [, hex] of entries) {
      const check = validatePastelOpticalGate(hex, { isFolder: false });
      expect(check.ok).toBe(true);
      expect(check.blackContrast).toBeGreaterThanOrEqual(16.0);
      expect(check.inkContrast).toBeGreaterThanOrEqual(14.0);
      expect(check.hsl.l).toBeGreaterThanOrEqual(85.0);
      expect(check.hsl.l).toBeLessThanOrEqual(96.5);
      expect(check.hsv.s).toBeLessThanOrEqual(25.0);
    }

    const folderCheck = validatePastelOpticalGate(PASTEL_FOLDER_CONTAINER_HEX, {
      isFolder: true
    });
    expect(folderCheck.ok).toBe(true);
    expect(folderCheck.blackContrast).toBeGreaterThanOrEqual(17.0);
  });

  test('folder tab border #6E8B83, subtle card border #76828A, and badge icon #3D5A52 pass WCAG 1.4.11 >= 3.0:1 non-text contrast', () => {
    expect(contrastRatio(FOLDER_TAB_BORDER_HEX, '#FFFFFF')).toBeGreaterThanOrEqual(3.0);
    expect(
      contrastRatio(FOLDER_TAB_BORDER_HEX, PASTEL_FOLDER_CONTAINER_HEX)
    ).toBeGreaterThanOrEqual(3.0);
    expect(contrastRatio(CARD_SUBTLE_BORDER_HEX, '#FFFFFF')).toBeGreaterThanOrEqual(3.0);
    expect(
      contrastRatio(FOLDER_BADGE_ICON_HEX, PASTEL_FOLDER_CONTAINER_HEX)
    ).toBeGreaterThanOrEqual(6.0);
  });

  test('rejects legacy high-saturation #fff176, folder blue #bbdefb, dark Fitzgerald #800080, and pure white #ffffff', () => {
    expect(hexToHsv('#fff176').s).toBeGreaterThan(25.0);
    expect(hexToHsl('#fff176').l).toBeLessThan(85.0);
    expect(validatePastelOpticalGate('#fff176').ok).toBe(false);
    expect(validatePastelOpticalGate('#bbdefb', { isFolder: true }).ok).toBe(false);
    expect(validatePastelOpticalGate('#800080').ok).toBe(false);
    expect(validatePastelOpticalGate('#ffffff').ok).toBe(false);
    expect(validatePastelOpticalGate('').ok).toBe(false);
  });
});
