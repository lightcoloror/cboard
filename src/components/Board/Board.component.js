import React, { Component } from 'react';
import PropTypes from 'prop-types';
import keycode from 'keycode';
import classNames from 'classnames';
import CheckCircleIcon from '@material-ui/icons/CheckCircle';
import VolumeUpIcon from '@material-ui/icons/VolumeUp';
import { Scanner, Scannable } from 'react-scannable';
import TextField from '@material-ui/core/TextField';
import Button from '@material-ui/core/Button';
import Dialog from '@material-ui/core/Dialog';
import DialogActions from '@material-ui/core/DialogActions';
import DialogContent from '@material-ui/core/DialogContent';
import DialogTitle from '@material-ui/core/DialogTitle';
import Alert from '@material-ui/lab/Alert';

import FixedGrid from '../FixedGrid';
import Grid from '../Grid';
import Symbol from './Symbol';
import OutputContainer from './Output';
import Navbar from './Navbar';
import EditToolbar from './EditToolbar';
import Tile from './Tile';
import EmptyBoard from './EmptyBoard';
import CommunicatorToolbar from '../Communicator/CommunicatorToolbar';
import { DISPLAY_SIZE_GRID_COLS } from '../Settings/Display/Display.constants';
import NavigationButtons from '../NavigationButtons';
import EditGridButtons from '../EditGridButtons';
import { DEFAULT_ROWS_NUMBER, DEFAULT_COLUMNS_NUMBER } from './Board.constants';

import { Link } from 'react-router-dom';

import messages from './Board.messages';

import './Board.css';
import BoardTour from './BoardTour/BoardTour';
import ScrollButtons from '../ScrollButtons';
import { NAVIGATION_BUTTONS_STYLE_SIDES } from '../Settings/Navigation/Navigation.constants';
import ImprovePhraseOutput from './ImprovePhraseOutput';
import CommunicationSupportFeature from './CommunicationSupport';
import ActionPictogramIcon from './CommunicationSupport/ActionPictogramIcon';
import { WeChatSpeechHint } from './CommunicationSupport/WeChatGuidance';
import { startPatientBoardScroll, trackPatientBoardScroll } from './patientBoardScroll';
import { resolveTileLabel, resolveBoardName } from '../../helpers';
import { COMMUNICATION_SUPPORT_VARIANTS } from '../../common/communicationSupport/legacy';
import { applyPersonalImagePreferencesToItems } from '../../common/communicationSupport/personalImagePreferences';
import {
  createDisplayOrderingSnapshot,
  sortPictogramsForDisplay
} from '../../common/communicationSupport/pictogramOrdering';
import {
  COMMUNICATION_PREFERENCES_CHANGED_EVENT,
  loadCommunicationPreferences,
  loadPictogramOrdering,
  recordPictogramUsage
} from '../../common/communicationSupport/localData';

export class Board extends Component {
  handleCommunicationModeChange = mode => {
    if (this.state.communicationMode !== mode)
      this.setState({ communicationMode: mode, patientHeaderCollapsed: false });
  };
  static propTypes = {
    board: PropTypes.shape({
      id: PropTypes.string,
      name: PropTypes.string,
      tiles: PropTypes.arrayOf(PropTypes.object)
    }),
    output: PropTypes.arrayOf(PropTypes.object),
    /**
     * @ignore
     */
    className: PropTypes.string,
    /**
     *
     */
    disableBackButton: PropTypes.bool,
    /**
     * Callback fired when board tiles are deleted
     */
    onDeleteClick: PropTypes.func,
    deleteContextKey: PropTypes.string,
    /**
     * Callback fired when a board tile is focused
     */
    onFocusTile: PropTypes.func,
    /**
     * Callback fired when a board tile is clicked
     */
    onTileClick: PropTypes.func,
    onSaveBoardClick: PropTypes.func,
    editBoardTitle: PropTypes.func,
    /**
     *
     */
    onLockNotify: PropTypes.func,
    onScannerActive: PropTypes.func,
    /**
     * Callback fired when requesting to load previous board
     */
    onRequestPreviousBoard: PropTypes.func,
    /**
     * Callback fired when requesting to travel and load root board
     */
    onRequestToRootBoard: PropTypes.func,
    /**
     *
     */
    selectedTileIds: PropTypes.arrayOf(PropTypes.string),
    displaySettings: PropTypes.object,
    navigationSettings: PropTypes.object,
    scannerSettings: PropTypes.object,
    userData: PropTypes.object,
    deactivateScanner: PropTypes.func,
    navHistory: PropTypes.arrayOf(PropTypes.string),
    emptyVoiceAlert: PropTypes.bool,
    offlineVoiceAlert: PropTypes.bool,
    onBoardTypeChange: PropTypes.func,
    isFixedBoard: PropTypes.bool,
    onAddRemoveColumn: PropTypes.func,
    onAddRemoveRow: PropTypes.func,
    onLayoutChange: PropTypes.func,
    isRootBoardTourEnabled: PropTypes.bool,
    isUnlockedTourEnabled: PropTypes.bool,
    disableTour: PropTypes.func,
    copiedTiles: PropTypes.arrayOf(PropTypes.object),
    setIsScroll: PropTypes.func,
    isScroll: PropTypes.bool,
    totalRows: PropTypes.number,
    demoMode: PropTypes.bool,
    personalImagePreferences: PropTypes.arrayOf(PropTypes.object),
    personalImageIdentity: PropTypes.shape({
      patientId: PropTypes.string,
      workspaceId: PropTypes.string
    })
  };

  static defaultProps = {
    displaySettings: {
      uiSize: 'Standard',
      labelPosition: 'Below',
      shareShowActive: false,
      hideOutputActive: false
    },
    navigationSettings: {},
    scannerSettings: { active: false, delay: 2000, strategy: 'automatic' },
    selectedTileIds: [],
    output: [],
    emptyVoiceAlert: false,
    userData: {},
    demoMode: false,
    personalImagePreferences: [],
    personalImageIdentity: { patientId: '', workspaceId: '' }
  };

  constructor(props) {
    super(props);
    const preferences = loadCommunicationPreferences();
    const initialOrdering = loadPictogramOrdering();

    this.state = {
      openTitleDialog: false,
      welcomeReopen: false,
      communicationMode: 'receive',
      compactViewport: false,
      patientHeaderCollapsed: false,
      speechFailed: false,
      titleDialogValue: props.board && props.board.name ? props.board.name : '',
      pictogramSortMode: preferences.pictogramSortMode,
      pictogramOrdering: initialOrdering,
      displayPictogramOrdering: createDisplayOrderingSnapshot(initialOrdering),
      orderingRoundLocked:
        Array.isArray(props.output) && props.output.length > 0
    };

    this.boardContainerRef = React.createRef();
    this.fixedBoardContainerRef = React.createRef();
    this.communicationSupportRef = React.createRef();
    this.patientScroller = null;
    this.patientScroll = startPatientBoardScroll();
  }

  componentDidMount() {
    window.addEventListener('tuyujia-speech-failed', this.handleSpeechFailure);
    window.addEventListener(
      'tuyujia-speech-succeeded',
      this.handleSpeechSuccess
    );
    if (this.props.scannerSettings.active) {
      this.props.onScannerActive();
    }
    window.addEventListener(
      COMMUNICATION_PREFERENCES_CHANGED_EVENT,
      this.handleCommunicationPreferencesChanged
    );
    this.compactViewport = window.matchMedia?.(
      '(max-width: 639px), (max-width: 950px) and (pointer: coarse)'
    );
    if (this.compactViewport?.addEventListener) {
      this.compactViewport.addEventListener('change', this.updateCompactViewport);
    } else {
      this.compactViewport?.addListener?.(this.updateCompactViewport);
    }
    this.updateCompactViewport();
  }

  componentDidUpdate(previousProps, previousState) {
    const boardChanged = previousProps.board.id !== this.props.board.id;
    const modeChanged = previousState.communicationMode !== this.state.communicationMode;
    const scroller = this.isPatientBrowsing()
      ? (this.props.board.isFixed ? this.fixedBoardContainerRef : this.boardContainerRef).current
      : null;
    if (scroller !== this.patientScroller) {
      this.stopPatientScroll();
      if (scroller) {
        this.patientScroller = scroller;
        scroller.addEventListener('scroll', this.schedulePatientScroll, { passive: true });
        this.patientDialogs = new MutationObserver(this.checkPatientDialogs);
        this.patientDialogs.observe(document.body, {
          childList: true,
          subtree: true,
          attributes: true,
          attributeFilter: ['aria-hidden', 'hidden', 'open']
        });
        this.checkPatientDialogs();
      }
      this.resetPatientHeader();
    }
    if (scroller && (boardChanged || modeChanged)) {
      scroller.scrollTop = 0;
      this.resetPatientHeader();
    }

    const prevOutputLength = Array.isArray(previousProps.output)
      ? previousProps.output.length
      : 0;
    const nextOutputLength = Array.isArray(this.props.output)
      ? this.props.output.length
      : 0;
    const sortModeChanged =
      previousState.pictogramSortMode !== this.state.pictogramSortMode;
    const roundEnded = prevOutputLength > 0 && nextOutputLength === 0;
    const orderingUpdatedBeforeRound =
      !this.state.orderingRoundLocked &&
      nextOutputLength === 0 &&
      previousState.pictogramOrdering !== this.state.pictogramOrdering;

    if (roundEnded || sortModeChanged || orderingUpdatedBeforeRound) {
      this.setState({
        displayPictogramOrdering: createDisplayOrderingSnapshot(
          this.state.pictogramOrdering
        ),
        orderingRoundLocked: roundEnded
          ? false
          : sortModeChanged
          ? nextOutputLength > 0
          : false
      });
    }
  }

  componentWillUnmount() {
    window.removeEventListener(
      'tuyujia-speech-failed',
      this.handleSpeechFailure
    );
    window.removeEventListener(
      'tuyujia-speech-succeeded',
      this.handleSpeechSuccess
    );
    window.removeEventListener(
      COMMUNICATION_PREFERENCES_CHANGED_EVENT,
      this.handleCommunicationPreferencesChanged
    );
    if (this.compactViewport?.removeEventListener) {
      this.compactViewport.removeEventListener('change', this.updateCompactViewport);
    } else {
      this.compactViewport?.removeListener?.(this.updateCompactViewport);
    }
    this.stopPatientScroll();
  }

  updateCompactViewport = () => {
    const compactViewport = Boolean(this.compactViewport?.matches);
    if (compactViewport !== this.state.compactViewport) this.setState({ compactViewport });
  };

  isPatientBrowsing = () =>
    this.state.compactViewport &&
    this.state.communicationMode === 'express' &&
    !this.props.isSelecting &&
    !this.props.isSaving;

  stopPatientScroll = () => {
    this.patientScroller?.removeEventListener('scroll', this.schedulePatientScroll);
    this.patientScroller = null;
    this.patientDialogs?.disconnect();
    this.patientDialogs = null;
    this.patientDialogOpen = false;
    this.cancelPatientScrollFrame();
  };

  cancelPatientScrollFrame = () => {
    if (this.patientScrollFrame == null) return;
    window.cancelAnimationFrame(this.patientScrollFrame);
    this.patientScrollFrame = null;
  };

  resetPatientHeader = () => {
    this.cancelPatientScrollFrame();
    this.patientScroll = startPatientBoardScroll(this.patientScroller?.scrollTop ?? 0);
    if (this.state.patientHeaderCollapsed) this.setState({ patientHeaderCollapsed: false });
  };

  checkPatientDialogs = () => {
    const open = Array.from(document.querySelectorAll('[role="dialog"]')).some(
      dialog => !dialog.closest('[aria-hidden="true"], [hidden]') && dialog.getClientRects().length
    );
    if (open === this.patientDialogOpen) return;
    this.patientDialogOpen = open;
    this.resetPatientHeader();
  };

  schedulePatientScroll = () => {
    if (this.patientDialogOpen || this.patientScrollFrame != null) return;
    this.patientScrollFrame = window.requestAnimationFrame(() => {
      this.patientScrollFrame = null;
      const { scrollTop, scrollHeight, clientHeight } = this.patientScroller;
      this.patientScroll = trackPatientBoardScroll(
        this.patientScroll, scrollTop, scrollHeight - clientHeight
      );
      const patientHeaderCollapsed = this.patientScroll.collapsed;
      if (patientHeaderCollapsed !== this.state.patientHeaderCollapsed) {
        this.setState({ patientHeaderCollapsed });
      }
    });
  };

  handleSpeechFailure = () => this.setState({ speechFailed: true });

  handleSpeechSuccess = () => this.setState({ speechFailed: false });

  handleCommunicationWheel = event => {
    const { deltaMode, deltaX, deltaY, target } = event;
    if (
      !event.cancelable ||
      event.defaultPrevented ||
      event.ctrlKey ||
      event.shiftKey ||
      Math.abs(deltaY) <= Math.abs(deltaX) ||
      target.closest?.('select, input[type="number"], input[type="range"]')
    ) {
      return;
    }

    const panel = this.communicationSupportRef.current;
    const canScroll = element =>
      deltaY < 0
        ? element.scrollTop > 0
        : element.scrollTop < element.scrollHeight - element.clientHeight - 1;

    // Let the panel and any nested scroller finish scrolling before the board.
    for (
      let element = target;
      element && element !== panel;
      element = element.parentElement
    ) {
      if (
        canScroll(element) &&
        ['auto', 'scroll'].includes(window.getComputedStyle(element).overflowY)
      ) {
        return;
      }
    }
    if (canScroll(panel)) return;

    const board = this.props.board.isFixed
      ? this.fixedBoardContainerRef.current
      : this.boardContainerRef.current;
    if (!board || !canScroll(board)) return;

    event.preventDefault();
    const units =
      deltaMode === 2 ? board.clientHeight : deltaMode === 1 ? 16 : 1;
    board.scrollTop += deltaY * units;
  };

  handleCommunicationPreferencesChanged = event => {
    const preferences =
      (event && event.detail) || loadCommunicationPreferences();
    this.setState(prevState => ({
      pictogramSortMode: preferences.pictogramSortMode,
      ...(prevState.pictogramSortMode !== preferences.pictogramSortMode
        ? {
            displayPictogramOrdering: createDisplayOrderingSnapshot(
              prevState.pictogramOrdering
            ),
            orderingRoundLocked:
              Array.isArray(this.props.output) && this.props.output.length > 0
          }
        : {})
    }));
  };

  handlePictogramUsed = (boardId, tileId) => {
    const pictogramOrdering = recordPictogramUsage(boardId, tileId);
    this.setState({ pictogramOrdering, orderingRoundLocked: true });
    return pictogramOrdering;
  };

  handleRefreshPictogramDisplayOrder = () => {
    this.setState(prevState => ({
      displayPictogramOrdering: createDisplayOrderingSnapshot(
        prevState.pictogramOrdering
      ),
      orderingRoundLocked: false
    }));
  };

  handleTileClick = tile => {
    const { board, onTileClick, isSelecting } = this.props;

    if (tile.loadBoard && !isSelecting) {
      const boardComponentRef = this.props.board.isFixed
        ? 'fixedBoardContainerRef'
        : 'boardContainerRef';
      this[boardComponentRef].current.scrollTop = 0;
    }
    if (!tile.loadBoard && !isSelecting) {
      this.handlePictogramUsed(board.id, tile.id);
    }
    onTileClick(tile);
  };

  getManualBoardTiles(board) {
    const sourceTiles = Array.isArray(board.tiles) ? board.tiles : [];
    const byId = new Map(sourceTiles.map(tile => [tile.id, tile]));
    const explicitIds =
      board.grid && Array.isArray(board.grid.order)
        ? board.grid.order.reduce(
            (ids, row) =>
              ids.concat(
                (Array.isArray(row) ? row : []).filter(id => byId.has(id))
              ),
            []
          )
        : [];
    const seen = new Set(explicitIds);
    return explicitIds
      .map(id => byId.get(id))
      .concat(sourceTiles.filter(tile => !seen.has(tile.id)));
  }

  getDisplayBoardTiles(board, sortMode) {
    return sortPictogramsForDisplay(
      this.getManualBoardTiles(board),
      sortMode,
      this.state.displayPictogramOrdering,
      board.id
    );
  }

  buildFixedGridOrder(tiles, rows, columns) {
    const firstPageIds = tiles.slice(0, rows * columns).map(tile => tile.id);
    let tileIndex = 0;
    return [...Array(rows)].map(() =>
      [...Array(columns)].map(() => firstPageIds[tileIndex++] || null)
    );
  }

  handleTileFocus = tileId => {
    const { onFocusTile, board } = this.props;
    onFocusTile(tileId, board.id);
  };

  handleBoardKeyUp = event => {
    const { onRequestPreviousBoard } = this.props;

    if (event.keyCode === keycode('esc')) {
      onRequestPreviousBoard();
    }
  };

  handleBoardTitleClick = () => {
    if (!this.props.userData.email) {
      return false;
    }
    this.setState({
      openTitleDialog: true,
      titleDialogValue: this.props.board.name
    });
  };

  handleBoardTitleChange = event => {
    const { value: titleDialogValue } = event.target;
    this.setState({ titleDialogValue });
  };

  handleBoardTitleSubmit = async () => {
    if (this.state.titleDialogValue.length) {
      try {
        await this.props.editBoardTitle(this.state.titleDialogValue);
      } catch (e) {}
    }
    this.handleBoardTitleClose();
  };

  handleBoardTitleClose = () => {
    this.setState({
      openTitleDialog: false,
      titleDialogValue: this.props.board.name || this.props.board.id || ''
    });
  };

  renderTiles(tiles) {
    const {
      isSelecting,
      isSaving,
      selectedTileIds,
      displaySettings
    } = this.props;

    return tiles.map(tileToRender => {
      const tile = {
        ...tileToRender,
        label: resolveTileLabel(tileToRender, this.props.intl)
      };
      const displayTile =
        applyPersonalImagePreferencesToItems(
          [tile],
          this.props.personalImagePreferences,
          this.props.personalImageIdentity
        )[0] || tile;
      const isSelected = selectedTileIds.includes(tile.id);
      const variant = Boolean(tile.loadBoard) ? 'folder' : 'button';

      return (
        <div key={tile.id}>
          <Tile
            backgroundColor={tile.backgroundColor}
            borderColor={tile.borderColor}
            variant={variant}
            onClick={e => {
              e.stopPropagation();
              this.handleTileClick(tile);
            }}
            onFocus={() => {
              this.handleTileFocus(tile.id);
            }}
          >
            <Symbol
              image={displayTile.image}
              mediaType={displayTile.mediaType}
              video={displayTile.video}
              videoAutoPlay={displayTile.mediaType === 'video'}
              label={tile.label}
              keyPath={tile.keyPath}
              labelpos={displaySettings.labelPosition}
            />

            {isSelecting && !isSaving && (
              <div className="CheckCircle">
                {isSelected && (
                  <CheckCircleIcon className="CheckCircle__icon" />
                )}
              </div>
            )}
          </Tile>
        </div>
      );
    });
  }

  renderTileFixedBoard = tileToRender => {
    const tile = {
      ...tileToRender,
      label: resolveTileLabel(tileToRender, this.props.intl)
    };
    const displayTile =
      applyPersonalImagePreferencesToItems(
        [tile],
        this.props.personalImagePreferences,
        this.props.personalImageIdentity
      )[0] || tile;
    const {
      isSelecting,
      isSaving,
      selectedTileIds,
      displaySettings
    } = this.props;

    const isSelected = selectedTileIds.includes(tile.id);
    const variant = Boolean(tile.loadBoard) ? 'folder' : 'button';

    return (
      <Tile
        backgroundColor={tile.backgroundColor}
        borderColor={tile.borderColor}
        variant={variant}
        onClick={e => {
          e.stopPropagation();
          this.handleTileClick(tile);
        }}
        onFocus={() => {
          this.handleTileFocus(tile.id);
        }}
        id={tile.id}
      >
        <Symbol
          image={displayTile.image}
          mediaType={displayTile.mediaType}
          video={displayTile.video}
          videoAutoPlay={displayTile.mediaType === 'video'}
          label={tile.label}
          keyPath={tile.keyPath}
          labelpos={displaySettings.labelPosition}
        />

        {isSelecting && !isSaving && (
          <div className="CheckCircle">
            {isSelected && <CheckCircleIcon className="CheckCircle__icon" />}
          </div>
        )}
      </Tile>
    );
  };

  render() {
    const {
      board,
      intl,
      userData,
      disableBackButton,
      isLocked,
      isSaving,
      isSelectAll,
      isSelecting,
      isFixedBoard,
      onAddClick,
      onDeleteClick,
      onEditClick,
      onSaveBoardClick,
      onSelectAllToggle,
      onSelectClick,
      onLockClick,
      onLockNotify,
      onRequestPreviousBoard,
      onRequestToRootBoard,
      onBoardTypeChange,
      selectedTileIds,
      navigationSettings,
      deactivateScanner,
      publishBoard,
      offlineVoiceAlert,
      onAddRemoveRow,
      onAddRemoveColumn,
      onTileDrop,
      onLayoutChange,
      isRootBoardTourEnabled,
      isUnlockedTourEnabled,
      disableTour,
      onCopyTiles,
      onPasteTiles,
      setIsScroll,
      isScroll,
      totalRows,
      improvedPhrase,
      speak
    } = this.props;

    const activePictogramSortMode = isSelecting
      ? 'manual'
      : this.state.pictogramSortMode;
    const displayBoardTiles = this.getDisplayBoardTiles(
      board,
      activePictogramSortMode
    );
    const tiles = this.renderTiles(displayBoardTiles);
    const displayCols = DISPLAY_SIZE_GRID_COLS[this.props.displaySettings.uiSize];
    const patientBrowsing = this.isPatientBrowsing();
    // Keep the first two communication choices side by side on a phone.
    const cols = patientBrowsing && displayCols?.xxs === 1
      ? { ...displayCols, xs: 2, xxs: 2 }
      : displayCols;
    const isLoggedIn = !!userData.email;
    const isNavigationButtonsOnTheSide =
      navigationSettings.navigationButtonsStyle === undefined ||
      navigationSettings.navigationButtonsStyle ===
        NAVIGATION_BUTTONS_STYLE_SIDES;

    return (
      <Scanner
        active={this.props.scannerSettings.active}
        iterationInterval={this.props.scannerSettings.delay}
        strategy={this.props.scannerSettings.strategy}
        onDeactivation={deactivateScanner}
      >
        <div
          className={classNames('Board', {
            'is-locked': this.props.isLocked,
            'Board--receive': this.state.communicationMode === 'receive',
            'Board--patientBrowsing': this.isPatientBrowsing(),
            'Board--patientHeaderCollapsed':
              this.isPatientBrowsing() && this.state.patientHeaderCollapsed
          })}
        >
          <BoardTour
            isLocked={isLocked}
            isRootBoardTourEnabled={isRootBoardTourEnabled}
            isUnlockedTourEnabled={isUnlockedTourEnabled}
            disableTour={disableTour}
            intl={intl}
            reopen={this.state.welcomeReopen}
            onClose={() => this.setState({ welcomeReopen: false })}
          />
          <div
            className="Board__communicationSupport"
            ref={this.communicationSupportRef}
          >
            <CommunicationSupportFeature
              variant={COMMUNICATION_SUPPORT_VARIANTS.tuyujia}
              outputBarVisible={!this.props.displaySettings.hideOutputActive}
              dockSuggestions={patientBrowsing}
              demoMode={this.props.demoMode}
              pictogramOrdering={this.state.pictogramOrdering}
              onPictogramUsed={this.handlePictogramUsed}
              onRefreshPictogramOrdering={
                this.handleRefreshPictogramDisplayOrder
              }
              onModeChange={this.handleCommunicationModeChange}
              onOpenGuide={() => this.setState({ welcomeReopen: true })}
              navigationMenu={
                <Navbar
                  compact
                  className="Board__navbar"
                  disabled={disableBackButton || isSelecting || isSaving}
                  isLocked={isLocked}
                  isScannerActive={this.props.scannerSettings.active}
                  onBackClick={onRequestPreviousBoard}
                  onLockClick={onLockClick}
                  onDeactivateScannerClick={deactivateScanner}
                  onLockNotify={onLockNotify}
                  title={resolveBoardName(board, intl)}
                  board={board}
                  userData={userData}
                  publishBoard={publishBoard}
                  showNotification={this.props.showNotification}
                  demoMode={this.props.demoMode}
                />
              }
            />
          </div>

          {this.state.speechFailed && (
            <div className="Board__speechNotice" role="status">
              暂时无法播放声音，可让身边的人看图{' '}
              <Link
                className="CommunicationSupportPanel__soundLink"
                to="/settings/speech"
              >
                <ActionPictogramIcon kind="sound" size={24} />
                声音设置
              </Link>
              <WeChatSpeechHint />
            </div>
          )}

          <Scannable>
            <div
              className={classNames('Board__output', {
                hidden: this.props.displaySettings.hideOutputActive
              })}
            >
              <OutputContainer />
            </div>
          </Scannable>

          {offlineVoiceAlert && (
            <Alert
              variant="filled"
              severity="warning"
              action={
                <Button
                  size="small"
                  variant="outlined"
                  style={{ color: 'white', borderColor: 'white' }}
                  component={Link}
                  to="/settings/speech"
                >
                  {intl.formatMessage(messages.offlineChangeVoice)}
                </Button>
              }
            >
              {intl.formatMessage(messages.offlineVoiceAlert)}
            </Alert>
          )}

          <CommunicatorToolbar
            className="Board__communicator-toolbar"
            isSelecting={isSelecting || isSaving}
          />

          <EditToolbar
            board={board}
            onBoardTitleClick={this.handleBoardTitleClick}
            className="Board__edit-toolbar"
            isSelectAll={isSelectAll}
            isSelecting={isSelecting}
            isSaving={isSaving}
            isLoggedIn={isLoggedIn}
            onAddClick={onAddClick}
            isFixedBoard={isFixedBoard}
            onDeleteClick={onDeleteClick}
            deleteContextKey={this.props.deleteContextKey}
            onEditClick={onEditClick}
            onSaveBoardClick={onSaveBoardClick}
            onSelectAllToggle={onSelectAllToggle}
            onSelectClick={onSelectClick}
            selectedItemsCount={selectedTileIds.length}
            onBoardTypeChange={onBoardTypeChange}
            onCopyTiles={onCopyTiles}
            onPasteTiles={onPasteTiles}
            copiedTiles={this.props.copiedTiles}
          />
          {this.props.galleryUndoControl}
          {!disableBackButton && (
            <div className="Board__subboardNavigation">
              <button
                type="button"
                className="Board__subboardBack"
                disabled={isSelecting || isSaving}
                onClick={onRequestPreviousBoard}
              >
                ← 返回
              </button>
            </div>
          )}
          <div className="BoardSideButtonsContainer">
            {navigationSettings.caBackButtonActive && (
              <NavigationButtons
                active={
                  navigationSettings.caBackButtonActive &&
                  !isSelecting &&
                  (!isSaving || isNavigationButtonsOnTheSide) &&
                  !this.props.scannerSettings.active
                }
                navHistory={this.props.navHistory}
                previousBoard={onRequestPreviousBoard}
                toRootBoard={onRequestToRootBoard}
                isSaving={isSaving}
                isNavigationButtonsOnTheSide={isNavigationButtonsOnTheSide}
              />
            )}
            <Scannable>
              <div
                id="BoardTilesContainer"
                className={classNames('Board__tiles', {
                  'Board__tiles--fixed': board.isFixed,
                  ScrollButtonsOnTheSides:
                    navigationSettings.bigScrollButtonsActive &&
                    isNavigationButtonsOnTheSide
                })}
                onKeyUp={this.handleBoardKeyUp}
                ref={this.boardContainerRef}
              >
                {!board.isFixed &&
                  (tiles.length ? (
                    <Grid
                      board={board}
                      edit={isSelecting && !isSaving}
                      cols={cols}
                      rowSizingHeight={this.isPatientBrowsing() ? 450 : undefined}
                      onLayoutChange={onLayoutChange}
                      setIsScroll={setIsScroll}
                      isBigScrollBtns={
                        navigationSettings.bigScrollButtonsActive
                      }
                    >
                      {tiles}
                    </Grid>
                  ) : (
                    <EmptyBoard />
                  ))}

                {board.isFixed && (
                  <FixedGrid
                    className="Board__fixedPage"
                    order={
                      activePictogramSortMode === 'popularity'
                        ? this.buildFixedGridOrder(
                            displayBoardTiles,
                            board.grid ? board.grid.rows : DEFAULT_ROWS_NUMBER,
                            board.grid
                              ? board.grid.columns
                              : DEFAULT_COLUMNS_NUMBER
                          )
                        : board.grid
                        ? board.grid.order
                        : []
                    }
                    items={
                      activePictogramSortMode === 'popularity'
                        ? displayBoardTiles
                        : board.tiles
                    }
                    columns={
                      board.grid ? board.grid.columns : DEFAULT_COLUMNS_NUMBER
                    }
                    rows={board.grid ? board.grid.rows : DEFAULT_ROWS_NUMBER}
                    dragAndDropEnabled={isSelecting}
                    renderItem={this.renderTileFixedBoard}
                    onItemDrop={onTileDrop}
                    fixedRef={this.fixedBoardContainerRef}
                    setIsScroll={setIsScroll}
                    isBigScrollBtns={navigationSettings.bigScrollButtonsActive}
                    isNavigationButtonsOnTheSide={isNavigationButtonsOnTheSide}
                  />
                )}

                <EditGridButtons
                  active={
                    isFixedBoard && isSelecting && !isSaving ? true : false
                  }
                  columns={
                    board.grid ? board.grid.columns : DEFAULT_COLUMNS_NUMBER
                  }
                  rows={board.grid ? board.grid.rows : DEFAULT_ROWS_NUMBER}
                  onAddRemoveRow={onAddRemoveRow}
                  onAddRemoveColumn={onAddRemoveColumn}
                  moveColsButtonToLeft={
                    navigationSettings.bigScrollButtonsActive &&
                    isNavigationButtonsOnTheSide
                  }
                />
              </div>
            </Scannable>

            {navigationSettings.bigScrollButtonsActive && (
              <ScrollButtons
                active={
                  navigationSettings.bigScrollButtonsActive &&
                  (!isSaving || isNavigationButtonsOnTheSide) &&
                  !this.props.scannerSettings.active &&
                  (isScroll || isNavigationButtonsOnTheSide)
                }
                isScroll={isScroll}
                isSaving={isSaving}
                boardContainer={
                  board.isFixed
                    ? this.fixedBoardContainerRef
                    : this.boardContainerRef
                }
                totalRows={totalRows}
                boardId={board.id}
                isNavigationButtonsOnTheSide={isNavigationButtonsOnTheSide}
              />
            )}
          </div>
          {navigationSettings.improvePhraseActive && (
            <ImprovePhraseOutput
              improvedPhrase={improvedPhrase}
              speak={speak}
            />
          )}
          <Dialog
            open={this.state.openTitleDialog}
            aria-labelledby="board-dialog-title"
            onSubmit={this.handleBoardTitleSubmit}
            onClose={this.handleBoardTitleClose}
          >
            <DialogTitle id="board-dialog-title">
              {intl.formatMessage(messages.editTitle)}
            </DialogTitle>
            <DialogContent>
              <TextField
                autoFocus
                margin="dense"
                id="board title"
                label={intl.formatMessage(messages.boardTitle)}
                type="text"
                fullWidth
                value={this.state.titleDialogValue}
                onChange={this.handleBoardTitleChange}
              />
            </DialogContent>
            <DialogActions>
              <Button onClick={this.handleBoardTitleClose} color="primary">
                {intl.formatMessage(messages.boardEditTitleCancel)}
              </Button>
              <Button
                onClick={this.handleBoardTitleSubmit}
                color="primary"
                variant="contained"
              >
                {intl.formatMessage(messages.boardEditTitleAccept)}
              </Button>
            </DialogActions>
          </Dialog>
        </div>
      </Scanner>
    );
  }
}

export default Board;
