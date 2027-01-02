import React from 'react';
import { connect } from 'react-redux';
import CommunicatorDialog, {
  PUBLIC_BOARDS_TAB_ENABLED
} from './CommunicatorDialog.component';
import { TAB_INDEXES } from './CommunicatorDialog.constants';
import { injectIntl } from 'react-intl';
import shortid from 'shortid';
import API from '../../../api';
import {
  deleteBoardCommunicator,
  verifyAndAddBoardCommunicator,
  verifyAndUpsertCommunicator,
  upsertApiCommunicator,
  pushCommunicator
} from '../Communicator.actions';
import { deleteBoard, deleteApiBoard, restoreBoard } from '../../Board/Board.actions';
import { showNotification } from '../../Notifications/Notifications.actions';
import { getVisibleBoards } from '../../Board/Board.selectors';
import {
  addBoards,
  replaceBoard,
  createBoard,
  updateBoard,
  updateApiObjectsNoChild,
  updateApiBoard
} from '../../Board/Board.actions';
import { disableTour } from '../../App/App.actions';
import messages from './CommunicatorDialog.messages';
import { resolveCommunicationBoardName } from '../../../common/communicationSupport/resolvers';
import { showUndoSnackbar } from '../../../common/communicationSupport/undoSnackbarBus';

const BOARDS_PAGE_LIMIT = 10;
const INITIAL_STATE = {
  page: 0,
  total: 0,
  search: '',
  data: []
};

const normalizeBoardSearch = value => String(value || '').normalize('NFKC').trim().toLowerCase();

const findBoards = (boards, criteria, page, search = '', intl) => {
  let result = boards;
  for (let [key, value] of Object.entries(criteria)) {
    result = result.filter(
      board =>
        (board.hasOwnProperty(key) && board[key] === value) ||
        !board.hasOwnProperty(key)
    );
  }
  const query = normalizeBoardSearch(search);
  if (query) {
    result = result.filter(board =>
      [resolveCommunicationBoardName(board, intl), board.name, board.author]
        .some(value => normalizeBoardSearch(value).includes(query))
    );
  }
  return {
    limit: BOARDS_PAGE_LIMIT,
    offset: 0,
    search: search,
    page: page,
    total: result.length,
    data: result.slice((page - 1) * BOARDS_PAGE_LIMIT, page * BOARDS_PAGE_LIMIT)
  };
};

export class CommunicatorDialogContainer extends React.Component {
  constructor(props) {
    super(props);

    this.state = {
      loading: false,
      boards: props.communicatorBoards, // First time => Communicator Boards Tab
      total: props.communicatorBoards.length,
      selectedTab: TAB_INDEXES.COMMUNICATOR_BOARDS,
      totalPages: Math.ceil(
        props.communicatorBoards.length / BOARDS_PAGE_LIMIT
      ),
      page: 1,
      search: '',
      isSearchOpen: false,
      communicatorBoards: findBoards(props.communicatorBoards, {}, 1)
    };
  }

  componentDidMount() {
    this._isMounted = true;
  }

  componentWillUnmount() {
    this._isMounted = false;
    clearTimeout(this.searchTimeout);
  }

  async onTabChange(event, selectedTab = TAB_INDEXES.COMMUNICATOR_BOARDS) {
    const publicBoardsEnabled =
      this.props.showPublicBoardsTab ?? PUBLIC_BOARDS_TAB_ENABLED;
    const nextTab =
      !publicBoardsEnabled && selectedTab === TAB_INDEXES.PUBLIC_BOARDS
        ? TAB_INDEXES.COMMUNICATOR_BOARDS
        : selectedTab;
    this.setState({ selectedTab: nextTab, loading: true });
    const tabData = await this.doSearch('', 1, nextTab);
    this.setState({
      ...tabData,
      selectedTab: nextTab,
      page: 1,
      search: '',
      isSearchOpen: false,
      loading: false
    });
  }

  async loadNextPage() {
    this.setState({ nextPageLoading: true });
    const page = this.state.page + 1;
    const { search, selectedTab, boards } = this.state;
    const tabData = await this.doSearch(search, page, selectedTab);
    this.setState({
      ...tabData,
      boards: boards.concat(tabData.boards),
      page: page,
      loading: false,
      nextPageLoading: false
    });
  }

  async doSearch(
    search = this.state.search,
    page = this.state.page,
    selectedTab = this.state.selectedTab
  ) {
    let boards = [];
    let totalPages = 1;
    let total = 0;

    switch (selectedTab) {
      case TAB_INDEXES.COMMUNICATOR_BOARDS:
        const commState = findBoards(
          this.props.communicatorBoards,
          {},
          page,
          search,
          this.props.intl
        );
        boards = boards.concat(commState.data);
        total = commState.total;
        totalPages = Math.ceil(commState.total / BOARDS_PAGE_LIMIT);
        break;
      case TAB_INDEXES.PUBLIC_BOARDS:
        let externalState = INITIAL_STATE;
        try {
          externalState = await API.getPublicBoards({
            limit: BOARDS_PAGE_LIMIT,
            page,
            search
          });
        } catch (err) {
          externalState = findBoards(
            this.props.availableBoards,
            {
              isPublic: true,
              hidden: false
            },
            page,
            search,
            this.props.intl
          );
        }
        boards = boards.concat(externalState.data);
        total = externalState.total;
        totalPages = Math.ceil(externalState.total / BOARDS_PAGE_LIMIT);
        break;
      case TAB_INDEXES.MY_BOARDS:
        let myBoardsResponse = INITIAL_STATE;
        try {
          myBoardsResponse = await API.getMyBoards({
            limit: BOARDS_PAGE_LIMIT,
            page,
            search
          });
        } catch (err) {
          myBoardsResponse = findBoards(
            this.props.availableBoards,
            {
              email: this.props.userData.email,
              hidden: false
            },
            page,
            search,
            this.props.intl
          );
        }
        boards = boards.concat(myBoardsResponse.data);
        total = myBoardsResponse.total;
        totalPages = Math.ceil(myBoardsResponse.total / BOARDS_PAGE_LIMIT);
        break;
      default:
        break;
    }
    return {
      boards,
      totalPages,
      total
    };
  }

  async onSearch(search = this.state.search) {
    this.setState({
      search,
      boards: [],
      loading: true,
      page: 1,
      totalPages: 1
    });
    if (this.searchTimeout) {
      clearTimeout(this.searchTimeout);
    }
    this.searchTimeout = setTimeout(async () => {
      const { boards, totalPages, total } = await this.doSearch(search);
      this.setState({
        boards,
        page: 1,
        total,
        totalPages,
        loading: false
      });
    }, 500);
  }

  async addOrRemoveBoard(board) {
    const BOARD_ACTIONS_MAP = {
      [TAB_INDEXES.COMMUNICATOR_BOARDS]: 'communicatorBoardsAction',
      [TAB_INDEXES.PUBLIC_BOARDS]: 'addOrRemoveAction',
      [TAB_INDEXES.MY_BOARDS]: 'addOrRemoveAction'
    };
    const action = BOARD_ACTIONS_MAP[this.state.selectedTab];
    await this[action](board);
  }

  async communicatorBoardsAction(board) {
    // If Communicator Tab is selected, the board should be removed from the Communicator
    const communicatorBoards = this.props.communicatorBoards.filter(
      cb => cb.id !== board.id
    );
    await this.updateCommunicatorBoards(communicatorBoards);
    this.setState({ boards: communicatorBoards });
  }

  async copyBoard(board) {
    const { intl, showNotification } = this.props;
    try {
      let rootBoard = board;
      let bundledBoards;
      try {
        const bundle = await API.getPublicBoardBundle(board.id);
        bundledBoards = new Map(bundle.data.map(item => [item.id, item]));
        rootBoard = bundledBoards.get(bundle.rootBoardId) || board;
      } catch (error) {
        bundledBoards = new Map(
          this.props.availableBoards
            .filter(item => item.isPublic)
            .map(item => [item.id, item])
        );
        bundledBoards.set(board.id, board);
      }
      await this.createBoardsRecursively(rootBoard, undefined, bundledBoards);
      showNotification(intl.formatMessage(messages.boardAddedToCommunicator));
    } catch (err) {
      console.log(err.message);
      showNotification(intl.formatMessage(messages.boardCopyError));
    }
  }

  async createBoardsRecursively(board, records, bundledBoards) {
    const {
      createBoard,
      verifyAndAddBoardCommunicator,
      currentCommunicator,
      userData,
      updateApiObjectsNoChild,
      availableBoards,
      intl
    } = this.props;

    //prevent shit
    if (!board) {
      return;
    }
    if (records) {
      //get the list of next boards in records
      let nextBoardsRecords = records.map(entry => entry.next);
      if (nextBoardsRecords.includes(board.id)) {
        return;
      }
    }

    let newBoard = {
      ...board,
      isPublic: false,
      id: shortid.generate(),
      hidden: false,
      author: '',
      email: ''
    };
    if (!newBoard.name) {
      newBoard.name = newBoard.nameKey
        ? intl.formatMessage({ id: newBoard.nameKey })
        : intl.formatMessage(messages.noTitle);
    }
    if ('name' in userData && 'email' in userData) {
      newBoard = {
        ...newBoard,
        author: userData.name,
        email: userData.email
      };
    }
    createBoard(newBoard);
    if (!records) {
      verifyAndAddBoardCommunicator({ ...currentCommunicator }, newBoard.id);
    }

    if (!records) {
      records = [{ prev: board.id, next: newBoard.id }];
    } else {
      records.push({ prev: board.id, next: newBoard.id });
    }
    this.updateBoardReferences(board, newBoard, records);

    // Loggedin user?
    if ('name' in userData && 'email' in userData) {
      try {
        const boardId = await updateApiObjectsNoChild(newBoard, true);
        newBoard = {
          ...newBoard,
          id: boardId
        };
      } catch (err) {
        console.log(err.message);
      }
    }

    if (board.tiles.length < 1) {
      return;
    }

    //return condition
    for (const tile of board.tiles) {
      if (tile.loadBoard && !tile.linkedBoard) {
        if (bundledBoards) {
          const nextBoard = bundledBoards.get(tile.loadBoard);
          if (nextBoard) {
            await this.createBoardsRecursively(
              nextBoard,
              records,
              bundledBoards
            );
          }
          continue;
        }
        try {
          const nextBoard = await API.getBoard(tile.loadBoard);
          await this.createBoardsRecursively(nextBoard, records);
        } catch (err) {
          if (!err.respose || err.response?.status === 404) {
            //look for this board in available boards
            const localBoard = availableBoards.find(
              b => b.id === tile.loadBoard
            );
            if (localBoard) {
              await this.createBoardsRecursively(localBoard, records);
            }
          }
        }
      }
    }
  }

  updateBoardReferences(board, newBoard, records) {
    const { availableBoards, updateBoard } = this.props;
    //get the list of prev boards in records, but remove the current board
    let prevBoardsRecords = records.map(entry => entry.prev);
    prevBoardsRecords = prevBoardsRecords.filter(id => id !== newBoard.id);
    //look for reference to the original board id
    availableBoards.forEach(b => {
      b.tiles.forEach((tile, index) => {
        if (
          //general case: tile can contains reference to the board
          tile &&
          tile.loadBoard &&
          tile.loadBoard === board.id
        ) {
          b.tiles.splice(index, 1, {
            ...tile,
            loadBoard: newBoard.id
          });
          try {
            updateBoard(b);
          } catch (err) {
            console.log(err.message);
          }
        }
        if (
          //special case: tile can contains reference to a prev board in records!
          tile &&
          tile.loadBoard &&
          prevBoardsRecords.includes(tile.loadBoard)
        ) {
          const el = records.find(e => e.prev === tile.loadBoard);
          b.tiles.splice(index, 1, {
            ...tile,
            loadBoard: el.next
          });
          try {
            updateBoard(b);
          } catch (err) {
            console.log(err.message);
          }
        }
      });
    });
  }

  async addOrRemoveAction(board) {
    // If All My Boards Tab is selected, the board should be added/removed to/from the Communicator
    let communicatorBoards = [...this.props.communicatorBoards];
    const boardIndex = communicatorBoards.findIndex(b => b.id === board.id);
    if (boardIndex >= 0) {
      communicatorBoards.splice(boardIndex, 1);
      this.props.showNotification(
        this.props.intl.formatMessage(messages.boardRemovedFromCommunicator)
      );
    } else {
      communicatorBoards.push(board);
      this.props.showNotification(
        this.props.intl.formatMessage(messages.boardAddedToCommunicator)
      );
    }

    await this.updateCommunicatorBoards(communicatorBoards);

    // Need to fetch board if its not locally available
    if (
      boardIndex < 0 &&
      this.props.availableBoards.findIndex(b => b.id === board.id) < 0
    ) {
      let boards = [];
      try {
        const boardData = await API.getBoard(board.id);
        boards.push(boardData);
      } catch (e) {}
      this.props.addBoards(boards);
    }
  }

  async updateCommunicatorBoards(boards) {
    const { currentCommunicator, pushCommunicator } = this.props;

    const updatedCommunicatorData = {
      ...currentCommunicator,
      boards: boards.map(cb => cb.id)
    };

    try {
      await pushCommunicator(updatedCommunicatorData);
    } catch (err) {
      console.error('Error upserting communicator', err);
    }
  }

  async publishBoard(board) {
    const { userData, replaceBoard, showNotification, intl } = this.props;
    if (board.isPublic !== true) return;
    try {
      if (!(userData?.id || userData?._id || userData?.email)) throw new Error();
      const saved = await API.updateBoard({ ...board, isPublic: false });
      if (saved?.isPublic !== false) throw new Error();
      const updated = { ...board, ...saved };
      replaceBoard(board, updated);
      this.setState(({ boards }) => ({
        boards: boards.map(item => item.id === board.id ? updated : item)
      }));
      showNotification(intl.formatMessage(messages.boardUnpublished));
    } catch (_) {
      showNotification('取消公开未确认，请检查网络和登录状态后重试');
    }
  }


  async boardReport(reportedBoardData) {
    const {
      language: { lang }
    } = this.props;
    reportedBoardData.whistleblower.language = lang;
    await API.boardReport(reportedBoardData);
    return;
  }

  async setRootBoard(board) {
    const { currentCommunicator, pushCommunicator } = this.props;

    const updatedCommunicatorData = {
      ...currentCommunicator,
      rootBoard: board.id
    };
    try {
      await pushCommunicator(updatedCommunicatorData);
    } catch (err) {
      console.error('Error upserting communicator', err);
    }
  }

  openSearchBar() {
    this.setState({ isSearchOpen: true });
  }

  async deleteMyBoard(board) {
    const {
      showNotification,
      deleteBoard,
      restoreBoard,
      createBoard,
      communicators,
      deleteApiBoard,
      userData,
      intl,
      pushCommunicator
    } = this.props;
    const boardSnapshot = JSON.parse(JSON.stringify(board));
    const affectedCommunicators = communicators
      .filter(comm => Array.isArray(comm.boards) && comm.boards.includes(board.id))
      .map(comm => JSON.parse(JSON.stringify(comm)));
    const previousBoards = this.state.boards.slice();
    const previousIndex = previousBoards.findIndex(b => b.id === board.id);
    const isLoggedIn = Boolean(userData && 'name' in userData && 'email' in userData);

    deleteBoard(board.id);

    for await (const comm of communicators) {
      if (comm.boards.includes(board.id)) {
        const filteredCommunicator = {
          ...comm,
          boards: comm.boards.filter(b => b !== board.id)
        };

        try {
          await pushCommunicator(filteredCommunicator);
        } catch (err) {
          console.error('Error upserting communicator', err);
        }
      }
    }

    const nextBoards = previousBoards.filter(b => b.id !== board.id);
    this.setState({
      boards: nextBoards
    });
    showNotification(intl.formatMessage(messages.boardDeleted));

    showUndoSnackbar({
      message: boardSnapshot.name
        ? `已删除图板「${boardSnapshot.name}」`
        : '已删除图板',
      onUndo: async () => {
        if (typeof restoreBoard === 'function') {
          restoreBoard(boardSnapshot);
        } else if (typeof createBoard === 'function') {
          createBoard(boardSnapshot);
        }
        for (const comm of affectedCommunicators) {
          try {
            await pushCommunicator(comm);
          } catch (err) {
            console.error('Error restoring communicator', err);
          }
        }
        if (this._isMounted) {
          this.setState(prevState => {
            if (prevState.boards.some(b => b.id === boardSnapshot.id)) {
              return null;
            }
            const restoredBoards = prevState.boards.slice();
            const insertAt =
              previousIndex >= 0
                ? Math.min(previousIndex, restoredBoards.length)
                : restoredBoards.length;
            restoredBoards.splice(insertAt, 0, boardSnapshot);
            return { boards: restoredBoards };
          });
        }
      },
      onExpire: () => {
        if (!isLoggedIn) return;
        Promise.resolve(deleteApiBoard(boardSnapshot.id)).catch(() => {});
      }
    });
  }

  async updateMyBoard(board) {
    const { updateBoard, updateApiBoard, userData } = this.props;
    updateBoard(board);
    const sBoards = this.state.boards;
    const index = sBoards.findIndex(b => board.id === b.id);
    sBoards.splice(index, 1, board);
    this.setState({
      boards: sBoards
    });

    // Loggedin user?
    if ('name' in userData && 'email' in userData) {
      try {
        await updateApiBoard(board);
      } catch (err) {}
    }
  }

  render() {
    const limit = this.state.page * BOARDS_PAGE_LIMIT;
    const communicatorBoardsIds = this.props.communicatorBoards.map(b => b.id);
    const dialogProps = {
      ...this.props,
      ...this.state,
      limit,
      communicator: this.props.currentCommunicator,
      communicatorBoardsIds,
      addOrRemoveBoard: this.addOrRemoveBoard.bind(this),
      deleteMyBoard: this.deleteMyBoard.bind(this),
      updateMyBoard: this.updateMyBoard.bind(this),
      publishBoard: this.publishBoard.bind(this),
      setRootBoard: this.setRootBoard.bind(this),
      copyBoard: this.copyBoard.bind(this),
      boardReport: this.boardReport.bind(this),
      loadNextPage: this.loadNextPage.bind(this),
      onTabChange: this.onTabChange.bind(this),
      onSearch: this.onSearch.bind(this),
      openSearchBar: this.openSearchBar.bind(this),
      disableTour: this.props.disableTour
    };

    return <CommunicatorDialog {...dialogProps} />;
  }
}

export const mapStateToProps = (
  { board, communicator, language, app },
  ownProps
) => {
  const activeCommunicatorId = communicator.activeCommunicatorId;
  const currentCommunicator = communicator.communicators.find(
    communicator => communicator.id === activeCommunicatorId
  );

  const visibleBoards = getVisibleBoards({ board });
  const communicatorBoardIds = Array.isArray(currentCommunicator?.boards)
    ? currentCommunicator.boards
    : [];
  const communicatorBoards = visibleBoards.filter(
    board => communicatorBoardIds.indexOf(board.id) >= 0
  );

  const { userData, displaySettings } = app;
  const cboardBoards = visibleBoards.filter(
    board => board.email === 'support@cboard.io'
  );
  const communicatorTour = app.liveHelp.communicatorTour || {
    isCommBoardsEnabled: true,
    isPublicBoardsEnabled: true,
    isAllMyBoardsEnabled: true
  };

  return {
    ...ownProps,
    communicators: communicator.communicators,
    currentCommunicator,
    communicatorBoards,
    cboardBoards,
    availableBoards: visibleBoards,
    userData,
    language,
    activeBoardId: board.activeBoardId,
    dark: displaySettings.darkThemeActive,
    communicatorTour,
    isSymbolSearchTourEnabled: app.liveHelp.isSymbolSearchTourEnabled
  };
};

const mapDispatchToProps = {
  addBoards,
  replaceBoard,
  showNotification,
  deleteBoard,
  restoreBoard,
  deleteApiBoard,
  deleteBoardCommunicator,
  createBoard,
  updateBoard,
  verifyAndAddBoardCommunicator,
  updateApiObjectsNoChild,
  updateApiBoard,
  disableTour,
  verifyAndUpsertCommunicator,
  upsertApiCommunicator,
  pushCommunicator
};

export default connect(
  mapStateToProps,
  mapDispatchToProps
)(injectIntl(CommunicatorDialogContainer));
