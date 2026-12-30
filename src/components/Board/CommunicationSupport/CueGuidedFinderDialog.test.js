import fs from 'fs';
import path from 'path';
import React from 'react';
import { mount } from 'enzyme';
import boardsData from '../../../api/boards.json';
import communicationMessages from '../../../translations/zh-CN.communication';
import CueGuidedFinderDialog from './CueGuidedFinderDialog.component';
import { createDevicePrivatePictogramAttribution } from '../../../common/communicationSupport/pictogramAttribution';

function createZhIntl() {
  return {
    locale: 'zh-CN',
    messages: communicationMessages,
    formatMessage: ({ id }) => communicationMessages[id] || id
  };
}

function deepClone(value) {
  return JSON.parse(JSON.stringify(value));
}

describe('CueGuidedFinderDialog UI (P1-02)', () => {
  const intl = createZhIntl();
  const realBoards = boardsData.advanced;

  test('GF-T01/T06: narrows to 1 candidate without auto-confirm, requires explicit two-step confirm', () => {
    const onConfirm = jest.fn();
    const onReturn = jest.fn();
    const wrapper = mount(
      <CueGuidedFinderDialog
        open
        boards={realBoards}
        intl={intl}
        originalSentence="帮我拿客厅那个"
        originalItems={[{ id: 'o1', label: '帮我' }]}
        onConfirm={onConfirm}
        onReturn={onReturn}
      />
    );

    expect(
      wrapper.find('[data-testid="cue-finder-original-sentence"]').text()
    ).toContain('帮我拿客厅那个');

    wrapper
      .find('button[data-testid="cue-option-location-客厅"]')
      .simulate('click');
    wrapper
      .find('button[data-testid="cue-option-purpose-看电视与通讯"]')
      .simulate('click');
    wrapper
      .find('button[data-testid="cue-option-related-电视"]')
      .simulate('click');

    // Only 1 candidate (遥控器), MUST NOT auto-confirm.
    expect(wrapper.find('button[data-testid="cue-candidate-SJgvNRcpQ9KZ"]')).toHaveLength(1);
    expect(onConfirm).not.toHaveBeenCalled();

    // First tap focuses candidate only.
    wrapper
      .find('button[data-testid="cue-candidate-SJgvNRcpQ9KZ"]')
      .simulate('click');
    expect(onConfirm).not.toHaveBeenCalled();

    // Second explicit tap confirms.
    wrapper.find('button[data-testid="cue-confirm-btn"]').simulate('click');
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(onConfirm).toHaveBeenCalledWith(
      expect.objectContaining({
        originalSentence: '帮我拿客厅那个',
        tile: expect.objectContaining({ id: 'SJgvNRcpQ9KZ' })
      })
    );
    wrapper.unmount();
  });

  test('GF-T02/T03/T05: skip, undo and return to board emit zero onConfirm and keep original items intact', () => {
    const onConfirm = jest.fn();
    const onReturn = jest.fn();
    const originalItems = [{ id: 'orig', label: '我想' }];
    const itemsSnapshot = deepClone(originalItems);
    const boardsSnapshot = deepClone(realBoards);

    const wrapper = mount(
      <CueGuidedFinderDialog
        open
        boards={realBoards}
        intl={intl}
        originalSentence="我想找个东西"
        originalItems={originalItems}
        onConfirm={onConfirm}
        onReturn={onReturn}
      />
    );

    wrapper.find('button[data-testid="cue-skip-btn"]').simulate('click');
    expect(wrapper.find('button[data-testid="cue-step-location"]').text()).toContain(
      '已跳过'
    );

    wrapper.find('button[data-testid="cue-undo-btn"]').simulate('click');
    expect(
      wrapper.find('button[data-testid="cue-step-location"]').text()
    ).not.toContain('已跳过');

    wrapper.find('button[data-testid="cue-return-btn"]').simulate('click');
    expect(onConfirm).not.toHaveBeenCalled();
    expect(onReturn).toHaveBeenCalledWith({
      originalSentence: '我想找个东西',
      originalItems
    });
    expect(originalItems).toEqual(itemsSnapshot);
    expect(realBoards).toEqual(boardsSnapshot);
    wrapper.unmount();
  });

  test('GF-T04/T08: rejecting all candidates for missing target enters empty_miss and supports recording missing picture', () => {
    const onConfirm = jest.fn();
    const onRecordMissingPicture = jest.fn();
    const fixtureBoards = [
      {
        id: 'b-test',
        name: '客厅',
        tiles: [
          {
            id: 'only-tv',
            label: '电视',
            image: '/symbols/mulberry/flatscreen_tv.svg'
          }
        ]
      }
    ];
    const fixtureIndex = {
      schemaVersion: 1,
      items: [
        {
          tileId: 'only-tv',
          locations: ['客厅'],
          purposes: ['看电视'],
          related: ['沙发']
        }
      ]
    };

    const wrapper = mount(
      <CueGuidedFinderDialog
        open
        boards={fixtureBoards}
        intl={intl}
        pilotIndex={fixtureIndex}
        originalSentence="拿遥控器"
        onConfirm={onConfirm}
        onRecordMissingPicture={onRecordMissingPicture}
      />
    );

    wrapper
      .find('button[data-testid="cue-option-location-客厅"]')
      .simulate('click');
    wrapper.find('button[data-testid="cue-skip-btn"]').simulate('click');
    wrapper.find('button[data-testid="cue-skip-btn"]').simulate('click');
    wrapper.find('button[data-testid="cue-reject-all-btn"]').simulate('click');

    expect(wrapper.find('[data-testid="cue-finder-empty-miss"]')).toHaveLength(1);
    expect(onConfirm).not.toHaveBeenCalled();
    expect(
      wrapper.find('[data-testid="cue-finder-original-sentence"]').text()
    ).toContain('拿遥控器');

    wrapper
      .find('button[data-testid="cue-record-missing-btn"]')
      .simulate('click');
    expect(onRecordMissingPicture).toHaveBeenCalledWith({
      originalSentence: '拿遥控器',
      filters: { location: '客厅', purpose: null, related: null },
      rejectedTileIds: ['only-tv']
    });
    wrapper.unmount();
  });

  test('GF-T09/T10: similar distractors show distinct short hints, private cards stay hidden, CSS touch targets >= 48px', () => {
    const boardsWithPrivate = deepClone(realBoards);
    boardsWithPrivate.push({
      id: 'priv-b',
      name: '私密',
      tiles: [
        {
          id: 'priv-person',
          label: '李四',
          image: 'data:image/png;base64,c3ludGhldGlj',
          communicationCategory: 'people',
          pictogramAttribution: createDevicePrivatePictogramAttribution({
            boardId: 'priv-b',
            tileId: 'priv-person',
            label: '李四'
          })
        }
      ]
    });

    const wrapper = mount(
      <CueGuidedFinderDialog
        open
        boards={boardsWithPrivate}
        intl={intl}
        onConfirm={jest.fn()}
      />
    );

    wrapper
      .find('button[data-testid="cue-option-location-卫生间"]')
      .simulate('click');
    wrapper
      .find('button[data-testid="cue-option-purpose-洗漱与清洁"]')
      .simulate('click');
    wrapper
      .find('button[data-testid="cue-option-related-洗手台"]')
      .simulate('click');

    const liquidHint = wrapper
      .find('[data-testid="cue-candidate-hint-tuyujia-builtin-liquid-soap"]')
      .text();
    const soapHint = wrapper
      .find('[data-testid="cue-candidate-hint-SywVBAcTQ5tW"]')
      .text();
    expect(liquidHint.length).toBeGreaterThan(0);
    expect(soapHint.length).toBeGreaterThan(0);
    expect(liquidHint).not.toBe(soapHint);
    expect(wrapper.text()).not.toContain('李四');
    wrapper.unmount();

    // Verify CSS enforces >=48px touch targets on buttons.
    const css = fs.readFileSync(
      path.join(__dirname, 'CueGuidedFinderDialog.css'),
      'utf8'
    );
    expect(css).toMatch(/\.CueGuidedFinder__btn\s*\{[^}]*min-width:\s*48px/s);
    expect(css).toMatch(/\.CueGuidedFinder__btn\s*\{[^}]*min-height:\s*48px/s);
  });

  test('P1-02-1/2/3 UI: hides unattributed local upload, allows step re-selection & recovery from empty_miss, keeps 吃药与照护 reachable with paging', () => {
    const boardsWithUpload = deepClone(realBoards);
    boardsWithUpload.push({
      id: 'local-upload-b',
      name: '上传测试',
      tiles: [
        {
          id: 'plain-upload-1',
          label: '秘密上传照片',
          image: 'data:image/png;base64,iVBORw0KGgo=',
          communicationCategory: '吃药与照护',
          communicationRelatedTerms: '药盒'
        }
      ]
    });

    const wrapper = mount(
      <CueGuidedFinderDialog
        open
        boards={boardsWithUpload}
        intl={intl}
        initialStep="purpose"
        onConfirm={jest.fn()}
      />
    );

    // P1-02-3: 吃药与照护 visible on purpose page 1, and next page reaches 7th purpose.
    expect(
      wrapper.find('button[data-testid="cue-option-purpose-吃药与照护"]')
    ).toHaveLength(1);
    expect(
      wrapper.find('button[data-testid="cue-options-next-btn"]')
    ).toHaveLength(1);
    wrapper.find('button[data-testid="cue-options-next-btn"]').simulate('click');
    expect(
      wrapper.find('button[data-testid="cue-option-purpose-看电视与通讯"]')
    ).toHaveLength(1);

    // P1-02-1: unattributed local upload must never appear in candidates.
    wrapper.find('button[data-testid="cue-options-prev-btn"]').simulate('click');
    wrapper
      .find('button[data-testid="cue-option-purpose-吃药与照护"]')
      .simulate('click');
    wrapper.find('button[data-testid="cue-step-candidates"]').simulate('click');
    expect(wrapper.text()).not.toContain('秘密上传照片');

    // P1-02-2: re-select purpose step shows sibling purposes again.
    wrapper.find('button[data-testid="cue-step-purpose"]').simulate('click');
    expect(
      wrapper.find('button[data-testid="cue-option-purpose-洗漱与清洁"]')
    ).toHaveLength(1);

    // P1-02-2: recover from empty_miss by clicking top step bar.
    wrapper
      .find('button[data-testid="cue-option-purpose-吃药与照护"]')
      .simulate('click');
    wrapper.find('button[data-testid="cue-step-candidates"]').simulate('click');
    wrapper.find('button[data-testid="cue-reject-all-btn"]').simulate('click');
    expect(wrapper.find('[data-testid="cue-finder-empty-miss"]')).toHaveLength(1);

    wrapper.find('button[data-testid="cue-step-location"]').simulate('click');
    expect(wrapper.find('[data-testid="cue-finder-empty-miss"]')).toHaveLength(0);
    expect(
      wrapper.find('button[data-testid="cue-option-location-医院"]')
    ).toHaveLength(1);

    wrapper.unmount();
  });
});
