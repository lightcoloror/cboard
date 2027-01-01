import React, { Component } from 'react';
import { cancelSpeech } from '../../providers/SpeechProvider/SpeechProvider.actions';
import { connect } from 'react-redux';
import { PropTypes } from 'prop-types';

import SettingsComponent from './Settings.component';
import { logout } from '../Account/Login/Login.actions';
import { getUser, isLogged } from '../App/App.selectors';
import { injectIntl, intlShape } from 'react-intl';
import {
  disableTour,
  updateDisplaySettings,
  updateNavigationSettings
} from '../../components/App/App.actions';
import {
  activateScanner,
  deactivateScanner,
  updateScannerSettings
} from '../../providers/ScannerProvider/ScannerProvider.actions';
import { changeLiveMode, updateBoard } from '../Board/Board.actions';

export class SettingsContainer extends Component {
  static propTypes = {
    intl: intlShape.isRequired,
    isLogged: PropTypes.bool.isRequired,
    user: PropTypes.object,
    logout: PropTypes.func.isRequired,
    isDownloadingLang: PropTypes.bool,
    isInFreeCountry: PropTypes.bool,
    displaySettings: PropTypes.object,
    navigationSettings: PropTypes.object,
    scannerSettings: PropTypes.object,
    isLiveMode: PropTypes.bool,
    activeBoard: PropTypes.object,
    updateDisplaySettings: PropTypes.func,
    updateNavigationSettings: PropTypes.func,
    activateScanner: PropTypes.func,
    deactivateScanner: PropTypes.func,
    updateScannerSettings: PropTypes.func,
    changeLiveMode: PropTypes.func,
    updateBoard: PropTypes.func
  };

  render() {
    return <SettingsComponent {...this.props} />;
  }
}

const mapStateToProps = state => {
  const boards = state.board?.boards || [];
  const activeBoardId = state.board?.activeBoardId;
  const activeBoard =
    boards.find(board => board && board.id === activeBoardId) || null;
  return {
    boards,
    isLogged: isLogged(state),
    user: getUser(state),
    isSettingsTourEnabled: state.app.liveHelp.isSettingsTourEnabled,
    isDownloadingLang: state.language.downloadingLang.isdownloading,
    isInFreeCountry: state.subscription.isInFreeCountry,
    displaySettings: state.app.displaySettings || {},
    navigationSettings: state.app.navigationSettings || {},
    scannerSettings: state.scanner || {
      active: false,
      delay: 2000,
      strategy: 'automatic'
    },
    isLiveMode: Boolean(state.board?.isLiveMode),
    activeBoard
  };
};

const mapDispatchToProps = {
  cancelSpeech,
  logout,
  disableTour,
  updateDisplaySettings,
  updateNavigationSettings,
  activateScanner,
  deactivateScanner,
  updateScannerSettings,
  changeLiveMode,
  updateBoard
};

export default connect(
  mapStateToProps,
  mapDispatchToProps
)(injectIntl(SettingsContainer));
