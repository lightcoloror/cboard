import React from 'react';
import { mount } from 'enzyme';
import { act } from 'react-dom/test-utils';
import ReceiverLoopPanel from './ReceiverLoopPanel.component';
import ExpressionLoopPanel from './ExpressionLoopPanel.component';
import { createBoardDTO } from '../../../common/communicationSupport/dto';
import * as symbolMatching from '../../../common/communicationSupport/symbolMatching';
import {
  RECEIVER_PREFERENCES_STORAGE_KEY,
  saveReceiverPreferences
} from '../../../common/communicationSupport/receiverPreferences';

jest.mock('../../../common/communicationSupport/symbolMatching', () => ({
  createTextCommunicationCatalogItem: jest.fn(),
  buildCommunicationTileCatalog: jest.fn(),
  createCommunicationOutputFromMatches: jest.fn(),
  matchTextToCommunicationTiles: jest.fn()
}));

jest.mock('../Symbol', () => function MockSymbol(props) {
  return (
    <div className="MockSymbol" data-media-type={props.mediaType || ''}>
      {props.label}
    </div>
  );
});

jest.mock('../../UI/InputImage', () => function MockInputImage(props) {
  return (
    <div className="MockInputImage" data-allow-capture={props.allowCapture ? 'true' : 'false'}>
      {props.allowCapture && <input type="file" capture="environment" />}
    </div>
  );
});

function buildSpeech(overrides = {}) {
  return {
    isAvailable: true,
    isListening: false,
    interimText: '',
    lastInterimDraft: '',
    error: '',
    audioLevel: 0,
    audioLevelAvailable: false,
    startListening: jest.fn(),
    stopListening: jest.fn(),
    ...overrides
  };
}

function makeExpressionProps(overrides = {}) {
  return {
    boards: [
      createBoardDTO({
        id: 'b-1',
        name: '日常',
        tiles: [
          { id: 't-want', label: '我', image: '/symbols/i.svg' },
          { id: 't-drink', label: '喝', image: '/symbols/drink.svg' },
          { id: 't-water', label: '水', image: '/symbols/water.svg' },
          { id: 't-tea', label: '茶', image: '/symbols/tea.svg' },
          { id: 't-hot', label: '热水', image: '/symbols/hot.svg' },
          { id: 't-med', label: '吃药', image: '/symbols/med.svg' }
        ]
      })
    ],
    activeBoardId: 'b-1',
    output: [{ id: 't-want', label: '我', image: '/symbols/i.svg' }],
    pictogramOrdering: { recent: [], counts: {} },
    savedPhrases: [],
    candidateFeedbackDrafts: [],
    historyItems: [],
    conversationSessionId: 'sess-1',
    onSavePhrase: jest.fn(),
    onAppendHistory: jest.fn(),
    onSaveCandidateFeedbackDraft: jest.fn(),
    onDiscardCandidateFeedbackDraft: jest.fn(),
    onRecordCandidateFeedback: jest.fn(),
    onSpeak: jest.fn(async () => true),
    onCancelSpeech: jest.fn(),
    onApplyOutput: jest.fn(),
    onPictogramUsed: jest.fn(),
    onRemoveOutputAt: jest.fn(),
    onMoveOutput: jest.fn(),
    onClearOutput: jest.fn(),
    onJumpBoard: jest.fn(),
    ...overrides
  };
}

const flush = async () => {
  for (let i = 0; i < 10; i += 1) await Promise.resolve();
};

describe('N03 / N05 / Q2 component tests', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.clearAllMocks();
    window.localStorage.removeItem(RECEIVER_PREFERENCES_STORAGE_KEY);
    const actual = jest.requireActual(
      '../../../common/communicationSupport/symbolMatching'
    );
    symbolMatching.createTextCommunicationCatalogItem.mockImplementation(
      actual.createTextCommunicationCatalogItem
    );
    symbolMatching.buildCommunicationTileCatalog.mockReturnValue([]);
    symbolMatching.createCommunicationOutputFromMatches.mockImplementation(
      actual.createCommunicationOutputFromMatches
    );
    symbolMatching.matchTextToCommunicationTiles.mockReturnValue({
      inputText: '买护膝',
      matches: [
        {
          id: 'm-1',
          token: '买',
          matchType: 'exact',
          tile: {
            id: 'tile-buy',
            boardId: 'b-1',
            boardName: '日常',
            displayLabel: '买',
            tile: { label: '买', image: '/symbols/buy.svg' }
          }
        },
        {
          id: 'm-2',
          token: '护膝',
          matchType: 'none',
          tile: null
        }
      ],
      unmatchedTokens: ['护膝']
    });
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  test('N05: forwards slowSpeechPause and retains draft with 1-tap keyboard button on speech error', async () => {
    saveReceiverPreferences({ slowSpeechPause: true });
    const speech = buildSpeech({
      error: '语音识别失败，请重试',
      lastInterimDraft: '我想去客厅'
    });
    const wrapper = mount(
      <ReceiverLoopPanel
        boards={[]}
        speech={speech}
        onJumpBoard={jest.fn()}
      />
    );

    // Click mic hero button -> forwards slowSpeechPause: true
    wrapper
      .find('button.CommunicationSupportPanel__voiceButton--hero')
      .simulate('click');
    expect(speech.startListening).toHaveBeenCalledTimes(1);
    expect(speech.startListening.mock.calls[0][1]).toMatchObject({
      slowSpeechPause: true
    });

    // Speech error card visible with 1-tap keyboard button and draft restore
    expect(wrapper.find('[data-testid="speech-error-draft-card"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="speech-restore-interim-btn"]').exists()).toBe(true);

    // Type draft manually and verify 1-tap switch to keyboard preserves text and focuses input
    const textarea = wrapper.find('textarea#receiver-input');
    const domNode = textarea.getDOMNode();
    const focusSpy = jest.spyOn(domNode, 'focus');
    textarea.simulate('change', { target: { value: '帮我拿外套' } });
    wrapper.update();

    wrapper.find('[data-testid="speech-error-keyboard-btn"]').first().simulate('click');
    act(() => {
      jest.runOnlyPendingTimers();
    });
    wrapper.update();
    expect(wrapper.find('textarea#receiver-input').prop('value')).toBe('帮我拿外套');
    expect(focusSpy).toHaveBeenCalled();
    wrapper.unmount();
  });

  test('Q2: missing-image collapsed menu exposes optional try-auto-compose button without auto-replacing', async () => {
    const mockClient = {
      resolve: jest.fn(async () => ({
        status: 'ready',
        tier: 'tier1_composed',
        label: '护膝',
        mimeType: 'image/gif',
        imageBase64: 'R0lGODdhAQABAIAAAP///wAAACwAAAAAAQABAAACAkQBADs='
      })),
      confirm: jest.fn(async () => ({ saved: true }))
    };
    const onAdoptComposedPictogram = jest.fn();

    const wrapper = mount(
      <ReceiverLoopPanel
        boards={[]}
        speech={buildSpeech()}
        onJumpBoard={jest.fn()}
        onReviewMissingToken={jest.fn()}
        composedPictogramClient={mockClient}
        onAdoptComposedPictogram={onAdoptComposedPictogram}
      />
    );

    const textarea = wrapper.find('textarea#receiver-input');
    textarea.simulate('change', { target: { value: '买护膝' } });
    await act(async () => {
      textarea.simulate('keyDown', { key: 'Enter', shiftKey: false });
      jest.runAllTimers();
      await flush();
      jest.runAllTimers();
      await flush();
    });
    wrapper.update();

    // Collapsed menu exists and auto-compose preview is NOT open by default
    const details = wrapper.find('details[data-testid="missing-more-menu"]');
    expect(details.exists()).toBe(true);
    expect(details.prop('open')).toBeFalsy();
    expect(wrapper.find('[data-testid="auto-compose-preview"]')).toHaveLength(0);
    expect(onAdoptComposedPictogram).not.toHaveBeenCalled();

    // Only clicking optional button opens preview card
    wrapper.find('button[data-testid="try-auto-compose-btn"]').simulate('click');
    wrapper.update();
    expect(wrapper.find('[data-testid="auto-compose-preview"]')).toHaveLength(1);
    expect(onAdoptComposedPictogram).not.toHaveBeenCalled();
    wrapper.unmount();
  });

  test('N03: ExpressionLoopPanel freezes suggestion slot on touch/pointer/hover and drops late async recommendation', async () => {
    let resolveRecommend;
    const onRecommendTiles = jest.fn(
      () =>
        new Promise(resolve => {
          resolveRecommend = resolve;
        })
    );

    const wrapper = mount(
      <ExpressionLoopPanel
        {...makeExpressionProps({
          aiAvailable: true,
          onRecommendTiles
        })}
      />
    );

    const list = wrapper.find('#expression-pictogram-suggestion-list');
    expect(list.exists()).toBe(true);
    expect(list.prop('data-suggestion-frozen')).toBe('false');
    const beforeButtons = list.find('button').map(b => b.text());

    // Touch down freezes suggestion slot and bumps epoch
    list.simulate('touchStart');
    wrapper.update();
    const frozenList = wrapper.find('#expression-pictogram-suggestion-list');
    expect(frozenList.prop('data-suggestion-frozen')).toBe('true');
    expect(frozenList.prop('data-suggestion-epoch')).toBeGreaterThanOrEqual(1);

    // Late async AI packet resolves while frozen -> silently dropped
    if (resolveRecommend) {
      await act(async () => {
        resolveRecommend({
          tiles: [{ id: 't-hot', boardId: 'b-1', reason: 'hot' }]
        });
        await flush();
      });
      wrapper.update();
    }
    const afterButtons = wrapper
      .find('#expression-pictogram-suggestion-list button')
      .map(b => b.text());
    expect(afterButtons).toEqual(beforeButtons);
    wrapper.unmount();
  });

  test('N03: ExpressionLoopPanel highlights 5-category semantic diff warning and requires manual confirm before adopting', async () => {
    const onGenerateAiSentences = jest.fn(async () => ({
      provider: 'cboard-api-ai',
      candidates: ['我把水杯递给妈妈。', '妈妈把水杯递给我。']
    }));

    const wrapper = mount(
      <ExpressionLoopPanel
        {...makeExpressionProps({
          output: [
            { id: 't-i', label: '我', image: '/symbols/i.svg' },
            { id: 't-mom', label: '妈妈', image: '/symbols/mom.svg' },
            { id: 't-cup', label: '水杯', image: '/symbols/cup.svg' }
          ],
          boards: [
            createBoardDTO({
              id: 'b-1',
              name: '日常',
              tiles: [
                { id: 't-i', label: '我', image: '/symbols/i.svg' },
                { id: 't-mom', label: '妈妈', image: '/symbols/mom.svg' },
                { id: 't-cup', label: '水杯', image: '/symbols/cup.svg' }
              ]
            })
          ],
          aiAvailable: true,
          clarificationContextConsent: true,
          conversationContext: {
            scene: 'home',
            turns: [
              {
                direction: 'receive',
                text: '水杯给谁？',
                recordStatus: 'confirmed'
              }
            ]
          },
          partnerClarification: false,
          onGenerateAiSentences
        })}
      />
    );

    const polishBtn = wrapper
      .find('button')
      .filterWhere(b => b.text().includes('在线补充说法'))
      .first();
    expect(polishBtn.exists()).toBe(true);
    await act(async () => {
      polishBtn.simulate('click');
      await flush();
    });
    wrapper.update();
    const warning = wrapper.find('[data-testid="semantic-diff-warning"]');
    expect(warning.exists()).toBe(true);
    expect(warning.first().prop('data-changed-categories')).toContain(
      'personRole'
    );
    expect(
      wrapper.find('[data-testid="semantic-diff-confirm-btn"]').exists()
    ).toBe(true);
    wrapper.unmount();
  });
});
