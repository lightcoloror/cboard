import React from 'react';
import { MemoryRouter } from 'react-router-dom';
import BoardMenuDrawer from '../BoardMenuDrawer';
import { mount, shallow } from 'enzyme';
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
          initialTool="finder"
          boards={boardsData.advanced}
          intl={{ locale: 'zh-CN', messages, formatMessage: ({ id }) => messages[id] || id }}
          output={output}
          onAddSymbolToOutput={add}
          onClose={close}
          onSelectGallery={jest.fn()}
        />
      </MemoryRouter>
    );
    expect(drawer.find('.CueGuidedFinder__sentenceBanner').text()).toContain('帮我拿');
  });
  afterEach(() => drawer.unmount());

  function narrow() {
    tap('cue-option-location-客厅');
    tap('cue-option-purpose-看电视与通讯');
    tap('cue-option-related-电视');
  }

  it('accepts a word search from the same dialog and appends the chosen card', () => {
    expect(drawer.find('input#expression-picture-query')).toHaveLength(1);
    expect(drawer.find('button[data-testid^="cue-step-"]').find('svg')).toHaveLength(4);
    expect(drawer.find('button[data-testid="cue-option-location-客厅"] img').prop('src'))
      .toBe('/symbols/mulberry/settee_1.svg');
    drawer.find('input#expression-picture-query').simulate('change', { target: { value: '遥控器' } });
    drawer.find('.ExpressionPictureSearch form').simulate('submit');
    expect(add).not.toHaveBeenCalled();
    drawer.find('button[aria-label="加入图卡：遥控器"]').first().simulate('click');
    expect(add).toHaveBeenCalledWith(expect.objectContaining({ label: '遥控器' }));
    expect(close).toHaveBeenCalledTimes(1);
  });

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

describe('Board menu release controls', () => {
  it('restores focus to the finder trigger after the finder finishes exiting', () => {
    jest.useFakeTimers();
    const close = jest.fn();
    const view = mount(<MemoryRouter>
      <BoardMenuDrawer open onClose={close} onSelectGallery={jest.fn()} />
    </MemoryRouter>);
    try {
      const trigger = () => view.find('button[data-testid="drawer-picture-finder-btn"]');
      trigger().getDOMNode().focus();
      trigger().simulate('click');
      jest.advanceTimersByTime(300);
      view.update();
      expect(trigger()).toHaveLength(0);
      view.find('button[aria-label="关闭并回原板"]').simulate('click');
      jest.advanceTimersByTime(350);
      view.update();
      expect(view.find('button[aria-label="关闭并回原板"]')).toHaveLength(0);
      expect(document.activeElement).toBe(trigger().getDOMNode());
      expect(close).not.toHaveBeenCalled();
    } finally {
      view.unmount();
      jest.useRealTimers();
    }
  });

  it('routes updates through advanced settings and marks a waiting update', () => {
    const onClose = jest.fn();
    const drawer = shallow(<BoardMenuDrawer
      open
      highContrast
      onClose={onClose}
      onSelectGallery={jest.fn()}
    />);
    const advancedLink = () => drawer.find('[data-testid="drawer-advanced-settings-link"]');
    expect(advancedLink().prop('to')).toBe('/settings/advanced');
    expect(advancedLink().find('small').text()).toBe('扫描、档案、备份与更新');

    drawer.setProps({ hasWaitingUpdate: true });
    expect(advancedLink().find('small').text()).toBe('有新版');
    advancedLink().simulate('click');
    expect(onClose).toHaveBeenCalledTimes(1);
    drawer.unmount();
  });
});
