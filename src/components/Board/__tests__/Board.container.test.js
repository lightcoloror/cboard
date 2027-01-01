import { mapStateToProps, BoardContainer } from '../Board.container';
import { SYNC_STATUS } from '../Board.constants';

jest.mock('ogv', () => ({ OGVLoader: { base: '' } }));
jest.mock('dom-to-image', () => ({}));
jest.mock('../Board.component', () => () => null);

const createState = (boards, syncMeta = {}) => ({
  board: {
    boards,
    syncMeta,
    activeBoardId: null,
    output: [],
    navHistory: [],
    isLiveMode: false,
    improvedPhrase: null
  },
  communicator: {
    activeCommunicatorId: 'comm-1',
    communicators: [{ id: 'comm-1', boards: boards.map(b => b.id) }]
  },
  speech: {
    voices: [],
    options: { voiceURI: null, isCloud: false }
  },
  scanner: {},
  app: {
    displaySettings: {},
    navigationSettings: {},
    userData: null,
    isConnected: true,
    liveHelp: {
      isRootBoardTourEnabled: false,
      isSymbolSearchTourEnabled: false,
      isUnlockedTourEnabled: false
    }
  },
  language: { lang: 'en-US' },
  subscription: {
    premiumRequiredModalState: null,
    isInFreeCountry: true,
    isSubscribed: false,
    isOnTrialPeriod: false
  }
});

describe('Board.container', () => {
  test.each([
    [[], '不要'],
    [[{ id: 'i', label: '我' }], '不']
  ])('uses the appropriate tile feedback for output %j', (output, text) => {
    const speak = jest.fn();
    const changeOutput = jest.fn();
    const board = new BoardContainer({
      clickSymbol: jest.fn(),
      intl: { messages: {} },
      navigationSettings: {},
      output,
      speak,
      changeOutput
    });
    const tile = { id: 'no', label: '不', vocalization: '不要', standaloneVocalization: true };

    board.handleTileClick(tile);

    expect(speak).toHaveBeenCalledWith(text);
    expect(changeOutput).toHaveBeenCalledWith([...output, tile]);
  });

  describe('mapStateToProps', () => {
    describe('active board handling', () => {
      it('returns undefined for active board that is soft-deleted', () => {
        const boards = [{ id: 'board-1' }, { id: 'board-2' }];
        const syncMeta = {
          'board-2': { status: SYNC_STATUS.PENDING, isDeleted: true }
        };
        const state = {
          ...createState(boards, syncMeta),
          board: {
            ...createState(boards, syncMeta).board,
            activeBoardId: 'board-2'
          }
        };

        const props = mapStateToProps(state);

        expect(props.board).toBeUndefined();
      });

      // Note: Basic getVisibleBoards() filtering logic is tested in Board.selectors.test.js
      // This test covers the container-specific behavior: board: getVisibleBoards(state).find(board => board.id === activeBoardId)
    });

    it('maps unauthEditModalDismissed from the app state', () => {
      const boards = [{ id: 'board-1' }];
      const base = createState(boards);
      const state = {
        ...base,
        app: { ...base.app, unauthEditModalDismissed: true }
      };

      const props = mapStateToProps(state);

      expect(props.unauthEditModalDismissed).toBe(true);
    });
  });

  describe('handleLockClick (unauthenticated edit modal gating)', () => {
    const buildInstance = props => {
      const instance = new BoardContainer({
        showPremiumRequired: jest.fn(),
        isSubscriptionRequired: false,
        setIsSaving: jest.fn(),
        navigationSettings: {},
        isLogged: false,
        unauthEditModalDismissed: false,
        ...props
      });
      instance.state = { ...instance.state, isLocked: true };
      instance.setState = jest.fn();
      return instance;
    };

    it('opens the modal when logged out and it has not been dismissed', () => {
      const instance = buildInstance({
        isLogged: false,
        unauthEditModalDismissed: false
      });

      instance.handleLockClick();

      expect(instance.setState).toHaveBeenCalledWith({
        showUnauthEditModal: true
      });
    });

    it('unlocks directly when logged out but already dismissed', () => {
      const instance = buildInstance({
        isLogged: false,
        unauthEditModalDismissed: true
      });

      instance.handleLockClick();

      // Should not open the modal...
      expect(instance.setState).not.toHaveBeenCalledWith({
        showUnauthEditModal: true
      });
      // ...but go straight to the unlock updater (a function argument).
      expect(typeof instance.setState.mock.calls[0][0]).toBe('function');
    });
  });

  describe('demo route isolation', () => {
    const buildInstance = demoMode => {
      const board = { id: 'root', isFixed: false, tiles: [] };
      const props = {
        demoMode,
        match: { params: {} },
        board,
        boards: [board],
        communicator: { rootBoard: 'root' },
        changeBoard: jest.fn(),
        history: {
          push: jest.fn(),
          replace: jest.fn()
        }
      };
      const instance = new BoardContainer(props);
      instance.setState = jest.fn();
      return { instance, props };
    };

    it('keeps the dedicated demo URL when loading the initial board', async () => {
      const { instance, props } = buildInstance(true);

      await instance.componentDidMount();

      expect(props.changeBoard).toHaveBeenCalledWith('root');
      expect(props.history.replace).not.toHaveBeenCalled();
    });

    it('waits for the target board before opening a guest edit prompt from settings', async () => {
      const { instance, props } = buildInstance(false);
      const previous = { ...props, board: { id: 'old' }, location: { state: { boardAction: 'edit' } } };
      instance.props = previous;
      instance.setState = jest.fn((update, done) => done?.());
      await instance.componentDidMount();
      expect(instance.setState).not.toHaveBeenCalledWith(expect.objectContaining({ pendingEdit: true }));

      instance.props = props;
      instance.componentDidUpdate(previous);
      expect(instance.setState).toHaveBeenCalledWith({ showUnauthEditModal: true, pendingEdit: true });
    });

    it('keeps the dedicated demo URL during internal board navigation', () => {
      const { instance, props } = buildInstance(true);

      instance.pushBoardLocation('food');
      instance.replaceBoardLocation('/board/food');

      expect(props.history.push).not.toHaveBeenCalled();
      expect(props.history.replace).not.toHaveBeenCalled();
    });

    it('preserves normal CBoard routing outside demo mode', async () => {
      const { instance, props } = buildInstance(false);

      await instance.componentDidMount();
      instance.pushBoardLocation('food');

      expect(props.history.replace).toHaveBeenCalledWith('board/root');
      expect(props.history.push).toHaveBeenCalledWith('food');
    });
  });

  describe('new linked board ownership', () => {
    const tile = {
      id: 'tile-1',
      type: 'board',
      label: 'Personal board',
      loadBoard: 'personal-board',
      linkedBoard: false
    };

    const buildInstance = userData => {
      const props = {
        userData,
        board: {
          id: 'parent-board-123456',
          name: 'Parent',
          tiles: [],
          email: 'support@cboard.io',
          author: 'Cboard Team'
        },
        communicator: {
          id: 'cboard_default',
          email: 'support@cboard.io',
          boards: ['parent-board-123456']
        },
        createTile: jest.fn(),
        createBoard: jest.fn(),
        saveVerifiedBoards: jest.fn().mockResolvedValue(true),
        switchBoard: jest.fn(),
        verifyAndAddBoardCommunicator: jest.fn(),
        history: { replace: jest.fn() },
        setIsSaving: jest.fn()
      };
      const instance = new BoardContainer(props);
      instance.state.isLocked = false;
      instance.setState = jest.fn();
      return { instance, props };
    };

    it('associates a guest board locally before navigating to it', async () => {
      jest.useFakeTimers();
      const { instance, props } = buildInstance({});

      await instance.handleAddTileEditorSubmit(tile);

      expect(props.saveVerifiedBoards).toHaveBeenCalledWith(
        [expect.objectContaining({ board: expect.objectContaining({ id: 'personal-board' }), create: true, expectedBoard: null })],
        expect.objectContaining({ guard: expect.any(Function) })
      );
      expect(props.createBoard).not.toHaveBeenCalled();
      expect(props.verifyAndAddBoardCommunicator).not.toHaveBeenCalled();
      expect(props.switchBoard).not.toHaveBeenCalled();
      jest.runOnlyPendingTimers();
      expect(props.switchBoard).toHaveBeenCalledWith('personal-board');
      jest.useRealTimers();
    });

    it('verifies a logged-in board locally before scheduling the existing API flow', async () => {
      const { instance, props } = buildInstance({
        name: 'Caregiver',
        email: 'caregiver@example.com'
      });
      instance.scheduleNativeCloudSync = jest.fn();

      await instance.handleAddTileEditorSubmit(tile);

      expect(props.verifyAndAddBoardCommunicator).not.toHaveBeenCalled();
      expect(props.saveVerifiedBoards).toHaveBeenCalledWith(
        [expect.objectContaining({ create: true, board: expect.objectContaining({ id: 'personal-board' }) })],
        expect.any(Object)
      );
      expect(instance.scheduleNativeCloudSync).toHaveBeenCalledWith(expect.objectContaining({
        kind: 'add', payload: tile, logged: true
      }));
    });

    it('associates a logged-in board before starting API persistence', async () => {
      const { instance, props } = buildInstance({
        name: 'Caregiver',
        email: 'caregiver@example.com'
      });
      Object.assign(props, {
        intl: { formatMessage: jest.fn(() => 'My board') },
        lang: 'zh-CN',
        updateBoard: jest.fn(),
        verifyAndUpsertCommunicator: jest.fn(),
        updateApiObjectsNoChild: jest.fn().mockResolvedValue('server-board'),
        updateApiObjects: jest.fn(),
        replaceBoard: jest.fn()
      });

      await instance.handleApiUpdates(tile);

      expect(props.verifyAndAddBoardCommunicator).toHaveBeenCalledWith(
        props.communicator,
        'personal-board'
      );
      expect(props.verifyAndUpsertCommunicator).not.toHaveBeenCalled();
      expect(props.updateApiObjectsNoChild).toHaveBeenCalledWith(
        expect.objectContaining({ id: 'personal-board' }),
        true
      );
    });
  });
});

test('a real first card uses its own voice callback and still appends exactly once', () => {
  const speak = jest.fn();
  const onEnd = jest.fn();
  const changeOutput = jest.fn();
  const instance = new BoardContainer({
    clickSymbol: jest.fn(), intl: { messages: {} }, navigationSettings: {},
    output: [], speak, changeOutput
  });
  const tile = { id: 'yes', label: '是' };
  instance.handleTileClick(tile, onEnd);
  expect(speak).toHaveBeenCalledWith('是', onEnd, { preferStatic: true });
  expect(onEnd).not.toHaveBeenCalled();
  expect(changeOutput.mock.calls).toEqual([[[tile]]]);
  speak.mock.calls[0][1]();
  expect(onEnd).toHaveBeenCalledTimes(1);
});

test('quiet and edit paths cannot fake a successful spoken tap', () => {
  const onEnd = jest.fn();
  const speak = jest.fn();
  const instance = new BoardContainer({
    clickSymbol: jest.fn(), intl: { messages: {} }, navigationSettings: { quietBuilderMode: true },
    output: [], speak, changeOutput: jest.fn()
  });
  instance.handleTileClick({ id: 'yes', label: '是' }, onEnd);
  instance.state.isSelecting = true;
  instance.toggleTileSelect = jest.fn();
  instance.handleTileClick({ id: 'yes', label: '是' }, onEnd);
  expect(speak).not.toHaveBeenCalled();
  expect(onEnd).not.toHaveBeenCalled();
});

test('never writes projected, stale, duplicate or incomplete layout ids back into a board', () => {
  const tiles = [{ id: 'water' }, { id: 'rest' }];
  const board = { id: 'root', tiles };
  const updateBoard = jest.fn();
  const replaceBoard = jest.fn();
  const instance = new BoardContainer({ board, updateBoard, replaceBoard, navigationSettings: {} });
  instance.saveApiBoardOperation = jest.fn();
  instance.updateIfFeaturedBoard = next => next;
  instance.state.isLocked = false;
  const apply = (...ids) => instance.handleLayoutChange(ids.map((i, x) => ({ i, x, y: 0 })));
  apply('water', 'device_private_guide_photo', 'rest');
  apply('water', 'stale');
  apply('water', 'water');
  apply('water');
  expect(replaceBoard).not.toHaveBeenCalled();
  expect(updateBoard).not.toHaveBeenCalled();
  expect(instance.saveApiBoardOperation).not.toHaveBeenCalled();
  apply('rest', 'water');
  expect(updateBoard.mock.calls).toEqual([[{ ...board, tiles: [tiles[1], tiles[0]] }]]);
  expect(instance.saveApiBoardOperation).toHaveBeenCalledTimes(1);
});

test('a private photo is voiced locally without copying its bytes to the draft or sending its label to click analytics', () => {
  const clickSymbol = jest.fn();
  const speak = jest.fn();
  const changeOutput = jest.fn();
  const instance = new BoardContainer({
    clickSymbol, speak, changeOutput, output: [], intl: { messages: {} }, navigationSettings: {}
  });
  const card = { id: 'local', boardId: 'root', label: '杯子', scope: 'device-private' };
  const tile = { ...card, image: 'data:image/png;base64,TEST' };
  instance.handleTileClick(tile);
  expect(clickSymbol).not.toHaveBeenCalled();
  expect(speak).toHaveBeenCalledWith('杯子');
  expect(changeOutput).toHaveBeenCalledWith([card]);
  expect(tile.image).toContain('TEST');
});
