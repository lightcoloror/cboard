import ActionScene from '../../ActionScene';
import { patientPicture } from '../../BoardTour/patientPictures';
import React, { PureComponent } from 'react';
import PropTypes from 'prop-types';
import classNames from 'classnames';

import Button from '@material-ui/core/Button';
import Dialog from '@material-ui/core/Dialog';
import BoardMotionDialog, { instantBoardDialog, SmoothBoardTransition } from '../../BoardMotionDialog';
import DialogActions from '@material-ui/core/DialogActions';
import DialogTitle from '@material-ui/core/DialogTitle';
import ClearIcon from '@material-ui/icons/Clear';
import IconButton from '@material-ui/core/IconButton';
import FormControlLabel from '@material-ui/core/FormControlLabel';
import Switch from '@material-ui/core/Switch';
import VolumeUpIcon from '@material-ui/icons/VolumeUp';
import UndoIcon from '@material-ui/icons/Undo';
import { Scannable } from 'react-scannable';

import Symbol from '../../Symbol';
import useAnimatedTileMedia from '../../animatedTileMedia';
import useAccountMediaSource from '../../useAccountMediaSource';
import ExpressImeIcon from '../../ExpressImeIcons';
import BackspaceButton from './BackspaceButton';
import ClearButton from './ClearButton';
import messages from '../../Board.messages';
import PhraseShare from '../PhraseShare';
import {
  normalizeSharePhraseText,
  shareExpressionPhrase
} from '../../../../common/communicationSupport/shareExpressionPhrase';
import { horizontalWheel } from '../../pictureControls';
import { isEditableTarget, shouldIgnoreKeyEvent, consumeInput, hasOpenDialog } from '../../externalInputGuard';
import Scroll from './Scroll';
import './SymbolOutput.css';
import { injectIntl } from 'react-intl';

const TOKEN_POPOVER_CLOSE_MS = 200;

function TokenPopoverImage({ symbol }) {
  const source = useAccountMediaSource(symbol.image);
  const media = useAnimatedTileMedia(source, symbol.mediaType);
  const image = media.fixed || media.source;
  return image ? <img src={image} alt="" /> : null;
}

function prefersReducedMotion() {
  return Boolean(
    typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

class SymbolOutput extends PureComponent {
  constructor(props) {
    super(props);
    this.scrollContainerRef = React.createRef();
    this.isSharingPhrase = false;
    this.popoverCloseTimer = null;
    this.state = {
      confirmClear: false,
      moreSheetOpen: false,
      selectedIndex: null,
      popoverSymbol: null,
      popoverIndex: null,
      popoverClosing: false,
      dragIndex: null,
      dragOverIndex: null,
      previousSymbols: props.symbols
    };
  }

  static getDerivedStateFromProps({ symbols }, { previousSymbols, selectedIndex, popoverSymbol }) {
    if (symbols === previousSymbols) return null;
    const last = symbols[symbols.length - 1];
    const nextSelected =
      Number.isInteger(selectedIndex) && selectedIndex < symbols.length
        ? selectedIndex
        : null;
    return {
      previousSymbols: symbols,
      confirmClear: false,
      selectedIndex: nextSelected,
      popoverSymbol:
        nextSelected !== null && symbols[nextSelected]
          ? symbols[nextSelected]
          : popoverSymbol,
      popoverIndex: nextSelected !== null ? nextSelected : null,
      dragIndex: null,
      dragOverIndex: null,
      addedIndex:
        symbols.length > previousSymbols.length && last && last.type !== 'live'
          ? symbols.length - 1
          : undefined
    };
  }

  closeClearConfirmation = () => this.setState({ confirmClear: false });

  confirmClear = onClearClick => {
    if (!this.state.confirmClear || !this.props.symbols.length) return;
    this.closeClearConfirmation();
    this.closeTokenPopover();
    onClearClick();
  };

  static propTypes = {
    symbols: PropTypes.arrayOf(
      PropTypes.shape({
        image: PropTypes.string,
        label: PropTypes.oneOfType([PropTypes.string, PropTypes.node])
      })
    ),
    imeLayout: PropTypes.bool,
    leftHanded: PropTypes.bool
  };

  static defaultProps = {
    symbols: [],
    imeLayout: false,
    navigationSettings: {}
  };

  scrollToLastSymbol = () => {
    try {
      const lastOutputSymbol = this.scrollContainerRef.current
        ?.lastElementChild;

      if (lastOutputSymbol && lastOutputSymbol.scrollIntoView)
        lastOutputSymbol.scrollIntoView({
          block: 'nearest',
          inline: 'end'
        });
    } catch (err) {
      console.error('Error during autoScroll of output bar', err);
    }
  };

  componentDidMount() {
    this.bindTokenTouchMove();
    this.scrollToLastSymbol();
  }

  componentDidUpdate(prevProps, prevState) {
    this.bindTokenTouchMove();
    if (prevProps.symbols !== this.props.symbols) this.cancelTokenTouch();
    if (prevProps.symbols.length < this.props.symbols.length) this.scrollToLastSymbol();
    if (prevState.selectedIndex !== this.state.selectedIndex) {
      this.listenOutside(this.state.selectedIndex !== null);
      if (
        prevState.selectedIndex !== null &&
        this.state.selectedIndex === null &&
        this.state.popoverSymbol &&
        !this.state.popoverClosing
      ) {
        this.startPopoverCloseTransition();
      }
    }
  }

  componentWillUnmount() {
    clearTimeout(this.tokenHoldTimer);
    clearTimeout(this.popoverCloseTimer);
    this.popoverCloseTimer = null;
    this.tokenScrollNode?.removeEventListener('wheel', horizontalWheel);
    this.tokenScrollNode?.removeEventListener('touchmove', this.moveTokenTouch);
    this.listenOutside(false);
    document.removeEventListener('touchstart', this.checkOtherTokenTouch, true);
  }

  startPopoverCloseTransition = () => {
    clearTimeout(this.popoverCloseTimer);
    if (prefersReducedMotion()) {
      this.popoverCloseTimer = null;
      this.setState({
        popoverSymbol: null,
        popoverIndex: null,
        popoverClosing: false
      });
      return;
    }
    this.setState({ popoverClosing: true });
    this.popoverCloseTimer = setTimeout(() => {
      this.popoverCloseTimer = null;
      this.setState({
        popoverSymbol: null,
        popoverIndex: null,
        popoverClosing: false
      });
    }, TOKEN_POPOVER_CLOSE_MS);
  };

  closeTokenPopover = (restoreFocus = false) => {
    const index = this.state.selectedIndex;
    const focusInPopover = this.outputNode?.querySelector('.SymbolOutput__tokenPopover')
      ?.contains(document.activeElement);
    if (restoreFocus === true || focusInPopover) {
      this.tokenScrollNode?.querySelector(`button[data-token-index="${index}"]`)
        ?.focus({ preventScroll: true });
    }
    if (this.state.selectedIndex === null && !this.state.popoverSymbol) return;
    clearTimeout(this.popoverCloseTimer);
    if (prefersReducedMotion() || !this.state.popoverSymbol) {
      this.popoverCloseTimer = null;
      this.setState({
        selectedIndex: null,
        popoverSymbol: null,
        popoverIndex: null,
        popoverClosing: false
      });
      return;
    }
    this.setState({ selectedIndex: null, popoverClosing: true });
    this.popoverCloseTimer = setTimeout(() => {
      this.popoverCloseTimer = null;
      this.setState({
        popoverSymbol: null,
        popoverIndex: null,
        popoverClosing: false
      });
    }, TOKEN_POPOVER_CLOSE_MS);
  };

  openTokenPopover = index => {
    const symbol = this.props.symbols[index] || null;
    clearTimeout(this.popoverCloseTimer);
    this.popoverCloseTimer = null;
    this.setState({
      selectedIndex: index,
      popoverSymbol: symbol,
      popoverIndex: index,
      popoverClosing: false
    });
  };

  listenOutside(active) {
    const method = active ? 'addEventListener' : 'removeEventListener';
    document[method]('keydown', this.handleSelectedKey, true);
    for (const type of ['pointerdown', 'touchstart', 'click']) {
      document[method](type, this.handleDocumentClick, true);
    }
  }

  handleSelectedKey = event => {
    if (!Number.isInteger(this.state.selectedIndex) || event.defaultPrevented ||
        this.state.confirmClear || this.props.isScannerActive || hasOpenDialog() ||
        event.altKey || event.metaKey || event.shiftKey || event.ctrlKey ||
        shouldIgnoreKeyEvent(event) || isEditableTarget(event.target)) return;
    const actions = new Map([
      ['ArrowLeft', () => this.handleTokenMove(-1)],
      ['ArrowRight', () => this.handleTokenMove(1)],
      ['Delete', this.handleTokenDelete],
      ['Escape', () => this.closeTokenPopover(true)]
    ]);
    const action = actions.get(event.key);
    if (action) {
      consumeInput(event);
      action();
    }
  };

  handleDocumentClick = event => {
    if (!this.outputNode?.contains(event.target)) {
      this.closeTokenPopover();
    }
  };

  handleTokenSelect = (index, event) => {
    if (event) event.stopPropagation();
    const suppressed = this.suppressedTokenClick;
    this.suppressedTokenClick = null;
    if (suppressed?.index === index && Date.now() < suppressed.until &&
        event?.detail > 0 && event.sourceCapabilities?.firesTouchEvents !== false) return;
    if (this.state.selectedIndex === index) {
      this.closeTokenPopover();
    } else {
      this.openTokenPopover(index);
    }
  };

  bindTokenTouchMove = () => {
    const element = this.props.imeLayout ? this.scrollContainerRef.current : null;
    if (this.tokenScrollNode === element) return;
    this.tokenScrollNode?.removeEventListener('wheel', horizontalWheel);
    this.tokenScrollNode?.removeEventListener('touchmove', this.moveTokenTouch);
    this.tokenScrollNode = element;
    element?.addEventListener('wheel', horizontalWheel, { passive: false });
    element?.addEventListener('touchmove', this.moveTokenTouch, { passive: false });
  };

  startTokenTouch = (event, index) => {
    this.cancelTokenTouch();
    if (event.touches.length !== 1) return;
    this.suppressedTokenClick = null;
    document.addEventListener('touchstart', this.checkOtherTokenTouch, true);
    const { identifier, clientX, clientY } = event.touches[0];
    const drag = { index, identifier, clientX, clientY, active: false };
    this.tokenTouch = drag;
    this.tokenHoldTimer = setTimeout(() => {
      if (this.tokenTouch !== drag) return;
      drag.active = true;
      this.setState({ dragIndex: index, dragOverIndex: index });
    }, 280);
  };

  checkOtherTokenTouch = event => {
    if (event.touches.length > 1) this.cancelTokenTouch();
  };

  hitTokenIndex = point => {
    if (!point) return null;
    const token = document.elementFromPoint(point.clientX, point.clientY)
      ?.closest('button.SymbolOutput__imeToken[data-token-index]');
    if (!token || !this.tokenScrollNode?.contains(token)) return null;
    const index = Number(token.dataset.tokenIndex);
    return Number.isInteger(index) && this.props.symbols[index] ? index : null;
  };

  moveTokenTouch = event => {
    const drag = this.tokenTouch;
    const point = event.touches[0];
    if (!drag) return;
    if (event.touches.length !== 1 || point.identifier !== drag.identifier) {
      this.cancelTokenTouch();
      return;
    }
    if (!drag.active) {
      if (Math.hypot(point.clientX - drag.clientX, point.clientY - drag.clientY) >= 8) {
        this.cancelTokenTouch();
      }
      return;
    }
    if (!event.cancelable) {
      this.cancelTokenTouch();
      return;
    }
    event.preventDefault();
    const index = this.hitTokenIndex(point);
    if (index !== this.state.dragOverIndex) this.setState({ dragOverIndex: index });
  };

  endTokenTouch = event => {
    const drag = this.tokenTouch;
    this.cancelTokenTouch();
    if (!drag?.active) return;
    if (event.cancelable) event.preventDefault();
    if (!event.cancelable || event.touches.length !== 0 ||
        event.changedTouches.length !== 1 ||
        event.changedTouches[0].identifier !== drag.identifier) return;
    const index = this.hitTokenIndex(event.changedTouches[0]);
    if (index !== null && index !== drag.index && this.props.onMoveSymbol) {
      this.props.onMoveSymbol(drag.index, index);
      this.openTokenPopover(index);
    }
  };

  cancelTokenTouch = () => {
    clearTimeout(this.tokenHoldTimer);
    const drag = this.tokenTouch;
    this.tokenTouch = null;
    document.removeEventListener('touchstart', this.checkOtherTokenTouch, true);
    if (drag?.active) {
      this.suppressedTokenClick = { index: drag.index, until: Date.now() + 500 };
      this.resetTokenDrag();
    }
  };

  resetTokenDrag = () => this.setState({ dragIndex: null, dragOverIndex: null });

  handleTokenMove = offset => {
    const { selectedIndex } = this.state;
    const { symbols, onMoveSymbol } = this.props;
    if (!Number.isInteger(selectedIndex)) return;
    const targetIndex = selectedIndex + offset;
    if (targetIndex < 0 || targetIndex >= symbols.length) return;
    if (onMoveSymbol) {
      onMoveSymbol(selectedIndex, targetIndex);
      this.openTokenPopover(targetIndex);
    }
  };

  handleTokenDelete = () => {
    const { selectedIndex } = this.state;
    const { symbols, onRemoveClick, onNotify } = this.props;
    if (!Number.isInteger(selectedIndex) || !symbols[selectedIndex]) return;
    const removedLabel = symbols[selectedIndex].label || '';
    const handler = onRemoveClick && onRemoveClick(selectedIndex);
    this.closeTokenPopover();
    if (handler) handler();
    if (onNotify) {
      onNotify(
        removedLabel
          ? `已删除「${removedLabel}」，可点更多→撤销恢复`
          : '已删除词卡，可点更多→撤销恢复',
        'undo'
      );
    }
  };

  resolvePhraseText = () => {
    const { phrase, symbols } = this.props;
    const direct = normalizeSharePhraseText(phrase);
    if (direct) return direct;
    return normalizeSharePhraseText(
      (symbols || [])
        .map(item => (typeof item?.label === 'string' ? item.label : ''))
        .join(' ')
    );
  };

  runPhraseShare = async options => {
    if (this.isSharingPhrase) return null;
    const { onSharePhrase, onNotify } = this.props;
    const resolvedPhrase = this.resolvePhraseText();
    this.isSharingPhrase = true;
    try {
      if (typeof onSharePhrase === 'function') {
        return await onSharePhrase(resolvedPhrase, options);
      }
      const result = await shareExpressionPhrase(resolvedPhrase, options);
      if (onNotify && result && result.message) {
        onNotify(result.message, result.ok ? 'check' : 'info');
      }
      return result;
    } finally {
      this.isSharingPhrase = false;
    }
  };

  handleDirectShare = () => {
    return this.runPhraseShare();
  };

  handleImeShare = async () => {
    if (this.isSharingPhrase) return null;
    this.setState({ moreSheetOpen: false });
    if (!this.props.symbols.length && !this.resolvePhraseText()) {
      const emptyMessage = '请先点选词语组成一句话，再点分享。';
      if (this.props.onNotify) {
        this.props.onNotify(emptyMessage, 'info');
      }
      return {
        ok: false,
        mode: 'empty',
        text: '',
        message: emptyMessage
      };
    }
    return this.runPhraseShare({ preferDesktopClipboard: true });
  };

  renderClearDialog(onClearClick) {
    const { intl, imeLayout } = this.props;
    if (imeLayout) {
      return (
        <Dialog
          {...instantBoardDialog}
          open={this.state.confirmClear}
          onClose={this.closeClearConfirmation}
          aria-labelledby="output-clear-confirmation-title"
          className="ExpressImeModalDialog"
        >
          <div className="ExpressImeModalCard">
            <div className="ExpressImeModalHero ExpressImeModalHero--danger">
              <ExpressImeIcon kind="trash" size={34} />
              <div>
                <h2 id="output-clear-confirmation-title">清空整句话吗？</h2>
                <p className="ExpressImeHintLine">
                  <ExpressImeIcon kind="undo" size={16} />
                  <span>清空后仍可点「更多 → 撤销」恢复</span>
                </p>
              </div>
            </div>
            <div className="ExpressImeModalBtns">
              <Scannable>
                <button
                  type="button"
                  autoFocus
                  className="ExpressImeModalBtn ExpressImeModalBtn--primary"
                  onClick={this.closeClearConfirmation}
                >
                  <ExpressImeIcon kind="check" size={20} />
                  <span>保留这句话</span>
                </button>
              </Scannable>
              <Scannable>
                <button
                  type="button"
                  className="ExpressImeModalBtn ExpressImeModalBtn--danger"
                  onClick={() => this.confirmClear(onClearClick)}
                >
                  <ExpressImeIcon kind="trash" size={20} />
                  <span>确认清空</span>
                </button>
              </Scannable>
            </div>
          </div>
        </Dialog>
      );
    }

    return (
      <Dialog
        {...instantBoardDialog}
        open={this.state.confirmClear}
        onClose={this.closeClearConfirmation}
        aria-labelledby="output-clear-confirmation-title"
      >
        <DialogTitle id="output-clear-confirmation-title">
          {intl.formatMessage(messages.outputClearQuestion)}
        </DialogTitle>
        <DialogActions>
          <Scannable>
            <Button
              autoFocus
              onClick={this.closeClearConfirmation}
              style={{ minHeight: 48 }}
            >
              {intl.formatMessage(messages.outputKeepSentence)}
            </Button>
          </Scannable>
          <Scannable>
            <Button
              color="secondary"
              variant="contained"
              onClick={() => this.confirmClear(onClearClick)}
              style={{ minHeight: 48 }}
            >
              {intl.formatMessage(messages.outputConfirmClear)}
            </Button>
          </Scannable>
        </DialogActions>
      </Dialog>
    );
  }

  renderImeLayout() {
    const {
      imeLayout,
      simpleBar,
      showTapSpeechCue,
      leftHanded,
      intl,
      symbols,
      isSpeaking,
      isScannerActive,
      onDeactivateScanner,
      onPlay,
      onStop,
      onBackspaceClick,
      onClearClick,
      onUndoDelete,
      canUndoDelete,
      undoCount,
      onMoveSymbol,
      onOpenEmergency,
      onOpenFullShow,
      onOpenClarification,
      onOpenPassport,
      onSavePhrase,
      onSwitchToReceive,
      onNotify,
      onCopyClick,
      onRemoveClick,
      onSwitchLiveMode,
      onWriteSymbol,
      navigationSettings,
      isLiveMode,
      increaseOutputButtons,
      phrase,
      highlightClarification,
      clarificationHint,
      ...other
    } = this.props;

    const hasMeaningfulSymbols =
      symbols.length > 0 &&
      !(symbols.length === 1 && symbols[0].type === 'live' && !symbols[0].label);
    const isEmpty = !hasMeaningfulSymbols;
    const activeStop = Boolean(isSpeaking || (isScannerActive && isEmpty));
    const {
      selectedIndex,
      popoverSymbol,
      popoverIndex,
      popoverClosing,
      dragIndex,
      dragOverIndex,
      moreSheetOpen
    } = this.state;
    const selectedSymbol =
      Number.isInteger(selectedIndex) && symbols[selectedIndex]
        ? symbols[selectedIndex]
        : null;
    const displayPopoverSymbol = selectedSymbol || (popoverClosing ? popoverSymbol : null);
    const displayPopoverIndex = selectedSymbol ? selectedIndex : popoverIndex;
    const isPopoverClosing = Boolean(!selectedSymbol && popoverClosing && popoverSymbol);

    const speakAriaLabel =
      isSpeaking && isScannerActive
        ? '停止播报和扫描'
        : isSpeaking
        ? '停止播报'
        : isScannerActive && isEmpty
        ? '停止扫描'
        : '播报当前句';

    const actions = {
      emergency: onOpenEmergency && (
        <Scannable key="emergency">
          <button
            type="button"
            className="SymbolOutput__b2Btn SymbolOutput__b2Btn--sos"
            aria-label="紧急求助"
            onClick={onOpenEmergency}
          >
            <ExpressImeIcon kind="sosBell" size={22} />
            <span>求助</span>
          </button>
        </Scannable>
      ),
      playback: (
        <Scannable key="playback" disabled={!activeStop && isEmpty}>
          <button
            type="button"
            className={classNames(
              'SymbolOutput__b2Btn',
              activeStop
                ? 'SymbolOutput__b2Btn--speaking'
                : 'SymbolOutput__b2Btn--speak'
            )}
            aria-pressed={activeStop}
            aria-label={speakAriaLabel}
            disabled={!activeStop && isEmpty}
            onClick={() => {
              if (activeStop) {
                if (isSpeaking && onStop) {
                  onStop();
                }
                if (isScannerActive && onDeactivateScanner) {
                  onDeactivateScanner();
                }
              } else if (onPlay && !isEmpty) {
                onPlay();
              }
            }}
          >
            <ExpressImeIcon kind={activeStop ? (simpleBar ? 'handStop' : 'stop') : 'speak'} size={22} />
            <span>{activeStop ? '停止' : '播报'}</span>
          </button>
        </Scannable>
      ),
      show: (
        <Scannable key="show" disabled={isEmpty}>
          <button
            type="button"
            className="SymbolOutput__b2Btn SymbolOutput__b2Btn--show"
            aria-label="全屏给对方看"
            disabled={isEmpty}
            onClick={() => !isEmpty && onOpenFullShow && onOpenFullShow()}
          >
            <ExpressImeIcon kind="fullShow" size={22} />
            <span>{simpleBar ? '展示' : '给TA看'}</span>
          </button>
        </Scannable>
      ),
      undo: (
        <Scannable key="undo" disabled={!canUndoDelete}>
          <button type="button" className="SymbolOutput__b2Btn SymbolOutput__b2Btn--undo"
            aria-label="撤销删除" disabled={!canUndoDelete} onClick={onUndoDelete}>
            <ExpressImeIcon kind="undo" size={34} /><span>撤销</span>
          </button>
        </Scannable>
      ),
      backspace: (
        <Scannable key="backspace" disabled={isEmpty}>
          <button
            type="button"
            className="SymbolOutput__b2Btn SymbolOutput__b2Btn--backspace"
            aria-label="删一个"
            disabled={isEmpty}
            onClick={() =>
              !isEmpty && onBackspaceClick && onBackspaceClick()
            }
          >
            <ExpressImeIcon kind="backspace" size={22} />
            <span>{simpleBar ? '退格' : '删一个'}</span>
          </button>
        </Scannable>
      ),
      clear: (
        <Scannable key="clear" disabled={isEmpty}>
          <button
            type="button"
            className="SymbolOutput__b2Btn SymbolOutput__b2Btn--clear"
            aria-label="清空图卡"
            disabled={isEmpty}
            onClick={event => {
              if (isEmpty) return;
              event?.currentTarget?.focus({ preventScroll: true });
              this.setState({ confirmClear: true });
            }}
          >
            <ClearIcon />
            <span>清空</span>
          </button>
        </Scannable>
      ),
      more: (
        <Scannable key="more">
          <button
            type="button"
            className="SymbolOutput__b2Btn SymbolOutput__b2Btn--more"
            aria-label="更多句子操作"
            data-clarify-hint={
              highlightClarification && !isEmpty ? 'true' : undefined
            }
            onClick={event => {
              event?.currentTarget?.focus({ preventScroll: true });
              this.setState({ moreSheetOpen: true });
            }}
          >
            <ExpressImeIcon kind={highlightClarification && !isEmpty ? 'clarifyDual' : 'moreDots'} size={22} />
            <span>更多</span>
            {highlightClarification && !isEmpty && (
              <span
                className="SymbolOutput__moreClarifyDot"
                aria-hidden="true"
              />
            )}
          </button>
        </Scannable>
      )
    };
    // Keep playback and emergency nearest the thumb. Mirror the secondary controls.
    const actionOrder = simpleBar
      ? ['playback', 'show', 'backspace', 'clear', 'undo', 'more']
      : leftHanded
      ? ['playback', 'emergency', 'more', 'clear', 'backspace', 'show']
      : ['emergency', 'playback', 'show', 'backspace', 'clear', 'more'];

    const showLiveModeToggle = Boolean(
      onSwitchLiveMode &&
        ((navigationSettings && navigationSettings.liveMode) || isLiveMode)
    );

    return (
      <div ref={node => { this.outputNode = node; }} className={classNames('SymbolOutput SymbolOutput--ime', {
        'SymbolOutput--plain': simpleBar,
        'SymbolOutput--plainLeft': simpleBar && leftHanded,
        'SymbolOutput--largeButtons': Boolean(increaseOutputButtons)
      })}>
        {!simpleBar && isEmpty && canUndoDelete ? (
          <div className="SymbolOutput__b1Empty">
            <button type="button" className="SymbolOutput__undoClear" onClick={onUndoDelete}>
              <ExpressImeIcon kind="undo" size={24} />撤销清空
            </button>
          </div>
        ) : isEmpty && symbols.length === 0 ? (
          <div className="SymbolOutput__b1Empty">
            <div className="SymbolOutput__b1EmptyMain">
              <span className="SymbolOutput__b1EmptySeq" aria-hidden="true">
                <ActionScene kind="express" width={84} />
              </span>
              <div className="SymbolOutput__b1EmptyText">
                <strong>{showTapSpeechCue ? '点图卡，听它说' : '点下方图卡拼句子'}</strong>
                <span>选好后可播报或全屏看</span>
              </div>
            </div>
            {!simpleBar && onSwitchToReceive && (
              <button
                type="button"
                className="SymbolOutput__emptyReceiveBtn"
                onClick={onSwitchToReceive}
              >
                <ExpressImeIcon kind="receiveFlow" size={48} />
                <span>我说出图</span>
              </button>
            )}
          </div>
        ) : (
          <Scroll
            scrollContainerReference={this.scrollContainerRef}
            className="SymbolOutput__b1Scroll"
            {...other}
          >
            {symbols.map(
              ({ image, label, type, keyPath, mediaType, video }, index) =>
                type === 'live' ? (
                  <div
                    className="LiveSymbolOutput__value"
                    key={index}
                  >
                    <Symbol
                      className="SymbolOutput__symbol"
                      image={image}
                      mediaType={mediaType}
                      video={video}
                      videoAutoPlay={mediaType === 'video'}
                      keyPath={keyPath}
                      label={label}
                      type={type}
                      labelpos="Below"
                      onWrite={onWriteSymbol ? onWriteSymbol(index) : undefined}
                      intl={intl}
                    />
                  </div>
                ) : (
                  <button
                    type="button"
                    key={index}
                    draggable
                    data-token-index={index}
                    onTouchStart={event => this.startTokenTouch(event, index)}
                    onTouchEnd={this.endTokenTouch}
                    onTouchCancel={this.cancelTokenTouch}
                    onContextMenu={event => {
                      if (this.tokenTouch) event.preventDefault();
                    }}
                    aria-pressed={selectedIndex === index}
                    data-just-added={
                      (selectedIndex === null && this.state.addedIndex === index) || undefined
                    }
                    className={classNames(
                      'SymbolOutput__value',
                      'SymbolOutput__imeToken',
                      {
                        'is-selected': selectedIndex === index,
                        'is-dragging': dragIndex === index,
                        'is-drag-over':
                          dragOverIndex === index && dragIndex !== index
                      }
                    )}
                    onClick={e => this.handleTokenSelect(index, e)}
                    onDragStart={e => {
                      this.setState({ dragIndex: index });
                      if (e.dataTransfer) {
                        e.dataTransfer.effectAllowed = 'move';
                      }
                    }}
                    onDragOver={e => {
                      e.preventDefault();
                      if (
                        this.state.dragIndex !== null &&
                        this.state.dragIndex !== index
                      ) {
                        this.setState({ dragOverIndex: index });
                      }
                    }}
                    onDragLeave={() => {
                      if (this.state.dragOverIndex === index) {
                        this.setState({ dragOverIndex: null });
                      }
                    }}
                    onDrop={e => {
                      e.preventDefault();
                      const from = this.state.dragIndex;
                      this.setState({ dragIndex: null, dragOverIndex: null });
                      if (
                        Number.isInteger(from) &&
                        from !== index &&
                        onMoveSymbol
                      ) {
                        onMoveSymbol(from, index);
                        this.openTokenPopover(index);
                      }
                    }}
                    onDragEnd={() =>
                      this.setState({ dragIndex: null, dragOverIndex: null })
                    }
                  >
                    {!simpleBar && <span
                      className="SymbolOutput__tokenIndex"
                      aria-hidden="true"
                    >
                      {index + 1}
                    </span>}
                    <Symbol
                      className="SymbolOutput__symbol"
                      image={patientPicture(symbols[index])}
                      mediaType={mediaType}
                      video={video}
                      videoAutoPlay={mediaType === 'video'}
                      keyPath={keyPath}
                      label={label}
                      type={type}
                      labelpos="Below"
                      intl={intl}
                    />
                  </button>
                )
            )}
          </Scroll>
        )}

        {/* Keep the action order independent of the current sentence. */}
        <div
          className={classNames('SymbolOutput__b2Actions', 'SymbolOutput__actions', {
            'SymbolOutput__b2Actions--leftHanded': leftHanded,
            'SymbolOutput__b2Actions--large': Boolean(increaseOutputButtons)
          })}
          role="toolbar"
          aria-label="句子操作"
        >
          {actionOrder.map(action => actions[action])}
        </div>

        {showLiveModeToggle && (
          <div className="SymbolOutput__liveBar">
            <button
              type="button"
              data-testid="ime-live-mode-toggle"
              className={classNames('SymbolOutput__liveToggleBtn', {
                'is-active': Boolean(isLiveMode)
              })}
              aria-pressed={Boolean(isLiveMode)}
              onClick={onSwitchLiveMode}
            >
              <ExpressImeIcon kind="passportWrite" size={18} />
              <span>{isLiveMode ? '关闭实时打字' : '实时打字'}</span>
            </button>
          </div>
        )}

        {/* Keep the card tools below the output actions. */}
        {displayPopoverSymbol && (
          <div
            className={classNames('SymbolOutput__tokenPopover', {
              'is-closing': isPopoverClosing
            })}
            data-state={isPopoverClosing ? 'closing' : 'open'}
            aria-hidden={isPopoverClosing || undefined}
            role="region"
            aria-label="句内图卡调整顺序"
            onClick={e => e.stopPropagation()}
          >
            <span className="SymbolOutput__tokenPopInfo">
              {displayPopoverSymbol.image ? (
                <TokenPopoverImage symbol={displayPopoverSymbol} />
              ) : (
                <ExpressImeIcon kind="textCard" size={24} />
              )}
              <span>{displayPopoverSymbol.label}</span>
            </span>
            <div className="SymbolOutput__tokenPopBtns">
              <button
                type="button"
                className="SymbolOutput__popBtn"
                aria-label="左移此卡"
                disabled={isPopoverClosing || displayPopoverIndex === 0}
                onClick={() => this.handleTokenMove(-1)}
              >
                <ExpressImeIcon kind="back" size={16} />
                <span>左移</span>
              </button>
              <button
                type="button"
                className="SymbolOutput__popBtn"
                aria-label="右移此卡"
                disabled={
                  isPopoverClosing || displayPopoverIndex >= symbols.length - 1
                }
                onClick={() => this.handleTokenMove(1)}
              >
                <ExpressImeIcon kind="forward" size={16} />
                <span>右移</span>
              </button>
              <button
                type="button"
                className="SymbolOutput__popBtn SymbolOutput__popBtn--del"
                aria-label="删除此卡"
                disabled={isPopoverClosing}
                onClick={this.handleTokenDelete}
              >
                <ExpressImeIcon kind="close" size={16} />
                <span>删除</span>
              </button>
            </div>
          </div>
        )}

        {/* "⋯ 更多" Sentence Actions Bottom Sheet */}
        <BoardMotionDialog
          open={moreSheetOpen}
          onClose={() => this.setState({ moreSheetOpen: false })}
          aria-label="更多句子操作"
          TransitionComponent={SmoothBoardTransition}
          className="ExpressImeSheetDialog"
        >
          <div className={classNames('ExpressImeSheet', {
            'ExpressImeSheet--leftHanded': leftHanded
          })}>
            <div className="ExpressImeSheet__handle" aria-hidden="true" />
            <button
              type="button"
              className={classNames('ExpressImeSheetItem', {
                'ExpressImeSheetItem--highlight': Boolean(
                  highlightClarification && !isEmpty
                )
              })}
              data-clarify-highlighted={
                highlightClarification && !isEmpty ? 'true' : undefined
              }
              title={
                highlightClarification && !isEmpty
                  ? clarificationHint || undefined
                  : undefined
              }
              onClick={() => {
                this.setState({ moreSheetOpen: false });
                if (onOpenClarification) onOpenClarification('more');
              }}
            >
              <span className="ExpressImeSheetItem__lead">
                <ExpressImeIcon kind="clarifyDual" size={22} />
                <span>一起澄清（双人协同专页）</span>
              </span>
              <small>
                {highlightClarification && !isEmpty ? '建议先核对' : '全屏协同'}
              </small>
            </button>

            <button
              type="button"
              className="ExpressImeSheetItem"
              style={{ minHeight: 48 }}
              disabled={false}
              onClick={() => {
                this.setState({ moreSheetOpen: false });
                if (onOpenPassport) onOpenPassport();
              }}
            >
              <span className="ExpressImeSheetItem__lead">
                <ExpressImeIcon kind="passportCard" size={22} />
                <span>亮出沟通护照（交流名片）</span>
              </span>
              <small>请慢说 / 等我指图</small>
            </button>

            <button
              type="button"
              className="ExpressImeSheetItem"
              disabled={isEmpty}
              onClick={() => {
                this.setState({ moreSheetOpen: false });
                if (onSavePhrase) onSavePhrase();
              }}
            >
              <span className="ExpressImeSheetItem__lead">
                <ExpressImeIcon kind="star" size={22} />
                <span>收藏到常用句</span>
              </span>
              <small>永久保存</small>
            </button>

            <button
              type="button"
              className="ExpressImeSheetItem"
              disabled={isEmpty}
              onClick={this.handleImeShare}
            >
              <span className="ExpressImeSheetItem__lead">
                <ExpressImeIcon kind="shareUp" size={22} />
                <span>复制 / 分享此句</span>
              </span>
            </button>

            {showLiveModeToggle && (
              <button
                type="button"
                className="ExpressImeSheetItem"
                data-testid="ime-sheet-live-mode-toggle"
                aria-pressed={Boolean(isLiveMode)}
                onClick={() => {
                  this.setState({ moreSheetOpen: false });
                  onSwitchLiveMode();
                }}
              >
                <span className="ExpressImeSheetItem__lead">
                  <ExpressImeIcon kind="passportWrite" size={22} />
                  <span>{isLiveMode ? '关闭实时打字' : '实时打字（图卡混排）'}</span>
                </span>
                <small>{isLiveMode ? '切回纯点图' : '临时补字朗读'}</small>
              </button>
            )}

            <button
              type="button"
              className="ExpressImeSheetItem"
              disabled={!canUndoDelete}
              onClick={() => {
                this.setState({ moreSheetOpen: false });
                if (onUndoDelete) onUndoDelete();
              }}
            >
              <span className="ExpressImeSheetItem__lead">
                <ExpressImeIcon kind="undo" size={22} />
                <span>撤销上一次删除</span>
              </span>
              <small>
                {canUndoDelete
                  ? `可恢复 ${undoCount || 1} 次`
                  : '暂无可撤销'}
              </small>
            </button>

            <button
              type="button"
              className="ExpressImeModalBtn"
              onClick={() => this.setState({ moreSheetOpen: false })}
            >
              <ExpressImeIcon kind="close" size={20} />
              <span>取消</span>
            </button>
          </div>
        </BoardMotionDialog>

        {this.renderClearDialog(onClearClick)}
      </div>
    );
  }

  render() {
    if (this.props.imeLayout) {
      return this.renderImeLayout();
    }

    const {
      imeLayout,
      intl,
      isSpeaking,
      isScannerActive,
      onDeactivateScanner,
      onStop,
      onMoveSymbol,
      onOpenEmergency,
      onOpenFullShow,
      onOpenClarification,
      onOpenPassport,
      onSavePhrase,
      onSwitchToReceive,
      onNotify,
      undoCount,
      onBackspaceClick,
      onClearClick,
      onPlay,
      onUndoDelete,
      canUndoDelete,
      onCopyClick,
      onSharePhrase,
      onRemoveClick,
      onSwitchLiveMode,
      onWriteSymbol,
      symbols,
      navigationSettings,
      isLiveMode,
      increaseOutputButtons,
      phrase,
      highlightClarification,
      clarificationHint,
      ...other
    } = this.props;

    const isEmpty =
      !symbols.length ||
      (symbols.length === 1 && symbols[0].type === 'live' && !symbols[0].label);
    const removeButtonStyle = {
      visibility: navigationSettings.removeOutputActive ? 'visible' : 'hidden'
    };
    const controlClass = increaseOutputButtons ? 'Output__button__lg' : 'Output__button__sm';
    const iconClass = increaseOutputButtons ? 'Output__icon__lg' : 'Output__icon__sm';
    const playLabel = intl.formatMessage(messages.outputPlay);
    return (
      <div className="SymbolOutput">
        <Scroll scrollContainerReference={this.scrollContainerRef} {...other}>
          {symbols.map(
            ({ image, label, type, keyPath, mediaType, video }, index) => (
              <div
                className={
                  type === 'live'
                    ? 'LiveSymbolOutput__value'
                    : 'SymbolOutput__value'
                }
                data-just-added={this.state.addedIndex === index || undefined}
                key={index}
              >
                <Symbol
                  className="SymbolOutput__symbol"
                  image={image}
                  mediaType={mediaType}
                  video={video}
                  videoAutoPlay={mediaType === 'video'}
                  keyPath={keyPath}
                  label={label}
                  type={type}
                  labelpos="Below"
                  onWrite={onWriteSymbol(index)}
                  intl={intl}
                />
                <div className="SymbolOutput__value__IconButton">
                  <IconButton
                    color="inherit"
                    size="small"
                    aria-label={
                      typeof label === 'string' && label.trim()
                        ? intl.formatMessage(messages.outputRemoveCard, {
                            label: label.trim()
                          })
                        : intl.formatMessage(messages.outputRemoveCardAt, {
                            position: index + 1
                          })
                    }
                    onClick={onRemoveClick(index)}
                    disabled={!navigationSettings.removeOutputActive}
                    style={removeButtonStyle}
                  >
                    <ClearIcon />
                  </IconButton>
                </div>
              </div>
            )
          )}
        </Scroll>
        <div className="SymbolOutput__actions">
          {onPlay && (
            <Scannable disabled={isEmpty}>
              <IconButton
                aria-label={playLabel}
                className={
                  increaseOutputButtons
                    ? 'Output__button__lg'
                    : 'Output__button__sm'
                }
                color="inherit"
                disabled={isEmpty}
                onClick={onPlay}
              >
                <VolumeUpIcon
                  className={
                    increaseOutputButtons
                      ? 'Output__icon__lg'
                      : 'Output__icon__sm'
                  }
                />
                <span className="SymbolOutput__actionLabel">{playLabel}</span>
              </IconButton>
            </Scannable>
          )}
          {onOpenFullShow && (
            <Scannable disabled={isEmpty}>
              <IconButton
                aria-label="全屏给对方看"
                className={controlClass}
                color="inherit"
                disabled={isEmpty}
                onClick={onOpenFullShow}
              >
                <ExpressImeIcon kind="fullShow" size={32} />
              </IconButton>
            </Scannable>
          )}
          <Scannable disabled={!canUndoDelete}>
            <IconButton
              aria-label={intl.formatMessage(messages.undoDeletion)}
              className={controlClass}
              color="inherit"
              disabled={!canUndoDelete}
              onClick={onUndoDelete}
            >
              <UndoIcon className={iconClass} />
              <span className="SymbolOutput__actionLabel">
                {intl.formatMessage(messages.undoDeletion)}
              </span>
            </IconButton>
          </Scannable>
          {navigationSettings.shareShowActive && (
            <PhraseShare
              label={intl.formatMessage(messages.share)}
              onShareClick={this.handleDirectShare}
              onNotify={onNotify}
              phrase={this.props.phrase}
              disabled={isEmpty}
              increaseOutputButtons={increaseOutputButtons}
            />
          )}

          {!navigationSettings.removeOutputActive && (
            <BackspaceButton
              label={intl.formatMessage(messages.outputBackspace)}
              color="inherit"
              onClick={onBackspaceClick}
              disabled={isEmpty}
              increaseOutputButtons={increaseOutputButtons}
            />
          )}
          <div
            className={
              increaseOutputButtons
                ? 'SymbolOutput__right__btns__lg'
                : 'SymbolOutput__right__btns'
            }
          >
            {navigationSettings.liveMode && (
              <FormControlLabel
                value="bottom"
                className={increaseOutputButtons ? 'Live__switch_lg' : null}
                control={
                  <Switch
                    size="small"
                    checked={isLiveMode}
                    color="primary"
                    onChange={onSwitchLiveMode}
                  />
                }
                label={intl.formatMessage(messages.live)}
                labelPlacement="bottom"
              />
            )}
            <ClearButton
              label={intl.formatMessage(messages.outputClear)}
              color="inherit"
              onClick={() => this.setState({ confirmClear: true })}
              disabled={isEmpty}
              increaseOutputButtons={increaseOutputButtons}
            />
          </div>
        </div>
        {this.renderClearDialog(onClearClick)}
      </div>
    );
  }
}

export default injectIntl(SymbolOutput);
