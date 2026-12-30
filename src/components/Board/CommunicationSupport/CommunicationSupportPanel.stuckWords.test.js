import React from 'react';
import { mount } from 'enzyme';
import { act } from 'react-dom/test-utils';
import CommunicationSupportPanel from './CommunicationSupportPanel.component';
import ReceiverLoopPanel from './ReceiverLoopPanel.component';
import {
  createReceiverDraft,
  loadMissingTokens,
  overwriteCommunicationHistory,
  overwriteReceiverRecords
} from '../../../common/communicationSupport/localData';
import {
  buildReceiverHistoryEntry,
  buildReceiverLoopState
} from '../../../common/communicationSupport/receiverPipeline';
import {
  getTopStuckWords,
  loadStuckWordsState
} from '../../../common/communicationSupport/stuckWordsTracker';
import { useCommunicationSpeechRecognition } from '../../../common/communicationSupport/communicationSpeech';

jest.mock('../../UI/BackButton', () => () => null);
jest.mock('../Symbol', () => {
  return function MockSymbol(props) {
    return <span data-symbol-label={props.label}>{props.label}</span>;
  };
});
jest.mock('../../../common/communicationSupport/communicationSpeech', () => ({
  useCommunicationSpeechRecognition: jest.fn()
}));

const SAMPLE_BOARDS = [
  {
    id: 'care-basic',
    name: '日常照护',
    tiles: [
      { id: 't-want', label: '想', image: '/symbols/mulberry/want.svg' },
      { id: 't-water', label: '喝水', image: '/symbols/mulberry/water.svg' }
    ]
  }
];

describe('CommunicationSupportPanel pre-marked clarification and missing-picture stuck word hooks', () => {
  let wrapper = null;

  beforeEach(() => {
    window.localStorage.clear();
    overwriteCommunicationHistory([]);
    overwriteReceiverRecords([]);
    useCommunicationSpeechRecognition.mockReturnValue({
      isAvailable: false,
      isListening: false,
      interimText: '',
      error: '',
      startListening: jest.fn(),
      stopListening: jest.fn(),
      abortListening: jest.fn()
    });
  });

  afterEach(() => {
    if (wrapper) {
      wrapper.unmount();
      wrapper = null;
    }
  });

  test('records preMarked cards once without double-counting inside DualClarificationDialog, and records missing pictures', () => {
    const clarifyRequest = {
      source: 'rxDisplay',
      items: [
        { id: 'r0', label: '今天' },
        { id: 'r1', label: '调低床头' },
        { id: 'r2', label: '休息' }
      ],
      sentence: '今天 调低床头 休息',
      preMarked: [1]
    };

    act(() => {
      wrapper = mount(
        <CommunicationSupportPanel
          boards={SAMPLE_BOARDS}
          output={[]}
          activeBoardId="care-basic"
          pictogramOrdering={{}}
          onPictogramUsed={jest.fn()}
          onChangeSpeechRate={jest.fn()}
          onChangeDisplaySettings={jest.fn()}
          onApplyOutput={jest.fn()}
          onJumpBoard={jest.fn()}
          onSpeak={jest.fn()}
          onCancelSpeech={jest.fn()}
          receiverActive
          clarificationRequest={clarifyRequest}
        />
      );
    });
    wrapper.update();

    // Pre-marked index 1 ("调低床头") recorded once on entry
    expect(getTopStuckWords()).toEqual([
      expect.objectContaining({
        word: '调低床头',
        count: 1,
        clarifyCount: 1,
        missingPictureCount: 0
      })
    ]);

    // Unmark and re-mark the same pre-marked card inside the open dialog -> must NOT double count
    const preMarkedCard = wrapper
      .find('button.DualClarification__origCard')
      .at(1);
    act(() => {
      preMarkedCard.simulate('click');
    });
    wrapper.update();
    act(() => {
      wrapper
        .find('button.DualClarification__origCard')
        .at(1)
        .simulate('click');
    });
    wrapper.update();

    expect(getTopStuckWords()).toEqual([
      expect.objectContaining({
        word: '调低床头',
        count: 1,
        clarifyCount: 1
      })
    ]);

    // Close clarification and trigger missing picture recording via ReceiverLoopPanel callback
    const receiverLoop = wrapper.find(ReceiverLoopPanel);
    expect(receiverLoop.exists()).toBe(true);
    act(() => {
      receiverLoop.prop('onRecordMissingTokens')({
        tokens: ['吸痰', '吸痰'],
        rawText: '现在需要吸痰处理',
        scene: 'receiver'
      });
    });
    wrapper.update();

    const top = getTopStuckWords();
    expect(top).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          word: '调低床头',
          count: 1,
          clarifyCount: 1,
          missingPictureCount: 0
        }),
        expect.objectContaining({
          word: '吸痰',
          count: 1,
          clarifyCount: 0,
          missingPictureCount: 1
        })
      ])
    );

    // Raw sentence must never leak into stuck words storage
    const storedRaw = window.localStorage.getItem('tuyujia_stuck_words_v1');
    expect(storedRaw).not.toContain('现在需要吸痰处理');
  });

  test('skips stuck word counting when ReceiverLoopPanel replays an unsaved draft after page refresh', () => {
    const loopState = buildReceiverLoopState('吸痰', SAMPLE_BOARDS);
    expect(loopState.missingTokens.length).toBeGreaterThan(0);
    const draftEntry = buildReceiverHistoryEntry('吸痰', loopState.reviewItems);
    createReceiverDraft(draftEntry);

    act(() => {
      wrapper = mount(
        <CommunicationSupportPanel
          boards={SAMPLE_BOARDS}
          output={[]}
          activeBoardId="care-basic"
          pictogramOrdering={{}}
          onPictogramUsed={jest.fn()}
          onChangeSpeechRate={jest.fn()}
          onChangeDisplaySettings={jest.fn()}
          onApplyOutput={jest.fn()}
          onJumpBoard={jest.fn()}
          onSpeak={jest.fn()}
          onCancelSpeech={jest.fn()}
          receiverActive
        />
      );
    });
    wrapper.update();

    // Missing token queue received the draft recovery backfill, while stuck words stayed at 0
    expect(loadMissingTokens().length).toBeGreaterThan(0);
    expect(loadStuckWordsState().events).toEqual([]);
    expect(getTopStuckWords()).toEqual([]);
  });
});
