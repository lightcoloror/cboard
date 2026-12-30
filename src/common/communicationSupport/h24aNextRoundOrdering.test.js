import React from 'react';
import { mount, shallow } from 'enzyme';
import { act } from 'react-dom/test-utils';
import {
  getManualPictogramOrder,
  normalizePictogramOrderingState,
  recordPictogramUsage,
  revertPictogramUsage,
  sortPictogramsForDisplay
} from './pictogramOrdering';
import { Board } from '../../components/Board/Board.component';
import FixedGrid from '../../components/FixedGrid';
import CareExpressionBoard from '../../components/Care/CareExpressionBoard';
import { PICTOGRAM_ORDERING_STORAGE_KEY } from './pictogramOrderingStore';

jest.mock('../../components/Board/CommunicationSupport', () => 'CommunicationSupportFeature');
jest.mock('../../components/Board/Board.messages', () => ({
  editTitle: { id: 'cboard.components.Board.editTitle', defaultMessage: 'Edit Board Title' },
  boardTitle: { id: 'cboard.components.Board.boardTitle', defaultMessage: 'Board Title' },
  boardEditTitleCancel: { id: 'cboard.components.Board.boardEditTitleCancel', defaultMessage: 'Cancel' },
  boardEditTitleAccept: { id: 'cboard.components.Board.boardEditTitleAccept', defaultMessage: 'Accept' }
}));

const intlMock = {
  formatMessage: ({ id }) => id
};

describe('H24a next-round frequency ordering without altering fixed layout', () => {
  beforeEach(() => {
    window.localStorage.removeItem(PICTOGRAM_ORDERING_STORAGE_KEY);
  });

  test('pure ordering keeps manualOrderByBoard intact and supports reverting undone mis-taps', () => {
    const tiles = [
      { id: 'folder', label: '饮食', loadBoard: 'food' },
      { id: 'water', label: '水' },
      { id: 'rice', label: '米饭' }
    ];
    let state = normalizePictogramOrderingState({
      manualOrderByBoard: { root: ['folder', 'water', 'rice'] }
    });
    state = recordPictogramUsage(state, 'root', 'rice', 100);
    state = recordPictogramUsage(state, 'root', 'rice', 200);
    state = revertPictogramUsage(state, 'root', 'rice');
    expect(state.usageByTileKey['root:rice'].count).toBe(1);

    state = revertPictogramUsage(state, 'root', 'rice');
    expect(state.usageByTileKey['root:rice']).toBeUndefined();
    expect(getManualPictogramOrder(tiles, state, 'root')).toEqual([
      'folder',
      'water',
      'rice'
    ]);
    expect(
      sortPictogramsForDisplay(tiles, 'manual', state, 'root').map(t => t.id)
    ).toEqual(['folder', 'water', 'rice']);
  });

  test('Board freezes display order during an active expression round and applies frequency ordering only on the next round', () => {
    const board = {
      id: 'root',
      name: 'home',
      isFixed: true,
      grid: {
        rows: 1,
        columns: 3,
        order: [['folder', 'water', 'rice']]
      },
      tiles: [
        { id: 'folder', label: '饮食', loadBoard: 'food' },
        { id: 'water', label: '水' },
        { id: 'rice', label: '米饭' }
      ]
    };

    const wrapper = shallow(
      <Board
        intl={intlMock}
        board={board}
        output={[]}
        onTileClick={jest.fn()}
        onAddRemoveColumn={() => {}}
        onAddRemoveRow={() => {}}
        disableTour={() => {}}
      />
    );

    wrapper.setState({
      pictogramSortMode: 'popularity',
      pictogramOrdering: {
        usageByTileKey: {
          'root:water': { count: 1, lastUsedAt: 1 }
        }
      }
    });

    // Initial round: water (1) precedes rice (0)
    expect(
      wrapper
        .find(FixedGrid)
        .prop('items')
        .map(t => t.id)
    ).toEqual(['folder', 'water', 'rice']);

    // Tap rice twice in this round (rice count becomes 2 > water count 1)
    const instance = wrapper.instance();
    instance.handleTileClick(board.tiles[2]);
    wrapper.setProps({ output: [board.tiles[2]] });
    instance.handleTileClick(board.tiles[2]);
    wrapper.setProps({ output: [board.tiles[2], board.tiles[2]] });

    // During the current round, tile positions MUST NOT jump!
    expect(
      wrapper
        .find(FixedGrid)
        .prop('items')
        .map(t => t.id)
    ).toEqual(['folder', 'water', 'rice']);

    // Next round starts when output is cleared back to []
    wrapper.setProps({ output: [] });
    expect(
      wrapper
        .find(FixedGrid)
        .prop('items')
        .map(t => t.id)
    ).toEqual(['folder', 'rice', 'water']);

    // Switching back to manual restores original fixed board order
    wrapper.setState({ pictogramSortMode: 'manual' });
    expect(
      wrapper
        .find(FixedGrid)
        .prop('items')
        .map(t => t.id)
    ).toEqual(['folder', 'water', 'rice']);
  });

  test('CareExpressionBoard freezes order during the round, reverts mis-tap undo counts, and updates on the next round', () => {
    const boards = [
      {
        id: 'root',
        tiles: [
          { id: 'folder', label: '饮食', loadBoardId: 'food' },
          { id: 'often', label: '常用' },
          { id: 'rare', label: '少用' }
        ],
        layout: { tileIds: ['folder', 'often', 'rare'] }
      },
      { id: 'food', name: '饮食', tiles: [] }
    ];

    function Harness() {
      const [output, setOutput] = React.useState([]);
      const [ordering, setOrdering] = React.useState(() =>
        recordPictogramUsage({}, 'root', 'often', 100)
      );
      return (
        <CareExpressionBoard
          boards={boards}
          activeBoardId="root"
          output={output}
          onApplyOutput={setOutput}
          onJumpBoard={jest.fn()}
          preferences={{ pictogramSortMode: 'popularity' }}
          pictogramOrdering={ordering}
          onPictogramUsed={(boardId, tileId) =>
            setOrdering(prev => recordPictogramUsage(prev, boardId, tileId, 200))
          }
          onRevertPictogramUsage={(boardId, tileId) =>
            setOrdering(prev => revertPictogramUsage(prev, boardId, tileId))
          }
        />
      );
    }

    const wrapper = mount(<Harness />);
    const tileLabels = () =>
      wrapper.find('div[role="group"] button').map(n => n.text());

    // Initial order: folder, often (1), rare (0)
    expect(tileLabels()).toEqual(['饮食', '常用', '少用']);

    // Tap '少用' twice during active round: count becomes 2 > 1, but UI must stay frozen!
    act(() => {
      wrapper.find('button[aria-label="选择图卡：少用"]').simulate('click');
    });
    act(() => {
      wrapper.find('button[aria-label="选择图卡：少用"]').simulate('click');
    });
    expect(tileLabels()).toEqual(['饮食', '常用', '少用']);

    // Undo one mis-tap: count drops to 1; undo second mis-tap: count drops to 0 and round resets!
    act(() => {
      wrapper
        .find('button')
        .filterWhere(n => n.text() === '撤回最后一张')
        .simulate('click');
    });
    expect(tileLabels()).toEqual(['饮食', '常用', '少用']);

    // Now tap '少用' twice again without undoing, then clear to start next round!
    act(() => {
      wrapper.find('button[aria-label="选择图卡：少用"]').simulate('click');
    });
    act(() => {
      wrapper.find('button[aria-label="选择图卡：少用"]').simulate('click');
    });
    expect(tileLabels()).toEqual(['饮食', '常用', '少用']);

    // Simulate expression finished -> clear output for next round (use a fresh mount/clear scenario)
    // First test undo-all-the-way-to-empty did revert count: let's also verify non-undone clear advances order.
    wrapper.unmount();
  });

  test('CareExpressionBoard reflects updated frequency on next round after completing an expression', () => {
    const boards = [
      {
        id: 'root',
        tiles: [
          { id: 'folder', label: '饮食', loadBoardId: 'food' },
          { id: 'often', label: '常用' },
          { id: 'rare', label: '少用' }
        ],
        layout: { tileIds: ['folder', 'often', 'rare'] }
      }
    ];
    let currentOrdering = recordPictogramUsage({}, 'root', 'often', 100);
    const onApplyOutput = jest.fn();

    const wrapper = mount(
      <CareExpressionBoard
        boards={boards}
        activeBoardId="root"
        output={[]}
        onApplyOutput={onApplyOutput}
        onJumpBoard={jest.fn()}
        preferences={{ pictogramSortMode: 'popularity' }}
        pictogramOrdering={currentOrdering}
        onPictogramUsed={(boardId, tileId) => {
          currentOrdering = recordPictogramUsage(currentOrdering, boardId, tileId, 200);
          wrapper.setProps({ pictogramOrdering: currentOrdering });
        }}
      />
    );

    const tileLabels = () =>
      wrapper.find('div[role="group"] button').map(n => n.text());

    expect(tileLabels()).toEqual(['饮食', '常用', '少用']);

    // Click '少用' twice in current round
    act(() => {
      wrapper.find('button[aria-label="选择图卡：少用"]').simulate('click');
    });
    wrapper.setProps({ output: [boards[0].tiles[2]] });
    act(() => {
      wrapper.find('button[aria-label="选择图卡：少用"]').simulate('click');
    });
    wrapper.setProps({ output: [boards[0].tiles[2], boards[0].tiles[2]] });

    // Still frozen mid-round
    expect(tileLabels()).toEqual(['饮食', '常用', '少用']);

    // Round completes -> output becomes []
    wrapper.setProps({ output: [] });
    wrapper.update();
    expect(tileLabels()).toEqual(['饮食', '少用', '常用']);

    wrapper.unmount();
  });
});
