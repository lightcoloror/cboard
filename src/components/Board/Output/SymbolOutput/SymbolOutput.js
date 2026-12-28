import ActionScene from '../../ActionScene';
import { patientPicture } from '../../BoardTour/patientPictures';
import React, { PureComponent } from 'react';
import PropTypes from 'prop-types';
import classNames from 'classnames';

import Button from '@material-ui/core/Button';
import Dialog from '@material-ui/core/Dialog';
import BoardMotionDialog, { instantBoardDialog } from '../../BoardMotionDialog';
import DialogActions from '@material-ui/core/DialogActions';
import DialogTitle from '@material-ui/core/DialogTitle';
import ClearIcon from '@material-ui/icons/Clear';
import IconButton from '@material-ui/core/IconButton';
import FormControlLabel from '@material-ui/core/FormControlLabel';
import Switch from '@material-ui/core/Switch';
import Tooltip from '@material-ui/core/Tooltip';
import VolumeUpIcon from '@material-ui/icons/VolumeUp';
import UndoIcon from '@material-ui/icons/Undo';
import { Scannable } from 'react-scannable';

import Symbol from '../../Symbol';
import ExpressImeIcon from '../../ExpressImeIcons';
import BackspaceButton from './BackspaceButton';
import ClearButton from './ClearButton';
import messages from '../../Board.messages';
import PhraseShare from '../PhraseShare';
import {
  normalizeSharePhraseText,
  shareExpressionPhrase
} from '../../../../common/communicationSupport/shareExpressionPhrase';
import Scroll from './Scroll';
import './SymbolOutput.css';
import { injectIntl } from 'react-intl';

class SymbolOutput extends PureComponent {
  constructor(props) {
    super(props);
    this.scrollContainerRef = React.createRef();
    this.isSharingPhrase = false;
    this.state = {
      confirmClear: false,
      moreSheetOpen: false,
      selectedIndex: null,
      dragIndex: null,
      dragOverIndex: null,
      previousSymbols: props.symbols
    };
  }

  static getDerivedStateFromProps({ symbols }, { previousSymbols, selectedIndex }) {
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
    this.setState({ selectedIndex: null });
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
    if (this.props.imeLayout && typeof document !== 'undefined') {
      document.addEventListener('click', this.handleDocumentClick);
    }
  }

  componentDidUpdate(prevProps) {
    this.bindTokenTouchMove();
    if (prevProps.symbols !== this.props.symbols) this.cancelTokenTouch();
    const { symbols, imeLayout } = this.props;
    if (prevProps.symbols.length < symbols.length) this.scrollToLastSymbol();
    if (!prevProps.imeLayout && imeLayout && typeof document !== 'undefined') {
      document.addEventListener('click', this.handleDocumentClick);
    } else if (
      prevProps.imeLayout &&
      !imeLayout &&
      typeof document !== 'undefined'
    ) {
      document.removeEventListener('click', this.handleDocumentClick);
    }
  }

  componentWillUnmount() {
    clearTimeout(this.tokenHoldTimer);
    this.tokenScrollNode?.removeEventListener('touchmove', this.moveTokenTouch);
    if (typeof document !== 'undefined') {
      document.removeEventListener('click', this.handleDocumentClick);
    }
  }

  handleDocumentClick = event => {
    if (this.state.selectedIndex === null) return;
    const target = event.target;
    if (
      target?.closest?.('.SymbolOutput__tokenPopover') ||
      target?.closest?.('.SymbolOutput__imeToken')
    ) {
      return;
    }
    this.setState({ selectedIndex: null });
  };

  handleTokenSelect = (index, event) => {
    if (event) event.stopPropagation();
    this.setState(prev => ({
      selectedIndex: prev.selectedIndex === index ? null : index
    }));
  };

  bindTokenTouchMove = () => {
    const element = this.props.imeLayout ? this.scrollContainerRef.current : null;
    if (this.tokenScrollNode === element) return;
    this.tokenScrollNode?.removeEventListener('touchmove', this.moveTokenTouch);
    this.tokenScrollNode = element;
    element?.addEventListener('touchmove', this.moveTokenTouch, { passive: false });
  };

  startTokenTouch = (event, index) => {
    this.cancelTokenTouch();
    if (event.touches.length !== 1) return;
    const { identifier, clientX, clientY } = event.touches[0];
    const drag = { index, identifier, clientX, clientY, to: index, active: false };
    this.tokenTouch = drag;
    this.tokenHoldTimer = setTimeout(() => {
      if (this.tokenTouch !== drag) return;
      drag.active = true;
      this.setState({ dragIndex: index, dragOverIndex: index });
    }, 280);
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
    const target = document.elementFromPoint(point.clientX, point.clientY)
      ?.closest('.SymbolOutput__imeToken');
    const index = target && this.tokenScrollNode?.contains(target)
      ? Number(target.dataset.tokenIndex)
      : null;
    drag.to = index;
    if (index !== this.state.dragOverIndex) this.setState({ dragOverIndex: index });
  };

  endTokenTouch = event => {
    const drag = this.tokenTouch;
    this.cancelTokenTouch();
    if (!drag?.active) return;
    if (event.cancelable) event.preventDefault();
    if (event.cancelable && Number.isInteger(drag.to) && drag.to !== drag.index &&
        this.props.onMoveSymbol) {
      this.props.onMoveSymbol(drag.index, drag.to);
      this.setState({ selectedIndex: drag.to });
    }
  };

  cancelTokenTouch = () => {
    clearTimeout(this.tokenHoldTimer);
    const drag = this.tokenTouch;
    this.tokenTouch = null;
    if (drag?.active) this.resetTokenDrag();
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
      this.setState({ selectedIndex: targetIndex });
    }
  };

  handleTokenDelete = () => {
    const { selectedIndex } = this.state;
    const { symbols, onRemoveClick, onNotify } = this.props;
    if (!Number.isInteger(selectedIndex) || !symbols[selectedIndex]) return;
    const removedLabel = symbols[selectedIndex].label || '';
    const handler = onRemoveClick && onRemoveClick(selectedIndex);
    this.setState({ selectedIndex: null });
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

  runPhraseShare = async () => {
    if (this.isSharingPhrase) return null;
    const { onSharePhrase, onNotify } = this.props;
    const resolvedPhrase = this.resolvePhraseText();
    this.isSharingPhrase = true;
    try {
      if (typeof onSharePhrase === 'function') {
        return await onSharePhrase(resolvedPhrase);
      }
      const result = await shareExpressionPhrase(resolvedPhrase);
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
    return this.runPhraseShare();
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
      onOpenCandidates,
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
    const isEmpty = !symbols.length || !hasMeaningfulSymbols;
    const activeStop = Boolean(isSpeaking || (isScannerActive && isEmpty));
    const { selectedIndex, dragIndex, dragOverIndex, moreSheetOpen } = this.state;
    const selectedSymbol =
      Number.isInteger(selectedIndex) && symbols[selectedIndex]
        ? symbols[selectedIndex]
        : null;

    const speakAriaLabel =
      isSpeaking && isScannerActive
        ? '停止播报和扫描'
        : isSpeaking
        ? '停止播报'
        : isScannerActive && isEmpty
        ? '停止扫描'
        : '播报当前句';

    const actions = {
      emergency: (
        <Scannable key="emergency">
          <button
            type="button"
            className="SymbolOutput__b2Btn SymbolOutput__b2Btn--sos"
            aria-label="紧急求助"
            onClick={() => onOpenEmergency && onOpenEmergency()}
          >
            <ExpressImeIcon kind="sosBell" size={22} />
            <span>求助</span>
          </button>
        </Scannable>
      ),
      playback: (
        <Scannable key="playback">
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
        <Scannable key="show">
          <button
            type="button"
            className="SymbolOutput__b2Btn SymbolOutput__b2Btn--show"
            aria-label="全屏给对方看"
            disabled={isEmpty}
            onClick={() => !isEmpty && onOpenFullShow && onOpenFullShow()}
          >
            <ExpressImeIcon kind="fullShow" size={22} />
            <span>给TA看</span>
          </button>
        </Scannable>
      ),
      undo: (
        <Scannable key="undo">
          <button type="button" className="SymbolOutput__b2Btn SymbolOutput__b2Btn--undo"
            aria-label="撤销删除" onClick={onUndoDelete}>
            <ExpressImeIcon kind="undo" size={34} /><span>撤销</span>
          </button>
        </Scannable>
      ),
      backspace: (
        <Scannable key="backspace">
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
      more: (
        <Scannable key="more">
          <button
            type="button"
            className="SymbolOutput__b2Btn SymbolOutput__b2Btn--more"
            aria-label="更多句子操作"
            data-clarify-hint={
              highlightClarification && !isEmpty ? 'true' : undefined
            }
            onClick={() => this.setState({ moreSheetOpen: true })}
          >
            <ExpressImeIcon kind={simpleBar ? 'clarifyDual' : 'moreDots'} size={22} />
            <span>{simpleBar ? '核对' : '更多'}</span>
            {!simpleBar && highlightClarification && !isEmpty && (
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
    let actionOrder = leftHanded
      ? ['playback', 'emergency', 'more', 'backspace', 'show']
      : ['emergency', 'playback', 'show', 'backspace', 'more'];
    if (simpleBar) {
      actionOrder = [];
      if (!isEmpty || activeStop) actionOrder.push('playback');
      if (!isEmpty) actionOrder.push('backspace');
      if (canUndoDelete) actionOrder.push('undo');
      if (highlightClarification && !isEmpty) actionOrder.push('more');
    }

    return (
      <div className={classNames('SymbolOutput SymbolOutput--ime', {
        'SymbolOutput--plain': simpleBar,
        'SymbolOutput--plainLeft': simpleBar && leftHanded
      })}>
        {isEmpty && simpleBar && !symbols.length ? null : isEmpty && canUndoDelete ? (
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
                <strong>点下方图卡拼句子</strong>
                <span>选好后可播报或全屏看</span>
              </div>
            </div>
            {onSwitchToReceive && (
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
                      this.state.addedIndex === index || undefined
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
                        this.setState({ selectedIndex: index });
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

        {/* B2: Permanent 56px Sticky 5-Key Row (all >= 48px high, 0 clipping at 360px/375px) */}
        <div
          className={classNames('SymbolOutput__b2Actions', 'SymbolOutput__actions', {
            'SymbolOutput__b2Actions--leftHanded': leftHanded
          })}
          role="toolbar"
          hidden={!actionOrder.length}
          aria-label={simpleBar ? '句子操作' : '固定五键操作行'}
        >
          {actionOrder.map(action => actions[action])}
        </div>

        {/* Non-occluding Inline Reorder Bar BELOW B2 (zero overlap on B2 5 keys!) */}
        {selectedSymbol && (
          <div
            className="SymbolOutput__tokenPopover"
            role="region"
            aria-label="句内图卡调整顺序"
            onClick={e => e.stopPropagation()}
          >
            <span className="SymbolOutput__tokenPopInfo">
              {selectedSymbol.image ? (
                <img src={selectedSymbol.image} alt="" />
              ) : (
                <ExpressImeIcon kind="textCard" size={24} />
              )}
              <span>{selectedSymbol.label}</span>
            </span>
            <div className="SymbolOutput__tokenPopBtns">
              <button
                type="button"
                className="SymbolOutput__popBtn"
                aria-label="左移此卡"
                disabled={selectedIndex === 0}
                onClick={() => this.handleTokenMove(-1)}
              >
                <ExpressImeIcon kind="back" size={16} />
                <span>左移</span>
              </button>
              <button
                type="button"
                className="SymbolOutput__popBtn"
                aria-label="右移此卡"
                disabled={selectedIndex >= symbols.length - 1}
                onClick={() => this.handleTokenMove(1)}
              >
                <ExpressImeIcon kind="forward" size={16} />
                <span>右移</span>
              </button>
              <button
                type="button"
                className="SymbolOutput__popBtn SymbolOutput__popBtn--del"
                aria-label="删除此卡"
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
          className="ExpressImeSheetDialog"
        >
          <div className={classNames('ExpressImeSheet', {
            'ExpressImeSheet--leftHanded': leftHanded
          })}>
            <div className="ExpressImeSheet__handle" aria-hidden="true" />
            <button
              type="button"
              className="ExpressImeSheetItem ExpressImeSheetItem--highlight"
              disabled={isEmpty}
              onClick={() => {
                this.setState({ moreSheetOpen: false });
                if (onOpenCandidates) onOpenCandidates();
              }}
            >
              <span className="ExpressImeSheetItem__lead">
                <ExpressImeIcon kind="spark" size={22} />
                <span>整理成一句话（候选句播报）</span>
              </span>
              <small>2–3 句选播</small>
            </button>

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
              <small>复制与系统分享</small>
            </button>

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
              className="ExpressImeSheetItem ExpressImeSheetItem--danger"
              disabled={isEmpty}
              onClick={() =>
                this.setState({ moreSheetOpen: false, confirmClear: true })
              }
            >
              <span className="ExpressImeSheetItem__lead">
                <ExpressImeIcon kind="trash" size={22} />
                <span>清空整句话…</span>
              </span>
              <small>二次确认</small>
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
      onOpenCandidates,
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

    const clearButtonStyle = {
      visibility: symbols.length ? 'visible' : 'hidden'
    };

    const copyButtonStyle = {
      visibility: symbols.length ? 'visible' : 'hidden'
    };

    const removeButtonStyle = {
      visibility: navigationSettings.removeOutputActive ? 'visible' : 'hidden'
    };

    const backspaceButtonStyle = {
      visibility: navigationSettings.removeOutputActive ? 'hidden' : 'visible'
    };

    if (!symbols.length && !canUndoDelete) return null;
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
          {onPlay && symbols.length > 0 && (
            <Scannable>
              <IconButton
                aria-label={playLabel}
                className={
                  increaseOutputButtons
                    ? 'Output__button__lg'
                    : 'Output__button__sm'
                }
                color="inherit"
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
          {canUndoDelete && (
            <Scannable>
              <Tooltip
                placement="bottom"
                title={intl.formatMessage(messages.undoDeletion)}
              >
                <IconButton
                  aria-label={intl.formatMessage(messages.undoDeletion)}
                  className={
                    increaseOutputButtons
                      ? 'Output__button__lg'
                      : 'Output__button__sm'
                  }
                  color="inherit"
                  onClick={onUndoDelete}
                >
                  <UndoIcon
                    className={
                      increaseOutputButtons
                        ? 'Output__icon__lg'
                        : 'Output__icon__sm'
                    }
                  />
                  <span className="SymbolOutput__actionLabel">
                    {intl.formatMessage(messages.undoDeletion)}
                  </span>
                </IconButton>
              </Tooltip>
            </Scannable>
          )}
          {navigationSettings.shareShowActive && (
            <PhraseShare
              label={intl.formatMessage(messages.share)}
              onShareClick={this.handleDirectShare}
              onNotify={onNotify}
              phrase={this.props.phrase}
              style={copyButtonStyle}
              hidden={!symbols.length}
              increaseOutputButtons={increaseOutputButtons}
            />
          )}

          {symbols.length > 0 && !navigationSettings.removeOutputActive && (
            <BackspaceButton
              label={intl.formatMessage(messages.outputBackspace)}
              color="inherit"
              onClick={onBackspaceClick}
              style={backspaceButtonStyle}
              hidden={navigationSettings.removeOutputActive}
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
              style={clearButtonStyle}
              hidden={!symbols.length}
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
