import React, { Component } from 'react';
import PropTypes from 'prop-types';
import { injectIntl, intlShape } from 'react-intl';
import { connect } from 'react-redux';
import keycode from 'keycode';
import shortid from 'shortid';
import { equals } from 'ramda';
import {
  COMMUNICATION_METHOD_PREFERENCES_CHANGED_EVENT,
  getCommunicationStorageScopeKey,
  loadCommunicationMethodPreferences,
  loadPersonalImageRuntime
} from '../../../common/communicationSupport/localData';
import { resolveItemsWithRealPhotoPreference } from '../../../common/communicationSupport/communicationMethodPreferences';
import { applyPersonalImagePreferencesToItems } from '../../../common/communicationSupport/personalImagePreferences';
import { playExpressionOutput } from '../../../common/communicationSupport/expressionPlaybackCoordinator';
import { createBrowserExpressionAudio } from '../../../common/communicationSupport/browserExpressionAudio';
import {
  copyPhraseToClipboard,
  normalizeSharePhraseText,
  shareExpressionPhrase
} from '../../../common/communicationSupport/shareExpressionPhrase';
import { dedupeOverlappingLabelPrefixes } from '../../../common/communicationSupport/phraseSuggestions';
import { subscribeSpeechInterruption } from '../../../providers/SpeechProvider/speechInterruption';
import {
  dismissUndoSnackbar,
  showUndoSnackbar
} from '../../../common/communicationSupport/undoSnackbarBus';
import messages from '../Board.messages';
import {
  hasOpenDialog,
  isEditableTarget,
  shouldIgnoreKeyEvent
} from '../externalInputGuard';
import { showNotification } from '../../Notifications/Notifications.actions';
import { isAndroid } from '../../../cordova-util';

import {
  cancelSpeech,
  speak
} from '../../../providers/SpeechProvider/SpeechProvider.actions';

import { changeOutput, clickOutput, changeLiveMode } from '../Board.actions';
import SymbolOutput from './SymbolOutput';
import Symbol from '../Symbol';
import Button from '@material-ui/core/Button';
import ReplayIcon from '@material-ui/icons/Replay';
import ClearIcon from '@material-ui/icons/Clear';
import UndoIcon from '@material-ui/icons/Undo';

function translateOutput(output, intl) {
  const translatedOutput = output.map(value => {
    let translatedValue = { ...value };

    if (value.labelKey && intl.messages[value.labelKey]) {
      translatedValue.label = intl.formatMessage({ id: value.labelKey });
    }
    return translatedValue;
  });
  return translatedOutput;
}

export class OutputContainer extends Component {
  static propTypes = {
    /**
     * @ignore
     */
    intl: intlShape,
    clickOutput: PropTypes.func,
    selectionOnly: PropTypes.bool,
    suspended: PropTypes.bool,
    leftHanded: PropTypes.bool,
    preferRealPhotos: PropTypes.bool,
    boards: PropTypes.arrayOf(PropTypes.object),
    boardId: PropTypes.string,
    personalImagePreferences: PropTypes.arrayOf(PropTypes.object),
    personalImageIdentity: PropTypes.shape({
      patientId: PropTypes.string,
      workspaceId: PropTypes.string
    }),
    /**
     * Array of symbols
     */
    output: PropTypes.arrayOf(
      PropTypes.shape({
        /**
         * Image to display
         */
        image: PropTypes.string,
        /**
         * Label to display
         */
        label: PropTypes.oneOfType([PropTypes.string, PropTypes.node])
      })
    )
  };

  static getDerivedStateFromProps(props, state) {
    const scopeChanged = props.outputScope !== state.outputScope;
    if (
      scopeChanged ||
      !equals(props.output, state.observedOutput) ||
      props.intl.messages !== state.intlMessages
    ) {
      const translatedOutput = props.selectionOnly
        ? props.output
        : translateOutput(props.output, props.intl);
      // An unrelated new sequence must never be replaced by an old deletion.
      const retainUndo =
        !scopeChanged && equals(props.output, state.undoTarget);
      return {
        translatedOutput,
        observedOutput: props.output,
        intlMessages: props.intl.messages,
        outputScope: props.outputScope,
        undoHistory: retainUndo ? state.undoHistory : [],
        undoTarget: retainUndo ? state.undoTarget : null
      };
    }
    return null;
  }

  state = {
    translatedOutput: [],
    observedOutput: null,
    intlMessages: null,
    outputScope: undefined,
    undoHistory: [],
    undoTarget: null,
    isPlaybackActive: false,
    commMethodPreferRealPhotos: Boolean(
      !this.props.selectionOnly && loadCommunicationMethodPreferences().preferRealPhotos
    )
  };

  isMountedFlag = false;

  handleCommunicationMethodPreferencesChanged = event => {
    const nextPrefs =
      (event && event.detail && event.detail.preferences) ||
      loadCommunicationMethodPreferences();
    this.setState({
      commMethodPreferRealPhotos: Boolean(
        nextPrefs && nextPrefs.preferRealPhotos
      )
    });
  };

  projectRealPhotosForOutput = items => {
    if (!Array.isArray(items) || !items.length) {
      return Array.isArray(items) ? items : [];
    }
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
    return resolveItemsWithRealPhotoPreference(items, {
      preferRealPhotos: true,
      personalImagePreferences: effectivePrefs,
      personalImageIdentity: effectiveIdentity,
      boards: Array.isArray(this.props.boards) ? this.props.boards : [],
      boardId: this.props.boardId || ''
    });
  };

  componentDidMount() {
    this.isMountedFlag = true;
    if (this.props.selectionOnly) return;
    this.unsubscribeSpeech = subscribeSpeechInterruption(owner => {
      if (this.playbackActive && owner !== this.playbackOwner) {
        // The action already owns provider cancellation/start. Do not cancel
        // again after a newer tile or candidate has started speaking.
        this.stopPlayback(false);
      }
    });
    if (typeof window !== 'undefined' && window.addEventListener) {
      window.addEventListener(
        COMMUNICATION_METHOD_PREFERENCES_CHANGED_EVENT,
        this.handleCommunicationMethodPreferencesChanged
      );
    }
    document.addEventListener('keydown', this.handleRepeatLastSpokenSentence);
  }
  componentDidUpdate(previousProps) {
    if (
      this.undoSnackbarId &&
      (this.state.undoHistory.length === 0 ||
        previousProps.outputScope !== this.props.outputScope ||
        !equals(this.props.output, this.state.undoTarget))
    ) {
      dismissUndoSnackbar(this.undoSnackbarId, { expire: false });
      this.undoSnackbarId = null;
    }
    if (
      this.playbackActive &&
      (previousProps.outputScope !== this.props.outputScope ||
        previousProps.isLiveMode !== this.props.isLiveMode ||
        previousProps.intl.messages !== this.props.intl.messages ||
        !equals(this.playbackExpectedOutput, this.props.output))
    ) {
      this.stopPlayback();
    }
  }
  componentWillUnmount() {
    this.isMountedFlag = false;
    if (this.undoSnackbarId) {
      dismissUndoSnackbar(this.undoSnackbarId, { expire: false });
      this.undoSnackbarId = null;
    }
    if (this.unsubscribeSpeech) this.unsubscribeSpeech();
    if (this.playbackActive) this.stopPlayback();
    if (typeof window !== 'undefined' && window.removeEventListener) {
      window.removeEventListener(
        COMMUNICATION_METHOD_PREFERENCES_CHANGED_EVENT,
        this.handleCommunicationMethodPreferencesChanged
      );
    }
    document.removeEventListener(
      'keydown',
      this.handleRepeatLastSpokenSentence
    );
  }

  clearOutput() {
    const { output, isLiveMode } = this.props;
    if (
      !output.length ||
      (isLiveMode &&
        output.length === 1 &&
        output[0].type === 'live' &&
        !output[0].label)
    )
      return;
    this.applyDeletion(isLiveMode ? [this.createEmptyLiveTile()] : []);
    this.undoSnackbarId = showUndoSnackbar({
      message: '已清空沟通句条',
      onUndo: () => this.handleUndoDelete()
    });
  }

  popOutput() {
    this.spliceOutput(this.props.output.length - 1);
  }

  spliceOutput(index) {
    const { isLiveMode } = this.props;
    if (
      !Number.isInteger(index) ||
      index < 0 ||
      index >= this.props.output.length
    )
      return;
    // Clearing live mode leaves a blank input tile. Backspace on that placeholder
    // is not a new deletion and must not hide the real sequence behind an empty undo.
    if (
      isLiveMode &&
      this.props.output.length === 1 &&
      this.props.output[0].type === 'live' &&
      !this.props.output[0].label
    )
      return;
    const removedSymbol = this.props.output[index];
    const output = [...this.props.output];
    output.splice(index, 1);
    this.applyDeletion(
      isLiveMode && !output.length ? [this.createEmptyLiveTile()] : output
    );
    if (
      removedSymbol &&
      removedSymbol.type !== 'live' &&
      typeof this.props.onSymbolRemoved === 'function'
    ) {
      this.props.onSymbolRemoved(removedSymbol);
    }
  }

  applyDeletion(nextOutput) {
    const before = this.props.output;
    if (equals(before, nextOutput)) return;
    // Session-only snapshots: do not persist or sync personal pictures. Keep
    // complete tile fields (text, audio, video and chosen image), not a rematch.
    this.setState(
      state => ({
        undoHistory: [...state.undoHistory, before.slice()].slice(-20),
        undoTarget: nextOutput
      }),
      () => this.props.changeOutput(nextOutput)
    );
  }

  handleUndoDelete = () => {
    if (this.undoSnackbarId) {
      dismissUndoSnackbar(this.undoSnackbarId, { expire: false });
      this.undoSnackbarId = null;
    }
    const { undoHistory, undoTarget, outputScope } = this.state;
    if (
      !undoHistory.length ||
      outputScope !== this.props.outputScope ||
      !equals(this.props.output, undoTarget)
    )
      return;
    const restored = undoHistory[undoHistory.length - 1];
    this.stopPlayback();
    this.setState(
      {
        undoHistory: undoHistory.slice(0, -1),
        undoTarget: restored
      },
      () => this.props.changeOutput(restored)
    );
  };
  playbackGeneration = 0;
  playbackOwner = {};
  playbackActive = false;
  playbackExpectedOutput = null;
  finishSpeech = null;
  audioPort = createBrowserExpressionAudio();

  stopPlayback = (cancelProvider = true) => {
    this.playbackGeneration += 1;
    const wasActive = this.playbackActive;
    this.playbackActive = false;
    if (wasActive && this.isMountedFlag) {
      this.setState({ isPlaybackActive: false });
    }
    this.audioPort.stop();
    if (this.finishSpeech) {
      this.finishSpeech({ ok: false, reason: 'stopped', message: '朗读已停止。' });
    }
    if (cancelProvider) this.props.cancelSpeech();
  };

  speakOutput(text) {
    return this.play(text);
  }

  speakFrame(text, generation) {
    if (generation !== this.playbackGeneration)
      return Promise.resolve({ ok: false, reason: 'stopped' });
    if (!this.props.output?.some(tile => tile?.scope === 'device-private')) {
      this.props.clickOutput(text.trim());
    }
    return new Promise(resolve => {
      let settled = false;
      const finish = result => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (this.finishSpeech === finish) this.finishSpeech = null;
        resolve(result);
      };
      const timer = setTimeout(() => {
        finish({ ok: false, reason: 'timeout' });
        this.props.cancelSpeech();
      }, 60000);
      this.finishSpeech = finish;
      try {
        const result = this.props.speak(text, event => finish(
          event?.error ? { ok: false, reason: 'provider' } : { ok: true }
        ), { playbackOwner: this.playbackOwner });
        if (result?.catch) result.catch(() => finish({ ok: false, reason: 'provider' }));
      } catch (_) {
        finish({ ok: false, reason: 'provider' });
      }
    });
  }

  async play(liveText = '') {
    this.stopPlayback();
    if (
      !liveText &&
      Array.isArray(this.props.output) &&
      this.props.output.length > 0 &&
      typeof this.props.onSentencePlayed === 'function'
    ) {
      this.props.onSentencePlayed(this.props.output);
    }
    const generation = this.playbackGeneration;
    this.playbackExpectedOutput = this.props.output;
    this.playbackActive = true;
    if (this.isMountedFlag) {
      this.setState({ isPlaybackActive: true });
    }
    try {
      return await playExpressionOutput({
        output: liveText ? [{ label: liveText }] : this.state.translatedOutput,
        speechPort: { speak: text => this.speakFrame(text, generation) },
        audioPort: this.audioPort,
        isCurrent: () => generation === this.playbackGeneration
      });
    } finally {
      if (generation === this.playbackGeneration) {
        this.playbackActive = false;
        if (this.isMountedFlag) {
          this.setState({ isPlaybackActive: false });
        }
      }
    }
  }

  handleStopPlayback = () => {
    this.stopPlayback(true);
  };

  handleMoveSymbol = (fromIndex, toIndex) => {
    const items = this.props.output;
    if (
      !Array.isArray(items) ||
      !Number.isInteger(fromIndex) ||
      !Number.isInteger(toIndex) ||
      fromIndex < 0 ||
      toIndex < 0 ||
      fromIndex >= items.length ||
      toIndex >= items.length ||
      fromIndex === toIndex
    ) {
      return;
    }
    this.stopPlayback();
    const nextOutput = [...items];
    const [moved] = nextOutput.splice(fromIndex, 1);
    nextOutput.splice(toIndex, 0, moved);
    this.applyDeletion(nextOutput);
  };

  handleBackspaceClick = () => {
    this.stopPlayback();
    this.popOutput();
  };

  handleClearClick = () => {
    this.stopPlayback();
    this.clearOutput();
  };

  handlePhraseToShare = () => {
    if (this.props.output.length) {
      const labels = dedupeOverlappingLabelPrefixes(
        this.props.output.map(symbol => symbol.label)
      );
      return normalizeSharePhraseText(labels.join(' '));
    }
    return '';
  };

  handleCopyClick = async () => {
    const { intl, showNotification } = this.props;
    const text = this.handlePhraseToShare();
    const copied = text
      ? await copyPhraseToClipboard(text, { useCordova: isAndroid() })
      : false;
    if (copied) {
      if (typeof showNotification === 'function') {
        showNotification(intl.formatMessage(messages.copyMessage));
      }
    } else if (typeof showNotification === 'function') {
      showNotification(intl.formatMessage(messages.failedToCopy));
    }
    return copied;
  };

  handleSharePhrase = async (phraseOverride, options) => {
    const { onNotify, showNotification } = this.props;
    const raw =
      phraseOverride !== undefined
        ? phraseOverride
        : this.handlePhraseToShare();
    const result = await shareExpressionPhrase(raw, {
      useCordova: isAndroid(),
      ...options
    });
    if (result && result.message) {
      if (typeof onNotify === 'function') {
        onNotify(result.message, result.ok ? 'check' : 'info');
      } else if (typeof showNotification === 'function') {
        showNotification(result.message);
      }
    }
    return result;
  };

  handleRemoveClick = index => event => {
    this.stopPlayback();
    this.spliceOutput(index);
  };

  handleRepeatLastSpokenSentence = event => {
    if (
      this.props.suspended ||
      event.defaultPrevented ||
      shouldIgnoreKeyEvent(event) ||
      isEditableTarget(event.target) ||
      event.target?.closest?.('.Board--receiveMode') ||
      hasOpenDialog()
    ) {
      return;
    }
    const Z_KEY_CODE = 90;
    const Y_KEY_CODE = 89;
    const lowerKey = String(event.key || '').toLowerCase();
    const isZ = lowerKey === 'z' || event.keyCode === Z_KEY_CODE;
    const isY = lowerKey === 'y' || event.keyCode === Y_KEY_CODE;
    const { output } = this.props;
    if (
      ((event.ctrlKey && event.shiftKey && isZ) || (event.ctrlKey && isY)) &&
      !!output.length
    ) {
      const isLastSpokenSymbol = (element, index) => {
        if (output.length === 1) return true;
        if (element.label) {
          return element.type === 'live' ? index < output.length - 1 : true;
        }
        return false;
      };

      const lastSpokenSymbol = output.findLast((element, index) =>
        isLastSpokenSymbol(element, index)
      );
      const text = lastSpokenSymbol ? lastSpokenSymbol.label : '';
      this.speakOutput(text);
    }
  };

  handlePlay = () => this.play();

  handleOutputClick = event => {
    const targetEl = event.target;
    const targetElLow = targetEl.tagName.toLowerCase();
    if (this.props.output.length && (targetElLow === 'div' || targetElLow === 'p')) {
      this.play();
    }
  };

  handleOutputKeyDown = event => {
    if (event.isComposing || event.nativeEvent?.isComposing ||
        event.keyCode === 229 || event.nativeEvent?.keyCode === 229) return;
    if (event.keyCode === keycode('enter')) {
      const targetEl = event.target;
      if (targetEl.tagName.toLowerCase() === 'div' && this.props.output.length) {
        this.play();
      } else if (targetEl.tagName.toLowerCase() === 'textarea') {
        this.play(event.target.value);
        this.addLiveOutputTile();
      }
    }
  };

  defaultLiveTile = {
    backgroundColor: 'rgb(255, 241, 118)',
    image: '',
    label: '',
    labelKey: '',
    type: 'live'
  };

  createEmptyLiveTile() {
    return { ...this.defaultLiveTile, id: shortid.generate() };
  }

  addLiveOutputTile() {
    const { changeOutput } = this.props;
    const next = [...this.state.translatedOutput, this.createEmptyLiveTile()];
    // Enter appends an empty input after speaking the submitted text. That
    // expected append must not cancel the utterance; other edits still do.
    if (this.playbackActive) this.playbackExpectedOutput = next;
    changeOutput(next);
  }

  addLiveOutputTileClearOutput() {
    const { changeOutput } = this.props;
    this.setState({ translatedOutput: [] });
    changeOutput([this.createEmptyLiveTile()]);
  }

  handleSwitchLiveMode = event => {
    const { changeLiveMode, isLiveMode } = this.props;

    if (!isLiveMode) {
      this.addLiveOutputTile();
    }
    changeLiveMode();
  };

  handleWriteSymbol = index => event => {
    const { changeOutput, intl } = this.props;
    const output = [...this.props.output];
    const newEl = {
      ...output[index],
      label: event.target.value
    };
    output.splice(index, 1, newEl);
    changeOutput(output);
    const translated = translateOutput(output, intl);
    this.setState({ translatedOutput: translated });
  };

  renderSelection() {
    const { output, intl } = this.props;
    const canUndo = this.state.undoHistory.length > 0 && equals(output, this.state.undoTarget);
    return (
      <div className="SymbolOutput__selection">
        <div role="list" aria-label="已选图卡" aria-live="polite"
          style={{ display: 'flex', overflowX: 'auto' }}>
          {output.map((tile, index) => (
            <div role="listitem" key={index} style={{ flex: '0 0 88px', position: 'relative', height: 110 }}>
              <Symbol
                className="SymbolOutput__symbol"
                image={tile.image}
                mediaType={tile.mediaType}
                video={tile.video}
                label={tile.label || tile.vocalization || ''}
                labelpos="Below"
                intl={intl}
              />
            </div>
          ))}
        </div>
        {!output.length && <span>尚未选图</span>}
        <Button startIcon={<ReplayIcon />} disabled={!output.length}
          onClick={this.handleBackspaceClick}>撤回最后一张</Button>
        <Button startIcon={<ClearIcon />} disabled={!output.length}
          onClick={this.handleClearClick}>清空已选图卡</Button>
        <Button startIcon={<UndoIcon />} disabled={!canUndo}
          onClick={this.handleUndoDelete}>撤销删除</Button>
      </div>
    );
  }

  render() {
    if (this.props.selectionOnly) return this.renderSelection();
    const {
      output,
      navigationSettings,
      isLiveMode,
      increaseOutputButtons,
      isSpeaking,
      imeLayout,
      leftHanded,
      isScannerActive,
      onDeactivateScanner,
      onOpenEmergency,
      onOpenFullShow,
      onOpenClarification,
      highlightClarification,
      clarificationHint,
      onOpenPassport,
      onSavePhrase,
      onSwitchToReceive,
      onNotify
    } = this.props;
    const tabIndex = output.length ? '0' : '-1';
    const canUndo =
      this.state.undoHistory.length > 0 &&
      equals(output, this.state.undoTarget);
    const effectivePreferRealPhotos =
      typeof this.props.preferRealPhotos === 'boolean'
        ? this.props.preferRealPhotos
        : this.state.commMethodPreferRealPhotos;
    const displaySymbols = effectivePreferRealPhotos
      ? this.projectRealPhotosForOutput(this.state.translatedOutput)
      : this.state.translatedOutput;
    return (
      <SymbolOutput
        imeLayout={imeLayout}
        simpleBar={this.props.simpleBar}
        showTapSpeechCue={this.props.showTapSpeechCue}
        leftHanded={leftHanded}
        isSpeaking={Boolean(isSpeaking || this.state.isPlaybackActive)}
        isScannerActive={isScannerActive}
        onDeactivateScanner={onDeactivateScanner}
        onStop={this.handleStopPlayback}
        onMoveSymbol={this.handleMoveSymbol}
        onOpenEmergency={onOpenEmergency}
        onOpenFullShow={onOpenFullShow}
        onOpenClarification={onOpenClarification}
        highlightClarification={highlightClarification}
        clarificationHint={clarificationHint}
        onOpenPassport={onOpenPassport}
        onSavePhrase={onSavePhrase}
        onSwitchToReceive={onSwitchToReceive}
        onNotify={onNotify}
        undoCount={canUndo ? this.state.undoHistory.length : 0}
        onBackspaceClick={this.handleBackspaceClick}
        onClearClick={this.handleClearClick}
        onUndoDelete={this.handleUndoDelete}
        canUndoDelete={canUndo}
        onCopyClick={this.handleCopyClick}
        onSharePhrase={this.handleSharePhrase}
        onRemoveClick={this.handleRemoveClick}
        onPlay={isLiveMode && !imeLayout ? undefined : this.handlePlay}
        onClick={isLiveMode || imeLayout ? undefined : this.handleOutputClick}
        onKeyDown={this.handleOutputKeyDown}
        onSwitchLiveMode={this.handleSwitchLiveMode}
        symbols={displaySymbols}
        isLiveMode={isLiveMode}
        tabIndex={tabIndex}
        navigationSettings={navigationSettings}
        increaseOutputButtons={increaseOutputButtons}
        phrase={this.handlePhraseToShare()}
        onWriteSymbol={this.handleWriteSymbol}
      />
    );
  }
}

const mapStateToProps = ({ board, app, communicator, speech }, ownProps) => {
  const personalImageRuntime = loadPersonalImageRuntime();

  return {
    ...ownProps,
    output: applyPersonalImagePreferencesToItems(
      board.output,
      personalImageRuntime.preferences,
      personalImageRuntime.identity
    ),
    boards: Array.isArray(ownProps.boards)
      ? ownProps.boards
      : board && Array.isArray(board.boards)
      ? board.boards
      : [],
    boardId: ownProps.boardId || (board && board.activeBoardId) || '',
    personalImagePreferences: Array.isArray(ownProps.personalImagePreferences)
      ? ownProps.personalImagePreferences
      : personalImageRuntime.preferences,
    personalImageIdentity:
      ownProps.personalImageIdentity &&
      ownProps.personalImageIdentity.patientId &&
      ownProps.personalImageIdentity.workspaceId
        ? ownProps.personalImageIdentity
        : personalImageRuntime.identity,
    outputScope: JSON.stringify([
      getCommunicationStorageScopeKey(),
      app.userData &&
        (app.userData.id || app.userData._id || app.userData.email),
      communicator && communicator.activeCommunicatorId
    ]),
    isLiveMode: board.isLiveMode,
    isSpeaking: Boolean(speech && speech.isSpeaking),
    navigationSettings: app.navigationSettings,
    increaseOutputButtons: app.displaySettings.increaseOutputButtons
  };
};

const mapDispatchToProps = {
  cancelSpeech,
  changeOutput,
  clickOutput,
  speak,
  showNotification,
  changeLiveMode
};

export default connect(
  mapStateToProps,
  mapDispatchToProps
)(injectIntl(OutputContainer));
