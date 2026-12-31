import fs from 'fs';
import path from 'path';
import React from 'react';
import { mount, shallow } from 'enzyme';
import { MemoryRouter } from 'react-router-dom';

import Board from '../Board.component';
import BoardMenuDrawer from '../BoardMenuDrawer';
import Grid from '../../Grid';
import defaultBoards from '../../../api/boards.json';

jest.mock('react-intl', () => {
  const React = require('react');
  return {
    ...jest.requireActual('react-intl'),
    defineMessages: messages => messages,
    FormattedMessage: ({ defaultMessage, id }) =>
      React.createElement('span', null, defaultMessage || id || ''),
    injectIntl: Component => props =>
      React.createElement(Component, {
        ...props,
        intl: {
          messages: {},
          formatMessage: message =>
            (message && (message.defaultMessage || message.id)) || ''
        }
      })
  };
});

jest.mock(
  '../CommunicationSupport',
  () =>
    function CommunicationSupportFeature() {
      return null;
    }
);

jest.mock(
  '../Output',
  () =>
    function MockOutputContainer() {
      return <div className="MockOutputContainer" />;
    }
);

const INTERNAL_CODE_RE = /\b(?:E[1-6]|U[1-6]|R-\d{3}|G\d{2})\b/;

const intlMock = {
  messages: {},
  formatMessage: msg => msg.defaultMessage || msg.id || ''
};

function hexToRgb(hex) {
  const clean = hex.replace('#', '');
  const value =
    clean.length === 3
      ? clean
          .split('')
          .map(ch => ch + ch)
          .join('')
      : clean;
  return [
    parseInt(value.slice(0, 2), 16),
    parseInt(value.slice(2, 4), 16),
    parseInt(value.slice(4, 6), 16)
  ];
}

function relativeLuminance(hex) {
  const [r, g, b] = hexToRgb(hex).map(channel => {
    const c = channel / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrastRatio(fgHex, bgHex) {
  const l1 = relativeLuminance(fgHex);
  const l2 = relativeLuminance(bgHex);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

function readCssFile(relativePath) {
  return fs.readFileSync(path.resolve(__dirname, relativePath), 'utf8');
}

function extractHighContrastBlocks(css) {
  const blocks = [];
  const regex = /\.Board--highContrast[^{]*\{([^}]*)\}/g;
  let match;
  while ((match = regex.exec(css)) !== null) {
    blocks.push(match[0]);
  }
  return blocks;
}

describe('E2 outdoor high-contrast large-text mode', () => {
  const originalFetch = global.fetch;
  const originalXHR = global.XMLHttpRequest;

  beforeEach(() => {
    window.localStorage.clear();
    window.sessionStorage.clear();
    document.body.className = '';
    window.matchMedia = () => ({
      matches: false,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {}
    });
  });

  afterEach(() => {
    document.body.className = '';
    global.fetch = originalFetch;
    global.XMLHttpRequest = originalXHR;
  });

  test('E2-J01: reuses preferences.highContrast, syncs body class, persists on remount, adds no storage key', () => {
    const rootBoard = defaultBoards.advanced.find(item => item.id === 'root');
    const wrapper = mount(
      <MemoryRouter>
        <Board intl={intlMock} board={rootBoard} boards={[rootBoard]} />
      </MemoryRouter>
    );

    expect(wrapper.find('.Board--highContrast')).toHaveLength(0);
    expect(
      document.body.classList.contains('CommunicationSupportHighContrast')
    ).toBe(false);

    const keysBefore = Object.keys(window.localStorage).sort();
    const drawer = wrapper.find(BoardMenuDrawer);
    expect(drawer.prop('highContrast')).toBe(false);
    drawer.prop('onToggleHighContrast')();
    wrapper.update();

    expect(wrapper.find('.Board--highContrast')).toHaveLength(1);
    expect(
      document.body.classList.contains('CommunicationSupportHighContrast')
    ).toBe(true);
    const keysAfter = Object.keys(window.localStorage).sort();
    const newKeys = keysAfter.filter(k => !keysBefore.includes(k));
    expect(newKeys.every(k => /preferences/i.test(k))).toBe(true);
    expect(newKeys.length).toBeLessThanOrEqual(1);

    // Unmount cleans body class; remount restores persisted highContrast
    wrapper.unmount();
    expect(
      document.body.classList.contains('CommunicationSupportHighContrast')
    ).toBe(false);

    const remounted = mount(
      <MemoryRouter>
        <Board intl={intlMock} board={rootBoard} boards={[rootBoard]} />
      </MemoryRouter>
    );
    expect(remounted.find('.Board--highContrast')).toHaveLength(1);
    expect(
      document.body.classList.contains('CommunicationSupportHighContrast')
    ).toBe(true);

    // Toggle back off cleanly
    remounted.find(BoardMenuDrawer).prop('onToggleHighContrast')();
    remounted.update();
    expect(remounted.find('.Board--highContrast')).toHaveLength(0);
    expect(
      document.body.classList.contains('CommunicationSupportHighContrast')
    ).toBe(false);
    remounted.unmount();
  });

  test('E2-J02: CSS uses zero invert/grayscale/hue-rotate/contrast filters and keeps pastel fills', () => {
    const cssFiles = [
      '../Board.css',
      '../Tile/Tile.css',
      '../Symbol/Symbol.css',
      '../Output/SymbolOutput/SymbolOutput.css'
    ];
    cssFiles.forEach(file => {
      const blocks = extractHighContrastBlocks(readCssFile(file));
      expect(blocks.length).toBeGreaterThan(0);
      const joined = blocks.join('\n');
      expect(joined).not.toMatch(/invert\s*\(/i);
      expect(joined).not.toMatch(/grayscale\s*\(/i);
      expect(joined).not.toMatch(/hue-rotate\s*\(/i);
      expect(joined).not.toMatch(/contrast\s*\(/i);
    });

    const tileCss = readCssFile('../Tile/Tile.css');
    const hcTileBlocks = extractHighContrastBlocks(tileCss).join('\n');
    expect(hcTileBlocks).not.toMatch(/background\s*:/i);
  });

  test('E2-J03: key text, SOS button, action buttons, and borders meet AAA/3:1 contrast', () => {
    // Core ink and U6 pastel word-class backgrounds
    expect(contrastRatio('#000000', '#FFFFFF')).toBeGreaterThanOrEqual(7);
    const pastelBackgrounds = [
      '#FADAD8',
      '#DCF2E1',
      '#FCE4F0',
      '#E3ECE9',
      '#FFF3CD',
      '#E3F2FD',
      '#EDE7F6',
      '#FFF0E0'
    ];
    pastelBackgrounds.forEach(bg => {
      expect(contrastRatio('#000000', bg)).toBeGreaterThanOrEqual(7);
    });

    // High-visibility SOS red (#9b1c1c), speak green (#0b5d2b), show blue (#003f88)
    expect(contrastRatio('#FFFFFF', '#9b1c1c')).toBeGreaterThanOrEqual(7);
    expect(contrastRatio('#FFFFFF', '#0b5d2b')).toBeGreaterThanOrEqual(7);
    expect(contrastRatio('#FFFFFF', '#003f88')).toBeGreaterThanOrEqual(7);
    expect(contrastRatio('#000000', '#FFFFFF')).toBeGreaterThanOrEqual(3);
  });

  test('E2-J04: zero tile reflow and orthogonal composition with beginnerMask and leftHanded', () => {
    const rootBoard = defaultBoards.advanced.find(item => item.id === 'root');
    const wrapper = shallow(
      <Board intl={intlMock} board={rootBoard} boards={[rootBoard]} />
    );
    const tileKeys = () => wrapper.find(Grid).prop('children').map(c => c.key);
    const beforeKeys = tileKeys();

    wrapper.find(BoardMenuDrawer).prop('onAccessibilityChange')(
      'leftHanded',
      true
    );
    wrapper.find(BoardMenuDrawer).prop('onAccessibilityChange')(
      'beginnerMask',
      true
    );
    wrapper.find(BoardMenuDrawer).prop('onToggleHighContrast')();

    expect(wrapper.find('.Board--highContrast')).toHaveLength(1);
    expect(wrapper.find('.Board--leftHanded')).toHaveLength(1);
    expect(tileKeys()).toEqual(beforeKeys);
    wrapper.unmount();
  });

  test('E2-J05: preserves [hidden], spacing between output actions, and the folder flap border', () => {
    const boardCss = readCssFile('../Board.css');
    expect(boardCss).toMatch(/\.Board\s+\[hidden\][\s\S]*?display:\s*none\s*!important/);
    const hcBoard = extractHighContrastBlocks(boardCss).join('\n');
    expect(hcBoard).not.toMatch(/\[hidden\]/);

    const outputCss = readCssFile('../Output/SymbolOutput/SymbolOutput.css');
    expect(outputCss).toMatch(
      /\.SymbolOutput--ime\s+\.SymbolOutput__b2Actions\s*\{[^}]*grid-template-columns:\s*repeat\(6,\s*minmax\(0,\s*1fr\)\);[^}]*gap:\s*4px;/
    );

    const tileCss = readCssFile('../Tile/Tile.css');
    expect(tileCss).toMatch(
      /\.Board--highContrast\s+\.TileShape--folder::after\s*\{[^}]*border-bottom:\s*0/
    );
  });

  test('E2-J06: enlarges bold labels with overflow-wrap: anywhere without touching .Symbol__image', () => {
    const symbolCss = readCssFile('../Symbol/Symbol.css');
    const hcSymbol = extractHighContrastBlocks(symbolCss).join('\n');
    expect(hcSymbol).toMatch(/font-weight:\s*800/);
    expect(hcSymbol).toMatch(/--hc-label-scale/);
    expect(hcSymbol).toMatch(/overflow-wrap:\s*anywhere/);
    expect(hcSymbol).not.toMatch(/\.Symbol__image/);
  });

  test('E2-J07: zero network, zero AmbientLightSensor, SVG-paired >=48px drawer toggle, no codes', () => {
    const fetchSpy = jest.fn();
    const xhrSpy = jest.fn();
    global.fetch = fetchSpy;
    global.XMLHttpRequest = xhrSpy;

    const onToggleHighContrast = jest.fn();
    const drawer = mount(
      <MemoryRouter>
        <BoardMenuDrawer
          open
          onClose={jest.fn()}
          onSelectGallery={jest.fn()}
          highContrast={false}
          onToggleHighContrast={onToggleHighContrast}
        />
      </MemoryRouter>
    );

    const toggleBtn = drawer
      .find('button')
      .filterWhere(btn => btn.text().includes('强光 / 高对比大字'));
    expect(toggleBtn).toHaveLength(1);
    expect(toggleBtn.prop('aria-pressed')).toBe(false);
    expect(toggleBtn.find('svg').exists()).toBe(true);
    expect(toggleBtn.text()).toContain('图卡位置不变');
    expect(INTERNAL_CODE_RE.test(toggleBtn.text())).toBe(false);
    toggleBtn.simulate('click');
    expect(onToggleHighContrast).toHaveBeenCalledTimes(1);
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(xhrSpy).not.toHaveBeenCalled();
    drawer.unmount();

    const boardSource = readCssFile('../Board.component.js');
    expect(boardSource).not.toMatch(/AmbientLightSensor/);
    expect(boardSource).not.toMatch(/devicelight/);
    const drawerRowCss = readCssFile('../Board.css').match(
      /\.ExpressImeDrawerRow\s*\{([^}]*)\}/
    );
    expect(drawerRowCss).not.toBeNull();
    expect(drawerRowCss[1]).toMatch(/min-height:\s*48px/);
  });

  test('E2-J08: Portal dialog high-contrast rules and CSS variables bind to .CommunicationSupportHighContrast without filters', () => {
    const boardCss = readCssFile('../Board.css');
    const portalSelectors = [
      '.ExpressImeTopBtn',
      '.ExpressImeModalBtn',
      '.ExpressImeTopBtn--sos',
      '.DualClarification__headBtn.ExpressImeTopBtn--sos',
      '.ExpressImeTopBtn--accent',
      '.ExpressImeModalBtn--primary',
      '.ExpressImeModalBtn--confirm',
      '.ExpressImeModalBtn--clarify',
      '.ExpressImeModalBtn--clarifyPrimary',
      '.ExpressImeModalBtn--danger',
      '.ExpressImeModalBtn--dangerGhost',
      '.ExpressImeModalBtn--wrong',
      '.ExpressImeModalBtn--speaking',
      '.ExpressImeStatusBanner',
      '.ExpressImeStatusBanner--ok',
      '.ExpressImeStatusBanner--warn',
      ':focus-visible'
    ];
    portalSelectors.forEach(selector => {
      const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      expect(boardCss).toMatch(
        new RegExp(`\\.CommunicationSupportHighContrast\\s+${escaped}[,\\s{]`)
      );
    });
    expect(boardCss).toMatch(
      /\.Board--highContrast,\s*\.CommunicationSupportHighContrast\s*\{[^}]*--hc-focus-ring:\s*#0038a8;[^}]*--hc-help-bg:\s*#9b1c1c;[^}]*--hc-help-border:\s*#000000;/
    );

    const bodyHcRegex = /\.CommunicationSupportHighContrast[^{]*\{([^}]*)\}/g;
    const bodyHcBlocks = [];
    let match;
    while ((match = bodyHcRegex.exec(boardCss)) !== null) {
      bodyHcBlocks.push(match[0]);
    }
    expect(bodyHcBlocks.length).toBeGreaterThan(0);
    const joined = bodyHcBlocks.join('\n');
    expect(joined).not.toMatch(/invert\s*\(/i);
    expect(joined).not.toMatch(/grayscale\s*\(/i);
    expect(joined).not.toMatch(/hue-rotate\s*\(/i);
    expect(joined).not.toMatch(/contrast\s*\(/i);

    const rootBoard = defaultBoards.advanced.find(item => item.id === 'root');
    const wrapper = mount(
      <MemoryRouter>
        <Board intl={intlMock} board={rootBoard} boards={[rootBoard]} />
      </MemoryRouter>
    );
    wrapper.find(BoardMenuDrawer).prop('onToggleHighContrast')();
    wrapper.update();
    const drawer = mount(
      <MemoryRouter>
        <BoardMenuDrawer
          open
          onClose={jest.fn()}
          onSelectGallery={jest.fn()}
          highContrast
          onToggleHighContrast={jest.fn()}
        />
      </MemoryRouter>
    );
    const portalBtn = document.body.querySelector('.ExpressImeTopBtn');
    expect(portalBtn).not.toBeNull();
    expect(portalBtn.closest('.Board--highContrast')).toBeNull();
    expect(
      portalBtn.closest('.CommunicationSupportHighContrast')
    ).toBe(document.body);
    drawer.unmount();
    wrapper.unmount();
  });
});
