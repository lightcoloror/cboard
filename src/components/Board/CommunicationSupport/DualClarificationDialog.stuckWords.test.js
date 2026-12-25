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

  test('Wave 14A joint synergy: derived sentence slot marks stuck word, 5-mode flip collapses partner bar with unified stop button, and explicit confirm provides 用这句返回 CTA', () => {
    const onClose = jest.fn();
    const onCancelSpeech = jest.fn();
    const onPatientConfirm = jest.fn();

    act(() => {
      wrapper = mount(
        <DualClarificationDialog
          open
          sessionId="wave14a-synergy"
          source="receive"
          originalItems={[]}
          originalSentence="明天下午女儿陪我去医院复查"
          onCancelSpeech={onCancelSpeech}
          onPatientConfirm={onPatientConfirm}
          onClose={onClose}
        />
      );
    });
    wrapper.update();

    // 1) Pure-sentence derived slot marks stuck target AND records into stuckWordsTracker (03 + 04 S4)
    act(() => {
      wrapper
        .find('button.DualClarification__derivedSlotBtn')
        .at(0)
        .simulate('click');
    });
    wrapper.update();
    expect(getTopStuckWords().map(item => item.word)).toEqual(['明天下午']);

    // 2) 5-mode switcher active without caregiver contrast input; 180° flip collapses partner bar (03 + Top 3 S1/S3)
    wrapper.find('button[data-mode-id="calendar_picker"]').simulate('click');
    wrapper.find('button[aria-label="面对面翻转患者视图"]').simulate('click');
    wrapper.update();
    expect(
      wrapper.find('.DualClarification__partnerBar').prop('data-collapsed')
    ).toBe('true');
    expect(wrapper.find('.DualClarification__partnerStopBtn')).toHaveLength(0);

    onCancelSpeech.mockClear();
    wrapper
      .find('button[data-testid="dual-clarify-stop-speech"]')
      .simulate('click');
    expect(onCancelSpeech).toHaveBeenCalledTimes(1);
    expect(onPatientConfirm).not.toHaveBeenCalled();

    // 3) 2-step explicit confirm in calendar_picker locks confirmation, disables 不对/换别的, and enables 用这句返回
    wrapper.find('button[data-cal-day="后天"]').simulate('click');
    wrapper.find('button[data-cal-period="下午"]').simulate('click');
    wrapper.find('.DualClarification__keyBtn--yes').simulate('click');
    wrapper.update();

    expect(onPatientConfirm).toHaveBeenCalledTimes(1);
    expect(onPatientConfirm).toHaveBeenLastCalledWith(
      expect.objectContaining({
        sentence: '后天下午女儿陪我去医院复查',
        explanationMode: 'calendar_picker'
      })
    );
    expect(
      wrapper.find('.DualClarification__keyBtn--no').prop('disabled')
    ).toBe(true);
    expect(
      wrapper.find('.DualClarification__keyBtn--other').prop('disabled')
    ).toBe(true);

    const returnBtn = wrapper.find('.DualClarification__returnConfirmBtn');
    expect(returnBtn.text()).toContain('用这句返回');
    act(() => {
      returnBtn.simulate('click');
    });
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
