import fs from 'fs';
import path from 'path';
import React from 'react';
import { shallow } from 'enzyme';
import { Responsive as ResponsiveReactGridLayout } from 'react-grid-layout';

import { GridContainer } from './Grid.container';
import { GRID_BREAKPOINTS } from './Grid.constants';
import {
  DISPLAY_SIZE_GRID_COLS,
  DISPLAY_SIZE_STANDARD
} from '../Settings/Display/Display.constants';

describe('GridContainer responsive full-width layout', () => {
  const standardCols = DISPLAY_SIZE_GRID_COLS[DISPLAY_SIZE_STANDARD];
  const makeChildren = (count = 12) =>
    Array.from({ length: count }, (_, idx) => (
      <div key={`tile-${idx}`}>{idx}</div>
    ));

  test('Board.css does not clamp .Board to a 960px narrow container on wide screens', () => {
    const cssPath = path.resolve(__dirname, '../Board/Board.css');
    const css = fs.readFileSync(cssPath, 'utf8');
    expect(css).not.toMatch(
      /@media\s*\(min-width:\s*1025px\)\s*\{\s*\.Board\s*\{[^}]*max-width:\s*960px/
    );
    expect(css).toMatch(/\.Board\s*\{[^}]*width:\s*100%;/);
  });

  test.each([
    {
      name: 'portrait phone 390x844 (patient browsing)',
      width: 390,
      height: 620,
      rowSizingHeight: 450,
      expectedBp: 'xxs',
      expectedCols: 3,
      minRatio: 0.75,
      maxRatio: 1.0
    },
    {
      name: 'landscape phone 844x390 (touch patient browsing)',
      width: 844,
      height: 238,
      rowSizingHeight: 450,
      expectedBp: 'sm',
      expectedCols: 5,
      minRatio: 0.9,
      maxRatio: 1.35
    },
    {
      name: 'landscape phone 844x390 (non-touch short viewport)',
      width: 844,
      height: 238,
      rowSizingHeight: undefined,
      expectedBp: 'sm',
      expectedCols: 5,
      minRatio: 0.85,
      maxRatio: 1.45
    },
    {
      name: 'tablet 1024x768',
      width: 1024,
      height: 616,
      rowSizingHeight: undefined,
      expectedBp: 'md',
      expectedCols: 6,
      minRatio: 0.78,
      maxRatio: 1.25
    },
    {
      name: 'desktop wide 1440x900',
      width: 1440,
      height: 748,
      rowSizingHeight: undefined,
      expectedBp: 'lg',
      expectedCols: 6,
      minRatio: 0.85,
      maxRatio: 1.15
    },
    {
      name: 'desktop full-hd 1920x1080',
      width: 1920,
      height: 928,
      rowSizingHeight: undefined,
      expectedBp: 'lg',
      expectedCols: 6,
      minRatio: 0.9,
      maxRatio: 1.2
    },
    {
      name: 'tall portrait tablet 1024x1366 (anti-pillar guard)',
      width: 1024,
      height: 1214,
      rowSizingHeight: undefined,
      expectedBp: 'md',
      expectedCols: 6,
      minRatio: 0.75,
      maxRatio: 1.25
    }
  ])(
    'computes native columns and balanced card ratio for $name',
    ({
      width,
      height,
      rowSizingHeight,
      expectedBp,
      expectedCols,
      minRatio,
      maxRatio
    }) => {
      const wrapper = shallow(
        <GridContainer
          cols={standardCols}
          breakpoints={GRID_BREAKPOINTS}
          size={{ width, height }}
          rowSizingHeight={rowSizingHeight}
          gap={10}
        >
          {makeChildren(12)}
        </GridContainer>
      );
      const instance = wrapper.instance();
      const bp = instance.getBreakpointFromWidth(GRID_BREAKPOINTS, width);
      expect(bp).toBe(expectedBp);
      expect(standardCols[bp]).toBe(expectedCols);

      const rgl = wrapper.find(ResponsiveReactGridLayout);
      expect(rgl.prop('width')).toBe(width);
      const rowHeight = rgl.prop('rowHeight');
      const tileWidth = (width - 10 * (expectedCols + 1)) / expectedCols;
      const ratio = tileWidth / rowHeight;

      expect(rowHeight).toBeGreaterThanOrEqual(80);
      expect(ratio).toBeGreaterThanOrEqual(minRatio);
      expect(ratio).toBeLessThanOrEqual(maxRatio);
    }
  );
});
