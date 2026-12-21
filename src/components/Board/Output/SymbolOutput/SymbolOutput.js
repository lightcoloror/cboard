import React, { PureComponent } from 'react';
import PropTypes from 'prop-types';

import Button from '@material-ui/core/Button';
import Dialog from '@material-ui/core/Dialog';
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
import BackspaceButton from './BackspaceButton';
import ClearButton from './ClearButton';
import messages from '../../Board.messages';
import PhraseShare from '../PhraseShare';
import Scroll from './Scroll';
import './SymbolOutput.css';
import { injectIntl } from 'react-intl';

class SymbolOutput extends PureComponent {
  constructor(props) {
    super(props);
    this.scrollContainerRef = React.createRef();
    this.state = {
      openPhraseShareDialog: false,
      confirmClear: false,
      previousSymbols: props.symbols
    };
  }

  static getDerivedStateFromProps({ symbols }, { previousSymbols }) {
    if (symbols === previousSymbols) return null;
    const last = symbols[symbols.length - 1];
    return {
      previousSymbols: symbols,
      confirmClear: false,
      addedIndex:
        symbols.length > previousSymbols.length && last.type !== 'live'
          ? symbols.length - 1
          : undefined
    };
  }

  onShareClick = () => {
    this.setState({ openPhraseShareDialog: true });
  };

  onShareClose = () => {
    this.setState({ openPhraseShareDialog: false });
  };

  closeClearConfirmation = () => this.setState({ confirmClear: false });

  confirmClear = onClearClick => {
    if (!this.state.confirmClear || !this.props.symbols.length) return;
    this.closeClearConfirmation();
    onClearClick();
  };

  static propTypes = {
    /**
     * Symbols to output
     */
    symbols: PropTypes.arrayOf(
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

  static defaultProps = {
    symbols: []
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
    this.scrollToLastSymbol();
  }

  componentDidUpdate(prevProps) {
    const { symbols } = this.props;
    if (prevProps.symbols.length < symbols.length) this.scrollToLastSymbol();
  }

  render() {
    const {
      intl,
      onBackspaceClick,
      onClearClick,
      onPlay,
      onUndoDelete,
      canUndoDelete,
      getPhraseToShare,
      onCopyClick,
      onRemoveClick,
      onSwitchLiveMode,
      onWriteSymbol,
      symbols,
      navigationSettings,
      phrase,
      isLiveMode,
      increaseOutputButtons,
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
                        ? intl.formatMessage(messages.outputRemoveCard, { label: label.trim() })
                        : intl.formatMessage(messages.outputRemoveCardAt, { position: index + 1 })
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
                className={increaseOutputButtons ? 'Output__button__lg' : 'Output__button__sm'}
                color="inherit"
                onClick={onPlay}
              >
                <VolumeUpIcon className={increaseOutputButtons ? 'Output__icon__lg' : 'Output__icon__sm'} />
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
              intl={this.props.intl}
              onShareClick={this.onShareClick}
              onShareClose={this.onShareClose}
              publishBoard={this.publishBoard}
              onCopyPhrase={onCopyClick}
              open={this.state.openPhraseShareDialog}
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
        <Dialog open={this.state.confirmClear} onClose={this.closeClearConfirmation}
          aria-labelledby="output-clear-confirmation-title">
          <DialogTitle id="output-clear-confirmation-title">
            {intl.formatMessage(messages.outputClearQuestion)}
          </DialogTitle>
          <DialogActions>
            <Scannable>
              <Button autoFocus onClick={this.closeClearConfirmation} style={{ minHeight: 48 }}>
                {intl.formatMessage(messages.outputKeepSentence)}
              </Button>
            </Scannable>
            <Scannable>
              <Button color="secondary" variant="contained" onClick={() => this.confirmClear(onClearClick)}
                style={{ minHeight: 48 }}>
                {intl.formatMessage(messages.outputConfirmClear)}
              </Button>
            </Scannable>
          </DialogActions>
        </Dialog>
      </div>
    );
  }
}

export default injectIntl(SymbolOutput);
