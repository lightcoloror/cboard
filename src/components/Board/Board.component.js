import Snackbar from '@material-ui/core/Snackbar';
import Fade from '@material-ui/core/Fade';
import { prefersReducedMotion } from './BoardMotionDialog';
import {
  fetchReleaseManifest,
  resolveReleaseChannel,
  isReleaseUpdateAvailable,
  UPDATE_STATUS_MESSAGES
} from '../Settings/Tuyujia/releaseChannel';
import { reserveNotice, NOTICE_MS, EXIT_MS } from '../Notifications/noticeSlot';
import { commitPreferences, mergeCboardPreferences } from './CommunicationSupport/nativePreferences';
import { boardPreferenceStorage, boardSessionStorage } from '../../demoMode';
import React, { Component } from 'react';
import PropTypes from 'prop-types';
import classNames from 'classnames';
import CheckCircleIcon from '@material-ui/icons/CheckCircle';
import { Scanner, Scannable } from 'react-scannable';
import TextField from '@material-ui/core/TextField';
import Button from '@material-ui/core/Button';
import Dialog from '@material-ui/core/Dialog';
import DialogActions from '@material-ui/core/DialogActions';
import DialogContent from '@material-ui/core/DialogContent';
import DialogTitle from '@material-ui/core/DialogTitle';
import { Link } from 'react-router-dom';

import FixedGrid from '../FixedGrid';
import Grid from '../Grid';
import Symbol from './Symbol';
import { renderAccountMediaImage } from './useAccountMediaSource';
import { protectedAccountMediaUrl } from '../../common/accountMedia';
import OutputContainer from './Output';
import Navbar from './Navbar';
import EditToolbar from './EditToolbar';
import Tile from './Tile';
import EmptyBoard from './EmptyBoard';
import { DISPLAY_SIZE_GRID_COLS } from '../Settings/Display/Display.constants';
import NavigationButtons from '../NavigationButtons';
import EditGridButtons from '../EditGridButtons';
import { DEFAULT_ROWS_NUMBER, DEFAULT_COLUMNS_NUMBER } from './Board.constants';
import messages from './Board.messages';
import './Board.css';
import { TapHand } from './BoardTour/GuideArt';
import { readGuide, recordGuide, learning } from './BoardTour/guideState';
import { withGuidePhotos } from './BoardTour/photoCard';
import { ensureTilePastelBackgroundColor } from '../../common/communicationSupport/pastelColorGate';
import { patientPicture } from './BoardTour/patientPictures';
import ScrollButtons from '../ScrollButtons';
import { NAVIGATION_BUTTONS_STYLE_SIDES } from '../Settings/Navigation/Navigation.constants';
import CommunicationSupportFeature from './CommunicationSupport';
import ActionPictogramIcon from './CommunicationSupport/ActionPictogramIcon';
import EmergencyCommunicationDialog from './CommunicationSupport/EmergencyCommunicationDialog.component';
import CommunicationPassportDialog from './CommunicationSupport/CommunicationPassportDialog.component';
import floorHolder from '../../common/communicationSupport/floorHolder.json';
import { getTileSpeechText } from '../../common/communicationSupport/expressionPlayback';
import {
  createScreenWakeLockController,
  shouldHoldCommunicationWakeLock
} from '../../common/communicationSupport/screenWakeLock';
import { WeChatBanner, WeChatSpeechHint } from './CommunicationSupport/WeChatGuidance';

import ExpressImeIcon from './ExpressImeIcons';
import {
  startPatientBoardScroll,
  trackPatientBoardScroll
} from './patientBoardScroll';
import AsymmetricModeSwitch from './AsymmetricModeSwitch';
import {
  EXTERNAL_INPUT_ACTIONS,
  SAFE_SCANNER_ADVANCE_KEYCODES,
  SAFE_SCANNER_MOVE_BACK_KEYCODES,
  SAFE_SCANNER_SELECT_KEYCODES,
  attachExternalInputLifecycle,
  consumeInput,
  handleFocusAction,
  hasOpenDialog,
  isInsideDialog,
  isEditableTarget,
  isEscapeKey,
  resolveExternalInputAction,
  shouldIgnoreKeyEvent
} from './externalInputGuard';
import FullScreenSentenceDialog from './FullScreenSentenceDialog';
import QuickSuggestionTrack from './CommunicationSupport/QuickSuggestionTrack';
import DraftRecoveryModal from './DraftRecoveryModal';
import CandidateSentencesDialog, {
  buildCandidateSentenceBatch,
  synthesizeNaturalBaseSentence
} from './CandidateSentencesDialog';
import BoardMenuDrawer from './BoardMenuDrawer';
import SimpleExpressionBoard from './SimpleExpressionBoard';
import {
  isBeginnerCoreTile,
  isReleaseTap,
  loadBoardAccessibility,
  RELEASE_HOLD_MS,
  saveBoardAccessibility
} from './boardAccessibility';
import AnimatedTilePlayback from './AnimatedTilePlayback';
import { refreshRelease } from '../Settings/Tuyujia/releaseChannel';
import {
  checkForServiceWorkerUpdate,
  subscribeWaitingServiceWorker
} from '../../registerServiceWorker';
import {
  planStaticMandarin,
  playStaticMandarin,
  unlockStaticMandarin
} from '../../providers/SpeechProvider/staticMandarinSpeech';
import {
  evaluateHonestAudioStatus,
  readHostAudioVolume,
  TEST_AUDIO_PHRASE
} from '../../common/communicationSupport/audioHonestStatus';
import { updateCommunicationPreferences } from '../../common/communicationSupport/communicationPreferences';

import { resolveTileLabel, resolveBoardName } from '../../helpers';
import { COMMUNICATION_SUPPORT_VARIANTS } from '../../common/communicationSupport/legacy';
import { applyPersonalImagePreferencesToItems } from '../../common/communicationSupport/personalImagePreferences';
import {
  createDisplayOrderingSnapshot,
  sortPictogramsForDisplay
} from '../../common/communicationSupport/pictogramOrdering';
import { createBoardDTO } from '../../common/communicationSupport/dto';
import {
  resolveCommunicationBoardName,
  resolveCommunicationTileLabel
} from '../../common/communicationSupport/resolvers';
import {
  buildExpressionPictogramSuggestions,
  buildFallbackPictogramSuggestions
} from '../../common/communicationSupport/pictogramSuggestions';
import {
  RECEIVER_CONTEXT_TTL_MS,
  resolveActiveReceiveTurn
} from '../../common/communicationSupport/receiverContextReranker';
import { hasResumableExpressionDraft } from '../../common/communicationSupport/expressionDraft';
import { evaluateClarificationHighlightSignal } from '../../common/communicationSupport/expressionPipeline';
import {
  addCommunicationSavedPhrase,
  filterSavedPhrasesByLifeContext
} from '../../common/communicationSupport/savedPhraseManagement';
import {
  buildRemotePreparedTileOutputItem,
  getVisibleRemotePreparedBoards,
  normalizeRemotePreparedBoardsState
} from '../../common/communicationSupport/remotePreparedBoards';
import {
  appendCommunicationHistory,
  canManageCommunicationLibrary,
  COMMUNICATION_METHOD_PREFERENCES_CHANGED_EVENT,
  COMMUNICATION_PREFERENCES_CHANGED_EVENT,
  createLocalExpressionDraft,
  getCommunicationStorageScopeKey,
  hasStoredCommunicationMethodPreferences,
  isCommunicationMethodScannerOwner,
  loadCommunicationMethodPreferences,
  loadCommunicationPreferences,
  loadCommunicationSavedPhrases,
  loadConversationContext,
  loadPersonalImageRuntime,
  loadPictogramOrdering,
  loadRemotePreparedBoardsState,
  overwriteCommunicationSavedPhrases,
  recordConfirmedPictogramSequence,
  recordPictogramUsage,
  rejectRemotePreparedBoard,
  revertPictogramUsage,
  saveCommunicationPreferences,
  setCommunicationMethodScannerOwner,
  skipRemotePreparedBoard,
  subscribeConversationChanges,
  syncHighContrastBodyClass,
  updateCommunicationMethodPreferences
} from '../../common/communicationSupport/localData';
import { resolveItemsWithRealPhotoPreference } from '../../common/communicationSupport/communicationMethodPreferences';
import LazyDialogMount from '../UI/LazyDialogMount';

const PrintBoardButton = React.lazy(() =>
  import(/* webpackChunkName: "print-board" */ '../UI/PrintBoardButton')
);
const CommunicatorDialog = React.lazy(() =>
  import(/* webpackChunkName: "communicator-dialog" */ '../Communicator/CommunicatorDialog')
);
const BoardTour = React.lazy(() =>
  import(/* webpackChunkName: "board-tour" */ './BoardTour/BoardTour')
);

const AUXILIARY_SWIPE_THRESHOLD = 12;
const BOARD_TOP_TOLERANCE = 1;
const BOARD_TOUCH_SLOP = 6;
const BOARD_TOPBAR_HEIGHT = 56;
const BOARD_TOPBAR_COMPACT_HEIGHT = 46;
const BOARD_TOPBAR_SHRINK_DISTANCE =
  BOARD_TOPBAR_HEIGHT - BOARD_TOPBAR_COMPACT_HEIGHT;
const TOPBAR_CLOSE_THRESHOLD = 0.45;
const TOPBAR_OPEN_THRESHOLD = 0.4;
const TOUCH_SCROLL_IDLE_MS = 180;
const BOARD_SCROLL_KEYS = [
  'ArrowDown',
  'ArrowUp',
  'PageDown',
  'PageUp',
  'Home',
  'End',
  ' '
];
const CORE_MODE_STORAGE_KEY = 'tuyujia-last-tab';
const checkedDraftScopes = new Set();
const draftDocumentId = String(
  typeof performance === 'undefined'
    ? Date.now()
    : performance.timeOrigin || Date.now()
);

function claimDraftStartupCheck(scope) {
  try {
    const key = `tuyujia-draft-startup:${scope}`;
    if (boardSessionStorage().getItem(key) === draftDocumentId) return false;
    boardSessionStorage().setItem(key, draftDocumentId);
    return true;
  } catch (_) {
    if (checkedDraftScopes.has(scope)) return false;
    checkedDraftScopes.add(scope);
    return true;
  }
}
const AUTO_READ_DEFAULT_SECONDS = 5;

const STARTER_SAVED_PHRASES = [
  {
    id: 'starter-water',
    sentence: '我要喝温水，用吸管。',
    lifeContext: '日常',
    output: [
      {
        id: 'pi-home-drink-water',
        label: '我要喝水',
        image: '/symbols/arasaac/picinterpreter-care/37207.png'
      }
    ]
  },
  {
    id: 'starter-toilet',
    sentence: '我想上厕所，请扶我一下。',
    lifeContext: '日常',
    output: [
      {
        id: 'pi-home-toilet',
        label: '我想上厕所',
        image: '/symbols/arasaac/picinterpreter-care/37331.png'
      },
      {
        id: 'pi-home-help',
        label: '帮帮我',
        image: '/symbols/tuyujia/help-me.png'
      }
    ]
  },
  {
    id: 'starter-pain',
    sentence: '这里有点疼，请叫医生。',
    lifeContext: '就医',
    output: [
      {
        id: 'pi-home-pain',
        label: '我痛',
        image: '/symbols/tuyujia/pain-general.svg'
      },
      {
        id: 'pi-home-call-doctor',
        label: '请叫医生',
        image: '/symbols/tuyujia/call-doctor.svg'
      }
    ]
  },
  {
    id: 'starter-repeat',
    sentence: '请慢一点说，再说一次。',
    lifeContext: '通用',
    output: [
      {
        id: 'pi-home-repeat',
        label: '再说一次',
        image: '/symbols/tuyujia/say-it-again.svg'
      }
    ]
  }
];

function readSavedCoreMode(initialCoreMode) {
  if (initialCoreMode === 'express' || initialCoreMode === 'receive') {
    return initialCoreMode;
  }
  try {
    const mode = boardPreferenceStorage().getItem(CORE_MODE_STORAGE_KEY);
    return mode === 'receive' || mode === 'simple' ? mode : 'express';
  } catch (_) {
    return 'express';
  }
}

function persistCoreMode(mode) {
  try {
    boardPreferenceStorage().setItem(CORE_MODE_STORAGE_KEY, mode);
  } catch (_) {}
}

function getOutputSequenceItemKey(item) {
  if (!item || typeof item !== 'object') return String(item ?? '');
  return `${item.id ?? ''}\u0000${item.label ?? ''}\u0000${item.vocalization ??
    ''}\u0000${item.type ?? ''}`;
}

function hasOutputSequenceChanged(prevOutput, nextOutput) {
  if (prevOutput === nextOutput) return false;
  const prevList = Array.isArray(prevOutput) ? prevOutput : [];
  const nextList = Array.isArray(nextOutput) ? nextOutput : [];
  if (prevList.length !== nextList.length) return true;
  for (let i = 0; i < prevList.length; i += 1) {
    if (
      getOutputSequenceItemKey(prevList[i]) !==
      getOutputSequenceItemKey(nextList[i])
    ) {
      return true;
    }
  }
  return false;
}

function getDraftCards(record) {
  const { outputSnapshot, candidateSentences, selectedIndex } = record.snapshot.pipeline;
  const sentence = candidateSentences[selectedIndex ?? 0];
  return outputSnapshot.length || !sentence
    ? outputSnapshot
    : [{ id: record.id, label: sentence, vocalization: sentence }];
}

function matchesDraftOutput(record, output) {
  const cards = getDraftCards(record);
  return cards.length === output.length && cards.every((card, index) => {
    const current = output[index];
    return current &&
      card.id === (current.id || current.label) && card.label === current.label &&
      (card.image || '') === (current.image || '') &&
      (card.vocalization || '') === (current.vocalization || '') &&
      Boolean(card.standaloneVocalization) === Boolean(current.standaloneVocalization);
  });
}

export class Board extends Component {
  static propTypes = {
    board: PropTypes.shape({
      id: PropTypes.string,
      name: PropTypes.string,
      tiles: PropTypes.arrayOf(PropTypes.object)
    }),
    boards: PropTypes.arrayOf(PropTypes.object),
    communicator: PropTypes.object,
    communicators: PropTypes.arrayOf(PropTypes.object),
    switchBoard: PropTypes.func,
    changeOutput: PropTypes.func,
    cancelSpeech: PropTypes.func,
    isSpeaking: PropTypes.bool,
    output: PropTypes.arrayOf(PropTypes.object),
    className: PropTypes.string,
    disableBackButton: PropTypes.bool,
    onDeleteClick: PropTypes.func,
    deleteContextKey: PropTypes.string,
    onFocusTile: PropTypes.func,
    onTileClick: PropTypes.func,
    onSaveBoardClick: PropTypes.func,
    editBoardTitle: PropTypes.func,
    onLockNotify: PropTypes.func,
    onScannerActive: PropTypes.func,
    onRequestPreviousBoard: PropTypes.func,
    onRequestToRootBoard: PropTypes.func,
    selectedTileIds: PropTypes.arrayOf(PropTypes.string),
    displaySettings: PropTypes.object,
    navigationSettings: PropTypes.object,
    scannerSettings: PropTypes.object,
    userData: PropTypes.object,
    activateScanner: PropTypes.func,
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
    }),
    initialCoreMode: PropTypes.oneOf(['express', 'receive']),
    onSwitchGallery: PropTypes.func,
    onCoreModeChange: PropTypes.func,
    onOpenEmergency: PropTypes.func,
    onOpenClarification: PropTypes.func,
    renderReceiveWorkspace: PropTypes.func,
    renderClarificationOverlay: PropTypes.func
  };

  static defaultProps = {
    boards: [],
    communicator: null,
    communicators: [],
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
    isSpeaking: false,
    speechVolume: 1,
    emptyVoiceAlert: false,
    userData: {},
    demoMode: false,
    personalImagePreferences: [],
    personalImageIdentity: { patientId: '', workspaceId: '' },
    initialCoreMode: undefined,
    onCoreModeChange: null,
    onOpenEmergency: null,
    onOpenClarification: null,
    renderReceiveWorkspace: null,
    renderClarificationOverlay: null
  };

  constructor(props) {
    super(props);
    const preferences = loadCommunicationPreferences();
    const commMethodPrefs = loadCommunicationMethodPreferences();
    const commMethodHasStored = hasStoredCommunicationMethodPreferences();
    const commMethodScannerSuppressed = Boolean(
      commMethodPrefs.inputMode === 'direct' &&
        isCommunicationMethodScannerOwner()
    );
    const initialOrdering = loadPictogramOrdering();

    const initialMode = readSavedCoreMode(props.initialCoreMode);
    const simpleExpression =
      initialMode === 'simple' && !props.isSelecting && !props.isSaving;
    this.state = {
      coreMode: initialMode === 'simple' ? 'express' : initialMode,
      simpleExpression,
      fullBoardReady: !simpleExpression,
      dTab: 'keyboard',
      phraseContext: '全部',
      menuDrawerOpen: false,
      drawerInitialTool: null,
      boardAccessibility: loadBoardAccessibility(),
      commMethodPrefs,
      commMethodHasStored,
      commMethodScannerSuppressed,
      hasWaitingUpdate: false,
      updateNoticeDismissedInDraft: false,
      updateInProgress: false,
      updateStatus: null,
      fullShowOpen: false,
      fullShowMode: 'seq',
      fullShowIndex: 0,
      candidatesOpen: false,
      candidateBatch: 0,
      candidateItems: [],
      confirmedCandidateId: null,
      candidatesRejected: false,
      candidateAuditionId: null,
      autoReadCountdownSec: 0,
      autoReadEnabled: preferences.selectedTileAutoReadEnabled === true,
      emergencyOpen: false,
      passportOpen: false,
      clarificationRequest: null,
      savedDScrollTop: 0,
      accessibilityOpen: false,
      managementOpen: false,
      managementInitialTab: 'phrases',
      communicatorDialogOpen: false,
      communicatorSession: 0,
      printBoardDialogOpen: false,
      draftModalOpen: false,
      draftSaveError: '',
      draftSaveAction: null,
      preferencesSaveError: false,
      accessibilitySaveError: false,
      discardedDraftRecord: null,
      pendingDraftRecord: null,
      hasDeferredDraft: false,
      localSpeaking: false,
      offline: navigator.onLine === false,
      toastKey: 0,
      toastOpen: false,
      toastMessage: '',
      toastKind: 'check',
      toastIsUpdate: false,
      savedPhrases: [],
      remotePreparedState: normalizeRemotePreparedBoardsState(null),
      preferences,
      openTitleDialog: false,
      guideStage: null,
      extraTools: false,
      simpleIntro: false,
      communicationOverlayOpen: false,
      compactViewport: false,
      boardAuxiliaryCollapsed: false,
      speechFailed: false,
      audioNoticeDismissed: false,
      titleDialogValue: props.board && props.board.name ? props.board.name : '',
      pictogramSortMode: preferences.pictogramSortMode,
      pictogramOrdering: initialOrdering,
      predictionConversationContext: null,
      displayPictogramOrdering: createDisplayOrderingSnapshot(initialOrdering),
      orderingRoundLocked:
        Array.isArray(props.output) && props.output.length > 0
    };

    this.recentTileActivations = new Map();
    this.boardContainerRef = React.createRef();
    this.fixedBoardContainerRef = React.createRef();
    this.phrasesScrollerRef = React.createRef();
    this.boardRootRef = React.createRef();
    this.simpleRootRef = React.createRef();
    this.simpleExpressionRef = React.createRef();
    this.guideRef = React.createRef();
    this.simpleInputTarget = document.createElement('div');
    this.scanEscapeCount = 0;
    this.lastScanEscape = 0;
    this.scannerRef = React.createRef();
    this.scannerInputTarget = document.createElement('div');
    this.patientScroll = startPatientBoardScroll();
    this.toastPriority = 0;
    this.autoCountdownTimer = null;
    this.localSpeakTimer = null;
    this.draftService = null;
    this.candidateSavedScrollTop = 0;
    this.dModeSwitchRef = React.createRef();
    this.confirmedDraftOutput = null;
    this.cachedBoardDtosListRef = null;
    this.cachedBoardDtosPrimaryRef = null;
    this.cachedBoardDtosMessagesRef = null;
    this.cachedBoardDtos = null;
    this.cachedZoneCDtosRef = null;
    this.cachedZoneCOrderingRef = null;
    this.cachedZoneCSignature = '';
    this.cachedZoneCContext = null;
    this.predictionQuestionTimer = null;
    this.predictionScope = null;
    this.retiredPredictionTurn = null;
    this.cachedZoneCState = null;
    this.lastCommittedSequenceSignature = '';
    this.testSpeechCleanup = null;
    this.testSpeechToken = 0;
    this.lastDesiredWakeLock = null;
  }

  updateConnectivity = () => this.setState({ offline: navigator.onLine === false });

  componentDidMount() {
    window.addEventListener('online', this.updateConnectivity);
    window.addEventListener('offline', this.updateConnectivity);
    window.addEventListener('tuyujia-speech-failed', this.handleSpeechFailure);
    window.addEventListener(
      'tuyujia-speech-succeeded',
      this.handleSpeechSuccess
    );
    this.syncScannerWithMethodPreferences(
      this.state.commMethodPrefs,
      this.state.commMethodHasStored,
      { forceDeactivate: this.state.commMethodScannerSuppressed }
    );
    if (this.isEffectiveScannerActive() && this.props.onScannerActive) {
      this.props.onScannerActive();
    }
    window.addEventListener(
      COMMUNICATION_PREFERENCES_CHANGED_EVENT,
      this.handleCommunicationPreferencesChanged
    );
    window.addEventListener(
      COMMUNICATION_METHOD_PREFERENCES_CHANGED_EVENT,
      this.handleCommunicationMethodPreferencesChanged
    );
    this.compactViewport = window.matchMedia?.(
      '(max-width: 639px), (max-width: 950px) and (pointer: coarse)'
    );
    if (this.compactViewport?.addEventListener) {
      this.compactViewport.addEventListener(
        'change',
        this.updateCompactViewport
      );
    } else {
      this.compactViewport?.addListener?.(this.updateCompactViewport);
    }
    this.updateCompactViewport();
    this.syncHighContrastBodyClass(Boolean(this.state.preferences?.highContrast));
    this.unsubscribeConversationChanges = subscribeConversationChanges(() =>
      this.refreshPredictionQuestion()
    );
    this.refreshPredictionQuestion();
    this.refreshLocalStores();
    if (this.state.fullBoardReady) this.initializeFullBoard();
    this.checkVersion();
    this.versionTimer = setInterval(this.checkVersion, 30 * 60 * 1000);
    window.addEventListener('online', this.checkVersion);
    this.stopWaitingUpdates = subscribeWaitingServiceWorker(
      ({ hasWaitingUpdate }) => {
        if (hasWaitingUpdate) this.markUpdate();
      }
    );
    this.wakeLockController = createScreenWakeLockController();
    this.syncWakeLock();
    window.addEventListener('keydown', this.handleExternalInputKeyDown, true);
    window.addEventListener('click', this.handleScannerPointerInput, true);
    window.addEventListener('contextmenu', this.handleScannerPointerInput, true);
    this.stopExternalInputLifecycle = attachExternalInputLifecycle({
      onSafeSuspend: reason => this.handleSafeExternalSuspend(reason)
    });
    this.consumePendingBoardAction();
  }

  consumePendingBoardAction() {
    const action = this.props.pendingBoardAction;
    if (!action) return;
    if (action === 'passport') {
      this.handleOpenPassport();
    } else if (action === 'simpleExpression') {
      this.openSimpleExpression();
    } else if (action.startsWith('management:')) {
      const tab = action.slice('management:'.length) || 'phrases';
      this.refreshLocalStores();
      this.setState({
        managementInitialTab: tab,
        managementOpen: true
      });
    } else if (action.startsWith('tool:')) {
      const toolKey = action.slice('tool:'.length);
      if (toolKey) {
        this.setState({
          menuDrawerOpen: true,
          drawerInitialTool: toolKey
        });
      }
    }
    this.props.onConsumePendingBoardAction?.();
  }

  initializeFullBoard() {
    // React's touchmove is passive in Chrome. Claim vertical collapse before native pan.
    this.boardRootRef.current?.addEventListener(
      'touchmove',
      this.moveBoardSwipe,
      {
        passive: false
      }
    );
    this.initializeDraftRecovery();
  }

  componentDidUpdate(previousProps, previousState) {
    if (previousState.draftModalOpen !== this.state.draftModalOpen) {
      if (this.state.draftModalOpen && this.state.toastIsUpdate) {
        this.toastPriority = 0;
        this.setState({
          toastOpen: false,
          toastMessage: '',
          toastIsUpdate: false
        });
      }
      reserveNotice(this, this.state.draftModalOpen || Boolean(this.state.toastMessage));
      if (!this.state.draftModalOpen && this.draftOpenedFromMenu) {
        this.draftOpenedFromMenu = false;
        this.focusBoardMenu();
      }
    }
    if (
      this.props.pendingBoardAction &&
      this.props.pendingBoardAction !== previousProps.pendingBoardAction
    ) {
      this.consumePendingBoardAction();
    }
    if (!previousState.fullBoardReady && this.state.fullBoardReady) {
      this.initializeFullBoard();
    }
    if (
      Boolean(previousState.preferences?.highContrast) !==
      Boolean(this.state.preferences?.highContrast)
    ) {
      this.syncHighContrastBodyClass(
        Boolean(this.state.preferences?.highContrast)
      );
    }
    if (
      previousProps.board &&
      this.props.board &&
      previousProps.board.id !== this.props.board.id
    ) {
      this.cancelBoardSwipe();
      this.patientScroll = startPatientBoardScroll();
      const scroller = this.getBoardScroller();
      if (scroller) scroller.scrollTop = 0;
      this.setZoneACollapsed(false);
    }

    if (!this.canCollapseZoneA() || this.isAnyOverlayLocked()) {
      this.cancelBoardSwipe();
    }
    if (!this.canCollapseZoneA() && this.state.boardAuxiliaryCollapsed) {
      this.setState({ boardAuxiliaryCollapsed: false });
    }

    if (
      !previousProps.scannerSettings?.active &&
      this.props.scannerSettings?.active &&
      this.state.commMethodPrefs?.inputMode === 'direct' &&
      isCommunicationMethodScannerOwner()
    ) {
      this.props.deactivateScanner?.();
    }

    if (
      previousProps.scannerSettings?.active &&
      !this.props.scannerSettings?.active &&
      this.state.commMethodPrefs?.inputMode !== 'scan'
    ) {
      if (isCommunicationMethodScannerOwner()) {
        setCommunicationMethodScannerOwner(false);
      }
      if (this.state.commMethodScannerSuppressed) {
        this.setState({ commMethodScannerSuppressed: false });
      }
    }

    const prevOutputLength = Array.isArray(previousProps.output)
      ? previousProps.output.length
      : 0;
    const nextOutputLength = Array.isArray(this.props.output)
      ? this.props.output.length
      : 0;

    if (previousProps.output !== this.props.output) {
      const outputSequenceChanged = hasOutputSequenceChanged(
        previousProps.output,
        this.props.output
      );
      if (nextOutputLength === 0) {
        this.lastCommittedSequenceSignature = '';
      } else if (
        this.lastCommittedSequenceSignature &&
        this.buildCommittedSequenceSignature(this.props.output) !==
          this.lastCommittedSequenceSignature
      ) {
        this.lastCommittedSequenceSignature = '';
      }
      if (
        outputSequenceChanged &&
        (!this.confirmedDraftOutput ||
          hasOutputSequenceChanged(
            this.confirmedDraftOutput,
            this.props.output
          ))
      ) {
        this.confirmedDraftOutput = null;
      }
      this.persistActiveExpressionDraft(this.props.output);
      if (outputSequenceChanged) {
        const candidateSurfaceOpen = Boolean(
          this.state.candidatesOpen ||
            (this.state.fullShowOpen && this.state.fullShowMode === 'candidate')
        );
        if (candidateSurfaceOpen && nextOutputLength > 0) {
          this.setState({
            candidateBatch: 0,
            candidateItems: buildCandidateSentenceBatch(this.props.output, 0, {
              fewerCandidates: Boolean(
                this.state.commMethodPrefs?.fewerCandidates
              )
            }),
            confirmedCandidateId: null,
            candidatesRejected: false,
            candidateAuditionId: null
          });
        } else if (
          this.state.candidateItems.length > 0 ||
          this.state.confirmedCandidateId !== null ||
          this.state.candidatesRejected ||
          this.state.candidateAuditionId !== null ||
          this.state.candidateBatch !== 0 ||
          (this.state.candidatesOpen && nextOutputLength === 0)
        ) {
          this.setState({
            ...(nextOutputLength === 0 ? { candidatesOpen: false } : {}),
            candidateBatch: 0,
            candidateItems: [],
            confirmedCandidateId: null,
            candidatesRejected: false,
            candidateAuditionId: null
          });
        }
      }
    }

    const sortModeChanged =
      previousState.pictogramSortMode !== this.state.pictogramSortMode;
    const roundEnded = prevOutputLength > 0 && nextOutputLength === 0;
    const nextOutput = this.props.output;
    const resetToLiveInput =
      previousProps.output !== nextOutput &&
      prevOutputLength > 0 &&
      nextOutputLength === 1 &&
      nextOutput[0]?.type === 'live' &&
      !nextOutput[0].label;
    if (this.predictionScope !== getCommunicationStorageScopeKey()) {
      this.refreshPredictionQuestion();
    } else if (
      roundEnded ||
      resetToLiveInput ||
      previousProps.board?.id !== this.props.board?.id
    ) {
      this.refreshPredictionQuestion(true);
    }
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
    this.syncWakeLock();
  }

  componentWillUnmount() {
    window.removeEventListener('online', this.updateConnectivity);
    window.removeEventListener('offline', this.updateConnectivity);
    this.wakeLockController?.dispose();
    this.wakeLockController = null;
    this.lastDesiredWakeLock = null;
    this.boardRootRef.current?.removeEventListener(
      'touchmove',
      this.moveBoardSwipe
    );
    this.clearTileRelease();
    this.clearTouchScroll();
    clearInterval(this.versionTimer);
    window.removeEventListener('online', this.checkVersion);
    this.versionAbort?.abort();
    reserveNotice(this, false);
    this.stopWaitingUpdates?.();
    this.stopWaitingUpdates = null;
    this.stopExternalInputLifecycle?.();
    this.stopExternalInputLifecycle = null;
    window.removeEventListener(
      'keydown',
      this.handleExternalInputKeyDown,
      true
    );
    window.removeEventListener('click', this.handleScannerPointerInput, true);
    window.removeEventListener('contextmenu', this.handleScannerPointerInput, true);
    this.unsubscribeConversationChanges?.();
    clearTimeout(this.predictionQuestionTimer);
    clearTimeout(this.localSpeakTimer);
    this.testSpeechToken += 1;
    if (this.testSpeechCleanup) {
      this.testSpeechCleanup();
      this.testSpeechCleanup = null;
    }
    this.syncHighContrastBodyClass(false);
    if (this.autoCountdownTimer) {
      clearInterval(this.autoCountdownTimer);
      this.autoCountdownTimer = null;
    }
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
    window.removeEventListener(
      COMMUNICATION_METHOD_PREFERENCES_CHANGED_EVENT,
      this.handleCommunicationMethodPreferencesChanged
    );
    if (this.compactViewport?.removeEventListener) {
      this.compactViewport.removeEventListener(
        'change',
        this.updateCompactViewport
      );
    } else {
      this.compactViewport?.removeListener?.(this.updateCompactViewport);
    }
  }

  refreshLocalStores = () => {
    try {
      const savedPhrases = loadCommunicationSavedPhrases();
      const remotePreparedState =
        typeof loadRemotePreparedBoardsState === 'function'
          ? loadRemotePreparedBoardsState()
          : normalizeRemotePreparedBoardsState(null);
      this.setState({
        savedPhrases: Array.isArray(savedPhrases) ? savedPhrases : [],
        remotePreparedState: normalizeRemotePreparedBoardsState(
          remotePreparedState
        )
      });
    } catch (_) {}
  };

  initializeDraftRecovery = () => {
    try {
      this.draftService = createLocalExpressionDraft();
      const coldStart = claimDraftStartupCheck(getCommunicationStorageScopeKey());
      const loaded = this.draftService.load();
      const pending = loaded?.recovery?.deferred ||
        (hasResumableExpressionDraft(loaded) ? loaded : null);
      this.setState({
        pendingDraftRecord: pending,
        draftModalOpen: Boolean(pending && coldStart),
        hasDeferredDraft: Boolean(pending && !coldStart),
        discardedDraftRecord: loaded?.recovery?.discarded || null,
        draftSaveError: '',
        draftSaveAction: null
      }, () => {
        if (loaded?.recovery?.deferred && hasResumableExpressionDraft(loaded) &&
            !this.props.output?.length) {
          this.props.changeOutput?.(getDraftCards(loaded));
        }
      });
    } catch (error) {
      this.reportDraftSaveError(error, this.initializeDraftRecovery);
    }
  };

  reportDraftSaveError = (error, retry, message = '本句未保存') => {
    const detail = error?.code === 'EXPRESSION_DRAFT_CONFLICT'
      ? '请重新打开页面，避免覆盖其他页面的表达。'
      : '原图卡仍在，可以重试。';
    this.setState({ draftSaveError: message + '。' + detail, draftSaveAction: retry });
  };

  persistActiveExpressionDraft = (outputItems, throwOnFailure = false) => {
    if (!this.draftService ||
      (this.confirmedDraftOutput &&
        !hasOutputSequenceChanged(this.confirmedDraftOutput, outputItems))) return;
    const list = Array.isArray(outputItems)
      ? outputItems.filter(item => item && typeof item.label === 'string')
      : [];
    const pending = this.state.pendingDraftRecord;
    const current = this.draftService.getCurrent?.();
    if (pending && !current?.recovery?.deferred && matchesDraftOutput(pending, list)) return;
    if (!this.state.draftSaveError &&
        ((!list.length && current?.status === 'cleared') ||
          (hasResumableExpressionDraft(current) && matchesDraftOutput(current, list)))) return;
    const recovery = {
      ...current?.recovery,
      ...(pending ? { deferred: pending } : {})
    };
    try {
      if (list.length) this.saveExpressionDraft(list, recovery, Boolean(pending && !current?.recovery?.deferred));
      else this.draftService.discard({ recovery });
      this.setState({ draftSaveError: '', draftSaveAction: null });
    } catch (error) {
      this.reportDraftSaveError(error, this.retryActiveExpressionDraft);
      if (throwOnFailure) throw error;
    }
  };

  retryActiveExpressionDraft = () => this.persistActiveExpressionDraft(this.props.output);

  buildExpressionDraftSnapshot = list => {
    const sentence = synthesizeNaturalBaseSentence(list);
    return {
      pipeline: {
        contractVersion: 1,
        outputSnapshot: list.map(item => ({
          ...item,
          id: item.id || item.label,
          label: item.label,
          image: item.image || '',
          vocalization: item.vocalization || ''
        })),
        candidateSentences: sentence ? [sentence] : [],
        selectedIndex: null
      },
      rejected: false,
      candidateFeedbackEntries: []
    };
  };

  saveExpressionDraft = (list, recovery, startNew) => {
    return this.draftService.save(this.buildExpressionDraftSnapshot(list), { recovery, startNew });
  };

  focusBoardMenu = () => this.boardRootRef.current?.querySelector('#btnBoardMenu')
    ?.focus({ preventScroll: true });

  openDeferredDraft = () => {
    this.draftOpenedFromMenu = true;
    this.setState({ draftModalOpen: true });
  };

  deferDraft = () => this.setState({ draftModalOpen: false, hasDeferredDraft: true });

  handleDraftContinue = () => {
    if (this.state.draftModalOpen) {
      this.restoreDraftRecord(this.state.pendingDraftRecord, this.handleDraftContinue);
    }
  };

  handleDraftUndo = () => this.restoreDraftRecord(this.state.discardedDraftRecord, this.handleDraftUndo);

  restoreDraftRecord = (record, retry) => {
    if (!record || !this.props.changeOutput) return;
    const output = this.props.output || [];
    const alreadyRestored = matchesDraftOutput(record, output);
    const current = this.draftService.getCurrent?.();
    const recovery = { ...current?.recovery };
    if (retry === this.handleDraftUndo) delete recovery.discarded;
    else delete recovery.deferred;
    try {
      const deferSnapshot = output.length && !alreadyRestored
        ? this.buildExpressionDraftSnapshot(output)
        : null;
      if (deferSnapshot && recovery.deferred) {
        this.setState({ draftSaveError: '请先处理菜单里的待恢复草稿，再撤销清空。', draftSaveAction: null });
        return;
      }
      const saved = this.draftService.save(record.snapshot, { recovery, startNew: true, deferSnapshot });
      this.finishDraftAction(saved);
      if (!alreadyRestored) this.props.changeOutput(getDraftCards(record));
      this.setCoreMode('express', false);
      this.showToast('已恢复未完成表达', 'check');
    } catch (error) {
      this.reportDraftSaveError(error, retry, '草稿未恢复');
    }
  };

  handleDraftDiscard = () => {
    const record = this.state.pendingDraftRecord;
    if (!record || !this.state.draftModalOpen) return;
    const output = this.props.output || [];
    const clearOutput = matchesDraftOutput(record, output);
    const recovery = { discarded: record };
    try {
      if (clearOutput && !this.props.changeOutput) return;
      const saved = output.length && !clearOutput
        ? this.saveExpressionDraft(output, recovery, true)
        : this.draftService.discard({ recovery });
      this.finishDraftAction(saved);
      if (clearOutput && output.length) this.props.changeOutput([]);
      this.showToast('已清空草稿，可撤销', 'undo');
    } catch (error) {
      this.reportDraftSaveError(error, this.openDeferredDraft, '草稿未清空');
    }
  };

  finishDraftAction = saved => {
    const pending = saved.recovery?.deferred || null;
    this.setState({
      draftModalOpen: false,
      pendingDraftRecord: pending,
      hasDeferredDraft: Boolean(pending),
      discardedDraftRecord: saved.recovery?.discarded || null,
      draftSaveError: '',
      draftSaveAction: null
    });
  };

  clearConfirmedExpressionDraft = () => {
    if (!this.draftService) return;
    const pending = this.state.pendingDraftRecord;
    const recovery = {
      ...this.draftService.getCurrent()?.recovery,
      ...(pending ? { deferred: pending } : {})
    };
    try {
      this.finishDraftAction(this.draftService.discard({ recovery }));
    } catch (error) {
      this.reportDraftSaveError(error, this.clearConfirmedExpressionDraft, '旧草稿未清理');
    }
  };

  checkVersion = async () => {
    const {commit, channel} = resolveReleaseChannel();
    if (!commit || document.hidden || this.versionPending) return;
    this.versionPending = true;
    this.versionAbort = typeof AbortController === 'function' ? new AbortController() : null;
    const latestManifest = await fetchReleaseManifest({ cacheBust:true, signal:this.versionAbort?.signal });
    this.versionPending = false;
    if (this.stopWaitingUpdates && !this.versionAbort?.signal.aborted && isReleaseUpdateAvailable({
      currentCommit:commit, currentChannel:channel, latestManifest
    })) this.markUpdate(latestManifest.commit);
  };

  markUpdate = target => {
    if (this.state.hasWaitingUpdate) return;
    this.setState(
      {
        hasWaitingUpdate: true,
        updateNoticeDismissedInDraft: false
      },
      () => {
        if (target) {
          try {
            const key = 'tyj-notified-release';
            if (sessionStorage.getItem(key) === target) return;
            sessionStorage.setItem(key, target);
          } catch (_) {}
        }
        // When draft modal is already open, render update actions inside that single modal.
        if (!this.state.draftModalOpen) this.showUpdateToast();
      }
    );
  };

  showUpdateToast = () => {
    if (this.state.draftModalOpen || this.toastPriority > 2) return;
    this.toastPriority = 2;
    reserveNotice(this, true);
    this.setState(state => ({
      toastKey: state.toastKey + 1,
      toastOpen: true,
      toastMessage: '发现新版本',
      toastKind: 'info',
      toastIsUpdate: true
    }));
  };

  showToast = (message, kind = 'check', priority = 1) => {
    if (!message?.trim() || this.state.draftModalOpen || this.toastPriority > priority) return;
    this.toastPriority = priority;
    reserveNotice(this, true);
    this.setState(state => ({
      toastKey: state.toastKey + 1,
      toastOpen: true,
      toastMessage: message,
      toastKind: kind,
      toastIsUpdate: false
    }));
  };

  setCoreMode = (nextMode, announce = true) => {
    if (nextMode !== 'express' && nextMode !== 'receive') return;
    if (this.state.coreMode === nextMode) return;
    if (nextMode === 'receive') this.guideRef.current?.interrupt();
    if (nextMode === 'express') {
      this.cachedZoneCSignature = '';
    }
    this.patientScroll = startPatientBoardScroll();
    persistCoreMode(nextMode);
    this.setState(
      {
        coreMode: nextMode,
        ...(nextMode === 'receive' ? { boardAuxiliaryCollapsed: false } : {})
      },
      () => {
        if (this.props.onCoreModeChange) {
          this.props.onCoreModeChange(nextMode);
        }
        if (announce) {
          this.showToast(
            nextMode === 'receive'
              ? '已切至：我说，出图给他看'
              : '已切至：他点图，帮他说',
            'check'
          );
        }
      }
    );
  };

  setDTab = nextTab => {
    if (nextTab !== 'keyboard' && nextTab !== 'phrases') return;
    if (this.state.dTab === nextTab) return;
    this.cancelBoardSwipe();
    if (nextTab === 'phrases') {
      this.refreshLocalStores();
    }
    this.patientScroll = startPatientBoardScroll();
    this.setState({ dTab: nextTab }, () => {
      const scroller = this.getActiveDScroller();
      if (scroller) scroller.scrollTop = 0;
      this.showToast(
        nextTab === 'phrases'
          ? '已切至：常用句'
          : `已切至：${this.getActiveGalleryName()}`,
        'check'
      );
    });
  };

  updateCompactViewport = () => {
    const compactViewport = Boolean(this.compactViewport?.matches);
    if (compactViewport !== this.state.compactViewport) {
      this.setState({ compactViewport });
    }
  };

  isPatientBrowsing = () =>
    this.state.compactViewport &&
    !this.props.isSelecting &&
    !this.props.isSaving;

  isAnyOverlayLocked = (includeMenu = true, ignoreDraftModal = false) =>
    Boolean(
      this.state.communicationOverlayOpen ||
        (includeMenu && this.state.menuDrawerOpen) ||
        this.state.fullShowOpen ||
        this.state.candidatesOpen ||
        this.state.emergencyOpen ||
        this.state.passportOpen ||
        this.state.clarificationRequest ||
        (!ignoreDraftModal && this.state.draftModalOpen) ||
        this.state.managementOpen ||
        this.state.communicatorDialogOpen ||
        this.state.printBoardDialogOpen
    );

  syncWakeLock = () => {
    if (!this.wakeLockController) return;
    const isLocked = this.props.isLocked !== false;
    const isBoardEditing = Boolean(!isLocked || this.props.isSelecting);
    const welcomeOpen = ['photo', 'simple'].includes(this.state.guideStage);
    const desired = shouldHoldCommunicationWakeLock({
      keepScreenAwakeEnabled:
        this.state.boardAccessibility?.keepScreenAwake !== false,
      isBoardMounted: true,
      visibilityState: 'visible',
      coreMode: this.state.coreMode,
      emergencyOpen: Boolean(this.state.emergencyOpen),
      clarificationActive: Boolean(this.state.clarificationRequest),
      passportOpen: Boolean(this.state.passportOpen),
      managementOpen: Boolean(this.state.managementOpen),
      accessibilityOpen: Boolean(this.state.accessibilityOpen),
      isBoardEditing,
      welcomeOpen
    });
    if (desired === this.lastDesiredWakeLock) return;
    this.lastDesiredWakeLock = desired;
    this.wakeLockController.sync(desired);
  };

  handleOpenPassport = () => {
    this.cancelAutoCountdown(false);
    this.stopAllSpeech(true);
    this.setState({ passportOpen: true });
  };

  handleClosePassport = () => {
    this.stopAllSpeech(true);
    this.setState({ passportOpen: false });
  };

  hasClinicPainScaleBoard = () => {
    const boards = Array.isArray(this.props.boards) ? this.props.boards : [];
    const bodyBoard = boards.find(item => item && item.id === 'rJ3FTw2D6b');
    if (!bodyBoard || !Array.isArray(bodyBoard.tiles)) return false;
    const ids = new Set(bodyBoard.tiles.map(tile => tile && tile.id));
    return [
      'tyj-pain-level-1',
      'tyj-pain-level-2',
      'tyj-pain-level-3',
      'tyj-pain-level-4',
      'tyj-pain-level-5'
    ].every(id => ids.has(id));
  };

  handleOpenClinicPainScale = () => {
    if (!this.hasClinicPainScaleBoard()) return;
    this.cancelAutoCountdown(false);
    this.stopAllSpeech(true);
    if (this.props.onTileClick) {
      this.props.onTileClick({
        id: 'tyj-clinic-pain-scale-entry',
        label: '选择有多疼',
        loadBoard: 'rJ3FTw2D6b'
      });
    } else if (this.props.switchBoard) {
      this.props.switchBoard('rJ3FTw2D6b');
    }
  };

  canApplyBoardUpdate = (requireMenuOpen = true, allowDraftModal = false) =>
    Boolean(
      this.stopWaitingUpdates &&
        (!requireMenuOpen || this.state.menuDrawerOpen) &&
        !this.isAnyOverlayLocked(false, allowDraftModal)
    );

  handleToastUpdate = () => this.handleSafeUpdate({ fromToast: true });

  handleToastDismiss = () => {
    this.setState({ toastOpen: false });
  };

  handleDraftUpdateNow = () => this.handleSafeUpdate({ fromDraftModal: true });

  handleDraftDismissUpdate = () => {
    this.setState({
      updateNoticeDismissedInDraft: true,
      toastOpen: false,
      toastIsUpdate: false
    });
  };

  handleSafeUpdate = async ({ fromToast = false, fromDraftModal = false } = {}) => {
    const requireMenuOpen = !fromToast && !fromDraftModal;
    const allowDraftModal = fromDraftModal;
    if (
      !this.canApplyBoardUpdate(requireMenuOpen, allowDraftModal) ||
      this.state.updateInProgress
    ) {
      return;
    }
    this.setState({
      updateInProgress: true,
      updateStatus: 'checking',
      ...(fromToast
        ? {
            toastOpen: true,
            toastMessage: UPDATE_STATUS_MESSAGES.checking,
            toastKind: 'info'
          }
        : {})
    });
    let savedOutput;
    let reloadDeferred = false;
    const guardReload = navigate => {
      if (
        this.canApplyBoardUpdate(requireMenuOpen, allowDraftModal) &&
        this.props.output === savedOutput
      ) {
        navigate();
      } else {
        reloadDeferred = true;
      }
    };

    const result = await checkForServiceWorkerUpdate({
      beforeActivate: () => {
        if (!this.canApplyBoardUpdate(requireMenuOpen, allowDraftModal)) {
          throw new Error('Update menu closed');
        }
        savedOutput = this.props.output;
        if (savedOutput?.length && savedOutput !== this.confirmedDraftOutput) {
          this.persistActiveExpressionDraft(savedOutput, true);
        } else if (
          fromDraftModal &&
          this.state.pendingDraftRecord?.snapshot &&
          this.draftService
        ) {
          const current = this.draftService.getCurrent?.();
          if (!hasResumableExpressionDraft(current)) {
            this.draftService.save(this.state.pendingDraftRecord.snapshot, {
              recovery: current?.recovery || {}
            });
          }
        }
      },
      onSwitching: () =>
        this.setState({
          updateStatus: 'switching',
          ...(fromToast ? { toastMessage: UPDATE_STATUS_MESSAGES.switching } : {})
        }),
      reloadPage: () => guardReload(() => window.location.reload()),
      reloadFreshPage: () => guardReload(refreshRelease)
    });
    if (this.stopWaitingUpdates) {
      const updateStatus = reloadDeferred ? 'error' : result.status;
      const shouldClearWaiting =
        result.status === 'switching' ||
        result.status === 'up-to-date' ||
        result.reason === 'no-waiting-worker';
      this.setState({
        updateInProgress: updateStatus === 'switching',
        updateStatus,
        ...(shouldClearWaiting
          ? { hasWaitingUpdate: false, updateNoticeDismissedInDraft: false }
          : {}),
        ...(fromToast && updateStatus !== 'switching'
          ? {
              toastOpen: true,
              toastIsUpdate:
                updateStatus !== 'up-to-date' &&
                result.reason !== 'no-waiting-worker',
              toastKind: updateStatus === 'up-to-date' ? 'check' : 'warn',
              toastMessage: UPDATE_STATUS_MESSAGES[updateStatus] || '发现新版本'
            }
          : {})
      });
    }
  };

  getBoardScroller = () =>
    (this.props.board?.isFixed
      ? this.fixedBoardContainerRef
      : this.boardContainerRef
    ).current;

  getActiveDScroller = () =>
    this.state.dTab === 'phrases'
      ? this.phrasesScrollerRef.current
      : this.getBoardScroller();

  usesSimpleBar = () =>
    Boolean(this.props.isLocked && !this.props.isSelecting && !this.props.isSaving &&
      !this.isEffectiveScannerActive() && !this.state.extraTools);

  canCollapseZoneA = () =>
    !this.state.guideStage &&
    this.state.coreMode === 'express' &&
    !this.props.isSelecting &&
    !this.props.isSaving &&
    (this.state.compactViewport || this.props.isLocked);

  setZoneACollapsed = (collapsed, snap = false, onChange) => {
    if (!this.canCollapseZoneA() && collapsed) return;
    if (this.state.boardAuxiliaryCollapsed === collapsed) return;
    this.patientScroll = startPatientBoardScroll(
      this.getActiveDScroller()?.scrollTop ?? 0,
      collapsed
    );
    if (!snap) this.boardRootRef.current?.removeAttribute('data-topbar-motion');
    this.setState({ boardAuxiliaryCollapsed: collapsed }, onChange);
  };

  canScrollDZone = () => {
    const scroller = this.getActiveDScroller();
    return Boolean(
      scroller && scroller.scrollHeight > scroller.clientHeight + 8
    );
  };

  handleDZoneScroll = event => {
    if (event.currentTarget !== this.getActiveDScroller()) return;
    const st = Number(event?.currentTarget?.scrollTop ?? 0);
    const previousScrollTop = this.patientScroll.top;
    const swipe = this.boardSwipe;
    if (swipe) {
      this.patientScroll = startPatientBoardScroll(
        st,
        this.state.boardAuxiliaryCollapsed
      );
      if (
        swipe.wasCollapsed &&
        previousScrollTop > BOARD_TOP_TOLERANCE &&
        st <= BOARD_TOP_TOLERANCE
      ) {
        swipe.pullOrigin = swipe.lastY;
      }
      return;
    }
    if (this.touchScrollTimer != null) {
      this.patientScroll = startPatientBoardScroll(
        st,
        this.state.boardAuxiliaryCollapsed
      );
      this.waitForTouchScrollIdle();
      return;
    }
    // Scrolling down smoothly shrinks the single sticky top bar without hiding it;
    // returning to the very top restores its comfortable 56px touch height.
    if (
      !this.canCollapseZoneA() ||
      this.isAnyOverlayLocked() ||
      !this.canScrollDZone()
    ) {
      this.patientScroll = startPatientBoardScroll(st);
      return;
    }
    if (this.state.boardAuxiliaryCollapsed) {
      if (st <= BOARD_TOP_TOLERANCE) {
        this.setZoneACollapsed(false);
      } else {
        this.patientScroll = startPatientBoardScroll(st, true);
      }
      return;
    }
    if (this.isPatientBrowsing() && this.state.dTab === 'keyboard') {
      const { scrollHeight, clientHeight } = event.currentTarget;
      this.patientScroll = trackPatientBoardScroll(
        this.patientScroll,
        st,
        scrollHeight - clientHeight
      );
      if (this.patientScroll.collapsed) this.setZoneACollapsed(true);
    } else {
      this.patientScroll = startPatientBoardScroll(st);
      if (st > previousScrollTop + 2 && st > 6) this.setZoneACollapsed(true);
    }
  };

  handleDZoneWheel = event => {
    if (
      !this.canCollapseZoneA() ||
      this.isAnyOverlayLocked() ||
      this.boardSwipe
    )
      return;
    this.clearTouchScroll();
    const dy = Number(event?.deltaY ?? 0);
    const scroller = this.getActiveDScroller();
    const scrollTop = Number(scroller?.scrollTop ?? 0);
    if (
      dy > 4 &&
      this.canScrollDZone() &&
      !this.state.boardAuxiliaryCollapsed
    ) {
      this.setZoneACollapsed(true);
    } else if (
      dy < -8 &&
      this.state.boardAuxiliaryCollapsed &&
      scrollTop <= BOARD_TOP_TOLERANCE
    ) {
      this.setZoneACollapsed(false);
    }
  };

  clearTouchScroll = () => {
    clearTimeout(this.touchScrollTimer);
    this.touchScrollTimer = null;
  };

  waitForTouchScrollIdle = () => {
    clearTimeout(this.touchScrollTimer);
    this.touchScrollTimer = setTimeout(
      this.clearTouchScroll,
      TOUCH_SCROLL_IDLE_MS
    );
  };

  handleDZoneKeyDown = event => {
    if (BOARD_SCROLL_KEYS.includes(event.key)) this.clearTouchScroll();
  };

  startBoardSwipe = ({ touches }) => {
    this.cancelBoardSwipe();
    if (
      !this.canCollapseZoneA() ||
      this.isAnyOverlayLocked() ||
      !touches ||
      touches.length !== 1
    ) {
      return;
    }
    const { identifier, clientX, clientY } = touches[0];
    const scrollTop = this.getActiveDScroller()?.scrollTop ?? 0;
    this.patientScroll = startPatientBoardScroll(
      scrollTop,
      this.state.boardAuxiliaryCollapsed
    );
    this.boardSwipe = {
      identifier,
      clientX,
      clientY,
      lastY: clientY,
      wasCollapsed: this.state.boardAuxiliaryCollapsed,
      canClose: this.canScrollDZone(),
      initialScrollTop: scrollTop,
      pullOrigin: scrollTop <= BOARD_TOP_TOLERANCE ? clientY : null,
      progress: null
    };
  };

  moveBoardSwipe = event => {
    if (event.defaultPrevented) return;
    if (this.tileRelease && this.moveTileRelease(event)) return;
    const { touches } = event;
    const swipe = this.boardSwipe;
    if (!swipe) return;
    if (
      !touches ||
      touches.length !== 1 ||
      touches[0].identifier !== swipe.identifier ||
      !this.canCollapseZoneA() ||
      this.isAnyOverlayLocked()
    ) {
      this.cancelBoardSwipe();
      return;
    }

    const { clientX, clientY } = touches[0];
    const deltaX = Math.abs(clientX - swipe.clientX);
    const deltaY = clientY - swipe.clientY;
    swipe.lastY = clientY;
    if (swipe.progress === null && deltaX > Math.abs(deltaY)) {
      if (deltaX >= AUXILIARY_SWIPE_THRESHOLD) {
        this.cancelBoardSwipe();
      }
      return;
    }

    if (!swipe.wasCollapsed) {
      if (
        !swipe.canClose ||
        (swipe.progress === null &&
          (deltaY > -BOARD_TOUCH_SLOP || !event.cancelable))
      )
        return;
      event.preventDefault();
      const upwardTravel = -deltaY;
      this.updateTopbarDrag(upwardTravel / BOARD_TOPBAR_HEIGHT);
      // Consume only the micro-shrink travel first, then continue scrolling the gallery.
      const scroller = this.getActiveDScroller();
      if (scroller) {
        scroller.scrollTop =
          swipe.initialScrollTop +
          Math.max(0, upwardTravel - BOARD_TOPBAR_SHRINK_DISTANCE);
      }
    } else if ((this.getActiveDScroller()?.scrollTop ?? 0) > BOARD_TOP_TOLERANCE) {
      swipe.pullOrigin = null;
      if (swipe.progress !== null) this.updateTopbarDrag(1);
    } else {
      swipe.pullOrigin = Math.min(swipe.pullOrigin ?? clientY, clientY);
      const pull = clientY - swipe.pullOrigin;
      if (pull > 0 || swipe.progress !== null) {
        this.updateTopbarDrag(1 - pull / BOARD_TOPBAR_HEIGHT);
      }
    }
  };

  updateTopbarDrag = progress => {
    const swipe = this.boardSwipe;
    swipe.progress = Math.max(0, Math.min(1, progress));
    // Touch moves only update the CSS, keeping the gallery out of React renders.
    const root = this.boardRootRef.current;
    root?.setAttribute('data-topbar-motion', 'drag');
    root?.style.setProperty('--topbar-progress', String(swipe.progress));
  };

  finishBoardSwipe = cancelled => {
    const swipe = this.boardSwipe;
    this.boardSwipe = null;
    if (swipe?.progress == null) return;

    // Native touch momentum must not turn a short pull into a second state flip.
    this.waitForTouchScrollIdle();
    let collapsed = swipe.wasCollapsed;
    if (!cancelled) {
      collapsed = swipe.wasCollapsed
        ? swipe.progress > 1 - TOPBAR_OPEN_THRESHOLD
        : swipe.progress >= TOPBAR_CLOSE_THRESHOLD;
    }
    const root = this.boardRootRef.current;
    root?.setAttribute('data-topbar-motion', 'snap');
    this.setZoneACollapsed(collapsed, true);
    root?.style.removeProperty('--topbar-progress');
  };

  endBoardSwipe = () => this.finishBoardSwipe(false);

  cancelBoardSwipe = () => this.finishBoardSwipe(true);

  handleCommunicationOverlayChange = communicationOverlayOpen =>
    this.setState({ communicationOverlayOpen });

  syncHighContrastBodyClass = enabled => {
    syncHighContrastBodyClass(this, Boolean(enabled));
  };

  persistBoardPreferences = preferences => {
    try {
      saveCommunicationPreferences(preferences);
      this.setState({ preferencesSaveError: false });
    } catch (_) {
      this.setState({ preferencesSaveError: true });
    }
  };

  persistBoardAccessibility = () => {
    this.setState({ accessibilitySaveError: !saveBoardAccessibility(this.state.boardAccessibility) });
  };

  renderPersistenceStatus = () => {
    const { draftSaveError, draftSaveAction, draftModalOpen, discardedDraftRecord,
      preferencesSaveError, accessibilitySaveError } = this.state;
    if ((!draftSaveError || draftModalOpen) && !discardedDraftRecord &&
        !preferencesSaveError && !accessibilitySaveError) return null;
    return (
      <div className="Board__persistenceStatus">
        {!draftModalOpen && draftSaveError && (
          <div>
            <span role="status"><ExpressImeIcon kind="warn" size={18} />{draftSaveError}</span>
            {draftSaveAction && <button type="button" onClick={draftSaveAction}>重试</button>}
          </div>
        )}
        {(preferencesSaveError || accessibilitySaveError) && (
          <div>
            <span role="status"><ExpressImeIcon kind="warn" size={18} />偏好未保存</span>
            <button type="button" onClick={() => {
              if (preferencesSaveError) {
                if (this.retryBoardPreferences) this.retryBoardPreferences();
                else this.persistBoardPreferences(this.state.preferences);
              }
              if (accessibilitySaveError) this.persistBoardAccessibility();
            }}>重试偏好保存</button>
          </div>
        )}
        {discardedDraftRecord && !draftModalOpen && (
          <button type="button" onClick={this.handleDraftUndo}>
            <ExpressImeIcon kind="undo" size={18} />撤销清空
          </button>
        )}
      </div>
    );
  };

  handleToggleHighContrast = () => {
    const nextEnabled = !this.state.preferences?.highContrast;
    const nextPrefs = updateCommunicationPreferences(this.state.preferences, {
      highContrast: nextEnabled
    });
    this.retryBoardPreferences = null;
    this.persistBoardPreferences(nextPrefs);
    this.syncHighContrastBodyClass(nextEnabled);
    this.setState({ preferences: nextPrefs });
    this.showToast(
      nextEnabled
        ? '已开启强光高对比大字，图卡位置不变'
        : '已恢复标准显示，图卡位置不变',
      'info'
    );
  };

  handleSpeechFailure = event => {
    if (event?.detail?.reason === 'stopped') return;
    this.setState({
      speechFailed: event?.detail?.message ? event.detail : true,
      audioNoticeDismissed: false
    });
  };

  handleSpeechSuccess = () =>
    this.setState({ speechFailed: false, audioNoticeDismissed: false });

  handleDismissAudioNotice = () =>
    this.setState({ speechFailed: false, audioNoticeDismissed: true });

  getAudioHonestStatus = () =>
    evaluateHonestAudioStatus({
      appVolume: this.props.speechVolume,
      hostVolume: readHostAudioVolume(),
      hasUsableVoices: !this.props.emptyVoiceAlert,
      speechFailed: Boolean(this.state.speechFailed)
    });

  handleTestSpeech = () => {
    const unlockedContext = unlockStaticMandarin();
    const plan = planStaticMandarin(TEST_AUDIO_PHRASE);
    if (!plan || !plan.length) {
      this.showToast('试听音频暂时不可用，请直接给对方看图', 'warn');
      return;
    }
    this.testSpeechToken += 1;
    const token = this.testSpeechToken;
    if (this.testSpeechCleanup) {
      this.testSpeechCleanup();
      this.testSpeechCleanup = null;
    }
    const cleanups = [];
    const request = {
      isCurrent: () => this.testSpeechToken === token,
      onCleanup: fn => {
        if (typeof fn === 'function') cleanups.push(fn);
      }
    };
    this.testSpeechCleanup = () => {
      while (cleanups.length) {
        try {
          cleanups.pop()();
        } catch (_) {}
      }
    };
    const requestedVolume =
      typeof this.props.speechVolume === 'number' &&
      Number.isFinite(this.props.speechVolume) &&
      this.props.speechVolume > 0
        ? this.props.speechVolume
        : 1;
    Promise.resolve(
      playStaticMandarin(
        plan,
        unlockedContext,
        { rate: 1, volume: requestedVolume },
        request
      )
    )
      .then(result => {
        if (this.testSpeechToken !== token) return;
        this.testSpeechCleanup = null;
        if (result?.ok) {
          this.showToast('已试听一声，未加入句栏', 'check');
        } else if (result?.reason !== 'stopped') {
          this.showToast(
            '没有听到声音？请按侧面音量+键或拨回响铃，也可直接看图',
            'warn'
          );
        }
      })
      .catch(() => {
        if (this.testSpeechToken !== token) return;
        this.testSpeechCleanup = null;
        this.showToast(
          '没有听到声音？请按侧面音量+键或拨回响铃，也可直接看图',
          'warn'
        );
      });
  };

  handleCommunicationPreferencesChanged = event => {
    const preferences =
      (event && event.detail) || loadCommunicationPreferences();
    this.setState(prevState => ({
      preferences,
      autoReadEnabled: preferences.selectedTileAutoReadEnabled === true,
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

  isEffectiveScannerActive = (
    prefs = this.state.commMethodPrefs,
    hasStored = this.state.commMethodHasStored,
    scannerSuppressed = this.state.commMethodScannerSuppressed
  ) => {
    if (prefs && prefs.inputMode === 'scan') {
      return true;
    }
    if (
      prefs &&
      prefs.inputMode === 'direct' &&
      (hasStored || scannerSuppressed || isCommunicationMethodScannerOwner())
    ) {
      return false;
    }
    return Boolean(this.props.scannerSettings && this.props.scannerSettings.active);
  };

  syncScannerWithMethodPreferences = (nextPrefs, hasStored, options = {}) => {
    if (!nextPrefs) return;
    if (nextPrefs.inputMode === 'scan') {
      setCommunicationMethodScannerOwner(true);
      if (!this.props.scannerSettings?.active && this.props.activateScanner) {
        this.props.activateScanner();
      }
      if (this.props.onScannerActive) {
        this.props.onScannerActive();
      }
      return;
    }
    const forceDeactivate = Boolean(options.forceDeactivate);
    const shouldDeactivate =
      nextPrefs.inputMode === 'direct' &&
      (hasStored || forceDeactivate || isCommunicationMethodScannerOwner());
    if (shouldDeactivate) {
      if (this.props.scannerSettings?.active && this.props.deactivateScanner) {
        this.props.deactivateScanner();
      }
      // Keep ownership across remounts until Redux acknowledges deactivation.
      // An activation requested by the previous profile can still arrive.
    }
  };

  handleCommunicationMethodPreferencesChanged = event => {
    const detail = (event && event.detail) || null;
    const nextPrefs =
      (detail && detail.preferences) || loadCommunicationMethodPreferences();
    const nextHasStored =
      detail && typeof detail.hasStoredRecord === 'boolean'
        ? detail.hasStoredRecord
        : hasStoredCommunicationMethodPreferences();
    const prevInputMode = this.state.commMethodPrefs?.inputMode;
    const transitionedToDirect =
      nextPrefs.inputMode === 'direct' &&
      Boolean(
        (detail && (detail.switchedProfile || detail.reset)) ||
          prevInputMode === 'scan'
      );

    if (!this._handlingDeactivateScanner) {
      this.syncScannerWithMethodPreferences(nextPrefs, nextHasStored, {
        forceDeactivate: transitionedToDirect
      });
    }
    this.setState(prevState => {
      const nextState = {
        commMethodPrefs: nextPrefs,
        commMethodHasStored: nextHasStored,
        commMethodScannerSuppressed:
          nextPrefs.inputMode === 'scan'
            ? false
            : Boolean(
                transitionedToDirect ||
                  (prevState.commMethodScannerSuppressed &&
                    this.props.scannerSettings?.active) ||
                  isCommunicationMethodScannerOwner()
              )
      };
      if (
        prevState.candidatesOpen &&
        Array.isArray(this.props.output) &&
        this.props.output.length > 0 &&
        Boolean(prevState.commMethodPrefs?.fewerCandidates) !==
          Boolean(nextPrefs.fewerCandidates)
      ) {
        const rebuilt = buildCandidateSentenceBatch(
          this.props.output,
          prevState.candidateBatch,
          { fewerCandidates: Boolean(nextPrefs.fewerCandidates) }
        );
        if (prevState.confirmedCandidateId) {
          const lockedExisting = prevState.candidateItems.find(
            item => item.id === prevState.confirmedCandidateId
          );
          if (
            lockedExisting &&
            !rebuilt.some(item => item.id === lockedExisting.id)
          ) {
            rebuilt[0] = lockedExisting;
          }
        }
        nextState.candidateItems = rebuilt;
      }
      return nextState;
    });
  };

  handleActivateScanner = () => {
    setCommunicationMethodScannerOwner(false);
    if (this.state.commMethodPrefs?.inputMode === 'direct') {
      let updated;
      this._handlingDeactivateScanner = true;
      try {
        updated = updateCommunicationMethodPreferences({ inputMode: 'scan' });
      } finally {
        this._handlingDeactivateScanner = false;
      }
      this.setState({
        commMethodPrefs:
          (updated && updated.value) || loadCommunicationMethodPreferences(),
        commMethodHasStored: true,
        commMethodScannerSuppressed: false
      });
    } else {
      this.setState({ commMethodScannerSuppressed: false });
    }
    if (this.props.activateScanner) {
      this.props.activateScanner();
    } else if (this.props.updateScannerSettings) {
      this.props.updateScannerSettings({ active: true });
    }
    if (this.props.onScannerActive) {
      this.props.onScannerActive();
    }
    this.showToast('已开启自动扫描', 'check');
  };

  handleUpdateScannerSettings = patch => {
    if (!patch || typeof patch !== 'object') return;
    if (patch.active === true) {
      this.handleActivateScanner();
    } else if (patch.active === false) {
      this.handleDeactivateScanner(true);
    }
    if (this.props.updateScannerSettings) {
      this.props.updateScannerSettings({
        ...(this.props.scannerSettings || {}),
        ...patch
      });
    }
    if (patch.delay) {
      this.showToast(`扫描速度已设为 ${patch.delay / 1000} 秒`, 'check');
    } else if (patch.strategy) {
      this.showToast(
        patch.strategy === 'manual' ? '已切换为手动按键扫描' : '已切换为自动扫描',
        'check'
      );
    }
  };

  handleDeactivateScanner = (announce = false) => {
    if (this.props.deactivateScanner) {
      this.props.deactivateScanner();
    }
    // active=false can precede a pending start. Release ownership only
    // on the active -> inactive acknowledgement in componentDidUpdate.
    if (this.state.commMethodPrefs?.inputMode === 'scan') {
      let updated;
      this._handlingDeactivateScanner = true;
      try {
        updated = updateCommunicationMethodPreferences({ inputMode: 'direct' });
      } finally {
        this._handlingDeactivateScanner = false;
      }
      this.setState({
        commMethodPrefs:
          (updated && updated.value) ||
          loadCommunicationMethodPreferences(),
        commMethodHasStored: true,
        commMethodScannerSuppressed: true
      });
    }
    if (announce) {
      this.showToast('已立即停止自动扫描', 'undo');
    }
  };

  projectRealPhotosForItems = (items, boardId = '') => {
    if (!Array.isArray(items) || !items.length) return Array.isArray(items) ? items : [];
    if (!this.state.commMethodPrefs?.preferRealPhotos) return items;
    const propPrefs = Array.isArray(this.props.personalImagePreferences)
      ? this.props.personalImagePreferences
      : [];
    const propIdentity = this.props.personalImageIdentity;
    let runtime = null;
    if (!propPrefs.length) {
      try {
        runtime = loadPersonalImageRuntime();
      } catch (_) {
        runtime = null;
      }
    }
    const effectivePrefs = propPrefs.length
      ? propPrefs
      : (runtime && runtime.preferences) || [];
    const effectiveIdentity =
      propIdentity && propIdentity.patientId && propIdentity.workspaceId
        ? propIdentity
        : (runtime && runtime.identity) || propIdentity;
    const boardSourceList =
      Array.isArray(this.props.boards) && this.props.boards.length
        ? this.props.boards
        : this.props.board
        ? [this.props.board]
        : [];
    return resolveItemsWithRealPhotoPreference(items, {
      preferRealPhotos: true,
      personalImagePreferences: effectivePrefs,
      personalImageIdentity: effectiveIdentity,
      boards: boardSourceList,
      boardId
    });
  };

  projectCandidateItemsForDisplay = candidates => {
    if (!Array.isArray(candidates) || !this.state.commMethodPrefs?.preferRealPhotos) {
      return Array.isArray(candidates) ? candidates : [];
    }
    return candidates.map(cand => {
      if (!cand || !Array.isArray(cand.tokens)) return cand;
      const nextTokens = this.projectRealPhotosForItems(
        cand.tokens,
        this.props.board?.id
      );
      return nextTokens === cand.tokens ? cand : { ...cand, tokens: nextTokens };
    });
  };

  handlePictogramUsed = (boardId, tileId) => {
    const pictogramOrdering = recordPictogramUsage(boardId, tileId);
    this.setState({ pictogramOrdering, orderingRoundLocked: true });
    return pictogramOrdering;
  };

  handlePictogramReverted = (boardId, tileId) => {
    if (!tileId) return null;
    try {
      const pictogramOrdering = revertPictogramUsage(
        boardId || this.props.board?.id || 'root',
        tileId
      );
      this.setState({ pictogramOrdering });
      return pictogramOrdering;
    } catch (_) {
      return null;
    }
  };

  retirePredictionQuestion = (
    context = this.state.predictionConversationContext
  ) => {
    clearTimeout(this.predictionQuestionTimer);
    if (context) {
      const { id, createdAt } = context.turns[0];
      const retired = this.retiredPredictionTurn;
      if (
        retired?.sessionId !== context.sessionId ||
        createdAt > retired.createdAt
      ) {
        this.retiredPredictionTurn = {
          sessionId: context.sessionId,
          createdAt,
          ids: new Set([id])
        };
      } else if (createdAt === retired.createdAt) {
        retired.ids.add(id);
      }
    }
    if (this.state.predictionConversationContext) {
      this.setState({ predictionConversationContext: null });
    }
  };

  refreshPredictionQuestion = (retireCurrent = false) => {
    const scope = getCommunicationStorageScopeKey();
    const scopeChanged = scope !== this.predictionScope;
    if (scopeChanged) {
      this.predictionScope = scope;
      this.retiredPredictionTurn = null;
    }

    let context;
    try {
      context = loadConversationContext({ maxTurns: 4 });
    } catch (_) {
      this.retirePredictionQuestion(scopeChanged ? null : undefined);
      return;
    }

    const turn = resolveActiveReceiveTurn(context);
    const previous = this.state.predictionConversationContext;
    const previousTurn = previous?.turns[0];
    if (retireCurrent) {
      // The latest receive can already be saved while its notification is queued.
      this.retirePredictionQuestion(
        turn ? { sessionId: context.sessionId, turns: [turn] } : previous
      );
      return;
    }

    if (
      previous &&
      (scopeChanged ||
        !turn ||
        previous.sessionId !== context.sessionId ||
        previousTurn.id !== turn.id)
    ) {
      this.retirePredictionQuestion(scopeChanged ? null : previous);
    }

    const retired = this.retiredPredictionTurn;
    if (
      !turn ||
      (retired?.sessionId === context.sessionId &&
        (retired.ids.has(turn.id) || turn.createdAt < retired.createdAt))
    )
      return;

    if (
      !scopeChanged &&
      previous?.sessionId === context.sessionId &&
      previousTurn.id === turn.id &&
      previousTurn.text === turn.text &&
      previousTurn.createdAt === turn.createdAt
    )
      return;

    clearTimeout(this.predictionQuestionTimer);
    this.predictionQuestionTimer = setTimeout(
      this.retirePredictionQuestion,
      Math.max(0, turn.createdAt + RECEIVER_CONTEXT_TTL_MS + 1 - Date.now())
    );
    this.setState({
      predictionConversationContext: {
        sessionId: context.sessionId,
        turns: [{ ...turn, direction: 'receive' }]
      }
    });
  };

  buildCommittedSequenceSignature = tiles =>
    (Array.isArray(tiles) ? tiles : [])
      .filter(item => item && (item.id || item.label))
      .map(item => `${item.boardId || ''}:${item.id || ''}:${item.label || ''}`)
      .join('|');

  commitConfirmedOutputSequence = tiles => {
    const list = Array.isArray(tiles) ? tiles : [];
    if (list.length < 2) return null;
    const signature = this.buildCommittedSequenceSignature(list);
    if (!signature || signature === this.lastCommittedSequenceSignature) {
      return null;
    }
    this.lastCommittedSequenceSignature = signature;
    try {
      const pictogramOrdering = recordConfirmedPictogramSequence(list);
      this.setState({ pictogramOrdering });
      return pictogramOrdering;
    } catch (_) {
      return null;
    }
  };

  handleRefreshPictogramDisplayOrder = () => {
    this.setState(prevState => ({
      displayPictogramOrdering: createDisplayOrderingSnapshot(
        prevState.pictogramOrdering
      ),
      orderingRoundLocked: false
    }));
  };

  speakText = (text, onEnd, speechOptions) => {
    const clean = String(text || '').trim();
    if (!clean) return;
    clearTimeout(this.localSpeakTimer);
    this.setState({ localSpeaking: true });
    const estMs = Math.max(
      2200,
      Math.min(6000, Array.from(clean).length * 300)
    );
    const finish = () => {
      this.setState({ localSpeaking: false, candidateAuditionId: null });
    };
    const timer = setTimeout(finish, estMs);
    this.localSpeakTimer = timer;
    try {
      if (typeof this.props.speak === 'function') {
        const handleEnd = event => {
          if (this.localSpeakTimer === timer) {
            clearTimeout(timer);
            finish();
          }
          if (typeof onEnd === 'function') onEnd(event);
        };
        if (speechOptions) this.props.speak(clean, handleEnd, speechOptions);
        else this.props.speak(clean, handleEnd);
      }
    } catch (_) {}
  };

  speakFloorHolder = () => {
    this.cancelAutoCountdown();
    this.speakText(floorHolder.text, undefined, { preferStatic: true });
  };

  cancelProvider = () => {
    this.guideRef.current?.interrupt();
    this.simpleExpressionRef.current?.invalidateSpeech();
    try {
      if (this.props.cancelSpeech) {
        this.props.cancelSpeech();
        return;
      }
    } catch (_) {}
    try {
      window.speechSynthesis?.cancel?.();
    } catch (_) {}
  };

  stopAllSpeech = (silent = false) => {
    this.cancelAutoCountdown(false);
    if (this.testSpeechCleanup) {
      this.testSpeechToken += 1;
      this.testSpeechCleanup();
      this.testSpeechCleanup = null;
    }
    clearTimeout(this.localSpeakTimer);
    this.cancelProvider();
    this.setState({ localSpeaking: false, candidateAuditionId: null });
    if (!silent) {
      this.showToast('已立即停止播报', 'undo');
    }
  };

  getCurrentSentenceText = () => {
    const list = this.props.output || [];
    if (!list.length) return '';
    return synthesizeNaturalBaseSentence(list);
  };

  getAvailableGalleries = () => {
    const { boards, communicator, communicators, board, intl } = this.props;
    const items = [];
    const seen = new Set();

    const rootBoardId = communicator?.rootBoard || 'root';
    const rootBoard =
      (boards || []).find(b => b && b.id === rootBoardId) || board;
    const defaultName =
      rootBoard && rootBoard.name && rootBoard.name !== 'Cboard Classic Home'
        ? resolveBoardName(rootBoard, intl)
        : '默认图库';

    items.push({
      id: rootBoard?.id || 'root',
      boardId: rootBoard?.id || 'root',
      name: defaultName || '默认图库',
      description: '标准高频核心词与分类子板',
      isCustom: false
    });
    seen.add(items[0].id);

    (communicators || []).forEach(comm => {
      if (!comm || !comm.rootBoard || seen.has(comm.rootBoard)) return;
      seen.add(comm.rootBoard);
      items.push({
        id: comm.rootBoard,
        boardId: comm.rootBoard,
        name: comm.name || '常用沟通图库',
        description: '家属配置沟通图板',
        isCustom: true
      });
    });

    const commBoardIds = Array.isArray(communicator?.boards)
      ? communicator.boards
      : [];
    (boards || []).forEach(b => {
      if (!b || !b.id || seen.has(b.id)) return;
      const isPersonalOrFeatured =
        commBoardIds.includes(b.id) && (!b.hidden || b.author !== 'Cboard');
      if (!isPersonalOrFeatured) return;
      seen.add(b.id);
      const resolved = resolveBoardName(b, intl) || b.name || '自定义图库';
      items.push({
        id: b.id,
        boardId: b.id,
        name: resolved === 'home' ? '默认图库' : resolved,
        description: `共 ${(b.tiles || []).length} 张图卡`,
        isCustom: true
      });
    });

    return items;
  };

  getActiveGalleryName = () => {
    const { board, intl } = this.props;
    const gallery = this.getAvailableGalleries().find(
      item => item.boardId === board?.id
    );
    return (
      gallery?.name || (board && resolveBoardName(board, intl)) || '默认图库'
    );
  };

  handleSelectGallery = gallery => {
    if (!gallery?.boardId) return;
    this.setState({ dTab: 'keyboard' });
    this.setCoreMode('express', false);
    const switchGallery = this.props.onSwitchGallery || this.props.switchBoard;
    if (switchGallery) switchGallery(gallery.boardId);
    this.showToast(`当前图库已切换为：${gallery.name}`, 'check');
  };

  handleAddTileToOutput = tile => {
    if (!tile) return;
    const boardId = tile.boardId || this.props.board?.id || 'root';
    if (this.shouldDropDuplicateTileTap(boardId, tile.id)) return;

    const resolved = {
      ...tile,
      label:
        tile.label ||
        resolveTileLabel(tile, this.props.intl) ||
        tile.vocalization ||
        ''
    };
    this.handlePictogramUsed(boardId, resolved.id);
    this.setCoreMode('express', false);
    if (this.props.changeOutput) {
      this.props.changeOutput([...(this.props.output || []), resolved]);
    } else if (this.props.onTileClick) {
      this.props.onTileClick(resolved);
    }
  };

  handleCloseManagement = () => {
    this.refreshLocalStores();
    this.setState({
      managementOpen: false,
      managementInitialTab: 'phrases'
    });
  };

  handleManagedPhraseAction = (item, mode) => {
    this.handleCloseManagement();
    if (mode === 'play') {
      this.speakText(item.sentence);
    } else if (
      mode === 'reuse' &&
      this.props.changeOutput &&
      item.output?.length
    ) {
      this.props.changeOutput(item.output);
      this.setCoreMode('express', false);
      this.setDTab('keyboard');
    } else {
      this.setState({
        viewedPhrase: item,
        fullShowOpen: true,
        fullShowMode: 'seq',
        fullShowIndex: 0
      });
    }
  };

  handleOpenEmergency = () => {
    this.cancelAutoCountdown(false);
    this.stopAllSpeech(true);
    if (this.props.onOpenEmergency) {
      this.props.onOpenEmergency();
      return;
    }
    this.setState({ emergencyOpen: true });
  };

  handleOpenFullShow = () => {
    if (!(this.props.output || []).length) {
      this.showToast('请先点选图卡', 'warn');
      return;
    }
    this.setState({
      fullShowOpen: true,
      fullShowMode: 'seq',
      fullShowIndex: 0
    });
  };

  handleSaveCurrentSentenceToPhrases = (customSentence, customTokens) => {
    const tokens = Array.isArray(customTokens)
      ? customTokens
      : this.props.output || [];
    const sentence = customSentence || this.getCurrentSentenceText();
    if (!tokens.length && !sentence) {
      this.showToast('当前没有可收藏的句子', 'warn');
      return;
    }
    try {
      const current = loadCommunicationSavedPhrases();
      const result = addCommunicationSavedPhrase(current, {
        sentence,
        output: tokens,
        lifeContext: '日常'
      });
      if (result.changed) {
        overwriteCommunicationSavedPhrases(result.items, {
          expectedPhrases: current
        });
      }
      this.commitConfirmedOutputSequence(tokens);
      this.refreshLocalStores();
      this.showToast('已收藏到「常用句」', 'check');
    } catch (_) {
      this.showToast('收藏未成功，请稍后重试', 'warn');
    }
  };

  // ==========================================================================
  // Patient "整理成一句话 / 候选句播报" Full Closed Loop
  // ==========================================================================
  cancelAutoCountdown = (announce = false) => {
    if (this.autoCountdownTimer) {
      clearInterval(this.autoCountdownTimer);
      this.autoCountdownTimer = null;
    }
    if (this.state.autoReadCountdownSec !== 0) {
      this.setState({ autoReadCountdownSec: 0 });
    }
    if (announce) {
      this.showToast('已取消自动朗读倒计时，未误播', 'undo');
    }
  };

  startAutoCountdown = () => {
    this.cancelAutoCountdown(false);
    const list = this.props.output || [];
    if (!list.length) {
      this.showToast('请先点选图卡', 'warn');
      return;
    }
    let next = AUTO_READ_DEFAULT_SECONDS;
    this.setState({ autoReadCountdownSec: next });
    this.autoCountdownTimer = setInterval(() => {
      next -= 1;
      this.setState({ autoReadCountdownSec: next });
      if (next > 0) return;

      clearInterval(this.autoCountdownTimer);
      this.autoCountdownTimer = null;
      const cards = this.props.output || [];
      const literalCardsText = cards
        .map(item => getTileSpeechText(item, cards.length > 1))
        .filter(Boolean)
        .join('，');
      if (literalCardsText) {
        this.commitConfirmedOutputSequence(this.props.output);
        this.speakText(literalCardsText);
      }
    }, 1000);
  };

  getCandidateSavedScrollTop = () => this.candidateSavedScrollTop;

  saveCandidateScrollTop = scrollTop => {
    this.candidateSavedScrollTop = scrollTop;
  };

  handleOpenCandidates = () => {
    const list = this.props.output || [];
    if (!list.length) {
      this.showToast('请先点选至少 1 张图卡再整理成句', 'warn');
      return;
    }
    this.confirmedDraftOutput = null;
    const items = buildCandidateSentenceBatch(list, 0, {
      fewerCandidates: Boolean(this.state.commMethodPrefs?.fewerCandidates)
    });
    this.candidateSavedScrollTop = 0;
    this.setState(
      {
        candidatesOpen: true,
        candidateBatch: 0,
        candidateItems: items,
        confirmedCandidateId: null,
        candidatesRejected: false,
        candidateAuditionId: null
      },
      () => {
        if (this.state.autoReadEnabled) {
          this.startAutoCountdown();
        }
      }
    );
  };

  handleCloseCandidates = () => {
    this.cancelAutoCountdown(false);
    this.setState({
      candidatesOpen: false,
      candidateBatch: 0,
      candidateItems: [],
      confirmedCandidateId: null,
      candidatesRejected: false,
      candidateAuditionId: null
    });
  };

  handleRefreshCandidateBatch = () => {
    this.cancelAutoCountdown(false);
    const nextBatch = this.state.candidateBatch + 1;
    this.setState({
      candidateBatch: nextBatch,
      candidateItems: buildCandidateSentenceBatch(
        this.props.output || [],
        nextBatch,
        {
          fewerCandidates: Boolean(this.state.commMethodPrefs?.fewerCandidates)
        }
      ),
      confirmedCandidateId: null,
      candidatesRejected: false,
      candidateAuditionId: null
    });
    this.showToast('已换一批自然中文候选句（原选图卡保留）', 'info');
  };

  handleToggleAutoRead = () => {
    const nextEnabled = !this.state.autoReadEnabled;
    if (!nextEnabled) this.cancelAutoCountdown(false);
    const nextPrefs = {
      ...this.state.preferences,
      selectedTileAutoReadEnabled: nextEnabled
    };
    this.retryBoardPreferences = null;
    this.persistBoardPreferences(nextPrefs);
    this.setState({ autoReadEnabled: nextEnabled, preferences: nextPrefs });
    this.showToast(
      nextEnabled ? '已开启亲选自动朗读（仅读原选图卡）' : '已关闭亲选自动朗读',
      'info'
    );
  };

  handleAuditionCandidate = candidate => {
    if (!candidate) return;
    this.cancelAutoCountdown(false);
    const currentlySpeaking = Boolean(
      (this.props.isSpeaking || this.state.localSpeaking) &&
        this.state.candidateAuditionId === candidate.id
    );
    if (currentlySpeaking) {
      this.stopAllSpeech(false);
      return;
    }
    // Audition ONLY plays audio — NEVER locks or records confirmation!
    this.setState({ candidateAuditionId: candidate.id });
    this.speakText(candidate.text);
  };

  handleConfirmCandidateByPatient = candidateId => {
    this.cancelAutoCountdown(false);
    const cur = this.state.candidateItems.find(c => c.id === candidateId);
    if (!cur) return;
    try {
      appendCommunicationHistory({
        contractVersion: 1,
        direction: 'express',
        recordStatus: 'confirmed',
        sentence: cur.text,
        labels: (this.props.output || []).map(item => item.label),
        output: this.props.output || [],
        confirmationEvidence: {
          operator: 'self',
          basis: 'self',
          proposal: 'local',
          identityVerified: false
        }
      });
    } catch (_) {
      this.showToast('本句未保存，请重新确认', 'warn');
      return;
    }
    this.commitConfirmedOutputSequence(this.props.output);
    this.cachedZoneCSignature = '';
    this.setState({
      confirmedCandidateId: cur.id,
      candidatesRejected: false,
      candidateAuditionId: null
    });
    this.confirmedDraftOutput = this.props.output;
    this.clearConfirmedExpressionDraft();
    this.showToast(`TA 本人已锁定确认：「${cur.text}」（可随时改口）`, 'check');
  };

  handleOverturnCandidate = () => {
    this.confirmedDraftOutput = null;
    this.persistActiveExpressionDraft(this.props.output);
    this.setState({ confirmedCandidateId: null });
    this.showToast('已改口撤回锁定，可重选或进一起澄清', 'undo');
  };

  handleRejectAllCandidates = () => {
    this.stopAllSpeech(true);
    this.setState({
      candidatesRejected: true,
      confirmedCandidateId: null
    });
    this.showToast(
      '已拒绝这组候选句（原图序保留，可撤销或进一起澄清）',
      'warn'
    );
  };

  handleUndoRejectCandidates = () => {
    this.setState({ candidatesRejected: false });
    this.showToast('已撤销拒绝，恢复候选句列表', 'undo');
  };

  handleShowCandidatePaged = candidateIndex => {
    this.cancelAutoCountdown(false);
    this.setState({
      candidatesOpen: false,
      fullShowOpen: true,
      fullShowMode: 'candidate',
      fullShowIndex: candidateIndex
    });
  };

  handleCloseFullShow = () => {
    const wasCandidate = this.state.fullShowMode === 'candidate';
    this.setState({
      fullShowOpen: false,
      viewedPhrase: null,
      ...(wasCandidate ? { candidatesOpen: true } : {})
    });
  };

  handleOpenClarification = (
    source = 'express',
    sentence = this.getCurrentSentenceText()
  ) => {
    this.cancelAutoCountdown(false);
    this.stopAllSpeech(true);
    const scroller = this.getActiveDScroller();
    const savedDScrollTop = Number(scroller?.scrollTop ?? 0);

    const payload = {
      source,
      items: [...(this.props.output || [])],
      sentence,
      onReturn: result =>
        this.handleReturnFromClarification(source, savedDScrollTop, result)
    };

    if (this.props.onOpenClarification) {
      this.props.onOpenClarification({
        ...payload,
        output: payload.items,
        returnToCaller: payload.onReturn
      });
      return;
    }

    this.setState({ clarificationRequest: payload });
  };

  handleReturnFromClarification = (source, savedScroll, result = null) => {
    const hasConfirmedExpressResult = Boolean(
      result &&
        result.direction !== 'receive' &&
        Array.isArray(result.output) &&
        result.output.length > 0
    );
    const nextState = {
      clarificationRequest: null
    };

    if (hasConfirmedExpressResult) {
      this.confirmedDraftOutput = result.output;
      this.commitConfirmedOutputSequence(result.output);
      this.cachedZoneCSignature = '';
      this.clearConfirmedExpressionDraft();
      if (this.state.candidatesOpen || source === 'candidates') {
        nextState.candidatesOpen = false;
        nextState.candidateBatch = 0;
        nextState.candidateItems = [];
        nextState.confirmedCandidateId = null;
        nextState.candidatesRejected = false;
        nextState.candidateAuditionId = null;
      }
      if (
        (this.state.fullShowOpen && this.state.fullShowMode === 'candidate') ||
        source === 'show'
      ) {
        nextState.fullShowOpen = false;
        nextState.viewedPhrase = null;
      }
    }

    this.setState(nextState, () => {
      if (
        hasConfirmedExpressResult ||
        (source !== 'candidates' && source !== 'show')
      ) {
        const scroller = this.getActiveDScroller();
        if (scroller) scroller.scrollTop = savedScroll || 0;
      }
    });
  };

  startGuide = () => {
    this.stopAllSpeech(true);
    this.setCoreMode('express', false);
    const saved = readGuide().family;
    this.changeGuide(saved === 'photo' || saved === 'simple' ? saved : 'family');
  };

  changeGuide = guideStage => {
    if (guideStage === 'family') recordGuide({ family: null });
    this.setState({
      guideStage, menuDrawerOpen: false, accessibilityOpen: false,
      boardAuxiliaryCollapsed: false, dTab: 'keyboard', extraTools: false
    }, () => {
      const scroller = this.getBoardScroller();
      if (scroller) scroller.scrollTop = 0;
      if (learning(guideStage)) {
        this.boardRootRef.current?.querySelector('.Tile--guide')?.focus({ preventScroll: true });
      }
    });
  };

  endPatientIntro = result => {
    recordGuide({ patient: result });
    this.props.disableTour?.({ isRootBoardTourEnabled: false, isUnlockedTourEnabled: false });
  };

  dismissGuide = () => {
    this.guideRef.current?.interrupt();
    if (!readGuide().patient) this.endPatientIntro('dismissed');
    this.setState({ guideStage: null }, () => {
      this.boardRootRef.current?.querySelector('#btnBoardMenu')?.focus({ preventScroll: true });
    });
  };

  guideSpoken = stage => {
    if (this.state.guideStage !== stage) return;
    this.endPatientIntro('spoken');
    if (stage === 'family') {
      recordGuide({ family: 'photo' });
      this.changeGuide('photo');
    } else {
      this.setState({ guideStage: null });
    }
  };

  guidePhotoSaved = () => {
    recordGuide({ family: 'simple' });
    // The connected container reads the verified private preference back on
    // this Redux change. Closing the guide returns to the current board.
    this.props.disableTour?.({ isRootBoardTourEnabled: false });
  };

  guideSimple = () => {
    recordGuide({ family: 'done' });
    this.setState({ simpleIntro: true });
    this.setSimpleExpression(true);
  };

  setSimpleExpression = enabled => {
    if (enabled && (this.props.isSelecting || this.props.isSaving)) return;
    this.cancelTileTouch();
    this.recentTileActivations.clear();
    this.stopAllSpeech(true);
    this.setCoreMode('express', false);
    // Store only the chosen surface. Selection, corrections and one-tap speech
    // belong to this visit and must not be restored on a shared device.
    persistCoreMode(enabled ? 'simple' : 'express');
    this.setState({
      menuDrawerOpen: false,
      drawerInitialTool: null,
      guideStage: null,
      ...(!enabled ? { simpleIntro: false } : {}),
      simpleExpression: enabled,
      fullBoardReady: true
    }, () => {
      const root = enabled ? this.simpleRootRef.current : this.boardRootRef.current;
      root?.querySelector(enabled ? '.SimpleExpression__card' : '#btnBoardMenu')
        ?.focus({ preventScroll: true });
    });
  };

  openSimpleExpression = () => this.setSimpleExpression(true);

  returnToFullBoard = () => this.setSimpleExpression(false);

  resetSimpleTaps = () => this.recentTileActivations.clear();

  currentPreferences = () => mergeCboardPreferences(
    this.state.preferences, this.props.speechSettings?.rate,
    this.props.displaySettings.fontSize, this.props.displaySettings.uiSize
  );

  handleBoardPreferencesChange = next => commitPreferences(
    this.currentPreferences(),
    next,
    this.props,
    preferences => {
      this.retryBoardPreferences = null;
      this.setState({
        preferences,
        preferencesSaveError: false,
        autoReadEnabled: preferences.selectedTileAutoReadEnabled === true
      });
    },
    (message, kind) => {
      if (kind !== 'local-save-failed') {
        this.showToast(message);
        return;
      }
      this.retryBoardPreferences = () => this.handleBoardPreferencesChange(next);
      this.setState({ preferencesSaveError: true });
    }
  );

  updateBoardAccessibility = (key, value) => {
    this.clearTileRelease();
    this.recentTileActivations.clear();
    this.setState(
      ({ boardAccessibility }) => ({
        boardAccessibility: { ...boardAccessibility, [key]: value }
      }),
      this.persistBoardAccessibility
    );
  };

  isBeginnerMaskActive = () => {
    const { board, communicator, isSelecting, isSaving } = this.props;
    return (
      this.state.boardAccessibility.beginnerMask &&
      !isSelecting &&
      !isSaving &&
      board.id === (communicator?.rootBoard || 'root')
    );
  };

  usesTileRelease = () =>
    this.state.boardAccessibility.touchRelease &&
    !this.props.isSelecting &&
    !this.props.isSaving;

  getReleaseTile = point => {
    if (!point) return null;
    const hit = document.elementFromPoint(point.clientX, point.clientY);
    const tile = hit?.closest('button[data-board-touch-release]');
    return tile &&
      !tile.disabled &&
      this.boardContainerRef.current?.contains(tile)
      ? tile
      : null;
  };

  clearTileRelease = () => {
    this.tileRelease?.target?.classList.remove('Board__releaseTarget');
    this.tileRelease = null;
  };

  startTileTouch = event => {
    const previous = this.tileRelease;
    this.clearTileRelease();
    const origin = event.target.closest?.('button[data-board-touch-release]');
    if (origin && event.touches.length === 1 && !previous) {
      const { identifier, clientX, clientY } = event.touches[0];
      const scroller = this.getActiveDScroller();
      this.tileRelease = {
        identifier,
        clientX,
        clientY,
        origin,
        boardId: this.props.board.id,
        startedAt: Date.now(),
        scroller,
        scrollTop: scroller?.scrollTop
      };
    }
    this.startBoardSwipe(event);
  };

  moveTileRelease = event => {
    const gesture = this.tileRelease;
    if (!gesture) return false;
    const point = event.touches[0];
    if (
      event.touches.length !== 1 ||
      point.identifier !== gesture.identifier ||
      this.isAnyOverlayLocked() ||
      gesture.scroller?.scrollTop !== gesture.scrollTop
    ) {
      this.clearTileRelease();
      return false;
    }
    const held = Date.now() - gesture.startedAt >= RELEASE_HOLD_MS;
    // Small movements still count as a tap. Leave native scrolling available.
    if (!held && isReleaseTap(gesture, point)) return true;
    if (!held || !event.cancelable) {
      this.clearTileRelease();
      return false;
    }

    // Claim a deliberate hold before moving. A normal swipe still scrolls.
    event.preventDefault();
    this.cancelBoardSwipe();
    gesture.exploring = true;
    gesture.target?.classList.remove('Board__releaseTarget');
    gesture.target = this.getReleaseTile(point);
    gesture.target?.classList.add('Board__releaseTarget');
    return true;
  };

  finishTileTouch = event => {
    const gesture = this.tileRelease;
    this.clearTileRelease();
    const origin = event.target.closest?.('button[data-board-touch-release]');
    if (origin && event.cancelable) {
      // The board owns touch activation, including rejected gestures.
      event.preventDefault();
      const point = event.changedTouches[0];
      if (
        gesture &&
        origin === gesture.origin &&
        event.touches.length === 0 &&
        point?.identifier === gesture.identifier &&
        !this.isAnyOverlayLocked() &&
        gesture.boardId === this.props.board.id &&
        gesture.scroller?.scrollTop === gesture.scrollTop
      ) {
        const target = this.getReleaseTile(point);
        if (
          target &&
          (gesture.exploring ||
            (target === origin && isReleaseTap(gesture, point)))
        ) {
          target.click();
        }
      }
    }
    this.endBoardSwipe();
  };

  cancelTileTouch = () => {
    this.clearTileRelease();
    this.cancelBoardSwipe();
  };

  shouldDropDuplicateTileTap = (boardId, tileId) => {
    const { tapDedupMs } = this.state.boardAccessibility;
    if (!tapDedupMs || this.props.isSelecting || this.props.isSaving || !tileId)
      return false;
    const now = Date.now();
    const key = JSON.stringify([boardId, tileId]);
    for (const [id, timestamp] of this.recentTileActivations) {
      if (now - timestamp >= tapDedupMs) this.recentTileActivations.delete(id);
    }
    if (this.recentTileActivations.has(key)) return true;
    this.recentTileActivations.set(key, now);
    return false;
  };

  handleTileClick = tile => {
    const { board, onTileClick, isSelecting } = this.props;
    if (this.shouldDropDuplicateTileTap(board.id, tile.id)) return;

    if (tile.loadBoard && !isSelecting) {
      const scroller = this.getBoardScroller();
      if (scroller) scroller.scrollTop = 0;
    }
    if (!tile.loadBoard && !isSelecting) {
      this.handlePictogramUsed(board.id, tile.id);
    }
    const onGuideEnd = !tile.loadBoard && !isSelecting &&
      !tile.action?.startsWith('+') && !this.props.navigationSettings.quietBuilderMode &&
      this.guideRef.current?.beginTap();
    if (onGuideEnd) onTileClick(tile, onGuideEnd);
    else onTileClick(tile);
  };

  getManualBoardTiles(board) {
    const sourceTiles = Array.isArray(board?.tiles) ? board.tiles : [];
    const byId = new Map(sourceTiles.map(tile => [tile.id, tile]));
    const explicitIds =
      board?.grid && Array.isArray(board.grid.order)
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
      board?.id
    );
  }

  getCachedBoardDTOs(boardList, primaryBoard, intl) {
    const messagesRef = intl && intl.messages;
    if (
      this.cachedBoardDtos &&
      this.cachedBoardDtosListRef === boardList &&
      this.cachedBoardDtosPrimaryRef === primaryBoard &&
      this.cachedBoardDtosMessagesRef === messagesRef
    ) {
      return this.cachedBoardDtos;
    }
    const dtos = boardList.map(b =>
      createBoardDTO(b, {
        resolveName: src => resolveCommunicationBoardName(src, intl),
        resolveTileLabel: src => resolveCommunicationTileLabel(src, intl)
      })
    );
    this.cachedBoardDtosListRef = boardList;
    this.cachedBoardDtosPrimaryRef = primaryBoard;
    this.cachedBoardDtosMessagesRef = messagesRef;
    this.cachedBoardDtos = dtos;
    return dtos;
  }

  buildZoneCSuggestionState(displayBoardTiles) {
    const { boards, board, output, intl } = this.props;
    const hasBoardsArray = Array.isArray(boards) && boards.length > 0;
    const boardList = hasBoardsArray ? boards : board ? [board] : [];
    const conversationContext =
      this.state.coreMode === 'receive'
        ? null
        : this.state.predictionConversationContext;
    const now = Date.now();
    const activeContext = resolveActiveReceiveTurn(conversationContext, now)
      ? conversationContext
      : null;
    const cacheKey = `${board?.id || ''}|${this.buildCommittedSequenceSignature(
      output
    )}`;
    const buildFallback = () => ({
      tiles: buildFallbackPictogramSuggestions(
        {
          id: board?.id || 'root',
          dtoType: 'BoardDTO',
          layout: { tileIds: (displayBoardTiles || []).map(tile => tile.id) },
          tiles: (displayBoardTiles || []).map(tile => ({
            ...tile,
            boardId: board?.id || 'root',
            label: resolveCommunicationTileLabel(tile, intl)
          }))
        },
        output
      ),
      contextActive: false
    });
    try {
      const dtos = this.getCachedBoardDTOs(
        hasBoardsArray ? boards : null,
        board || null,
        intl
      );
      if (
        this.cachedZoneCState &&
        this.cachedZoneCDtosRef === dtos &&
        this.cachedZoneCOrderingRef === this.state.pictogramOrdering &&
        this.cachedZoneCSignature === cacheKey &&
        this.cachedZoneCContext === activeContext
      ) {
        return this.cachedZoneCState;
      }

      const result = buildExpressionPictogramSuggestions(
        dtos,
        output || [],
        this.state.pictogramOrdering,
        {
          activeBoardId: board?.id,
          limit: 8,
          conversationContext: activeContext,
          now
        }
      );
      // Keep the cold-start strip when there is no prefix or partner reply.
      // Empty results after hard filtering are authoritative.
      const nextState =
        result.tiles.length || output?.length || result.contextActive
          ? {
              tiles: result.tiles,
              contextActive: Boolean(result.contextActive)
            }
          : buildFallback();
      this.cachedZoneCDtosRef = dtos;
      this.cachedZoneCOrderingRef = this.state.pictogramOrdering;
      this.cachedZoneCSignature = cacheKey;
      this.cachedZoneCContext = activeContext;
      this.cachedZoneCState = nextState;
      return nextState;
    } catch (_) {
      try {
        return buildFallback();
      } catch (_) {
        return { tiles: [], contextActive: false };
      }
    }
  }

  buildZoneCSuggestions(displayBoardTiles) {
    return this.buildZoneCSuggestionState(displayBoardTiles).tiles;
  }

  handleTileFocus = tileId => {
    const { onFocusTile, board } = this.props;
    if (onFocusTile) onFocusTile(tileId, board.id);
  };

  handleSafeExternalSuspend = reason => {
    this.scanEscapeCount = 0;
    this.stopAllSpeech(true);
    if (this.isEffectiveScannerActive()) {
      this.handleDeactivateScanner(false);
      if (
        reason === 'gamepad-disconnected' ||
        reason === 'hid-disconnected'
      ) {
        this.showToast('检测到外部输入设备断开，已安全停止扫描与播报', 'undo');
      }
    }
  };

  isBoardScannerActive = () =>
    this.isEffectiveScannerActive() &&
    !this.isAnyOverlayLocked() &&
    this.state.coreMode !== 'receive';

  get activeRoot() {
    return this.state.simpleExpression ? this.simpleRootRef.current : this.boardRootRef.current;
  }

  get activeInputTarget() {
    return this.state.simpleExpression ? this.simpleInputTarget : this.scannerInputTarget;
  }

  handleScannerPointerInput = event => {
    // Scanner clicks dispatched on its selected control are non-cancelable.
    if (!event.cancelable || !this.isBoardScannerActive() ||
        !(event.target instanceof Node) || isEditableTarget(event.target) ||
        hasOpenDialog() || !this.activeRoot?.contains(event.target)) return;
    const targetElement =
      event.target instanceof Element ? event.target : event.target.parentElement;
    if (
      targetElement?.closest?.(
        '.SymbolOutput__b2Btn--sos, .SymbolOutput__b2Btn--speaking, .Navbar__deactivateScanner, [data-scanner-passthrough]:not([data-scanner-passthrough="false"])'
      )
    ) {
      return;
    }
    consumeInput(event);
    this.activeInputTarget.dispatchEvent(new Event(event.type, { cancelable: true }));
  };

  handleExternalInputKeyDown = event => {
    const root = this.activeRoot;
    if (!root || !(event.target instanceof Node)) return;
    const targetInBoard =
      root.contains(event.target) || event.target === document.body;
    const targetInDialog = isInsideDialog(event.target);
    if (!targetInBoard && !targetInDialog) return;

    const overlayLocked =
      this.isAnyOverlayLocked() || targetInDialog || hasOpenDialog();
    const isScannerActive = this.isBoardScannerActive();
    const isSwitchNavActive = Boolean(this.props.scannerSettings?.active);
    if (!overlayLocked && !isScannerActive && !isSwitchNavActive &&
        ['ArrowLeft', 'ArrowRight', 'Delete', 'Escape'].includes(event.key) &&
        root.querySelector?.('.SymbolOutput__imeToken.is-selected')) return;
    const simple = !overlayLocked && this.simpleExpressionRef.current;
    const isSpeaking = Boolean(this.props.isSpeaking || this.state.localSpeaking || simple?.pending);
    const action = resolveExternalInputAction(event, {
      isScannerActive,
      isSpeaking,
      inDialog: overlayLocked,
      allowSpaceNext:
        !overlayLocked &&
        (isScannerActive ||
          (this.state.coreMode === 'receive' && isSwitchNavActive))
    });

    // Global emergency stop (F8 / Pause / MediaStop, or Escape while speaking)
    // must run before overlay/dialog early returns so unguarded dialogs cannot block it.
    if (action === EXTERNAL_INPUT_ACTIONS.STOP_SPEECH) {
      consumeInput(event);
      if (simple) simple.reject();
      else this.stopAllSpeech(false);
      return;
    }
    if (!targetInBoard || overlayLocked) return;
    if (this.guideRef.current && isEscapeKey(event)) {
      consumeInput(event);
      this.dismissGuide();
      return;
    }
    if (isEditableTarget(event.target)) return;
    if (shouldIgnoreKeyEvent(event)) {
      if (event.repeat) consumeInput(event);
      return;
    }
    if (simple && action === EXTERNAL_INPUT_ACTIONS.REJECT) {
      consumeInput(event);
      simple.reject();
      return;
    }
    if (action === EXTERNAL_INPUT_ACTIONS.BACK) {
      this.scanEscapeCount = 0;
      const scanner = this.scannerRef.current;
      if (isScannerActive && scanner?.state.selectedPath.length) {
        consumeInput(event);
        scanner.reset();
      } else if (simple) {
        consumeInput(event);
        this.setSimpleExpression(false);
      } else if (this.state.coreMode === 'receive') {
        consumeInput(event);
        this.setCoreMode('express', true);
      } else if (this.props.onRequestPreviousBoard && !this.props.disableBackButton) {
        consumeInput(event);
        this.props.onRequestPreviousBoard();
      }
      return;
    }

    // Tab keeps native focus navigation available for controls outside the scan tree.
    if (event.key === 'Tab') {
      this.scanEscapeCount = 0;
      return;
    }
    if (isScannerActive) {
      if (isEscapeKey(event) && !event.ctrlKey && !event.altKey &&
          !event.metaKey && !event.shiftKey) {
        consumeInput(event);
        const now = Date.now();
        this.scanEscapeCount = now - this.lastScanEscape > 600
          ? 1
          : this.scanEscapeCount + 1;
        this.lastScanEscape = now;
        if (this.scanEscapeCount === 4) {
          this.scanEscapeCount = 0;
          this.handleDeactivateScanner(false);
        }
        return;
      }
      this.scanEscapeCount = 0;
      const manual = this.props.scannerSettings.strategy === 'manual';
      const scannerKeys = manual
        ? { select: 13, next: 32, prev: 37 }
        : { select: 13 };
      const keyCode = scannerKeys[action];
      if (keyCode) {
        // Feed the legacy scanner only explicit actions. Its automatic strategy
        // selects on every key it receives and reads the legacy keyCode field.
        consumeInput(event);
        this.activeInputTarget.dispatchEvent(
          new KeyboardEvent('keydown', { keyCode, cancelable: true })
        );
        return;
      }
    }
    if (this.state.coreMode === 'receive' && isSwitchNavActive) {
      handleFocusAction(event, root, action);
    }
  };

  handleBoardTitleClick = () => {
    if (!this.props.isLogged && !this.props.userData?.email) {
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

  renderTiles(tiles, beginnerMask = false, guideId) {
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
      if (beginnerMask && !isBeginnerCoreTile(tile, tile.label)) {
        return (
          <div
            key={tile.id}
            className="Board__vocabularyPlaceholder"
            aria-hidden="true"
          />
        );
      }
      const baseDisplayTile =
        applyPersonalImagePreferencesToItems(
          [tile],
          this.props.personalImagePreferences,
          this.props.personalImageIdentity
        )[0] || tile;
      const displayTile =
        this.projectRealPhotosForItems(
          [baseDisplayTile],
          this.props.board?.id
        )[0] || baseDisplayTile;
      const isSelected = selectedTileIds.includes(tile.id);
      const variant = Boolean(tile.loadBoard) ? 'folder' : 'button';
      const tileBackgroundColor = ensureTilePastelBackgroundColor(tile, {
        boardId: this.props.board?.id,
        resolvedLabel: tile.label
      }).backgroundColor;

      return (
        <div key={tile.id}>
          <Tile
            aria-label={tile.label}
            data-tile-id={tile.id}
            className={tile.id === guideId ? 'Tile--guide' : undefined}
            backgroundColor={tileBackgroundColor}
            dark={this.props.displaySettings?.darkThemeActive}
            borderColor={tile.borderColor}
            variant={variant}
            touchRelease={this.usesTileRelease()}
            onClick={e => {
              e.stopPropagation();
              this.handleTileClick(tile);
            }}
            onFocus={() => {
              this.handleTileFocus(tile.id);
            }}
          >
            <Symbol
              image={patientPicture(displayTile)}
              mediaType={displayTile.mediaType}
              video={displayTile.video}
              videoAutoPlay={displayTile.mediaType === 'video'}
              label={tile.label}
              keyPath={tile.keyPath}
              labelpos={displaySettings.labelPosition}
            />

            {tile.id === guideId && (
              <TapHand demo={this.state.guideStage === 'demo'} />
            )}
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

  renderTileFixedBoard = (tileToRender, guideId) => {
    const tile = {
      ...tileToRender,
      label: resolveTileLabel(tileToRender, this.props.intl)
    };
    if (this.isBeginnerMaskActive() && !isBeginnerCoreTile(tile, tile.label)) {
      return (
        <div className="Board__vocabularyPlaceholder" aria-hidden="true" />
      );
    }
    const baseDisplayTile =
      applyPersonalImagePreferencesToItems(
        [tile],
        this.props.personalImagePreferences,
        this.props.personalImageIdentity
      )[0] || tile;
    const displayTile =
      this.projectRealPhotosForItems(
        [baseDisplayTile],
        this.props.board?.id
      )[0] || baseDisplayTile;
    const {
      isSelecting,
      isSaving,
      selectedTileIds,
      displaySettings
    } = this.props;

    const isSelected = selectedTileIds.includes(tile.id);
    const variant = Boolean(tile.loadBoard) ? 'folder' : 'button';
    const tileBackgroundColor = ensureTilePastelBackgroundColor(tile, {
      boardId: this.props.board?.id,
      resolvedLabel: tile.label
    }).backgroundColor;

    return (
      <Tile
        backgroundColor={tileBackgroundColor}
        dark={this.props.displaySettings?.darkThemeActive}
        borderColor={tile.borderColor}
        variant={variant}
        aria-label={tile.label}
        data-tile-id={tile.id}
        className={tile.id === guideId ? 'Tile--guide' : undefined}
        touchRelease={this.usesTileRelease()}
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
          image={patientPicture(displayTile)}
          mediaType={displayTile.mediaType}
          video={displayTile.video}
          videoAutoPlay={displayTile.mediaType === 'video'}
          label={tile.label}
          keyPath={tile.keyPath}
          labelpos={displaySettings.labelPosition}
        />

        {tile.id === guideId && <TapHand demo={this.state.guideStage === 'demo'} />}
        {isSelecting && !isSaving && (
          <div className="CheckCircle">
            {isSelected && <CheckCircleIcon className="CheckCircle__icon" />}
          </div>
        )}
      </Tile>
    );
  };

  renderSavedPhrasesPane() {
    const rawSaved = this.state.savedPhrases || [];
    const allPhrases = rawSaved.length > 0 ? rawSaved : STARTER_SAVED_PHRASES;
    const contextOptions = [
      { key: '全部', icon: 'allCards' },
      { key: '日常', icon: 'home' },
      { key: '就医', icon: 'medical' },
      { key: '通用', icon: 'savedPhrases' }
    ];
    const activeCtx = this.state.phraseContext || '全部';
    const filtered =
      activeCtx === '全部'
        ? allPhrases
        : filterSavedPhrasesByLifeContext(allPhrases, activeCtx);

    return (
      <div
        className="Board__phrasesScroll"
        ref={this.phrasesScrollerRef}
        tabIndex={0}
        onScroll={this.handleDZoneScroll}
        onWheel={this.handleDZoneWheel}
        onKeyDownCapture={this.handleDZoneKeyDown}
        onTouchStart={this.startBoardSwipe}
        onTouchEnd={this.endBoardSwipe}
        onTouchCancel={this.cancelBoardSwipe}
      >
        <div
          className="Board__phraseFilters"
          role="group"
          aria-label="常用句情境筛选"
        >
          {contextOptions.map(ctx => (
            <button
              key={ctx.key}
              type="button"
              className={classNames('Board__phraseFilterBtn', {
                'is-active': activeCtx === ctx.key
              })}
              aria-pressed={activeCtx === ctx.key}
              onClick={() => this.setState({ phraseContext: ctx.key })}
            >
              <ExpressImeIcon kind={ctx.icon} size={16} />
              <span>{ctx.key}</span>
            </button>
          ))}
        </div>

        {filtered.length === 0 ? (
          <div className="ExpressImeEmptyCard" role="status">
            <ExpressImeIcon kind="star" size={28} />
            <span>
              该情境下暂无常用句，可在选好句子后点「更多 → 收藏到常用句」。
            </span>
          </div>
        ) : (
          filtered.map((phraseItem, pIdx) => {
            const rawTokens = Array.isArray(phraseItem.output)
              ? phraseItem.output
              : [];
            const tokens = this.projectRealPhotosForItems(
              rawTokens,
              this.props.board?.id
            );
            return (
              <div
                key={phraseItem.id || `${phraseItem.sentence}-${pIdx}`}
                className="Board__phraseCard"
              >
                <div className="Board__phraseMain">
                  {tokens.length > 0 && (
                    <div className="Board__phraseSeq" aria-label="图卡序列预览">
                      {tokens.slice(0, 4).map((tk, tIdx) => (
                        <React.Fragment key={`${tk.id || tk.label}-${tIdx}`}>
                          {tIdx > 0 && (
                            <span
                              className="ExpressImeSeqArrow"
                              aria-hidden="true"
                            >
                              →
                            </span>
                          )}
                          <span className="Board__phraseSeqChip">
                            {tk.image ? (
                              renderAccountMediaImage({ src: tk.image, alt: '' })
                            ) : (
                              <ExpressImeIcon kind="textCard" size={18} />
                            )}
                            <span>{tk.label}</span>
                          </span>
                        </React.Fragment>
                      ))}
                    </div>
                  )}
                  <div className="Board__phraseText">{phraseItem.sentence}</div>
                  <div className="Board__phraseMeta">
                    <ExpressImeIcon kind="star" size={14} />
                    <span>
                      {`${phraseItem.lifeContext || '日常'} · 永久保存`}
                    </span>
                  </div>
                </div>
                <div className="Board__phraseActs">
                  <Scannable>
                    <button
                      type="button"
                      className="Board__phraseActBtn"
                      onClick={() => {
                        const nextTokens = tokens.length
                          ? tokens.map(t => ({ ...t }))
                          : [
                              {
                                id: phraseItem.id || 'phrase',
                                label: phraseItem.sentence,
                                image: ''
                              }
                            ];
                        if (this.props.changeOutput) {
                          this.props.changeOutput(nextTokens);
                        }
                        this.showToast('已填入输出句栏', 'check');
                      }}
                    >
                      <ExpressImeIcon kind="upIn" size={16} />
                      <span>上屏</span>
                    </button>
                  </Scannable>
                  <Scannable>
                    <button
                      type="button"
                      className="Board__phraseActBtn Board__phraseActBtn--play"
                      onClick={() => this.speakText(phraseItem.sentence)}
                    >
                      <ExpressImeIcon kind="speak" size={16} />
                      <span>播报</span>
                    </button>
                  </Scannable>
                </div>
              </div>
            );
          })
        )}
      </div>
    );
  }

  scannerProps(simple) {
    const visible = this.state.simpleExpression === simple;
    return {
      ref: visible ? this.scannerRef : null,
      active: visible && Boolean(this.isBoardScannerActive()),
      target: simple ? this.simpleInputTarget : this.scannerInputTarget,
      iterationInterval: this.props.scannerSettings.delay,
      strategy: this.props.scannerSettings.strategy,
      advanceKeyCodes: SAFE_SCANNER_ADVANCE_KEYCODES,
      moveBackKeyCodes: SAFE_SCANNER_MOVE_BACK_KEYCODES,
      selectKeyCodes: SAFE_SCANNER_SELECT_KEYCODES,
      autoDeactivateCount: 0,
      selectDebounceTime: 0,
      onSelect: (_, item) => item.node.focus?.(),
      onDeactivation: () => this.handleDeactivateScanner(false)
    };
  }

  render() {
    // A saved simple start skips the grid and predictions. After the full board
    // has been opened, keep it mounted to retain its scroll and B1 undo stack.
    return (
      <>
        {this.state.fullBoardReady && (
          // Hide the scanner host too: its viewport height otherwise pushes
          // the simple board off screen until the next page load.
          <div className="BoardFullHost" hidden={this.state.simpleExpression}>
            {this.renderFullBoard()}
          </div>
        )}
        {this.state.simpleExpression && (
          <div className="SimpleExpressionHost" ref={this.simpleRootRef}>
            <Scanner {...this.scannerProps(true)}>
              <SimpleExpressionBoard
                key={JSON.stringify([
                  getCommunicationStorageScopeKey(),
                  this.props.userData?.id || this.props.userData?._id || this.props.userData?.email,
                  this.props.communicator?.id
                ])}
                ref={this.simpleExpressionRef}
                intro={this.state.simpleIntro}
                volume={this.props.speechVolume}
                speak={this.props.speak}
                cancel={this.cancelProvider}
                onEmergency={this.handleOpenEmergency}
                onFullBoard={this.returnToFullBoard}
                dropDuplicate={this.shouldDropDuplicateTileTap}
                resetTaps={this.resetSimpleTaps}
                leftHanded={this.state.boardAccessibility.leftHanded}
                highContrast={Boolean(this.state.preferences?.highContrast)}
              />
            </Scanner>
          </div>
        )}
        <EmergencyCommunicationDialog
          open={this.state.emergencyOpen}
          isScannerActive={Boolean(this.props.scannerSettings.active)}
          onClose={() => {
            this.stopAllSpeech(false);
            this.setState({ emergencyOpen: false });
          }}
          onSpeak={this.speakText}
          onStop={() => this.stopAllSpeech(false)}
          onConfirm={entry => {
            try {
              appendCommunicationHistory(entry);
            } catch (_) {}
          }}
        />
      </>
    );
  }

  renderFullBoard() {
    const {
      board,
      boards,
      intl,
      userData,
      output,
      disableBackButton,
      navHistory,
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
      onAddRemoveRow,
      onAddRemoveColumn,
      onTileDrop,
      onLayoutChange,
      onCopyTiles,
      onPasteTiles,
      setIsScroll,
      isScroll,
      totalRows
    } = this.props;

    const activePictogramSortMode = board.isFixed || isSelecting
      ? 'manual'
      : this.state.pictogramSortMode;
    const displayBoardTiles = this.getDisplayBoardTiles(
      board,
      activePictogramSortMode
    );
    const { leftHanded, touchRelease } = this.state.boardAccessibility;
    const showSubboardNavigation = !disableBackButton && this.state.dTab === 'keyboard';
    const parentBoard = showSubboardNavigation && navHistory?.length > 1
      ? boards.find(item => item.id === navHistory.at(-2))
      : null;
    const folderTile = parentBoard?.tiles?.find(tile => tile?.loadBoard === board.id) ||
      parentBoard?.tiles?.find(tile => tile?.loadBoard &&
        !boards.some(item => item.id === tile.loadBoard) &&
        resolveTileLabel(tile, intl) === board.name);
    const folderImageSource = folderTile && this.projectRealPhotosForItems(
      applyPersonalImagePreferencesToItems(
        [folderTile], this.props.personalImagePreferences, this.props.personalImageIdentity
      ),
      parentBoard.id
    )[0]?.image;
    const protectedFolderImage = protectedAccountMediaUrl(folderImageSource);
    const folderImage = protectedFolderImage ? null : folderImageSource;
    const beginnerMask = this.isBeginnerMaskActive();
    const rootId = this.props.communicator?.rootBoard || 'root';
    const onHome = board.id === rootId && !board.isFixed && !isSelecting && !isSaving;
    const projected = onHome && isLocked
      ? withGuidePhotos(displayBoardTiles, this.props.personalImagePreferences,
          this.props.personalImageIdentity, rootId)
      : displayBoardTiles;
    const simpleBar = this.usesSimpleBar();
    const guideStage = !this.state.simpleExpression && !isSelecting && !isSaving &&
      this.state.coreMode === 'express' && this.state.dTab === 'keyboard' &&
      (!navigationSettings.quietBuilderMode || this.state.guideStage !== 'first')
        ? this.state.guideStage : null;
    const guideTarget = learning(guideStage) && !navigationSettings.quietBuilderMode ? projected.find(tile =>
      !tile.loadBoard && !tile.action && !tile.sound && tile.image &&
      (!beginnerMask || isBeginnerCoreTile(tile, resolveTileLabel(tile, intl)))) : null;
    const example = guideTarget && getTileSpeechText({
      ...guideTarget, label: resolveTileLabel(guideTarget, intl)
    });
    const safeExample = ['是', '好', '我要喝水', '我想休息'].includes(example) ? example : null;
    const targetId = guideStage === 'demo' && !safeExample ? null : guideTarget?.id;
    const inSetup = ['photo', 'simple'].includes(guideStage);
    const tiles = this.renderTiles(projected, beginnerMask, targetId);
    const displayCols =
      DISPLAY_SIZE_GRID_COLS[this.props.displaySettings.uiSize];
    const patientBrowsing = this.isPatientBrowsing();
    const isReceiveMode = this.state.coreMode === 'receive';
    const {
      toastKey,
      toastOpen,
      toastMessage,
      toastKind,
      toastIsUpdate,
      updateInProgress
    } = this.state;
    const toastAction = toastIsUpdate ? (
      <div className="Board__toastActions">
        <Button
          size="small"
          variant="contained"
          className="Board__toastUpdateBtn"
          disabled={updateInProgress}
          onClick={this.handleToastUpdate}
        >
          立即更新
        </Button>
        <Button
          size="small"
          className="Board__toastDismissBtn"
          onClick={this.handleToastDismiss}
        >
          稍后
        </Button>
      </div>
    ) : null;
    const toast = (
      <Snackbar
        key={toastKey}
        className="Board__toastSlot"
        open={toastOpen && !this.state.draftModalOpen}
        autoHideDuration={
          updateInProgress ? null : this.toastPriority === 2 ? 6000 : NOTICE_MS
        }
        TransitionComponent={Fade}
        transitionDuration={prefersReducedMotion() ? 0 : { enter: 200, exit: EXIT_MS }}
        onClose={(_, reason) => {
          if (reason !== 'clickaway' && this.state.toastKey === toastKey) {
            this.setState({ toastOpen: false });
          }
        }}
        onExited={() => {
          if (this.state.toastKey !== toastKey) return;
          this.toastPriority = 0;
          reserveNotice(this, this.state.draftModalOpen);
          this.setState({
            toastOpen: false,
            toastMessage: '',
            toastIsUpdate: false
          });
        }}
        ContentProps={{ className: 'Board__toast', role: 'status' }}
        message={<><ExpressImeIcon kind={toastKind} size={18} /><span>{toastMessage}</span></>}
        action={toastAction}
      />
    );
    const auxiliaryCollapsed =
      this.canCollapseZoneA() && this.state.boardAuxiliaryCollapsed;

    // Keep the first two communication choices ("是" / "不") side by side on a phone.
    const cols =
      patientBrowsing && displayCols?.xxs === 1
        ? { ...displayCols, xs: 2, xxs: 2 }
        : displayCols;
    const isLoggedIn = Boolean(this.props.isLogged || userData?.email);
    const isNavigationButtonsOnTheSide =
      navigationSettings.navigationButtonsStyle === undefined ||
      navigationSettings.navigationButtonsStyle ===
        NAVIGATION_BUTTONS_STYLE_SIDES;

    const {
      tiles: suggestions,
      contextActive: zoneCContextActive
    } = this.buildZoneCSuggestionState(displayBoardTiles);
    const filteredSuggestions = beginnerMask
      ? suggestions.filter(tile => isBeginnerCoreTile(tile, tile.label))
      : suggestions;
    const zoneCSuggestions = this.projectRealPhotosForItems(
      filteredSuggestions,
      board?.id
    );
    const effectiveScannerActive = this.isEffectiveScannerActive();
    const displayOutputSymbols = this.projectRealPhotosForItems(
      output || [],
      board?.id
    );
    const displayCandidates = this.projectCandidateItemsForDisplay(
      this.state.candidateItems
    );
    const displayViewedSymbols = this.state.viewedPhrase?.output
      ? this.projectRealPhotosForItems(this.state.viewedPhrase.output, board?.id)
      : displayOutputSymbols;
    const hasSelectedOutput = Array.isArray(output) && output.length > 0;
    const activeCandidateTexts =
      this.state.candidatesOpen ||
      (this.state.fullShowOpen && this.state.fullShowMode === 'candidate')
        ? (this.state.candidateItems || []).map(c => c && c.text)
        : [];
    const rawClarificationSignal = evaluateClarificationHighlightSignal(
      output,
      activeCandidateTexts
    );
    const isCurrentOutputConfirmed =
      (Boolean(this.state.confirmedCandidateId) &&
        (!this.confirmedDraftOutput ||
          !hasOutputSequenceChanged(this.confirmedDraftOutput, output))) ||
      (Boolean(this.confirmedDraftOutput) &&
        hasSelectedOutput &&
        !hasOutputSequenceChanged(this.confirmedDraftOutput, output));
    const clarificationSignal =
      isCurrentOutputConfirmed || Boolean(this.state.clarificationRequest)
        ? { shouldHighlight: false, reason: null, hintText: '' }
        : rawClarificationSignal;
    const activeGalleryName = this.getActiveGalleryName();
    const isSpeakingNow = Boolean(
      this.props.isSpeaking || this.state.localSpeaking
    );
    const visibleRemoteBoards = getVisibleRemotePreparedBoards(
      this.state.remotePreparedState,
      {
        existingBoardIds: (boards || []).map(b => b && b.id).filter(Boolean)
      }
    );

    const navbarElement = (
      <Navbar
        compact
        className="Board__navbar"
        disabled={disableBackButton || isSelecting || isSaving}
        isLocked={isLocked}
        isScannerActive={effectiveScannerActive}
        onBackClick={onRequestPreviousBoard}
        onLockClick={onLockClick}
        onDeactivateScannerClick={() => this.handleDeactivateScanner(false)}
        onLockNotify={onLockNotify}
        title={resolveBoardName(board, intl)}
        board={board}
        userData={userData}
        showNotification={this.props.showNotification}
        demoMode={this.props.demoMode}
      />
    );

    const draftSnapshot = this.state.pendingDraftRecord?.snapshot?.pipeline;

    const highContrast = Boolean(this.state.preferences?.highContrast);
    const audioStatus = this.getAudioHonestStatus();
    const showAudioNotice =
      Boolean(this.state.speechFailed) ||
      (audioStatus.shouldShowNotice && !this.state.audioNoticeDismissed);

    return (
      <Scanner {...this.scannerProps(false)}>
        <div
          ref={this.boardRootRef}
          hidden={this.state.simpleExpression || undefined}
          style={{
            '--topbar-height': `${BOARD_TOPBAR_HEIGHT}px`,
            '--topbar-height-compact': `${BOARD_TOPBAR_COMPACT_HEIGHT}px`
          }}
          className={classNames('Board', {
            'is-locked': this.props.isLocked,
            'Board--patientBrowsing': patientBrowsing,
            'Board--simpleBar': simpleBar,
            'Board--guideActive': Boolean(guideStage),
            'Board--auxiliaryCollapsed': auxiliaryCollapsed,
            'Board--overlayOpen': this.isAnyOverlayLocked(),
            'Board--receiveMode': isReceiveMode,
            'Board--expressMode': !isReceiveMode,
            'Board--leftHanded': leftHanded,
            'Board--highContrast': highContrast
          })}
        >
          <header className="Board__zoneABar Board__communicationSupport">
            <Scannable>
              <button
                type="button"
                id="btnBoardMenu"
                className="Board__menuBtn"
                aria-label={this.state.hasWaitingUpdate ? '更多菜单，有新版本' : '更多菜单'}
                onClick={event => {
                  event?.currentTarget?.focus({ preventScroll: true });
                  this.refreshLocalStores();
                  this.setState({ menuDrawerOpen: true });
                }}
              >
                <ExpressImeIcon kind="menu" size={24} />
                {this.state.hasWaitingUpdate && (
                  <span className="Board__menuUpdateDot" aria-hidden="true" />
                )}
              </button>
            </Scannable>
            <Scannable>
              <AsymmetricModeSwitch
                id="boardCoreModeSwitch"
                showInactiveLabel
                className="Board__coreModeSwitch Board__directionBtn"
                ariaLabel="双核心模式切换：点击或左右滑动切换他点图帮他说与我说出图给他看"
                value={this.state.coreMode}
                leftOption={{
                  key: 'express',
                  label: '点图说',
                  ariaLabel: '他点图，帮他说',
                  activeIcon: 'expressFlow',
                  inactiveIcon: 'expressCompact',
                  className: 'ExpressImeSwitch__seg--express'
                }}
                rightOption={{
                  key: 'receive',
                  label: '说出图',
                  ariaLabel: '我说，出图给他看',
                  activeIcon: 'receiveFlow',
                  inactiveIcon: 'receiveCompact',
                  className: 'ExpressImeSwitch__seg--receive'
                }}
                onChange={nextMode => this.setCoreMode(nextMode, true)}
              />
            </Scannable>
            <Scannable>
              <button
                type="button"
                className="Board__alarmBtn"
                data-scanner-passthrough
                onClick={this.handleOpenEmergency}
              >
                <ExpressImeIcon kind="sosBell" size={24} />
                <span>紧急求助</span>
              </button>
            </Scannable>
          </header>

          <React.Suspense fallback={null}>
            {guideStage && (
              <BoardTour ref={this.guideRef} key={board.id} stage={guideStage}
                boardId={rootId} volume={this.props.speechVolume}
                paused={this.isAnyOverlayLocked() || this.state.accessibilityOpen}
                allowPhoto={Boolean(canManageCommunicationLibrary() &&
                  !(navigationSettings.pinLockEnabled && isLocked) &&
                  (boards.find(item => item.id === rootId) || board)?.isFixed !== true)}
                example={safeExample} sampleOnly={!guideTarget}
                onStage={this.changeGuide} onClose={this.dismissGuide}
                onSpoken={this.guideSpoken} onSaved={this.guidePhotoSaved}
                onSimple={this.guideSimple} />
            )}
          </React.Suspense>
          {!isReceiveMode && !showAudioNotice && !simpleBar && !guideStage && <WeChatBanner compact />}
          {(this.state.offline || this.props.offlineVoiceAlert) && !showAudioNotice && (
            <div className="Board__offlineHint" role="status">
              已离线，未缓存的语音可能无法播放。听不到时请给对方看大字。
            </div>
          )}
          {/* Speech fallback notice with intuitive muted-speaker -> look-at-picture SVG */}
          {/* A failed first tap already has a spoken retry and a large
              picture cue. Keep the full diagnostic panel available on exit. */}
          {showAudioNotice && !learning(guideStage) && (
            <div
              className="Board__speechNotice"
              role="status"
              aria-live="polite"
            >
              <ExpressImeIcon kind="muteToPicture" size={26} />
              <div className="Board__speechNoticeCopy">
                <span>
                  {(this.state.speechFailed &&
                    this.state.speechFailed.message) ||
                    audioStatus.headline}
                </span>
                <small>
                  请按侧面音量+键或拨回响铃，点「试一下声音」不会加入句栏。
                </small>
                {this.state.speechFailed &&
                  this.state.speechFailed.suggestLogin && (
                    <span>{this.state.speechFailed.hint}</span>
                  )}
              </div>
              <div className="Board__speechNoticeActions">
                <button
                  type="button"
                  className="Board__speechNoticeBtn Board__speechNoticeBtn--primary"
                  onClick={this.handleTestSpeech}
                >
                  <ExpressImeIcon kind="speak" size={20} />
                  <span>试一下声音</span>
                </button>
                <button
                  type="button"
                  className="Board__speechNoticeBtn"
                  onClick={this.handleDismissAudioNotice}
                >
                  <ExpressImeIcon kind="check" size={20} />
                  <span>知道了</span>
                </button>
                <Link
                  className="CommunicationSupportPanel__soundLink"
                  to="/settings/speech"
                >
                  <ActionPictogramIcon kind="sound" size={22} />
                  <span>
                    {this.state.speechFailed &&
                    this.state.speechFailed.suggestEnableCloud
                      ? '开启云端朗读'
                      : '声音设置'}
                  </span>
                </Link>
              </div>
              <WeChatSpeechHint />
            </div>
          )}

          {/* Receive Workspace ("我说，出图给他看"): Isolated from B/C/D patient zones */}
          <section
            className="Board__receiveStage"
            hidden={isReceiveMode ? undefined : true}
            aria-label="我说，出图给他看工作区"
          >
            <div className="Board__receiveStickyHead" hidden={simpleBar}>
              <div className="Board__receiveHeadLead">
                <ExpressImeIcon kind="fullShow" size={28} />
                <div>
                  <strong>我说，出图给他看</strong>
                  <small>说话或打字，自动转成清晰大图给 TA 看</small>
                </div>
              </div>
              <div className="Board__receiveHeadActions">
                <button
                  type="button"
                  className="Board__receivePassportBtn"
                  style={{ minWidth: 48, minHeight: 48 }}
                  aria-label="打开沟通名片"
                  onClick={this.handleOpenPassport}
                >
                  <ExpressImeIcon kind="passportCard" size={20} />
                  <span>沟通名片</span>
                </button>
              </div>
            </div>
            {toast}
            {this.renderPersistenceStatus()}
            {this.props.renderReceiveWorkspace
              ? this.props.renderReceiveWorkspace({
                  onOpenEmergency: this.handleOpenEmergency,
                  onOpenClarification: this.handleOpenClarification,
                  onSwitchMode: this.setCoreMode
                })
              : null}
            {(!this.props.renderReceiveWorkspace ||
              this.state.clarificationRequest ||
              this.state.managementOpen) && (
              <CommunicationSupportFeature
                variant={COMMUNICATION_SUPPORT_VARIANTS.tuyujia}
                receiverActive={
                  isReceiveMode && !this.props.renderReceiveWorkspace
                }
                managementRequested={this.state.managementOpen}
                managementInitialTab={this.state.managementInitialTab}
                onCloseManagement={this.handleCloseManagement}
                onManagedPhraseAction={this.handleManagedPhraseAction}
                clarificationRequest={
                  this.props.renderClarificationOverlay
                    ? null
                    : this.state.clarificationRequest
                }
                onOpenEmergency={this.handleOpenEmergency}
                emergencyActive={this.state.emergencyOpen}
                outputBarVisible={!this.props.displaySettings.hideOutputActive}
                demoMode={this.props.demoMode}
                pictogramOrdering={this.state.pictogramOrdering}
                predictionConversationContext={
                  this.state.predictionConversationContext
                }
                onPictogramUsed={this.handlePictogramUsed}
                onRefreshPictogramOrdering={
                  this.handleRefreshPictogramDisplayOrder
                }
                onOverlayChange={this.handleCommunicationOverlayChange}
                onOpenGuide={this.startGuide}
                navigationMenu={navbarElement}
              />
            )}
          </section>

          {/* Zone B keeps the output and its actions mounted in expression mode. */}
          <Scannable disabled={this.props.displaySettings.hideOutputActive}>
            <div
              hidden={isReceiveMode || inSetup ? true : undefined}
              className={classNames('Board__output', 'Board__zoneB', {
                hidden: this.props.displaySettings.hideOutputActive
              })}
            >
              <OutputContainer
                suspended={this.state.simpleExpression}
                simpleBar={simpleBar}
                showTapSpeechCue={
                  simpleBar && !guideStage && !isSelecting && !isSaving &&
                  !showAudioNotice && !navigationSettings.quietBuilderMode &&
                  this.props.speechVolume > 0
                }
                imeLayout
                leftHanded={leftHanded}
                isScannerActive={effectiveScannerActive}
                preferRealPhotos={Boolean(
                  this.state.commMethodPrefs?.preferRealPhotos
                )}
                boards={boards}
                boardId={board?.id}
                personalImagePreferences={this.props.personalImagePreferences}
                personalImageIdentity={this.props.personalImageIdentity}
                onDeactivateScanner={() => this.handleDeactivateScanner(true)}
                onOpenFullShow={this.handleOpenFullShow}
                onOpenClarification={src =>
                  this.handleOpenClarification(src || 'more')
                }
                highlightClarification={clarificationSignal.shouldHighlight}
                clarificationHint={clarificationSignal.hintText}
                onOpenPassport={this.handleOpenPassport}
                onSavePhrase={() => this.handleSaveCurrentSentenceToPhrases()}
                onSentencePlayed={playedTiles =>
                  this.commitConfirmedOutputSequence(playedTiles || output)
                }
                onSymbolRemoved={removed =>
                  removed &&
                  this.handlePictogramReverted(
                    removed.boardId || board?.id || 'root',
                    removed.id
                  )
                }
                onSwitchToReceive={() => this.setCoreMode('receive', true)}
                onNotify={this.showToast}
              />
            </div>
          </Scannable>

          {/* Quick actions and pictogram suggestions */}
          <div
            hidden={isReceiveMode || simpleBar || inSetup ? true : undefined}
            className="Board__zoneC CommunicationSupportPanel__suggestionDock"
            aria-label="候选与联想图卡"
          >
            <div className="Board__zoneCActions">
              {hasSelectedOutput ? (
                <>
                  <Scannable>
                    <button
                      type="button"
                      id="btnOrganizeSentence"
                      className="Board__zoneCOrganizeBtn"
                      onClick={this.handleOpenCandidates}
                    >
                      <ExpressImeIcon kind="spark" size={20} />
                      <span>整理成句</span>
                    </button>
                  </Scannable>
                  {clarificationSignal.shouldHighlight && (
                    <button
                      type="button"
                      id="btnZoneCClarifyHint"
                      className={classNames('Board__zoneCClarifyHint', {
                        'Board__zoneCClarifyHint--polarity':
                          clarificationSignal.reason === 'polarity-conflict'
                      })}
                      data-clarify-highlighted="true"
                      data-clarify-reason={
                        clarificationSignal.reason || undefined
                      }
                      title={clarificationSignal.hintText}
                      onClick={() => this.handleOpenClarification('zone-c-hint')}
                    >
                      <ExpressImeIcon kind="clarifyDual" size={18} />
                      <span>
                        {clarificationSignal.reason === 'polarity-conflict'
                          ? '核对否定'
                          : '去一起澄清'}
                      </span>
                    </button>
                  )}
                </>
              ) : (
                <span className="Board__zoneCTag">
                  <ExpressImeIcon kind="star" size={16} />
                  <span>{zoneCContextActive ? '回应' : '高频'}</span>
                </span>
              )}
            </div>
            <QuickSuggestionTrack items={zoneCSuggestions} onSelect={item => this.handleAddTileToOutput(item)} />
          </div>

          {/* L4: Zone D Sole Main Vertical Keyboard / Saved Phrases Scroller (0px bottom bar!) */}
          <section
            hidden={isReceiveMode || inSetup ? true : undefined}
            className="Board__zoneD"
            aria-label="图库键盘与常用句"
          >
            <div className="Board__zoneDSwitchWrap" hidden={simpleBar && this.state.dTab === 'keyboard'} ref={this.dModeSwitchRef}>
              <Scannable>
                <AsymmetricModeSwitch
                  id="boardDZoneSwitch"
                  className="Board__dModeSwitch"
                  ariaLabel="切换图库与常用句：点击或左右滑动"
                  value={this.state.dTab}
                  leftOption={{
                    key: 'keyboard',
                    label: activeGalleryName,
                    ariaLabel: activeGalleryName,
                    activeIcon: 'galleryGrid',
                    inactiveIcon: 'galleryGrid',
                    className: 'ExpressImeSwitch__seg--gallery'
                  }}
                  rightOption={{
                    key: 'phrases',
                    label: '常用句',
                    ariaLabel: '常用句',
                    activeIcon: 'savedPhrases',
                    inactiveIcon: 'savedPhrases',
                    className: 'ExpressImeSwitch__seg--phrases'
                  }}
                  onChange={this.setDTab}
                />
              </Scannable>
            </div>

            {toast}
            {this.renderPersistenceStatus()}
            {/* Caregiver board editing bar appears ONLY when unlocked/editing (0px in patient browsing!) */}
            {!isLocked && (
              <div className="Board__editingBar">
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
                <div className="Board__editingExtraActions">
                  <button
                    type="button"
                    className="Board__editingExtraBtn"
                    data-testid="editbar-print-board-btn"
                    disabled={isSaving}
                    onClick={() =>
                      this.setState({ printBoardDialogOpen: true })
                    }
                  >
                    <ExpressImeIcon kind="allCards" size={18} />
                    <span>打印图板</span>
                  </button>
                </div>
                {this.props.galleryUndoControl}
              </div>
            )}

            {/* Top-left Subboard Back Bar (ONLY on subboards in keyboard tab; hidden on root board) */}
            {showSubboardNavigation && (
              <div className="Board__subboardNavigation">
                <button
                  type="button"
                  className="Board__subboardBack"
                  disabled={isSelecting || isSaving}
                  onClick={onRequestPreviousBoard}
                >
                  <ExpressImeIcon kind="back" size={18} />
                  <span>返回上一级</span>
                </button>
                {board.id !== rootId && onRequestToRootBoard && (
                  <button
                    type="button"
                    className="Board__subboardBack Board__subboardHome"
                    disabled={isSelecting || isSaving}
                    onClick={() => onRequestToRootBoard(rootId)}
                  >
                    <ExpressImeIcon kind="home" size={20} />
                    <span>回首页</span>
                  </button>
                )}
                <span className="Board__subboardTitle">
                  {folderImage ? (
                    <img className="Board__subboardImage" src={folderImage} alt="" />
                  ) : protectedFolderImage ? (
                    renderAccountMediaImage({
                      className: 'Board__subboardImage', src: protectedFolderImage, alt: ''
                    })
                  ) : (
                    <ExpressImeIcon kind="folder" size={18} />
                  )}
                  <strong>{resolveBoardName(board, intl)}</strong>
                </span>
                {board?.id === 'tyj-clinic-pack-v1' && (
                  <div className="Board__subboardAuxActions">
                    <button
                      type="button"
                      className="Board__subboardAuxBtn"
                      style={{ minWidth: 48, minHeight: 48 }}
                      aria-label="打开沟通名片"
                      disabled={isSelecting || isSaving}
                      onClick={this.handleOpenPassport}
                    >
                      <ExpressImeIcon kind="passportCard" size={18} />
                      <span>沟通名片</span>
                    </button>
                    {this.hasClinicPainScaleBoard() && (
                      <button
                        type="button"
                        className="Board__subboardAuxBtn"
                        style={{ minWidth: 48, minHeight: 48 }}
                        aria-label="选择有多疼"
                        disabled={isSelecting || isSaving}
                        onClick={this.handleOpenClinicPainScale}
                      >
                        <ExpressImeIcon kind="medical" size={18} />
                        <span>选择有多疼</span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}

            {this.state.dTab === 'phrases' && this.renderSavedPhrasesPane()}

            <div
              className="BoardSideButtonsContainer"
              hidden={this.state.dTab !== 'keyboard' ? true : undefined}
            >
              {navigationSettings.caBackButtonActive && (
                <NavigationButtons
                  active={
                    navigationSettings.caBackButtonActive &&
                    !isSelecting &&
                    (!isSaving || isNavigationButtonsOnTheSide) &&
                    !effectiveScannerActive
                  }
                  navHistory={this.props.navHistory}
                  previousBoard={onRequestPreviousBoard}
                  toRootBoard={onRequestToRootBoard}
                  isSaving={isSaving}
                  isNavigationButtonsOnTheSide={isNavigationButtonsOnTheSide}
                />
              )}
              <Scannable disabled={this.state.dTab !== 'keyboard'}>
                <div
                  id="BoardTilesContainer"
                  tabIndex={-1}
                  className={classNames('Board__tiles', {
                    'Board__tiles--fixed': board.isFixed,
                    ScrollButtonsOnTheSides:
                      navigationSettings.bigScrollButtonsActive &&
                      isNavigationButtonsOnTheSide
                  })}
                  onKeyDownCapture={this.handleDZoneKeyDown}
                  onScroll={this.handleDZoneScroll}
                  onWheel={this.handleDZoneWheel}
                  onTouchStart={
                    touchRelease ? this.startTileTouch : this.startBoardSwipe
                  }
                  onTouchEnd={
                    touchRelease ? this.finishTileTouch : this.endBoardSwipe
                  }
                  onTouchCancel={
                    touchRelease ? this.cancelTileTouch : this.cancelBoardSwipe
                  }
                  ref={this.boardContainerRef}
                >
                  <AnimatedTilePlayback
                    key={JSON.stringify([board.id, this.state.dTab,
                      this.props.personalImageIdentity?.patientId,
                      this.props.personalImageIdentity?.workspaceId])}
                    blocked={isSelecting || isSaving || this.isAnyOverlayLocked() ||
                      this.state.dTab !== 'keyboard'}
                    still={this.state.boardAccessibility.animatedTilesStill}
                    onPreview={this.cancelBoardSwipe}
                  >
                  {!board.isFixed &&
                    (tiles.length ? (
                      <Grid
                        board={board}
                        edit={isSelecting && !isSaving}
                        cols={cols}
                        onLayoutChange={projected === displayBoardTiles ? onLayoutChange : undefined}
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
                      order={board.grid?.order || []}
                      items={board.tiles}
                      columns={
                        board.grid ? board.grid.columns : DEFAULT_COLUMNS_NUMBER
                      }
                      rows={board.grid ? board.grid.rows : DEFAULT_ROWS_NUMBER}
                      dragAndDropEnabled={isSelecting}
                      renderItem={tile => this.renderTileFixedBoard(tile, targetId)}
                      onItemDrop={onTileDrop}
                      fixedRef={this.fixedBoardContainerRef}
                      onScroll={this.handleDZoneScroll}
                      setIsScroll={setIsScroll}
                      isBigScrollBtns={
                        navigationSettings.bigScrollButtonsActive
                      }
                      isNavigationButtonsOnTheSide={
                        isNavigationButtonsOnTheSide
                      }
                    />
                  )}

                  </AnimatedTilePlayback>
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
                    !effectiveScannerActive &&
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
          </section>

          {/* Secondary Overlays (0px main-screen footprint when closed) */}
          <BoardMenuDrawer
            signedIn={isLoggedIn && !this.props.demoMode}
            quickUnlock={navigationSettings.quickUnlockActive && !navigationSettings.pinLockEnabled}
            showSignIn={!isLoggedIn && !this.props.demoMode}
            extraTools={this.state.extraTools}
            onToggleTools={isLocked && !isSelecting && !isSaving ? () => {
              this.setState(state => ({
                extraTools: !state.extraTools, dTab: 'keyboard', menuDrawerOpen: false
              }));
            } : null}
            onSimpleExpression={
              isSelecting || isSaving ? null : this.openSimpleExpression
            }
            accessibility={this.state.boardAccessibility}
            onAccessibilityChange={this.updateBoardAccessibility}
            highContrast={highContrast}
            onToggleHighContrast={this.handleToggleHighContrast}
            audioStatus={audioStatus}
            onTestSpeech={this.handleTestSpeech}
            open={this.state.menuDrawerOpen}
            initialTool={this.state.drawerInitialTool}
            onRestoreBoardFocus={this.focusBoardMenu}
            hasWaitingUpdate={
              this.state.hasWaitingUpdate && !this.isAnyOverlayLocked(false)
            }
            updateInProgress={this.state.updateInProgress}
            updateStatus={this.state.updateStatus}
            onSafeUpdate={this.handleSafeUpdate}
            onClose={() =>
              this.setState({ menuDrawerOpen: false, drawerInitialTool: null })
            }
            onStopSpeech={() => this.stopAllSpeech(false)}
            isSpeaking={isSpeakingNow}
            galleries={this.getAvailableGalleries()}
            activeGalleryId={
              this.getAvailableGalleries().find(
                item => item.boardId === board?.id
              )?.id
            }
            onSelectGallery={this.handleSelectGallery}
            boards={boards && boards.length ? boards : [board]}
            intl={intl}
            output={output}
            onAddSymbolToOutput={this.handleAddTileToOutput}
            remotePreparedBoards={visibleRemoteBoards}
            onSkipRemoteBoard={boardId => {
              try {
                skipRemotePreparedBoard(boardId);
                this.refreshLocalStores();
                this.showToast('已跳过本组备图', 'info');
              } catch (_) {}
            }}
            onRejectRemoteBoard={boardId => {
              try {
                rejectRemotePreparedBoard(boardId);
                this.refreshLocalStores();
                this.showToast('已标记不用这组，原图板不受影响', 'warn');
              } catch (_) {}
            }}
            onPickRemoteTile={(preparedBoard, tile) => {
              const item = buildRemotePreparedTileOutputItem(
                preparedBoard,
                tile
              );
              if (item && this.props.changeOutput) {
                this.setCoreMode('express', false);
                this.props.changeOutput([...(output || []), item]);
                this.showToast(`已从远程备图选入：「${tile.label}」`, 'check');
              }
            }}
            hasDeferredDraft={this.state.hasDeferredDraft}
            onOpenDeferredDraft={this.openDeferredDraft}
            isScannerActive={effectiveScannerActive}
            scannerSettings={this.props.scannerSettings}
            onActivateScanner={this.handleActivateScanner}
            onDeactivateScanner={() => this.handleDeactivateScanner(true)}
            onUpdateScannerSettings={this.handleUpdateScannerSettings}
            isLocked={isLocked}
            isSelecting={isSelecting}
            onToggleLock={onLockClick}
            onToggleBoardEdit={this.props.onBoardEdit}
            onOpenCommunicatorDialog={() =>
              this.setState(state => ({ communicatorDialogOpen: true, communicatorSession: state.communicatorSession + 1 }))
            }
            onOpenPrintBoard={() =>
              this.setState({ printBoardDialogOpen: true })
            }
            careReturnPath={this.props.careReturnPath}
            isDark={Boolean(this.props.displaySettings?.darkThemeActive)}
            preferences={this.currentPreferences()}
            onPreferencesChange={this.handleBoardPreferencesChange}
            onOpenManagement={() => {
              this.refreshLocalStores();
              this.setState({
                managementInitialTab: 'phrases',
                managementOpen: true
              });
            }}
            onOpenPassport={this.handleOpenPassport}
            onOpenGuide={this.startGuide}
            demoMode={this.props.demoMode}
          />

          <LazyDialogMount active={this.state.communicatorDialogOpen}>
            {() => (
              <CommunicatorDialog
                key={this.state.communicatorSession}
                open={this.state.communicatorDialogOpen}
                onClose={() => this.setState({ communicatorDialogOpen: false })}
              />
            )}
          </LazyDialogMount>

          <LazyDialogMount active={this.state.printBoardDialogOpen}>
            {() => (
              <PrintBoardButton
                hideTrigger
                open={this.state.printBoardDialogOpen}
                board={board}
                onClose={() => this.setState({ printBoardDialogOpen: false })}
              />
            )}
          </LazyDialogMount>

          <FullScreenSentenceDialog
            open={this.state.fullShowOpen}
            suspended={this.state.clarificationRequest?.source === 'show'}
            mode={this.state.fullShowMode}
            symbols={displayViewedSymbols}
            sentence={
              this.state.viewedPhrase?.sentence || this.getCurrentSentenceText()
            }
            candidates={displayCandidates}
            initialIndex={this.state.fullShowIndex}
            confirmedCandidateId={this.state.confirmedCandidateId}
            isSpeaking={isSpeakingNow}
            shortPhraseSegmentation={Boolean(
              this.state.commMethodPrefs?.shortPhraseSegmentation
            )}
            isScannerActive={Boolean(this.props.scannerSettings.active)}
            onClose={this.handleCloseFullShow}
            onEmergency={this.handleOpenEmergency}
            onSpeak={text => {
              if (!this.state.viewedPhrase) {
                this.commitConfirmedOutputSequence(output);
              }
              this.speakText(text);
            }}
            onStop={() => this.stopAllSpeech(false)}
            onConfirmCandidate={this.handleConfirmCandidateByPatient}
            onOpenClarification={
              this.state.viewedPhrase ? undefined : this.handleOpenClarification
            }
          />

          <CandidateSentencesDialog
            open={this.state.candidatesOpen}
            suspended={this.state.clarificationRequest?.source === 'candidates'}
            symbols={displayOutputSymbols}
            candidates={displayCandidates}
            confirmedId={this.state.confirmedCandidateId}
            rejected={this.state.candidatesRejected}
            highlightClarification={clarificationSignal.shouldHighlight}
            clarificationReason={clarificationSignal.reason}
            clarificationHint={clarificationSignal.hintText}
            auditionId={this.state.candidateAuditionId}
            isSpeaking={isSpeakingNow}
            isScannerActive={Boolean(this.props.scannerSettings.active)}
            autoReadEnabled={this.state.autoReadEnabled}
            shortPhraseSegmentation={Boolean(
              this.state.commMethodPrefs?.shortPhraseSegmentation
            )}
            countdownSec={this.state.autoReadCountdownSec}
            totalCountdownSec={AUTO_READ_DEFAULT_SECONDS}
            getSavedScrollTop={this.getCandidateSavedScrollTop}
            onScrollPositionChange={this.saveCandidateScrollTop}
            onClose={this.handleCloseCandidates}
            onEmergency={this.handleOpenEmergency}
            onRefreshBatch={this.handleRefreshCandidateBatch}
            onToggleAutoRead={this.handleToggleAutoRead}
            onStartAutoCountdown={this.startAutoCountdown}
            onCancelAutoCountdown={() => this.cancelAutoCountdown(true)}
            onAuditionCandidate={this.handleAuditionCandidate}
            onConfirmCandidate={this.handleConfirmCandidateByPatient}
            onOverturnConfirmation={this.handleOverturnCandidate}
            onShowCandidatePaged={this.handleShowCandidatePaged}
            onSaveConfirmedPhrase={item =>
              this.handleSaveCurrentSentenceToPhrases(item.text, item.tokens)
            }
            onSpeakConfirmed={item => {
              this.commitConfirmedOutputSequence(
                (item && item.tokens) || output
              );
              if (this.state.candidateAuditionId) {
                this.setState({ candidateAuditionId: null });
              }
              this.speakText(item.text);
            }}
            onStopSpeech={() => this.stopAllSpeech(false)}
            onRejectAll={this.handleRejectAllCandidates}
            onUndoReject={this.handleUndoRejectCandidates}
            onEscalateClarify={() => this.handleOpenClarification('candidates')}
          />

          <DraftRecoveryModal
            open={this.state.draftModalOpen}
            draftCards={draftSnapshot?.outputSnapshot || []}
            draftSentence={draftSnapshot?.candidateSentences?.[0] || ''}
            isSpeaking={isSpeakingNow}
            isScannerActive={Boolean(this.props.scannerSettings.active)}
            onStop={() => this.stopAllSpeech(false)}
            onDefer={this.deferDraft}
            onContinue={this.handleDraftContinue}
            onDiscard={this.handleDraftDiscard}
            saveError={this.state.draftSaveError}
            onRestoreFocus={this.focusBoardMenu}
            hasPendingUpdate={
              this.state.hasWaitingUpdate &&
              !this.state.updateNoticeDismissedInDraft
            }
            updateInProgress={this.state.updateInProgress}
            updateStatus={this.state.updateStatus || ''}
            onUpdateNow={this.handleDraftUpdateNow}
            onDismissUpdate={this.handleDraftDismissUpdate}
          />

          <CommunicationPassportDialog
            open={this.state.passportOpen}
            leftHanded={leftHanded}
            isSpeaking={isSpeakingNow}
            speechFailed={Boolean(this.state.speechFailed)}
            onClose={this.handleClosePassport}
            onEmergency={() => {
              this.setState({ passportOpen: false });
              this.handleOpenEmergency();
            }}
            onSpeak={this.speakText}
            onAskToWait={this.speakFloorHolder}
            onStop={() => this.stopAllSpeech(false)}
            onOpenManagement={
              !this.props.demoMode
                ? () => {
                    this.stopAllSpeech(true);
                    this.refreshLocalStores();
                    this.setState({
                      passportOpen: false,
                      managementInitialTab: 'passport',
                      managementOpen: true
                    });
                  }
                : null
            }
          />


          {this.props.renderClarificationOverlay?.({
            open: Boolean(this.state.clarificationRequest),
            source: this.state.clarificationRequest?.source,
            output: this.state.clarificationRequest?.items || [],
            sentence: this.state.clarificationRequest?.sentence || '',
            onClose: this.state.clarificationRequest?.onReturn
          })}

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
                <ExpressImeIcon kind="close" size={18} />
                <span>{intl.formatMessage(messages.boardEditTitleCancel)}</span>
              </Button>
              <Button
                onClick={this.handleBoardTitleSubmit}
                color="primary"
                variant="contained"
              >
                <ExpressImeIcon kind="check" size={18} />
                <span>{intl.formatMessage(messages.boardEditTitleAccept)}</span>
              </Button>
            </DialogActions>
          </Dialog>
        </div>
      </Scanner>
    );
  }
}

export default Board;
