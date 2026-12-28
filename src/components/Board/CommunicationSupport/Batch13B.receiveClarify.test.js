import React from 'react';
import { mount } from 'enzyme';
import { act } from 'react-dom/test-utils';
import DualClarificationDialog, {
  parsePartnerContrastTerms,
  resolveOptionVisual
} from './DualClarificationDialog.component';
import ReceiverDisplay from './ReceiverDisplay.component';
import ReceiverLoopPanel from './ReceiverLoopPanel.component';
import CommunicationSupportPanel from './CommunicationSupportPanel.component';
import EmergencyCommunicationDialog from './EmergencyCommunicationDialog.component';
import CommunicationPlaybackDialog from './CommunicationPlaybackDialog.component';
import {
  applyPrivateTokenProtection,
  buildPrivateProtectedSegments
} from './privateTokenProtection';
import {
  buildReceiverHistoryEntry,
  buildReceiverHistoryPlayback,
  buildReceiverLoopState
} from '../../../common/communicationSupport/receiverPipeline';
import {
  loadCommunicationHistory,
  loadReceiverRecords,
  loadResumableReceiverRecord,
  createReceiverDraft,
  confirmReceiverDraft,
  recordReceiverPatientFeedback,
  overwriteCommunicationHistory,
  overwriteReceiverRecords
} from '../../../common/communicationSupport/localData';
import { useCommunicationSpeechRecognition } from '../../../common/communicationSupport/communicationSpeech';

jest.mock('../../UI/BackButton', () => () => null);
jest.mock('../Symbol', () => {
  return function MockSymbol(props) {
    return (
      <div className="MockSymbol" data-image={props.image || ''}>
        {props.label}
      </div>
    );
  };
});
jest.mock('../../../common/communicationSupport/communicationSpeech', () => ({
  useCommunicationSpeechRecognition: jest.fn()
}));

const PRIVATE_PHOTO_DATA_URI =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

const SAMPLE_BOARDS = [
  {
    id: 'home-people',
    name: '家人',
    tiles: [
      {
        id: 'device_private_dad',
        label: '爸爸',
        source: 'device-private',
        image: PRIVATE_PHOTO_DATA_URI
      },
      {
        id: 'look-tile',
        label: '看',
        image: '/symbols/mulberry/look.svg'
      },
      {
        id: 'water-warm',
        label: '温水',
        image: '/symbols/mulberry/water.svg'
      },
      {
        id: 'water-hot',
        label: '热水',
        image: '/symbols/mulberry/hot_drink.svg'
      },
      {
        id: 'water-plain',
        label: '水',
        image: '/symbols/mulberry/water.svg'
      },
      {
        id: 'dont-want',
        label: '不要',
        image: '/symbols/mulberry/no.svg'
      },
      {
        id: 'partner-word',
        label: '伴侣',
        image: '/symbols/mulberry/partner.svg'
      }
    ]
  }
];

function createMockSpeech(overrides = {}) {
  return {
    isAvailable: true,
    isListening: false,
    interimText: '',
    error: '',
    startListening: jest.fn(),
    stopListening: jest.fn(),
    abortListening: jest.fn(),
    ...overrides
  };
}

describe('Batch 13B: P1 fixes and benchmark upgrades for Receiver, DualClarification and S02', () => {
  beforeEach(() => {
    window.localStorage.clear();
    overwriteCommunicationHistory([]);
    useCommunicationSpeechRecognition.mockReturnValue(createMockSpeech());
  });

  test.each([
    '想去洗手间？想回房间？',
    '想去洗手间吗？还是想回房间呢？',
    '想去洗手间吧。想回房间吗？'
  ])('whole-sentence contrast splits and cleans each guess: %s', text => {
    expect(parsePartnerContrastTerms(text, true)).toEqual({
      error: null,
      terms: ['想去洗手间', '想回房间']
    });
  });

  test('compact clarification header prevents media-query inversion, fits 5 items within 360px without overflow, and keeps all four action targets >=48px', () => {
    const fs = require('fs');
    const path = require('path');
    const css = require('postcss').parse(
      fs.readFileSync(
        path.join(__dirname, 'CommunicationSupportPanel.css'),
        'utf8'
      )
    );
    const headerRulesAt360 = new Map();
    const matchedMaxWidths = [];
    css.walkRules(rule => {
      const isRoot = rule.parent.type === 'root';
      const maxMatch =
        rule.parent.type === 'atrule' &&
        rule.parent.name === 'media' &&
        rule.parent.params.match(/^\(max-width:\s*(\d+)px\)$/);
      const maxWidthPx = maxMatch ? Number(maxMatch[1]) : null;
      const relevantSelectors = rule.selectors.filter(selector =>
        /^\.DualClarification__(head|headBtn|flipBtn|stopBtn|backDonePrefix|title)(\s*>\s*(svg|span))?$/.test(
          selector
        )
      );
      if (relevantSelectors.length === 0) return;

      if (maxWidthPx !== null) {
        matchedMaxWidths.push(maxWidthPx);
      }
      if (isRoot || (maxWidthPx !== null && 360 <= maxWidthPx)) {
        relevantSelectors.forEach(selector => {
          const declarations = { ...(headerRulesAt360.get(selector) || {}) };
          rule.walkDecls(({ prop, value }) => {
            declarations[prop] = value;
          });
          headerRulesAt360.set(selector, declarations);
        });
      }
    });

    // Guard against media-query cascade inversion (wider max-width must NEVER follow narrower max-width)
    for (let i = 1; i < matchedMaxWidths.length; i += 1) {
      expect(matchedMaxWidths[i]).toBeLessThanOrEqual(matchedMaxWidths[i - 1]);
    }

    expect(headerRulesAt360.get('.DualClarification__head')).toMatchObject({
      padding: '4px 6px',
      gap: '3px',
      overflow: 'hidden',
      'box-sizing': 'border-box'
    });
    expect(headerRulesAt360.get('.DualClarification__title')).toMatchObject({
      flex: '1 1 auto',
      'min-width': '0',
      overflow: 'hidden',
      'font-size': '14px'
    });
    expect(
      headerRulesAt360.get('.DualClarification__title > svg')
    ).toMatchObject({
      display: 'none'
    });
    for (const button of ['headBtn', 'flipBtn']) {
      expect(
        headerRulesAt360.get(`.DualClarification__${button}`)
      ).toMatchObject({
        'min-width': '48px',
        'min-height': '48px',
        height: '48px',
        padding: '0 5px',
        gap: '3px',
        'font-size': '12px',
        flex: '0 0 auto',
        'box-sizing': 'border-box'
      });
    }
    expect(headerRulesAt360.get('.DualClarification__stopBtn')).toMatchObject({
      'min-width': '48px',
      'min-height': '48px'
    });
    expect(
      headerRulesAt360.get('.DualClarification__backDonePrefix')
    ).toMatchObject({
      display: 'none'
    });

    const onEmergency = jest.fn();
    const onCancelSpeech = jest.fn();
    const wrapper = mount(
      <DualClarificationDialog
        open
        onEmergency={onEmergency}
        onCancelSpeech={onCancelSpeech}
        onClose={jest.fn()}
      />
    );
    try {
      const header = wrapper.find('.DualClarification__head');
      const buttons = header.find('button');
      expect(buttons).toHaveLength(4);
      const stopBtn = header.find('button[aria-label="停止播报"]');
      expect(stopBtn.exists()).toBe(true);
      expect(stopBtn.prop('style')).toMatchObject({
        minWidth: 48,
        minHeight: 48
      });

      // Quantitative 360px horizontal budget check across all 5 topbar items
      const parsePx = val => Number(String(val).replace('px', ''));
      const headDecl = headerRulesAt360.get('.DualClarification__head');
      const btnDecl = headerRulesAt360.get('.DualClarification__headBtn');
      const titleDecl = headerRulesAt360.get('.DualClarification__title');
      const [, headPadXStr] = headDecl.padding.split(/\s+/);
      const headPadX = parsePx(headPadXStr) * 2;
      const headGap = parsePx(headDecl.gap);
      const [, btnPadXStr] = btnDecl.padding.split(/\s+/);
      const btnPadX = parsePx(btnPadXStr) * 2;
      const btnBorderX = parsePx(btnDecl.border.split(/\s+/)[0]) * 2;
      const btnGap = parsePx(btnDecl.gap);
      const btnFont = parsePx(btnDecl['font-size']);
      const btnMinWidth = parsePx(btnDecl['min-width']);
      const btnMinHeight = parsePx(btnDecl['min-height']);
      expect(btnMinWidth).toBeGreaterThanOrEqual(48);
      expect(btnMinHeight).toBeGreaterThanOrEqual(48);

      const buttonWidths = buttons.map(btn => {
        const svgWidth = Number(btn.find('svg').prop('width') || 18);
        const charCount = Array.from(btn.text().trim()).length;
        const natural =
          btnBorderX + btnPadX + svgWidth + btnGap + charCount * btnFont;
        return Math.max(btnMinWidth, natural);
      });
      buttonWidths.forEach(w => expect(w).toBeGreaterThanOrEqual(48));

      const titleChars = Array.from(
        header
          .find('.DualClarification__title')
          .text()
          .trim()
      ).length;
      const titleNaturalWidth = titleChars * parsePx(titleDecl['font-size']);
      const totalFiveItemsWidth =
        headPadX +
        4 * headGap +
        buttonWidths.reduce((sum, w) => sum + w, 0) +
        titleNaturalWidth;
      expect(totalFiveItemsWidth).toBeLessThanOrEqual(360);

      stopBtn.simulate('click');
      expect(onCancelSpeech).toHaveBeenCalledTimes(1);
      header.find('button[aria-label="紧急求助"]').simulate('click');
      expect(onEmergency).toHaveBeenCalledTimes(1);
    } finally {
      wrapper.unmount();
    }
  });

  test('P1-06: protects ONLY real private tiles and preserves projection & negation normalization on surgical re-slice', () => {
    // 1. Without a real private "老伴" tile, "陪老伴侣独角兽，唔要水" must NOT split "伴侣" and must keep "唔要"->"不要"
    const noSpouseBase = buildReceiverLoopState(
      '陪老伴侣独角兽，唔要水',
      SAMPLE_BOARDS,
      {}
    );
    expect(
      applyPrivateTokenProtection(
        noSpouseBase,
        '陪老伴侣独角兽，唔要水',
        SAMPLE_BOARDS,
        {}
      )
    ).toBeNull();
    expect(noSpouseBase.reviewItems.some(item => item.token === '伴侣')).toBe(
      true
    );
    expect(noSpouseBase.reviewItems.some(item => item.token === '老伴')).toBe(
      false
    );
    const negationItem = noSpouseBase.reviewItems.find(
      item => item.token === '唔要'
    );
    expect(negationItem).toBeDefined();
    expect(negationItem.lookupToken).toBe('不要');

    // 2. Forced torn private token "爸爸" in "  看爸爸独角兽，唔要水。再看爸爸" repairs BOTH while keeping "唔要"->"不要" and punctuation
    const utterance = '  看爸爸独角兽，唔要水。再看爸爸';
    const base = buildReceiverLoopState(utterance, SAMPLE_BOARDS, {});
    const origNeg = base.reviewItems.find(item => item.token === '唔要');
    expect(origNeg.lookupToken).toBe('不要');

    const tornBase = {
      ...base,
      reviewItems: [
        {
          id: 't1',
          token: '看爸',
          tile: null,
          matchType: 'unmatched',
          sourceSpan: { start: 2, end: 4, offsetUnit: 'unicode-code-point' }
        },
        {
          id: 't2',
          token: '爸独角兽',
          tile: null,
          matchType: 'unmatched',
          sourceSpan: { start: 4, end: 8, offsetUnit: 'unicode-code-point' }
        },
        ...base.reviewItems.filter(item => item.sourceSpan?.start >= 8)
      ]
    };

    const repaired = applyPrivateTokenProtection(
      tornBase,
      utterance,
      SAMPLE_BOARDS,
      {}
    );
    expect(repaired).not.toBeNull();
    const dadTokens = repaired.reviewItems.filter(
      item => item.token === '爸爸'
    );
    expect(dadTokens).toHaveLength(2);
    dadTokens.forEach(item => {
      expect(item.tile?.tile?.image).toBe(PRIVATE_PHOTO_DATA_URI);
    });
    // Negation projection ("唔要" -> "不要") and punctuation MUST survive surgical repair
    const keptNeg = repaired.reviewItems.find(item => item.token === '唔要');
    expect(keptNeg).toBeDefined();
    expect(keptNeg.lookupToken).toBe('不要');
    expect(repaired.reviewItems.some(item => item.token === '，')).toBe(true);
    expect(repaired.reviewItems.some(item => item.token === '。')).toBe(true);

    // 3. Single-char private tile "木" repairs when swallowed in unmatched span without splitting matched "木头"
    const singleCharBoards = [
      {
        id: 'single-private',
        name: '私图',
        tiles: [
          {
            id: 'device_private_mu',
            label: '木',
            source: 'device-private',
            image: PRIVATE_PHOTO_DATA_URI
          },
          {
            id: 'wood-tile',
            label: '木头',
            image: '/symbols/mulberry/wood.svg'
          }
        ]
      }
    ];
    const tornSingle = buildPrivateProtectedSegments(
      '看木独角兽',
      [{ token: '看木独角兽', tile: null, matchType: 'unmatched' }],
      singleCharBoards,
      null
    );
    expect(tornSingle).toEqual(['看', '木', '独角兽']);
    const matchedWood = buildPrivateProtectedSegments(
      '木头',
      [
        {
          token: '木头',
          tile: { tile: { image: '/symbols/mulberry/wood.svg' } },
          matchType: 'exact'
        }
      ],
      singleCharBoards,
      null
    );
    expect(matchedWood).toBeNull();
  });

  test('P1-01 & P1-04 & P1-05: DualClarification blocks unpicked confirm, withdraws history on overturn, guards IME/options/negation, and handles 180-deg flip safely', () => {
    const onPatientConfirm = jest.fn();
    const onPatientOverturn = jest.fn();
    const onSpeak = jest.fn();
    const onCancelSpeech = jest.fn();
    const onClose = jest.fn();

    // Verify parsePartnerContrastTerms & resolveOptionVisual edge cases (P1-04)
    expect(parsePartnerContrastTerms('热水')).toEqual({
      error: 'too_few',
      terms: ['热水']
    });
    expect(parsePartnerContrastTerms('热水 还是 热水')).toEqual({
      error: 'too_few',
      terms: ['热水']
    });
    expect(parsePartnerContrastTerms('热水 / 温水 / 冷水 / 冰水').error).toBe(
      'too_many'
    );
    expect(parsePartnerContrastTerms('热'.repeat(81)).error).toBe('too_long');
    // Explicit separator preserves internal whitespace inside an option
    expect(parsePartnerContrastTerms('不 喝水 还是 温水')).toEqual({
      error: null,
      terms: ['不 喝水', '温水']
    });
    // Negated phrase must NOT steal the positive "热水" picture
    expect(
      parsePartnerContrastTerms('你想先喝水，再休息，还是你想睡觉？', true)
        .terms
    ).toEqual(['你想先喝水，再休息', '你想睡觉']);

    const negVisual = resolveOptionVisual('不要热水', SAMPLE_BOARDS, null, []);
    expect(negVisual.image).toBe('');
    expect(negVisual.needsPicture).toBe(true);

    const wrapper = mount(
      <DualClarificationDialog
        open
        sessionId="sess-p1"
        source="rxDisplay"
        originalItems={[
          { id: 'empty-0', label: '' },
          { id: 'want', label: '要', image: '/symbols/mulberry/want.svg' },
          { id: 'water', label: '水', image: '' }
        ]}
        originalSentence="要水"
        initialStuckIndices={[2]}
        boards={SAMPLE_BOARDS}
        onSpeak={onSpeak}
        onCancelSpeech={onCancelSpeech}
        onPatientConfirm={onPatientConfirm}
        onPatientOverturn={onPatientOverturn}
        onClose={onClose}
      />
    );
    try {
      // Zero internal engineering codes visible in UI
      expect(wrapper.text()).not.toMatch(
        /\b(S0[1-9]|N3[0-9]|R-0\d{2}|G0[1-9]|H[0-2]\d|X[0-2]\d)\b/
      );

      // P1-02: original sourceIndex=2 ("水") stays marked even though index=0 had empty label
      const group = wrapper.find('.DualClarification__origCards');
      expect(group.prop('role')).toBe('group');
      const origCards = group.find('button.DualClarification__origCard');
      expect(origCards).toHaveLength(2);
      // Preserve native button semantics and keep the badge out of the name.
      expect(origCards.some('[role]')).toBe(false);
      expect(origCards.map(card => card.prop('aria-label'))).toEqual(['要', '水']);
      expect(origCards.map(card => card.prop('aria-pressed'))).toEqual([
        false,
        true
      ]);
      expect(origCards.at(0).hasClass('is-stuck')).toBe(false);
      expect(origCards.at(1).hasClass('is-stuck')).toBe(true);
      expect(
        origCards
          .at(1)
          .find('.DualClarification__stuckBadge')
          .text()
      ).toBe('卡这里');

      // P1-01: "就是这个" is disabled before selecting a contrast option and NEVER falls back to original sentence
      expect(
        wrapper.find('.DualClarification__keyBtn--yes').prop('disabled')
      ).toBe(true);
      wrapper.find('.DualClarification__keyBtn--yes').simulate('click');
      expect(onPatientConfirm).not.toHaveBeenCalled();

      // P1-04: IME composition Enter must NOT submit early
      wrapper
        .find('.DualClarification__partnerInput')
        .simulate('compositionStart');
      wrapper.find('.DualClarification__partnerInput').simulate('change', {
        target: { value: '热水 还是 不要热水' }
      });
      wrapper.find('.DualClarification__partnerInput').simulate('keyDown', {
        key: 'Enter',
        preventDefault: jest.fn()
      });
      wrapper.update();
      expect(wrapper.find('.DualClarification__optCard')).toHaveLength(0);

      // After compositionEnd, Enter generates 2 real contrast cards (no fake "换一个" filler card)
      wrapper
        .find('.DualClarification__partnerInput')
        .simulate('compositionEnd');
      wrapper.find('.DualClarification__partnerInput').simulate('keyDown', {
        key: 'Enter',
        preventDefault: jest.fn()
      });
      wrapper.update();
      const optCards = wrapper.find('.DualClarification__optCard');
      expect(optCards).toHaveLength(2);
      // Second option ("不要热水") displays visible 待补图 badge instead of wrong picture
      expect(
        optCards
          .at(1)
          .find('.DualClarification__pendingPicBadge')
          .text()
      ).toContain('待补图');

      // Still cannot confirm before picking a contrast card
      expect(
        wrapper.find('.DualClarification__keyBtn--yes').prop('disabled')
      ).toBe(true);

      // Picking card #0 enables confirm without auto-confirming
      optCards.at(0).simulate('click');
      wrapper.update();
      expect(onPatientConfirm).not.toHaveBeenCalled();
      expect(
        wrapper.find('.DualClarification__keyBtn--yes').prop('disabled')
      ).toBe(false);

      // Confirm passes confirmationId + source + pickedItem + original snapshot
      wrapper.find('.DualClarification__keyBtn--yes').simulate('click');
      wrapper.update();
      expect(onPatientConfirm).toHaveBeenCalledTimes(1);
      expect(onPatientConfirm).toHaveBeenCalledWith(
        expect.objectContaining({
          confirmationId: 'dual-clarify-sess-p1',
          source: 'rxDisplay',
          label: '热水',
          originalSentence: '要水'
        })
      );

      // P1-01: Overturn ("改口") notifies parent with same confirmationId to withdraw history
      wrapper.find('.DualClarification__overturnBtn').simulate('click');
      wrapper.update();
      expect(onPatientOverturn).toHaveBeenCalledWith(
        expect.objectContaining({
          confirmationId: 'dual-clarify-sess-p1',
          reason: 'overturn'
        })
      );

      // P1-05: 180° flip externalizes pager outside scroll container and handles pointer capture
      const mainDom = wrapper.find('.DualClarification__main').getDOMNode();
      Object.defineProperty(mainDom, 'scrollHeight', {
        configurable: true,
        value: 900
      });
      Object.defineProperty(mainDom, 'clientHeight', {
        configurable: true,
        value: 400
      });
      Object.defineProperty(
        wrapper.find('.DualClarification__section--patient').getDOMNode(),
        'offsetTop',
        { configurable: true, value: 260 }
      );
      Object.defineProperties(
        wrapper.find('.DualClarification__fourKeys').getDOMNode(),
        {
          offsetTop: { configurable: true, value: 530 },
          offsetHeight: { configurable: true, value: 124 }
        }
      );
      mainDom.scrollTop = 100;
      const setPointerCapture = jest.fn();
      const releasePointerCapture = jest.fn();
      mainDom.setPointerCapture = setPointerCapture;
      mainDom.releasePointerCapture = releasePointerCapture;

      wrapper.find('button[aria-label="面对面翻转患者视图"]').simulate('click');
      wrapper.update();
      expect(
        wrapper.find('.DualClarification__main').hasClass('is-flipped')
      ).toBe(true);
      // External pager is NOT nested inside .DualClarification__main
      expect(
        wrapper.find('.DualClarification__main .DualClarification__flipPager')
      ).toHaveLength(0);
      expect(
        wrapper.find('.DualClarification__flipPager--external')
      ).toHaveLength(1);
      // A short viewport prioritizes the full key group and keeps the patient section in view.
      expect(mainDom.scrollTop).toBe(262);

      // Pointer drag captures and releases cleanly
      wrapper.find('.DualClarification__main').simulate('pointerDown', {
        pointerId: 7,
        clientY: 200
      });
      wrapper.find('.DualClarification__main').simulate('pointerMove', {
        pointerId: 7,
        clientY: 240,
        currentTarget: mainDom
      });
      expect(setPointerCapture).toHaveBeenCalledWith(7);
      expect(mainDom.scrollTop).toBe(302);
      wrapper.find('.DualClarification__main').simulate('pointerUp', {
        pointerId: 7,
        currentTarget: mainDom
      });
      expect(releasePointerCapture).toHaveBeenCalledWith(7);

      wrapper.find('button[aria-label="面对面翻转患者视图"]').simulate('click');
      expect(mainDom.scrollTop).toBe(100);

      // P1-03: Closing cancels active TTS replay
      wrapper.find('button[aria-label="返回原页面"]').simulate('click');
      expect(onCancelSpeech).toHaveBeenCalled();
      expect(onClose).toHaveBeenCalledTimes(1);

      // P1-03: Late ASR result arriving after DualClarification closes is discarded
      let capturedSpeechCb = null;
      const lateSpeech = createMockSpeech({
        startListening: jest.fn(cb => {
          capturedSpeechCb = cb;
        })
      });
      const voiceWrapper = mount(
        <DualClarificationDialog
          open
          sessionId="sess-voice"
          source="express"
          originalItems={[]}
          originalSentence=""
          boards={SAMPLE_BOARDS}
          speech={lateSpeech}
          onSpeak={jest.fn()}
          onCancelSpeech={jest.fn()}
          onClose={jest.fn()}
        />
      );
      try {
        voiceWrapper.find('.DualClarification__partnerMic').simulate('click');
        expect(typeof capturedSpeechCb).toBe('function');
        voiceWrapper.setProps({ open: false });
        voiceWrapper.update();
        expect(capturedSpeechCb('热水 还是 温水')).toBe(false);
      } finally {
        voiceWrapper.unmount();
      }
    } finally {
      wrapper.unmount();
    }
  });

  test('P1-01 & P1-02 & P1-03 integration: CommunicationSupportPanel keeps speech alive in express DualClarify, withdraws history on overturn, and never leaks express output to empty receive', () => {
    const mockSpeech = createMockSpeech({ isListening: true });
    useCommunicationSpeechRecognition.mockReturnValue(mockSpeech);
    const onCancelSpeech = jest.fn();

    const wrapper = mount(
      <CommunicationSupportPanel
        boards={SAMPLE_BOARDS}
        output={[
          {
            id: 'water-warm',
            label: '温水',
            image: '/symbols/mulberry/water.svg'
          }
        ]}
        pictogramOrdering={{}}
        onPictogramUsed={jest.fn()}
        onChangeSpeechRate={jest.fn()}
        onChangeDisplaySettings={jest.fn()}
        onApplyOutput={jest.fn()}
        onJumpBoard={jest.fn()}
        onSpeak={jest.fn()}
        onCancelSpeech={onCancelSpeech}
        initialMode="express"
        initiallyExpanded
      />
    );
    try {
      // Open DualClarification directly from express toolbar while speech is listening
      mockSpeech.abortListening.mockClear();
      mockSpeech.stopListening.mockClear();
      wrapper
        .find('button')
        .filterWhere(n => n.text().includes('双人全屏澄清'))
        .first()
        .simulate('click');
      wrapper.update();

      // P1-03: After opening DualClarification, parent effect must NOT abort caregiver voice while DualClarification is open
      mockSpeech.abortListening.mockClear();
      mockSpeech.stopListening.mockClear();
      wrapper.setProps({
        output: [
          {
            id: 'water-warm',
            label: '温水',
            image: '/symbols/mulberry/water.svg'
          }
        ]
      });
      wrapper.update();
      expect(mockSpeech.abortListening).not.toHaveBeenCalled();
      expect(mockSpeech.stopListening).not.toHaveBeenCalled();

      // Generate options -> pick -> confirm -> writes 1 express confirmation
      const dialog = wrapper.find(DualClarificationDialog);
      expect(dialog.prop('open')).toBe(true);
      dialog.find('.DualClarification__partnerInput').simulate('change', {
        target: { value: '热水 还是 温水' }
      });
      dialog.find('.DualClarification__partnerSend').simulate('click');
      wrapper.update();
      wrapper
        .find('.DualClarification__optCard')
        .at(1)
        .simulate('click');
      wrapper.update();
      wrapper.find('.DualClarification__keyBtn--yes').simulate('click');
      wrapper.update();

      const afterConfirm = loadCommunicationHistory();
      expect(afterConfirm).toHaveLength(1);
      expect(afterConfirm[0].direction).toBe('express');
      expect(afterConfirm[0].sentence).toBe('温水');
      expect(afterConfirm[0].output).toHaveLength(1);
      expect(afterConfirm[0].output[0].label).toBe('温水');

      // P1-01: Clicking "改口" removes the written confirmation from history!
      wrapper.find('.DualClarification__overturnBtn').simulate('click');
      wrapper.update();
      expect(loadCommunicationHistory()).toHaveLength(0);

      // P1-03: Closing stops speech & cancels TTS
      onCancelSpeech.mockClear();
      wrapper.find('button[aria-label="返回原页面"]').simulate('click');
      wrapper.update();
      expect(onCancelSpeech).toHaveBeenCalled();
      expect(mockSpeech.abortListening).toHaveBeenCalled();

      // P1-02: Explicit empty receive payload must NEVER fall back to express output ("温水")
      wrapper
        .find('PatientActionButton')
        .filterWhere(n => n.prop('action') === 'receive')
        .first()
        .find('button')
        .first()
        .simulate('click');
      wrapper.update();
      const receiverPanel = wrapper.find(ReceiverLoopPanel).first();
      act(() => {
        receiverPanel.prop('onOpenClarify')({
          source: 'receive',
          items: [],
          sentence: '',
          preMarked: []
        });
      });
      wrapper.update();
      const emptyReceiveDialog = wrapper.find(DualClarificationDialog);
      expect(emptyReceiveDialog.prop('open')).toBe(true);
      expect(emptyReceiveDialog.prop('originalItems')).toEqual([]);
      expect(emptyReceiveDialog.prop('originalSentence')).toBe('');
      wrapper.find('button[aria-label="返回原页面"]').simulate('click');
      wrapper.update();
    } finally {
      wrapper.unmount();
    }
  });

  test('marked occurrence replaces only that card on return, and 改口 keeps the original expression', () => {
    const firstWater = {
      id: 'water-plain',
      label: '水',
      image: '/symbols/mulberry/water.svg'
    };
    const secondWater = { ...firstWater, vocalization: '水' };
    const action = {
      id: 'dont-want',
      label: '不要',
      image: '/symbols/mulberry/no.svg'
    };
    const output = [firstWater, action, secondWater];
    const onApplyOutput = jest.fn();
    const scrollTo = jest
      .spyOn(window, 'scrollTo')
      .mockImplementation(() => {});
    const wrapper = mount(
      <CommunicationSupportPanel
        boards={SAMPLE_BOARDS}
        output={output}
        onApplyOutput={onApplyOutput}
        onCancelSpeech={jest.fn()}
        onSpeak={jest.fn()}
        onJumpBoard={jest.fn()}
        onPictogramUsed={jest.fn()}
        onChangeSpeechRate={jest.fn()}
        onChangeDisplaySettings={jest.fn()}
        initiallyExpanded
        initialMode="express"
      />
    );
    onApplyOutput.mockClear();
    const click = selector => {
      wrapper
        .find(selector)
        .first()
        .simulate('click');
      wrapper.update();
    };
    function confirmReplacement() {
      click('button.DualClarification__origCard:last-child');
      wrapper.find('.DualClarification__partnerInput').simulate('change', {
        target: { value: '热水、温水还是冷水？' }
      });
      click('.DualClarification__partnerSend');
      expect(wrapper.find('.DualClarification__optCard')).toHaveLength(3);
      expect(loadCommunicationHistory()).toHaveLength(0);
      click('button.DualClarification__optCard[aria-label="温水"]');
      expect(loadCommunicationHistory()).toHaveLength(0);
      click('.DualClarification__keyBtn--yes');
      expect(
        loadCommunicationHistory()[0].output.map(item => item.label)
      ).toEqual(['水', '不要', '温水']);
      expect(
        wrapper.find('.DualClarification__partnerSend').prop('disabled')
      ).toBe(true);
      expect(
        wrapper.find('.DualClarification__partnerMic').prop('disabled')
      ).toBe(true);
    }

    try {
      click('button.CommunicationSupportPanel__clarifyLaunchBtn');
      confirmReplacement();
      click('.DualClarification__overturnBtn');
      expect(loadCommunicationHistory()).toHaveLength(0);
      click('button[aria-label="返回原页面"]');
      expect(onApplyOutput).not.toHaveBeenCalled();

      click('button.CommunicationSupportPanel__clarifyLaunchBtn');
      confirmReplacement();
      click('button[aria-label="返回原页面"]');
      const [replacement] = onApplyOutput.mock.calls[0];
      expect(replacement[0]).toBe(firstWater);
      expect(replacement[1]).toBe(action);
      expect(replacement[2]).toMatchObject({ id: 'water-warm', label: '温水' });
    } finally {
      wrapper.unmount();
      scrollTo.mockRestore();
    }
  });

  test('unmarked voice yields two ordered sentence sequences, and route changes discard late voice', () => {
    let voiceResult;
    const speech = createMockSpeech({
      startListening: jest.fn(callback => {
        voiceResult = callback;
      })
    });
    const onPatientConfirm = jest.fn();
    const onPatientOverturn = jest.fn();
    const wrapper = mount(
      <DualClarificationDialog
        open
        originalItems={[{ id: 'plain', label: '水' }]}
        originalSentence="水"
        boards={SAMPLE_BOARDS}
        speech={speech}
        onPatientConfirm={onPatientConfirm}
        onPatientOverturn={onPatientOverturn}
        onClose={jest.fn()}
      />
    );
    const click = selector => {
      wrapper
        .find(selector)
        .first()
        .simulate('click');
      wrapper.update();
    };
    const speak = text => {
      click('.DualClarification__partnerMic');
      act(() => {
        voiceResult(text);
      });
      wrapper.update();
    };
    try {
      click('.DualClarification__partnerMic');
      const outdated = voiceResult;
      click('.DualClarification__origCard');
      expect(speech.abortListening).toHaveBeenCalled();
      act(() => {
        expect(outdated('看温水，还是不要热水？')).toBe(false);
      });
      expect(wrapper.find('.DualClarification__optCard')).toHaveLength(0);

      click('.DualClarification__wholeBtn');
      speak('看温水，还是不要热水，还是看热水？');
      expect(wrapper.find('.DualClarification__optCard')).toHaveLength(0);
      speak('看温水吗？不要热水呢？');
      const options = wrapper.find('.DualClarification__optCard');
      expect(options).toHaveLength(2);
      const sequenceLabels = card =>
        card.find('.DualClarification__sequenceItem').map(item =>
          item
            .find('span')
            .last()
            .text()
        );
      expect(sequenceLabels(options.at(0))).toEqual(['看', '温水']);
      expect(sequenceLabels(options.at(1))).toEqual(['不要', '热水']);
      expect(options.at(1).find('img')).toHaveLength(2);
      const main = wrapper.find('.DualClarification__main').getDOMNode();
      const keys = wrapper.find('.DualClarification__fourKeys').getDOMNode();
      Object.defineProperties(main, {
        scrollHeight: { value: 1200 },
        clientHeight: { value: 400 }
      });
      let keysTop = 530;
      Object.defineProperties(keys, {
        offsetTop: { get: () => keysTop },
        offsetHeight: { value: 124 }
      });
      click('.DualClarification__flipBtn');
      expect(main.scrollTop).toBe(262);
      keysTop = 700;
      speak('看温水看温水吗？不要热水不要热水呢？');
      expect(wrapper.find('.DualClarification__optCard')).toHaveLength(2);
      expect(main.scrollTop).toBe(432);
      keysTop = 530;
      speak('看温水吗？还是不要热水呢？');
      expect(main.scrollTop).toBe(262);
      click('button.DualClarification__optCard[aria-label="不要热水"]');
      expect(onPatientConfirm).not.toHaveBeenCalled();
      keysTop = 770;
      const offsetTop = jest
        .spyOn(HTMLElement.prototype, 'offsetTop', 'get')
        .mockImplementation(function() {
          return this.classList.contains('DualClarification__overturnBtn')
            ? 530
            : 0;
        });
      try {
        click('.DualClarification__keyBtn--yes');
      } finally {
        offsetTop.mockRestore();
      }
      expect(main.scrollTop).toBe(502);
      expect(onPatientConfirm).toHaveBeenCalledWith(
        expect.objectContaining({
          sentence: '不要热水',
          output: [
            expect.objectContaining({ label: '不要' }),
            expect.objectContaining({ label: '热水' })
          ]
        })
      );
      click('.DualClarification__overturnBtn');
      expect(onPatientOverturn).toHaveBeenCalledWith(
        expect.objectContaining({ reason: 'overturn' })
      );
      expect(wrapper.find('.DualClarification__confirmedBox')).toHaveLength(0);
      expect(
        wrapper.find('.DualClarification__keyBtn--yes').prop('disabled')
      ).toBe(true);
    } finally {
      wrapper.unmount();
    }
  });

  test('whole sentence return backfills the receiver review with its own confirmed record', async () => {
    jest.useFakeTimers();
    const scrollTo = jest
      .spyOn(window, 'scrollTo')
      .mockImplementation(() => {});
    const onApplyOutput = jest.fn();
    const oldEntry = buildReceiverHistoryEntry(
      '水',
      buildReceiverLoopState('水', SAMPLE_BOARDS).reviewItems
    );
    const oldConfirmed = confirmReceiverDraft(
      createReceiverDraft(oldEntry),
      oldEntry
    );
    const wrapper = mount(
      <CommunicationSupportPanel
        boards={SAMPLE_BOARDS}
        output={[]}
        onApplyOutput={onApplyOutput}
        onCancelSpeech={jest.fn()}
        onSpeak={jest.fn()}
        onJumpBoard={jest.fn()}
        onPictogramUsed={jest.fn()}
        onChangeSpeechRate={jest.fn()}
        onChangeDisplaySettings={jest.fn()}
        initiallyExpanded
        initialMode="receive"
      />
    );
    onApplyOutput.mockClear();
    const click = selector => {
      wrapper
        .find(selector)
        .first()
        .simulate('click');
      wrapper.update();
    };

    try {
      act(() => {
        wrapper
          .find('ForwardRef(TextField)#receiver-input')
          .first()
          .prop('onChange')({
          target: { value: '水' }
        });
      });
      wrapper.update();
      await act(async () => {
        click('button.CommunicationSupportPanel__matchButton');
        jest.advanceTimersByTime(500);
      });
      wrapper.update();

      const oldDraft = loadResumableReceiverRecord();
      expect(oldDraft).toMatchObject({
        recordStatus: 'draft',
        inputText: '水'
      });
      const unrelatedDraft = {
        ...oldDraft,
        id: 'other-draft',
        sessionId: 'other-session'
      };
      overwriteReceiverRecords([...loadReceiverRecords(), unrelatedDraft]);
      expect(
        recordReceiverPatientFeedback(oldConfirmed.id, 'not_understood')
      ).toBeTruthy();

      function confirmSentence() {
        click('button.CommunicationSupportPanel__clarifyLaunchBtn');
        wrapper.find('.DualClarification__partnerInput').simulate('change', {
          target: { value: '看温水，还是不要热水？' }
        });
        click('.DualClarification__partnerSend');
        click('button.DualClarification__optCard[aria-label="不要热水"]');
        click('.DualClarification__keyBtn--yes');
      }

      confirmSentence();
      click('.DualClarification__overturnBtn');
      click('button[aria-label="返回原页面"]');
      expect(
        wrapper
          .find('textarea#receiver-input')
          .first()
          .prop('value')
      ).toBe('水');
      expect(loadCommunicationHistory().map(record => record.id)).toEqual([
        oldConfirmed.id
      ]);
      expect(loadResumableReceiverRecord().id).toBe(oldDraft.id);

      confirmSentence();
      click('button[aria-label="返回原页面"]');
      expect(
        wrapper
          .find('textarea#receiver-input')
          .first()
          .prop('value')
      ).toBe('不要热水');
      const [entry] = loadCommunicationHistory();
      expect(entry).toMatchObject({
        direction: 'receive',
        sentence: '不要热水',
        labels: ['不要', '热水']
      });
      expect(
        loadReceiverRecords()
          .find(record => record.id === entry.id)
          .output.map(item => item.label)
      ).toEqual(['不要', '热水']);
      expect(loadResumableReceiverRecord()).toBeNull();
      expect(
        loadResumableReceiverRecord({ sessionId: unrelatedDraft.sessionId }).id
      ).toBe(unrelatedDraft.id);
      expect(loadReceiverRecords().map(record => record.id)).toContain(
        oldConfirmed.id
      );
      expect(
        wrapper
          .find(ReceiverDisplay)
          .first()
          .prop('items')
          .map(item => item.label)
      ).toEqual(['不要', '热水']);
      expect(onApplyOutput).not.toHaveBeenCalled();
    } finally {
      wrapper.unmount();
      scrollTo.mockRestore();
      jest.useRealTimers();
    }
  });

  test('marked receiver display return keeps source tokens aligned and replays the newly confirmed utterance', () => {
    const sourceText = '看水';
    const { reviewItems } = buildReceiverLoopState(sourceText, SAMPLE_BOARDS);
    const source = buildReceiverHistoryEntry(sourceText, reviewItems);
    source.output[0] = { ...source.output[0], vocalization: '瞧一瞧' };
    const sourceRecord = confirmReceiverDraft(
      createReceiverDraft(source),
      source
    );
    recordReceiverPatientFeedback(sourceRecord.id, 'not_understood');
    const onSpeak = jest.fn();
    const scrollTo = jest
      .spyOn(window, 'scrollTo')
      .mockImplementation(() => {});
    const wrapper = mount(
      <CommunicationSupportPanel
        boards={SAMPLE_BOARDS}
        output={[]}
        onApplyOutput={jest.fn()}
        onCancelSpeech={jest.fn()}
        onSpeak={onSpeak}
        onJumpBoard={jest.fn()}
        onPictogramUsed={jest.fn()}
        onChangeSpeechRate={jest.fn()}
        onChangeDisplaySettings={jest.fn()}
        initiallyExpanded
        initialMode="receive"
      />
    );
    const click = selector => {
      wrapper
        .find(selector)
        .first()
        .simulate('click');
      wrapper.update();
    };
    try {
      click('button.CommunicationSupportPanel__receiverFullscreenCta');
      const display = () => wrapper.find(ReceiverDisplay).first();
      expect(display().prop('open')).toBe(true);
      click('button[aria-label="没明白"]');
      display()
        .find('button')
        .filterWhere(button => button.text() === '挑出不懂的图')
        .simulate('click');
      wrapper.update();
      click('button[aria-label="第 2 张：水 没看懂"]');
      display()
        .find('button.CommunicationSupportPanel__clarifyLaunchBtn')
        .simulate('click');
      wrapper.update();
      expect(
        wrapper.find(DualClarificationDialog).prop('initialStuckIndices')
      ).toEqual([1]);
      wrapper.find('.DualClarification__partnerInput').simulate('change', {
        target: { value: '温水还是热水' }
      });
      click('.DualClarification__partnerSend');
      click('button.DualClarification__optCard[aria-label="温水"]');
      click('.DualClarification__keyBtn--yes');

      onSpeak.mockClear();
      click('button[aria-label="返回原页面"]');
      expect(onSpeak).not.toHaveBeenCalled();
      expect(display().prop('open')).toBe(true);
      expect(display().prop('speechText')).toBe('看 温水');
      expect(display().prop('onConfirmPlayback')).toBeNull();
      expect(display().text()).not.toContain('请伙伴辅助解释');
      expect(loadResumableReceiverRecord()).toBeNull();
      const [entry] = loadCommunicationHistory();
      expect(entry.output[0].vocalization).toBe('瞧一瞧');
      expect(
        buildReceiverHistoryPlayback(entry).items.map(item => item.image)
      ).toEqual(['/symbols/mulberry/look.svg', '/symbols/mulberry/water.svg']);
      click('button[aria-label="再说一次"]');
      expect(onSpeak).toHaveBeenCalledTimes(1);
      expect(onSpeak).toHaveBeenCalledWith('瞧一瞧 温水', expect.any(Function));
    } finally {
      wrapper.unmount();
      scrollTo.mockRestore();
    }
  });

  test('P1-02 & Benchmark #2 & #3 & P1-07: ReceiverDisplay restores repair/marked/mode/scroll after returning from DualClarify, adds 180-deg flip, hides Share when hideShare=true, and pairs icons on all statuses', () => {
    const items = [
      {
        id: 'look',
        label: '看',
        image: '/symbols/mulberry/look.svg',
        attribution: {
          provider: 'opensymbols',
          originalId: 'mulberry:look',
          name: 'OpenSymbols / mulberry',
          license: 'CC BY-SA 2.0 UK',
          licenseUrl: 'https://creativecommons.org/licenses/by-sa/2.0/uk/',
          author: 'Mulberry Symbols',
          authorUrl: 'https://mulberrysymbols.org/',
          sourceUrl: 'https://www.opensymbols.org/symbols/mulberry/look',
          repoKey: 'mulberry'
        }
      },
      { id: 'water', label: '水', image: '/symbols/mulberry/water.svg' }
    ];
    let capturedClarify = null;
    const wrapper = mount(
      <ReceiverDisplay
        open
        hideShare
        title="大字给 TA 看"
        items={items}
        speechText="看水"
        feedbackQuestion="你明白了吗？"
        understoodLabel="明白了"
        notUnderstoodLabel="没明白"
        repeatRequestedLabel="再说一次"
        onClose={jest.fn()}
        onFeedback={jest.fn()}
        onRepairScope={jest.fn()}
        onReplay={jest.fn()}
        onShare={jest.fn(() => Promise.resolve({ ok: true }))}
        onOpenClarify={payload => {
          capturedClarify = payload;
        }}
      />
    );
    try {
      // Benchmark #3: Share entry is completely absent from patient full-screen when hideShare=true
      expect(
        wrapper.find('.CommunicationSupportPanel__displayShare')
      ).toHaveLength(0);
      expect(wrapper.find('button[aria-label="分享整句"]')).toHaveLength(0);

      // P1-07: Non-segmentable status and attribution summary BOTH have SVG icons
      expect(
        wrapper.find('.CommunicationSupportPanel__reading p[role="status"] svg')
          .length
      ).toBeGreaterThan(0);
      expect(
        wrapper.find(
          '.CommunicationSupportPanel__displayAttribution summary svg'
        ).length
      ).toBeGreaterThan(0);

      // Benchmark #2: 180-degree flip button toggles flip on display surface
      const flipBtn = wrapper.find('button[aria-label="面对面翻转展示"]');
      expect(flipBtn).toHaveLength(1);
      expect(flipBtn.prop('aria-pressed')).toBe(false);
      flipBtn.simulate('click');
      wrapper.update();
      const flippedViewport = wrapper.find(
        'div.CommunicationSupportPanel__displayViewport--flipped'
      );
      expect(flippedViewport).toHaveLength(1);
      expect(
        flippedViewport.find('.CommunicationSupportPanel__originalText')
      ).toHaveLength(1);
      expect(
        flippedViewport.find('.CommunicationSupportPanel__displayOverlay')
      ).toHaveLength(1);
      expect(
        flippedViewport.find('.CommunicationSupportPanel__displayFeedback')
      ).toHaveLength(1);

      // Mark 2nd card and open DualClarify -> captures viewSnapshot
      wrapper.find('button[aria-label="没明白"]').simulate('click');
      wrapper
        .find('button')
        .filterWhere(n => n.text() === '挑出不懂的图')
        .simulate('click');
      wrapper.find('button[aria-label="第 2 张：水 没看懂"]').simulate('click');
      wrapper.update();
      wrapper
        .find('.CommunicationSupportPanel__clarifyLaunchBtn')
        .simulate('click');

      expect(capturedClarify).toEqual(
        expect.objectContaining({
          source: 'rxDisplay',
          sentence: '看水',
          preMarked: [1],
          viewSnapshot: expect.objectContaining({
            repairMode: 'local',
            marked: [1],
            flipped: true
          })
        })
      );

      // P1-02: Suspending & returning with initialViewState restores local repair mode, marked=[1], and flip!
      wrapper.setProps({ open: false });
      wrapper.update();
      wrapper.setProps({
        open: true,
        initialViewState: capturedClarify.viewSnapshot
      });
      wrapper.update();
      expect(
        wrapper
          .find('button[aria-label="第 2 张：水 没看懂"]')
          .prop('aria-pressed')
      ).toBe(true);
      expect(
        wrapper.find('div.CommunicationSupportPanel__displayViewport--flipped')
      ).toHaveLength(1);
    } finally {
      wrapper.unmount();
    }
  });

  test('Benchmark #1 & #3 & P1-04: ReceiverLoopPanel puts Hero Voice Button first with 1-row input, blocks 81-char matching (allows 80), defers IME match, and hosts caregiver-only private share preview', async () => {
    jest.useFakeTimers();
    const onEmergency = jest.fn();
    const onCancelSpeech = jest.fn();
    const onShareReceiver = jest.fn(() =>
      Promise.resolve({ ok: true, message: '分享完成' })
    );
    const speech = createMockSpeech();
    const wrapper = mount(
      <ReceiverLoopPanel
        simplified
        boards={SAMPLE_BOARDS}
        speech={speech}
        onApplyOutput={jest.fn()}
        onJumpBoard={jest.fn()}
        onCancelSpeech={onCancelSpeech}
        onEmergency={onEmergency}
        onShareReceiver={onShareReceiver}
        onOpenClarify={jest.fn()}
      />
    );
    try {
      // Benchmark #1: Hero voice button is rendered FIRST above 1-row input, no redundant "改用打字", no "虚词自动保留" jargon
      const heroVoice = wrapper.find(
        'button.CommunicationSupportPanel__voiceButton--hero'
      );
      expect(heroVoice).toHaveLength(1);
      expect(heroVoice.text()).toContain('按一下，对着说');
      expect(
        wrapper.find('.CommunicationSupportPanel__typingButton')
      ).toHaveLength(0);
      expect(wrapper.text()).not.toContain('虚词自动保留');
      expect(wrapper.find('[data-testid="receiver-sticky-sos"]')).toHaveLength(
        1
      );
      wrapper.setProps({ externalEmergencyEntry: true });
      expect(wrapper.find('[data-testid="receiver-sticky-sos"]')).toHaveLength(
        0
      );
      expect(
        wrapper.find('.CommunicationSupportPanel__rxStickyHead--inline')
      ).toHaveLength(1);
      wrapper.setProps({ externalEmergencyEntry: false });
      expect(wrapper.find('.CommunicationSupportPanel__example')).toHaveLength(
        0
      );

      // P1-04: 81 chars retains full text AND clicking match does NOT trigger review results
      const text81 = '水'.repeat(81);
      act(() => {
        wrapper
          .find('ForwardRef(TextField)#receiver-input')
          .first()
          .prop('onChange')({ target: { value: text81 } });
      });
      wrapper.update();
      expect(wrapper.find('textarea#receiver-input').prop('value')).toBe(
        text81
      );
      expect(wrapper.find('[data-testid="receiver-char-count"]').text()).toBe(
        '81 / 80'
      );
      act(() => {
        wrapper
          .find('button.CommunicationSupportPanel__matchButton')
          .first()
          .simulate('click');
        jest.runAllTimers();
      });
      wrapper.update();
      expect(wrapper.find('.CommunicationSupportPanel__results')).toHaveLength(
        0
      );

      // P1-04: 80 chars succeeds and enters review
      const text80 = '水'.repeat(80);
      act(() => {
        wrapper
          .find('ForwardRef(TextField)#receiver-input')
          .first()
          .prop('onChange')({ target: { value: text80 } });
      });
      wrapper.update();
      expect(wrapper.find('[data-testid="receiver-char-count"]').text()).toBe(
        '80 / 80'
      );
      await act(async () => {
        wrapper
          .find('button.CommunicationSupportPanel__matchButton')
          .first()
          .simulate('click');
        jest.runAllTimers();
        await Promise.resolve();
      });
      wrapper.update();
      expect(wrapper.find('.CommunicationSupportPanel__results')).toHaveLength(
        1
      );

      // P1-04: IME composition defers match until compositionEnd with committed text
      act(() => {
        wrapper
          .find('ForwardRef(TextField)#receiver-input')
          .first()
          .prop('onChange')({ target: { value: '看爸爸' } });
      });
      wrapper.update();
      const inputProps = wrapper
        .find('ForwardRef(TextField)#receiver-input')
        .first()
        .prop('inputProps');
      act(() => {
        inputProps.onCompositionStart();
        wrapper
          .find('button.CommunicationSupportPanel__matchButton')
          .first()
          .simulate('click');
        jest.runAllTimers();
      });
      wrapper.update();
      // Still idle because IME is composing
      expect(wrapper.find('.CommunicationSupportPanel__results')).toHaveLength(
        0
      );

      await act(async () => {
        inputProps.onCompositionEnd({ currentTarget: { value: '看爸爸' } });
        jest.runAllTimers();
        await Promise.resolve();
      });
      wrapper.update();
      expect(wrapper.find('.CommunicationSupportPanel__results')).toHaveLength(
        1
      );

      // Benchmark #3: Caregiver share preview lives in ReceiverLoopPanel review area with default-hidden private image
      wrapper
        .find('button[aria-label="分享整句"]')
        .first()
        .simulate('click');
      wrapper.update();
      expect(
        wrapper.find('.CommunicationSupportPanel__caregiverShare')
      ).toHaveLength(1);
      expect(
        wrapper.find('.CommunicationSupportPanel__privatePlaceholder').text()
      ).toContain('私图隐藏');
      expect(
        wrapper.find(
          '.CommunicationSupportPanel__caregiverShare img[src^="data:image/"]'
        )
      ).toHaveLength(0);
      // And ReceiverDisplay passed hideShare=true so elderly full-screen has zero share UI
      expect(
        wrapper
          .find(ReceiverDisplay)
          .first()
          .prop('hideShare')
      ).toBe(true);
    } finally {
      wrapper.unmount();
      jest.useRealTimers();
    }
  });

  test('P1-07: EmergencyCommunicationDialog renders visible SVG fallback when emergency pictogram fails to load', () => {
    const original = window.speechSynthesis;
    window.speechSynthesis = { getVoices: () => [{ lang: 'zh-CN' }] };
    const wrapper = mount(
      <EmergencyCommunicationDialog
        open
        onClose={jest.fn()}
        onSpeak={jest.fn()}
        onStop={jest.fn()}
        onConfirm={jest.fn()}
      />
    );
    try {
      wrapper
        .find('[data-emergency-phrase="help"]')
        .first()
        .simulate('click');
      wrapper.update();

      // Trigger onError on both the big display image and the grid tile image
      wrapper
        .find('img.CommunicationSupportPanel__emergencyDisplayPictogram')
        .simulate('error');
      wrapper
        .find(
          '[data-emergency-phrase="help"] img.CommunicationSupportPanel__emergencyPictogram'
        )
        .first()
        .simulate('error');
      wrapper.update();

      expect(
        wrapper.find(
          '.CommunicationSupportPanel__emergencyDisplay svg.CommunicationSupportPanel__emergencyFallbackIcon'
        )
      ).toHaveLength(1);
      expect(
        wrapper.find(
          '[data-emergency-phrase="help"] svg.CommunicationSupportPanel__emergencyFallbackIcon'
        )
      ).toHaveLength(1);
    } finally {
      wrapper.unmount();
      window.speechSynthesis = original;
    }
  });

  test('P1-07 & P1-02 & P2-01: CommunicationPlaybackDialog renders icons on candidate header/page counter, supports 180-deg flip, and restores candidate view after DualClarify', () => {
    const onOpenDualClarify = jest.fn();
    const candidates = [{ text: '我想喝热水。' }, { text: '我想喝温水。' }];
    const wrapper = mount(
      <CommunicationPlaybackDialog
        open
        candidates={candidates}
        initialCandidateView={{ paged: true, pageIndex: 1, scrollLeft: 0 }}
        isSpeaking={false}
        statusLabel="就绪"
        replayLabel="播报整句"
        doneLabel="返回"
        onReplay={jest.fn()}
        onOpenDualClarify={onOpenDualClarify}
        onClose={jest.fn()}
      />
    );
    try {
      expect(
        wrapper.find('#communication-candidate-preview-title svg').length
      ).toBeGreaterThan(0);
      expect(
        wrapper.find('.CommunicationSupportPanel__candidatePreviewPagePos svg')
          .length
      ).toBeGreaterThan(0);
      expect(
        wrapper
          .find('.CommunicationSupportPanel__candidatePreviewPagePos')
          .text()
      ).toContain('2 / 2');

      wrapper
        .find('.CommunicationSupportPanel__clarifyLaunchBtn')
        .simulate('click');
      expect(onOpenDualClarify).toHaveBeenCalledWith(
        expect.objectContaining({ paged: true, pageIndex: 1 })
      );
    } finally {
      wrapper.unmount();
    }

    // Playback mode 180-deg flip
    const playback = mount(
      <CommunicationPlaybackDialog
        open
        item={{
          sentence: '我想喝温水。',
          output: [{ id: 'water', label: '温水', image: '' }]
        }}
        isSpeaking={false}
        statusLabel="就绪"
        replayLabel="播报整句"
        doneLabel="返回"
        onReplay={jest.fn()}
        onStop={jest.fn()}
        onClose={jest.fn()}
      />
    );
    try {
      playback.find('button[aria-label="面对面翻转展示"]').simulate('click');
      playback.update();
      expect(
        playback
          .find('.CommunicationSupportPanel__playbackCard')
          .hasClass('is-flipped')
      ).toBe(true);
    } finally {
      playback.unmount();
    }
  });

  test('Wave 12-Fix: DualClarificationDialog auto-scrolls confirmedBox above bottom partner bar and assigns unique IDs across consecutive text-only slot replacements', () => {
    useCommunicationSpeechRecognition.mockReturnValue({
      isAvailable: false,
      isListening: false,
      startListening: jest.fn(),
      stopListening: jest.fn()
    });

    const originalItems = [
      { id: 'me', label: '我', image: '/me.svg' },
      { id: 'item1', label: '苹果', image: '/apple.svg' },
      { id: 'item2', label: '水', image: '/water.svg' }
    ];

    const wrapper = mount(
      <DualClarificationDialog
        open
        sessionId="w12-fix-session"
        source="express"
        originalItems={originalItems}
        originalSentence="我 苹果 水"
        boards={[]}
        onPatientConfirm={jest.fn()}
        onClose={jest.fn()}
      />
    );

    try {
      const mainNode = wrapper.find('.DualClarification__main').getDOMNode();
      Object.defineProperty(mainNode, 'clientHeight', {
        configurable: true,
        value: 460
      });
      mainNode.scrollTop = 0;

      // Round 1: mark slot 1 stuck and replace with unpictured text card "无花果"
      wrapper
        .find('.DualClarification__origCard')
        .at(1)
        .simulate('click');
      wrapper
        .find('.DualClarification__partnerInput')
        .simulate('change', { target: { value: '无花果 还是 香蕉' } });
      wrapper.find('.DualClarification__partnerSend').simulate('click');
      wrapper.update();

      const firstRoundOptId = wrapper
        .find('.DualClarification__optCard')
        .at(0)
        .key();
      wrapper
        .find('.DualClarification__optCard')
        .at(0)
        .simulate('click');

      // Mock confirmedBox layout extending below 460px visible height when mounted
      const origCreateElement = document.createElement.bind(document);
      const createSpy = jest
        .spyOn(document, 'createElement')
        .mockImplementation((tagName, options) => {
          const el = origCreateElement(tagName, options);
          if (tagName === 'div') {
            Object.defineProperty(el, 'offsetTop', {
              configurable: true,
              get() {
                return el.classList &&
                  el.classList.contains('DualClarification__confirmedBox')
                  ? 360
                  : 0;
              }
            });
            Object.defineProperty(el, 'offsetHeight', {
              configurable: true,
              get() {
                return el.classList &&
                  el.classList.contains('DualClarification__confirmedBox')
                  ? 170
                  : 0;
              }
            });
          }
          return el;
        });

      try {
        wrapper.find('.DualClarification__keyBtn--yes').simulate('click');
        wrapper.update();
      } finally {
        createSpy.mockRestore();
      }

      expect(wrapper.find('.DualClarification__confirmedBox')).toHaveLength(1);
      // safeBottom = 360 + 170 + 20 = 550 > 460 -> scrollTop advances to 90 so confirmedBox clears partnerBar
      expect(mainNode.scrollTop).toBe(90);

      // Overturn and run Round 2 on slot 2: text-only option IDs must not collide with Round 1
      wrapper.find('.DualClarification__overturnBtn').simulate('click');
      wrapper
        .find('.DualClarification__origCard')
        .at(2)
        .simulate('click');
      wrapper
        .find('.DualClarification__partnerInput')
        .simulate('change', { target: { value: '胸痛 还是 背痛' } });
      wrapper.find('.DualClarification__partnerSend').simulate('click');
      wrapper.update();

      const secondRoundOptId = wrapper
        .find('.DualClarification__optCard')
        .at(0)
        .key();
      expect(secondRoundOptId).not.toBe(firstRoundOptId);
    } finally {
      wrapper.unmount();
    }
  });

  test('Wave 13F: DualClarificationDialog collapses partner bar in flipped/confirmed modes, provides 用这句返回 primary CTA, and guards confirmed records', () => {
    const fs = require('fs');
    const path = require('path');
    const css = require('postcss').parse(
      fs.readFileSync(
        path.join(__dirname, 'CommunicationSupportPanel.css'),
        'utf8'
      )
    );
    const optTagDecls = {};
    const optCardCompactDecls = {};
    css.walkRules(rule => {
      if (
        rule.parent.type === 'root' &&
        rule.selectors.includes('.DualClarification__optTag')
      ) {
        rule.walkDecls(({ prop, value }) => {
          optTagDecls[prop] = value;
        });
      }
      if (
        rule.parent.params === '(max-width: 400px)' &&
        rule.selectors.includes('.DualClarification__optCard')
      ) {
        rule.walkDecls(({ prop, value }) => {
          optCardCompactDecls[prop] = value;
        });
      }
    });
    expect(optTagDecls['z-index']).toBe('2');
    expect(optCardCompactDecls).toMatchObject({
      'font-size': '14px',
      padding: '14px 4px 8px'
    });

    const onClose = jest.fn();
    const onCancelSpeech = jest.fn();
    const onPatientConfirm = jest.fn();
    const onPatientOverturn = jest.fn();
    const wrapper = mount(
      <DualClarificationDialog
        open
        sessionId="w13f-clarify"
        source="express"
        originalItems={[
          { id: 'me', label: '我', image: '/me.svg' },
          { id: 'water', label: '水', image: '/water.svg' }
        ]}
        originalSentence="我 水"
        boards={[]}
        onCancelSpeech={onCancelSpeech}
        onPatientConfirm={onPatientConfirm}
        onPatientOverturn={onPatientOverturn}
        onClose={onClose}
      />
    );
    try {
      // Initially expanded
      expect(
        wrapper.find('.DualClarification__partnerBar').prop('data-collapsed')
      ).toBe('false');

      // Marking a stuck slot activates 5-mode session; flipping even before partner contrast input collapses partner bar (S3)
      wrapper
        .find('.DualClarification__origCard')
        .at(1)
        .simulate('click');
      wrapper.find('button[aria-label="面对面翻转患者视图"]').simulate('click');
      wrapper.update();
      expect(
        wrapper.find('.DualClarification__partnerBar').prop('data-collapsed')
      ).toBe('true');

      // Flip back, enter 2 partner contrast options, and flip again -> partner bar collapses with single canonical topbar stop button (S1)
      wrapper.find('button[aria-label="面对面翻转患者视图"]').simulate('click');
      wrapper
        .find('.DualClarification__partnerInput')
        .simulate('change', { target: { value: '温水 还是 热水' } });
      wrapper.find('.DualClarification__partnerSend').simulate('click');
      wrapper.find('button[aria-label="面对面翻转患者视图"]').simulate('click');
      wrapper.update();

      expect(
        wrapper.find('.DualClarification__partnerBar').prop('data-collapsed')
      ).toBe('true');
      expect(
        wrapper.find('.DualClarification__partnerBar').hasClass('is-collapsed')
      ).toBe(true);
      expect(wrapper.find('.DualClarification__partnerStopBtn')).toHaveLength(
        0
      );
      wrapper
        .find('button[data-testid="dual-clarify-stop-speech"]')
        .simulate('click');
      expect(onCancelSpeech).toHaveBeenCalled();

      // Expand & re-collapse works cleanly
      wrapper.find('.DualClarification__partnerToggleBtn').simulate('click');
      wrapper.update();
      expect(
        wrapper.find('.DualClarification__partnerBar').prop('data-collapsed')
      ).toBe('false');
      wrapper.find('.DualClarification__partnerCollapseBtn').simulate('click');
      wrapper.update();
      expect(
        wrapper.find('.DualClarification__partnerBar').prop('data-collapsed')
      ).toBe('true');

      // Pick option 0 & confirm -> partner bar stays collapsed, top back shows 完成返回,
      // 不对/换别的 are disabled, and 用这句返回 is prominent and invokes onClose
      wrapper
        .find('.DualClarification__optCard')
        .at(0)
        .simulate('click');
      wrapper.find('.DualClarification__keyBtn--yes').simulate('click');
      wrapper.update();

      expect(onPatientConfirm).toHaveBeenCalledTimes(1);
      expect(
        wrapper.find('.DualClarification__partnerBar').prop('data-collapsed')
      ).toBe('true');
      expect(wrapper.find('button[aria-label="返回原页面"]').text()).toContain(
        '完成返回'
      );
      expect(
        wrapper.find('.DualClarification__keyBtn--no').prop('disabled')
      ).toBe(true);
      expect(
        wrapper.find('.DualClarification__keyBtn--other').prop('disabled')
      ).toBe(true);

      const returnBtn = wrapper.find('.DualClarification__returnConfirmBtn');
      expect(returnBtn).toHaveLength(1);
      expect(returnBtn.text()).toContain('用这句返回');
      returnBtn.simulate('click');
      expect(onClose).toHaveBeenCalledTimes(1);
      expect(onPatientOverturn).not.toHaveBeenCalled();
    } finally {
      wrapper.unmount();
    }
  });
});
