import React from 'react';
import { MemoryRouter } from 'react-router-dom';
import BoardMenuDrawer from '../BoardMenuDrawer';
import { mount } from 'enzyme';
import boardsData from '../../../api/boards.json';
import messages from '../../../translations/zh-CN.communication';

describe('Board menu clue search', () => {
  const output = Object.freeze([Object.freeze({ id: 'old', label: '帮我拿' })]);
  const add = jest.fn();
  const close = jest.fn();
  let drawer;
  const tap = id => drawer.find(`button[data-testid="${id}"]`).simulate('click');
  beforeEach(() => {
    add.mockClear();
    close.mockClear();
    drawer = mount(
      <MemoryRouter>
        <BoardMenuDrawer
          open
          boards={boardsData.advanced}
          intl={{ locale: 'zh-CN', messages, formatMessage: ({ id }) => messages[id] || id }}
          output={output}
          onAddSymbolToOutput={add}
          onClose={close}
          onSelectGallery={jest.fn()}
        />
      </MemoryRouter>
    );
    drawer.find('button').filterWhere(b => b.text().includes('按线索找图')).simulate('click');
    expect(drawer.find('.CueGuidedFinder__sentenceBanner').text()).toContain('帮我拿');
  });
  afterEach(() => drawer.unmount());

  function narrow() {
    tap('cue-option-location-客厅');
    tap('cue-option-purpose-看电视与通讯');
    tap('cue-option-related-电视');
  }

  it('only appends the single remaining tile after explicit confirmation', () => {
    narrow();
    tap('cue-candidate-SJgvNRcpQ9KZ');
    expect(add).not.toHaveBeenCalled();
    tap('cue-confirm-btn');
    expect(add).toHaveBeenCalledTimes(1);
    expect(add).toHaveBeenCalledWith(expect.objectContaining({ id: 'SJgvNRcpQ9KZ', label: '遥控器' }));
    expect(close).toHaveBeenCalledTimes(1);
  });

  it('keeps the sentence on skip, undo, rejection and return', () => {
    tap('cue-skip-btn');
    tap('cue-undo-btn');
    narrow();
    tap('cue-reject-all-btn');
    tap('cue-return-btn');
    expect(add).not.toHaveBeenCalled();
    expect(close).toHaveBeenCalledTimes(1);
  });
});
