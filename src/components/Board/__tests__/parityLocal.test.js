import { toggleFixedLayout } from '../fixedLayout';
import { horizontalWheel, pictureKeys } from '../pictureControls';
import { OutputContainer } from '../Output/Output.container';
import { CommunicatorDialogContainer } from '../../Communicator/CommunicatorDialog/CommunicatorDialog.container';
import { pdfExportAdapter } from '../../Settings/Export/nativePrint';
import API from '../../../api';

jest.mock('../../../api', () => ({ updateBoard: jest.fn() }));
jest.mock('react-intl', () => ({
  ...jest.requireActual('react-intl'), defineMessages: messages => messages
}));

test('keeps intentional gaps and allocates all rows on first use', () => {
  const grid = { rows: 2, columns: 2, order: [['a', null], [null, 'b']] };
  const board = { grid, tiles: [{ id: 'a' }, { id: 'b' }] };
  expect(toggleFixedLayout(board).grid).toBe(grid);
  const tiles = Array.from({ length: 31 }, (_, i) => ({ id: String(i) }));
  const fixed = toggleFixedLayout({ tiles });
  expect(fixed.grid.order.flat().filter(Boolean)).toEqual(tiles.map(t => t.id));
});

test('composition Enter never plays or appends, normal Enter still does', () => {
  const view = new OutputContainer({ output: [], selectionOnly: true });
  view.play = jest.fn();
  view.addLiveOutputTile = jest.fn();
  const enter = { keyCode: 13, target: { tagName: 'TEXTAREA', value: '水' } };
  for (const nativeEvent of [{ isComposing: true }, { keyCode: 229 }]) {
    view.handleOutputKeyDown({ ...enter, nativeEvent });
  }
  expect(view.play).not.toHaveBeenCalled();
  expect(view.addLiveOutputTile).not.toHaveBeenCalled();
  view.handleOutputKeyDown(enter);
  expect(view.play).toHaveBeenCalledWith('水');
  expect(view.addLiveOutputTile).toHaveBeenCalledTimes(1);
});

test('only confirmed withdrawals change local visibility', async () => {
  const board = { id: 'a', isPublic: true };
  const props = { communicatorBoards: [], userData: { id: 'owner' },
    replaceBoard: jest.fn(), showNotification: jest.fn(), intl: { formatMessage: () => '成功' } };
  const view = new CommunicatorDialogContainer(props);
  view.setState = jest.fn();
  await view.publishBoard({ ...board, isPublic: false });
  expect(API.updateBoard).not.toHaveBeenCalled();
  API.updateBoard.mockRejectedValueOnce(new Error('offline'));
  await view.publishBoard(board);
  expect(props.replaceBoard).not.toHaveBeenCalled();
  expect(props.showNotification).toHaveBeenCalledWith(expect.stringContaining('未确认'));
  API.updateBoard.mockResolvedValueOnce({ id: 'a', isPublic: false });
  await view.publishBoard(board);
  expect(API.updateBoard).toHaveBeenLastCalledWith({ id: 'a', isPublic: false });
  expect(props.replaceBoard).toHaveBeenCalledTimes(1);
});

test('picture shortcuts respect text composition and horizontal overflow', () => {
  const step = jest.fn();
  const read = jest.fn();
  const event = { preventDefault: jest.fn(), stopPropagation: jest.fn() };
  for (const key of ['ArrowRight', 'ArrowLeft', ' ']) pictureKeys({ ...event, key }, step, read);
  pictureKeys({ ...event, key: ' ', isComposing: true }, step, read);
  expect(step.mock.calls).toEqual([[1], [-1]]);
  expect(read).toHaveBeenCalledTimes(1);
  const node = { scrollWidth: 300, clientWidth: 80, scrollLeft: 0 };
  horizontalWheel({ currentTarget: node, deltaX: 0, deltaY: 32 });
  expect(node.scrollLeft).toBe(32);
});

test('native print keeps Chinese text and sparse cells, cleans up after printing', async () => {
  const append = document.body.appendChild.bind(document.body);
  const print = jest.fn();
  const spy = jest.spyOn(document.body, 'appendChild').mockImplementation(frame => {
    append(frame);
    frame.contentWindow.print = print;
    return frame;
  });
  try {
    await pdfExportAdapter([{ name: '日常', isFixed: true, grid: { order: [[null, 'a']] },
      tiles: [{ id: 'a', label: '水<茶>' }] }], 12, {});
    expect(print).toHaveBeenCalledTimes(1);
    const frame = document.querySelector('iframe');
    expect(Array.from(frame.contentDocument.querySelectorAll('td'), td => td.textContent))
      .toEqual(['', '水<茶>']);
    frame.contentWindow.dispatchEvent(new Event('afterprint'));
    expect(frame.isConnected).toBe(false);
  } finally {
    spy.mockRestore();
  }
});
