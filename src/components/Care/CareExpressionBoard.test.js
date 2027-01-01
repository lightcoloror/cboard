import React from 'react';
import { mount } from 'enzyme';
import { act } from 'react-dom/test-utils';
import CareExpressionBoard from './CareExpressionBoard';
import { recordPictogramUsage } from '../../common/communicationSupport/pictogramOrdering';

test('folder cards navigate without becoming words; ordinary cards record usage and respect popularity', () => {
  const use = jest.fn();
  const apply = jest.fn();
  const jump = jest.fn();
  const boards = [
    {
      id: 'root',
      tiles: [
        { id: 'folder', label: '饮食', loadBoardId: 'food' },
        { id: 'rare', label: '少用' },
        { id: 'often', label: '常用' }
      ],
      layout: { tileIds: ['folder', 'rare', 'often'] }
    },
    { id: 'food', name: '饮食', tiles: [] }
  ];
  const wrapper = mount(
    <CareExpressionBoard
      boards={boards}
      activeBoardId="root"
      output={[]}
      onApplyOutput={apply}
      onJumpBoard={jump}
      onPictogramUsed={use}
      preferences={{ pictogramSortMode: 'popularity' }}
      pictogramOrdering={recordPictogramUsage({}, 'root', 'often', 1000)}
    />
  );
  expect(wrapper.find('div[role="group"] button').map(n => n.text())).toEqual([
    '饮食',
    '常用',
    '少用'
  ]);
  wrapper.find('button[aria-label="选择图卡：饮食"]').simulate('click');
  expect(jump).toHaveBeenCalledWith('food');
  expect(apply).not.toHaveBeenCalled();
  expect(use).not.toHaveBeenCalled();
  wrapper.find('button[aria-label="选择图卡：常用"]').simulate('click');
  expect(use).toHaveBeenCalledWith('root', 'often');
  expect(apply).toHaveBeenCalledWith([boards[0].tiles[2]]);
  wrapper.unmount();
});

test('an unavailable folder is not inserted into an expression', () => {
  const apply = jest.fn(),
    jump = jest.fn();
  const wrapper = mount(
    <CareExpressionBoard
      boards={[
        {
          id: 'a',
          tiles: [{ id: 'link', label: '已删除目录', loadBoardId: 'missing' }]
        }
      ]}
      output={[]}
      onApplyOutput={apply}
      onJumpBoard={jump}
    />
  );
  wrapper.find('button[aria-label="选择图卡：已删除目录"]').simulate('click');
  expect(apply).not.toHaveBeenCalled();
  expect(jump).not.toHaveBeenCalled();
  expect(wrapper.text()).toContain('目标图板已不存在');
  wrapper.unmount();
});

test('selects cards in manual order, permits repeated words, and supports undo', () => {
  const water = {
    id: 'water',
    label: '水',
    image: 'data:image/png;base64,AA=='
  };
  const help = { id: 'help', label: '帮助' };
  const apply = jest.fn();
  const jump = jest.fn();
  const wrapper = mount(
    <CareExpressionBoard
      boards={[
        {
          id: 'a',
          name: '常用',
          tiles: [water, help],
          layout: { tileIds: ['help', 'water'] }
        },
        { id: 'b', name: '其他', tiles: [] }
      ]}
      activeBoardId="a"
      output={[water]}
      onApplyOutput={apply}
      onJumpBoard={jump}
    />
  );
  expect(wrapper.find('button[aria-label="选择图卡：帮助"]').exists()).toBe(
    true
  );
  expect(
    wrapper
      .find('div[role="group"] button')
      .at(0)
      .text()
  ).toBe('帮助');
  wrapper.find('button[aria-label="选择图卡：水"]').simulate('click');
  expect(apply).toHaveBeenLastCalledWith([water, water]);
  wrapper
    .find('button')
    .filterWhere(node => node.text() === '撤回最后一张')
    .simulate('click');
  expect(apply).toHaveBeenLastCalledWith([]);
  wrapper
    .find('button')
    .filterWhere(node => node.text() === '其他')
    .simulate('click');
  expect(jump).toHaveBeenCalledWith('b');
  wrapper.setProps({
    preferences: { fontSize: 'extra-large', gridColumns: 2 }
  });
  expect(
    wrapper.find('div[role="group"]').prop('style').gridTemplateColumns
  ).toBe('repeat(2, minmax(0, 1fr))');
  expect(
    wrapper.find('button[aria-label="选择图卡：水"]').prop('style').fontSize
  ).toBe(32);
  expect(wrapper.prop('output')).toEqual([water]);
  wrapper.unmount();
});

test('keeps the text directory closed and preserves folder ancestry and output', () => {
  const water = { id: 'water', label: '水', image: '/symbols/water.svg' };
  const folder = (id, label) => ({ id, label, loadBoardId: id, image: '/symbols/folder.svg' });
  const boards = [
    { id: 'root', name: '首页', tiles: [folder('food', '饮食')] },
    { id: 'food', name: '饮食', tiles: [folder('drink', '饮品')] },
    { id: 'drink', name: '饮品', tiles: [water] }
  ];
  const apply = jest.fn();
  const jump = jest.fn();
  const wrapper = mount(<CareExpressionBoard boards={boards} activeBoardId="root"
    clarificationMode output={[water]} onApplyOutput={apply} onJumpBoard={jump} />);
  expect(wrapper.find('details').prop('open')).toBeUndefined();
  wrapper.find('button[aria-label="选择图卡：饮食"]').simulate('click');
  wrapper.setProps({ activeBoardId: 'food' });
  wrapper.find('button[aria-label="选择图卡：饮品"]').simulate('click');
  wrapper.setProps({ activeBoardId: 'drink' });
  wrapper.find('button[aria-label="选择图卡：水"]').simulate('click');
  wrapper.setProps({ output: [water, water] });
  wrapper.find('button').filterWhere(node => node.text() === '返回上一级图片目录').simulate('click');
  wrapper.setProps({ activeBoardId: 'food' });
  wrapper.find('button').filterWhere(node => node.text() === '返回图片目录首页').simulate('click');
  expect(jump.mock.calls.map(([id]) => id)).toEqual(['food', 'drink', 'food', 'root']);
  expect(apply.mock.calls).toEqual([[[water, water]]]);
  expect(wrapper.find('[role="listitem"]').map(item => item.text())).toEqual(['水', '水']);
  wrapper.unmount();
});

test('native output restores original repeated pictures and negation, scoped to this expression', async () => {
  const cards = ['不', '要', '水', '水'].map((label, i) => ({ id: String(i), label, image: '/' + i + '.svg' }));
  const apply = jest.fn();
  const fetchBefore = global.fetch;
  const svg = require('fs').readFileSync(
    require('path').resolve(__dirname, '../../../public/symbols/tuyujia/want.svg'),
    'utf8'
  );
  global.fetch = jest.fn(async () => ({
    ok: true,
    blob: async () => ({
      type: 'image/svg+xml',
      arrayBuffer: async () => Uint8Array.from(svg, char => char.charCodeAt(0)).buffer,
      text: async () => svg
    })
  }));
  let wrapper;
  try {
    await act(async () => {
      wrapper = mount(<CareExpressionBoard boards={[]} output={cards} onApplyOutput={apply} />);
    });
    wrapper.update();
  } finally {
    global.fetch = fetchBefore;
  }
  const button = label => wrapper.find('button').filterWhere(node => node.text() === label);
  expect(wrapper.find('[role="listitem"] img').map(node => node.prop('src'))).toEqual(cards.map(c => c.image));
  button('撤回最后一张').simulate('click');
  expect(apply).toHaveBeenLastCalledWith(cards.slice(0, 3));
  wrapper.setProps({ output: cards.slice(0, 3) });
  button('撤销删除').simulate('click');
  expect(apply).toHaveBeenLastCalledWith(cards);
  wrapper.setProps({ output: cards });
  button('清空已选图卡').simulate('click');
  wrapper.setProps({ output: [] });
  expect(button('撤销删除').prop('disabled')).toBe(false);
  wrapper.setProps({ clarificationMode: true });
  expect(button('撤销删除').prop('disabled')).toBe(true);
  wrapper.unmount();
});

test('clearing clarification supplements preserves the original negative expression', () => {
  const original = [{ id: 'no', label: '不要' }, { id: 'water', label: '水' }];
  const output = [...original, { id: 'spill', label: '洒了', image: '/synthetic-spill.svg' }];
  const apply = jest.fn();
  const wrapper = mount(<CareExpressionBoard boards={[]} clarificationMode
    originalOutput={original} output={output} onApplyOutput={apply} />);
  const button = label => wrapper.find('button').filterWhere(node => node.text() === label);
  expect(wrapper.find('[role="listitem"]').text()).toBe('洒了');
  button('清空已选图卡').simulate('click');
  expect(apply).toHaveBeenLastCalledWith(original);
  wrapper.setProps({ output: original });
  expect(button('撤回最后一张').prop('disabled')).toBe(true);
  button('撤销删除').simulate('click');
  expect(apply).toHaveBeenLastCalledWith(output);
  wrapper.unmount();
});
