import React from 'react';
import { mount } from 'enzyme';
import { act } from 'react-dom/test-utils';
import DualClarificationDialog from './DualClarificationDialog.component';
import { buildPersonalPictogramTileDTO } from '../../../common/communicationSupport/pictogramMetadataSuggestion';
import { createBoardDTO } from '../../../common/communicationSupport/dto';
import { boardDTOToCboardBoard } from '../../../common/communicationSupport/cboardBoardAdapter';
import {
  getTopStuckWords,
  loadStuckWordsState
} from '../../../common/communicationSupport/stuckWordsTracker';

describe('DualClarificationDialog stuck word marking hook and session deduplication', () => {
  const originalItems = [
    { id: 'c1', label: '我想' },
    { id: 'c2', label: '翻身' },
    { id: 'c3', label: '喝温水' }
  ];

  let wrapper = null;

  beforeEach(() => {
    window.localStorage.clear();
  });

  afterEach(() => {
    if (wrapper) {
      wrapper.unmount();
      wrapper = null;
    }
  });

  test('counts a marked card at most once per session and ignores unmarking or whole-sentence button', () => {
    act(() => {
      wrapper = mount(
        <DualClarificationDialog
          open
          sessionId="clarify-session-1"
          source="express"
          originalItems={originalItems}
          originalSentence="我想 翻身 喝温水"
          onClose={jest.fn()}
        />
      );
    });
    wrapper.update();

    const clickCardAt = idx => {
      act(() => {
        wrapper
          .find('button.DualClarification__origCard')
          .at(idx)
          .simulate('click');
      });
      wrapper.update();
    };

    // Mark "翻身", unmark "翻身", then mark "翻身" again in the same session
    clickCardAt(1);
    clickCardAt(1);
    clickCardAt(1);

    // Click "整句不对"
    act(() => {
      wrapper.find('button.DualClarification__wholeBtn').simulate('click');
    });
    wrapper.update();

    const stateAfterSession1 = loadStuckWordsState();
    expect(stateAfterSession1.events).toHaveLength(1);
    expect(getTopStuckWords(stateAfterSession1)).toEqual([
      expect.objectContaining({
        word: '翻身',
        count: 1,
        clarifyCount: 1,
        missingPictureCount: 0
      })
    ]);

    // A brand new sessionId allows counting "翻身" again
    act(() => {
      wrapper.setProps({ sessionId: 'clarify-session-2' });
    });
    wrapper.update();
    clickCardAt(1);

    const stateAfterSession2 = loadStuckWordsState();
    expect(stateAfterSession2.events).toHaveLength(2);
    expect(getTopStuckWords(stateAfterSession2)[0]).toEqual(
      expect.objectContaining({
        word: '翻身',
        count: 2,
        clarifyCount: 2
      })
    );
  });

  test('skips private personal names when marking cards in clarification', () => {
    const privatePersonTile = buildPersonalPictogramTileDTO({
      id: 'device_private_person_1',
      boardId: 'device_private_people',
      label: '张伟',
      category: 'people',
      image:
        'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='
    });
    const boardsWithPrivatePerson = [
      boardDTOToCboardBoard(
        createBoardDTO({
          id: 'device_private_people',
          name: '家人',
          tiles: [privatePersonTile]
        })
      )
    ];

    act(() => {
      wrapper = mount(
        <DualClarificationDialog
          open
          sessionId="clarify-private-name"
          source="receive"
          boards={boardsWithPrivatePerson}
          originalItems={[
            { id: 'p1', label: '张伟' },
            { id: 'p2', label: '翻身' }
          ]}
          onClose={jest.fn()}
        />
      );
    });
    wrapper.update();

    act(() => {
      wrapper
        .find('button.DualClarification__origCard')
        .at(0)
        .simulate('click');
    });
    wrapper.update();
    expect(loadStuckWordsState().events).toHaveLength(0);

    act(() => {
      wrapper
        .find('button.DualClarification__origCard')
        .at(1)
        .simulate('click');
    });
    wrapper.update();
    expect(getTopStuckWords().map(item => item.word)).toEqual(['翻身']);
  });
});
