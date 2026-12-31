import React, { Component } from 'react';
import PropTypes from 'prop-types';
import { connect } from 'react-redux';
import { FormattedMessage, injectIntl } from 'react-intl';
import { withStyles } from '@material-ui/core/styles';
import Button from '@material-ui/core/Button';
import Link from '@material-ui/core/Link';
import CloseIcon from '@material-ui/icons/Close';
import IconButton from '../UI/IconButton';

import messages from './WelcomeScreen.messages';
import { getProductLinks } from '../../productLinks';
import { finishFirstVisit } from '../App/App.actions';
import Login from '../Account/Login';
import SignUp from '../Account/SignUp';
import ResetPassword from '../Account/ResetPassword';
import './WelcomeScreen.css';
import {
  isCordova,
  isAndroid,
  isIOS,
  manageKeyboardEvents
} from '../../cordova-util';

// Cordova path cannot be absolute
const backgroundImage = isCordova()
  ? './images/bg/waves.png'
  : '/images/bg/waves.png';

const styles = theme => ({
  root: {},
  WelcomeScreen: {
    height: '100%',
    boxSizing: 'border-box',
    padding: 'clamp(12px, 4vw, 24px)',
    position: 'relative',
    color: '#eceff1',
    overflow: 'auto',
    background: `url(${backgroundImage}) no-repeat center center, linear-gradient(to right, #2d16ba, #5933b2)`,
    backgroundSize: 'cover'
  }
});

export class WelcomeScreen extends Component {
  state = {
    activeView: '',
    keyboard: { isKeyboardOpen: false, keyboardHeight: undefined },
    dialogWithKeyboardStyle: {
      dialogStyle: {},
      dialogContentStyle: {}
    }
  };

  static propTypes = {
    finishFirstVisit: PropTypes.func.isRequired,
    heading: PropTypes.string,
    text: PropTypes.string,
    onClose: PropTypes.func,
    classes: PropTypes.object.isRequired
  };

  handleKeyboardDidShow = event => {
    this.setState({
      keyboard: { isKeyboardOpen: true, keyboardHeight: event.keyboardHeight }
    });
  };

  handleKeyboardDidHide = () => {
    this.setState({
      keyboard: { isKeyboardOpen: false, keyboardHeight: null }
    });
  };

  handleActiveView = activeView => {
    this.setState({
      activeView
    });
  };

  onResetPasswordClick = () => {
    this.resetActiveView();
    this.handleActiveView('forgot');
  };

  resetActiveView = () => {
    this.setState({
      activeView: ''
    });
  };

  updateDialogStyle() {
    if (!(isAndroid() || isIOS())) return;
    const { isKeyboardOpen, keyboardHeight } = this.state.keyboard;
    if (isKeyboardOpen) {
      const KEYBOARD_MARGIN_TOP = 30;
      const DEFAULT_KEYBOARD_SPACE = 310;
      const keyboardSpace = keyboardHeight
        ? keyboardHeight + KEYBOARD_MARGIN_TOP
        : DEFAULT_KEYBOARD_SPACE;
      return {
        dialogStyle: {
          marginBottom: `${keyboardSpace}px`
        },
        dialogContentStyle: {
          maxHeight: `calc(92vh - ${keyboardSpace}px)`,
          overflow: 'scroll'
        }
      };
    }
    return null;
  }

  componentDidUpdate(prevProps, prevState) {
    if (!(isAndroid() || isIOS())) return;
    const { isKeyboardOpen: wasKeyboardOpen } = prevState.keyboard;
    const { isKeyboardOpen } = this.state.keyboard;
    if (wasKeyboardOpen !== isKeyboardOpen) {
      this.setState({
        dialogWithKeyboardStyle: this.updateDialogStyle()
      });
    }
  }

  componentDidMount() {
    if (!(isAndroid() || isIOS())) return;
    manageKeyboardEvents({
      onShow: this.handleKeyboardDidShow,
      onHide: this.handleKeyboardDidHide
    });
  }
  componentWillUnmount() {
    if (!(isAndroid() || isIOS())) return;
    manageKeyboardEvents({
      onShow: this.handleKeyboardDidShow,
      onHide: this.handleKeyboardDidHide,
      removeEvent: true
    });
  }

  render() {
    const productLinks = getProductLinks();
    const { finishFirstVisit, onClose, classes } = this.props;
    const { activeView, dialogWithKeyboardStyle } = this.state;
    const cloudTrialEnabled =
      process.env.REACT_APP_TUYUJIA_CLOUD_TRIAL === 'true';

    return (
      <div className={classes.WelcomeScreen}>
        <div className="WelcomeScreen__container">
          {onClose && !cloudTrialEnabled && (
            <IconButton label="close" onClick={onClose}>
              <CloseIcon />
            </IconButton>
          )}
          <h1 className="WelcomeScreen__logo">图语家</h1>
          {cloudTrialEnabled && (
            <div
              className="WelcomeScreen__cloud-trial"
              role="note"
              aria-label="图语家云端受限试用说明"
            >
              <strong>图语家 · 云端受限试用</strong>
              <p>
                本试用仅使用专用测试账号和合成资料。仅开放已有账号登录；不提供注册或
                Google、Facebook、Apple
                登录。也可选择“本地使用（下次再说）”继续使用本地功能。
              </p>
            </div>
          )}
          <footer className="WelcomeScreen__footer">
            <Button
              className="WelcomeScreen__button WelcomeScreen__button--login"
              variant="contained"
              onClick={() => this.handleActiveView('login')}
            >
              <FormattedMessage {...messages.login} />
            </Button>
            {!cloudTrialEnabled && (
              <Button
                className="WelcomeScreen__button WelcomeScreen__button--signup"
                variant="contained"
                color="primary"
                onClick={() => this.handleActiveView('signup')}
              >
                <FormattedMessage {...messages.signUp} />
              </Button>
            )}

            {cloudTrialEnabled ? (
              <Button
                className="WelcomeScreen__button WelcomeScreen__button--skip"
                onClick={onClose || finishFirstVisit}
              >
                本地使用（下次再说）
              </Button>
            ) : (
              !onClose && (
                <Button
                  className="WelcomeScreen__button WelcomeScreen__button--skip"
                  onClick={finishFirstVisit}
                >
                  <FormattedMessage {...messages.skipForNow} />
                </Button>
              )
            )}
          </footer>
          {!cloudTrialEnabled && (
            <div className="WelcomeScreen__links">
              <Link
                href={productLinks.privacy || undefined}
                aria-disabled={!productLinks.privacy}
                target="_blank"
                rel="noopener noreferrer"
                color="inherit"
              >
                <FormattedMessage {...messages.privacy} />
              </Link>
              <Link
                href={productLinks.terms || undefined}
                aria-disabled={!productLinks.terms}
                target="_blank"
                rel="noopener noreferrer"
                color="inherit"
              >
                <FormattedMessage {...messages.terms} />
              </Link>
            </div>
          )}
        </div>
        <Login
          isDialogOpen={activeView === 'login'}
          onResetPasswordClick={this.onResetPasswordClick}
          onClose={this.resetActiveView}
          dialogWithKeyboardStyle={dialogWithKeyboardStyle}
        />
        <ResetPassword
          isDialogOpen={activeView === 'forgot'}
          onClose={this.resetActiveView}
        />
        <SignUp
          isDialogOpen={activeView === 'signup'}
          onClose={this.resetActiveView}
          dialogWithKeyboardStyle={dialogWithKeyboardStyle}
        />
      </div>
    );
  }
}

const mapDispatchToProps = {
  finishFirstVisit
};

export default connect(
  null,
  mapDispatchToProps
)(injectIntl(withStyles(styles, { withTheme: true })(WelcomeScreen)));
