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
  it('has an always-present update button, short build version and accessible status', () => {
    const priorCommit = process.env.REACT_APP_RELEASE_COMMIT;
    process.env.REACT_APP_RELEASE_COMMIT = '3583d13e7df4a5af820f864b2446a864e62f9e28';
    const onSafeUpdate = jest.fn();
    const drawer = shallow(<BoardMenuDrawer
      open
      highContrast
      onSafeUpdate={onSafeUpdate}
      onClose={jest.fn()}
      onSelectGallery={jest.fn()}
    />);
    try {
      const footer = () => drawer.find('footer.CommunicationSupportHighContrast');
      const button = () => footer().find('button');
      expect(footer().text()).toContain('当前版本 3583d13');
      expect(button().text()).toContain('检查更新');
      button().simulate('click');
      expect(onSafeUpdate).toHaveBeenCalledTimes(1);
      drawer.setProps({ hasWaitingUpdate: true, updateInProgress: true, updateStatus: 'checking' });
      expect(button().text()).toContain('立即切新版');
      expect(button().prop('disabled')).toBe(true);
      expect(footer().find('[role="status"] span').text()).toBe('正在检查更新…');
      drawer.setProps({ updateInProgress: false, updateStatus: 'offline' });
      expect(footer().find('[role="status"] span').text()).toBe('当前离线，联网后再试');
    } finally {
      drawer.unmount();
      if (priorCommit === undefined) delete process.env.REACT_APP_RELEASE_COMMIT;
      else process.env.REACT_APP_RELEASE_COMMIT = priorCommit;
    }
  });
});
