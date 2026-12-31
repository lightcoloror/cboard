import React, { PureComponent } from 'react';
import { legacyServicesEnabled } from '../../legacyServices';
import { getProductLinks } from '../../productLinks';
import PropTypes from 'prop-types';
import { FormattedMessage, intlShape } from 'react-intl';
import { Link } from 'react-router-dom';
import Button from '@material-ui/core/Button';
import LanguageIcon from '@material-ui/icons/Language';
import RecordVoiceOverIcon from '@material-ui/icons/RecordVoiceOver';
import InfoOutlinedIcon from '@material-ui/icons/InfoOutlined';
import CloudDownloadIcon from '@material-ui/icons/CloudDownload';
import CloudUploadIcon from '@material-ui/icons/CloudUpload';
import VisibilityIcon from '@material-ui/icons/Visibility';
import ScanningIcon from '@material-ui/icons/CenterFocusStrong';
import NavigationIcon from '@material-ui/icons/ChevronRight';
import FeedbackIcon from '@material-ui/icons/Feedback';
import PersonIcon from '@material-ui/icons/Person';
import MonetizationOnIcon from '@material-ui/icons/MonetizationOn';
import HelpIcon from '@material-ui/icons/Help';
import IconButton from '../UI/IconButton';
import LiveHelpIcon from '@material-ui/icons/LiveHelp';
import SymbolsIcon from '@material-ui/icons/EmojiSymbols';
import ChatIcon from '@material-ui/icons/Chat';
import PrintBoardButton from '../UI/PrintBoardButton';

import messages from './Settings.messages';
import SettingsSection from './SettingsSection.component';
import ReceiverSettings from './ReceiverSettings.component';
import EmergencyCustomSlotSettings from './EmergencyCustomSlotSettings.component';
import FullScreenDialog from '../UI/FullScreenDialog';
import Paper from '@material-ui/core/Paper';
import UserIcon from '../UI/UserIcon';
import SettingsTour from './SettingsTour.component';
import { isCordova, isAndroid } from '../../cordova-util';

import './Settings.css';
import { CircularProgress } from '@material-ui/core';

import { Adsense } from '@ctrl/react-adsense';
import {
  ADSENSE_ON_PRODUCTION,
  ADSENSE_CLIENT,
  ADD_SLOT_SETTINGS_TOP
} from '../../constants';
import { COMMUNICATION_SUPPORT_ROUTE_SEGMENTS } from '../../common/communicationSupport/legacy';
import tuyujiaMessages from './Tuyujia/Tuyujia.messages';
import {
  loadRuntimeReleaseChannel,
  RELEASE_SETTINGS_PATH,
  resolveReleaseChannel
} from './Tuyujia/releaseChannel';

const propTypes = {
  isLogged: PropTypes.bool.isRequired,
  logout: PropTypes.func.isRequired,
  user: PropTypes.object.isRequired,
  intl: intlShape.isRequired,
  isDownloadingLang: PropTypes.bool
};

export class Settings extends PureComponent {
  state = {
    releaseInfo: resolveReleaseChannel()
  };

  componentDidMount() {
    this._releaseUnmounted = false;
    const { releaseInfo } = this.state;
    if (!isCordova() && releaseInfo.source === 'default') {
      loadRuntimeReleaseChannel()
        .then(({ manifest, release }) => {
          if (!this._releaseUnmounted && manifest) {
            this.setState({ releaseInfo: release });
          }
        })
        .catch(() => {});
    }
  }

  componentWillUnmount() {
    this._releaseUnmounted = true;
  }

  getSettingsSections() {
    const { isLogged, logout, user, isInFreeCountry } = this.props;

    function handleLogOutClick() {
      if (isAndroid()) {
        window.FirebasePlugin?.unregister?.();
        window.facebookConnectPlugin.logout(
          function(msg) {
            console.log('disconnect facebook msg' + msg);
          },
          function(msg) {
            console.log('error facebook disconnect msg' + msg);
          }
        );
      }
      logout();
    }

    const peopleSettings = [
      {
        icon: (
          <div className="Settings__UserIcon__Container">
            <UserIcon link={false} accountIcon={PersonIcon} />
          </div>
        ),
        secondary: isLogged
          ? [user.name, user.phoneMasked].filter(Boolean).join(' · ')
          : null,
        text: isLogged ? messages.username : messages.guest,
        url: '/settings/people',
        rightContent: isLogged ? (
          <Button
            color="primary"
            onClick={handleLogOutClick}
            variant="outlined"
          >
            <FormattedMessage {...messages.logout} />
          </Button>
        ) : (
          <Button
            color="primary"
            variant="outlined"
            component={Link}
            to="/login-signup"
          >
            <FormattedMessage {...messages.loginSignup} />
          </Button>
        )
      }
    ];

    if (!isInFreeCountry) {
      const subscribeSection = {
        icon: <MonetizationOnIcon />,
        text: messages.subscribe,
        url: '/settings/subscribe'
      };
      peopleSettings.push(subscribeSection);
    }

    const systemSettings = [
      {
        icon: <CloudUploadIcon />,
        text: messages.export,
        url: '/settings/export',
        rightContent: <PrintBoardButton visibleLabel="打印图板" />
      },
      {
        icon: <CloudDownloadIcon />,
        text: messages.import,
        url: '/settings/import'
      },
      {
        icon: <SymbolsIcon />,
        text: messages.symbols,
        url: '/settings/symbols'
      },
    ];

    const {
      channel,
      alternateUrl,
      commit,
      hasRuntimeManifest
    } = this.state.releaseInfo;
    if (
      !isCordova() &&
      (commit || alternateUrl || channel === 'beta' || hasRuntimeManifest)
    ) {
      systemSettings.push({
        icon: <InfoOutlinedIcon />,
        text: tuyujiaMessages.releaseTitle,
        secondary: (
          <FormattedMessage
            {...(channel === 'beta'
              ? tuyujiaMessages.betaChannel
              : tuyujiaMessages.stableChannel)}
          />
        ),
        url: RELEASE_SETTINGS_PATH
      });
    }

    const family = [{
      icon: <ChatIcon />,
      text: messages.communicationSupport,
      url: `/settings/${COMMUNICATION_SUPPORT_ROUTE_SEGMENTS.default}`
    }];
    if (process.env.REACT_APP_CARE_COLLABORATION === 'true') {
      family.unshift({
        icon: <PersonIcon />,
        text: { id: 'settings.care', defaultMessage: '患者档案与家庭协作' },
        url: '/care'
      });
    }
    return [
      {
        subheader: { id: 'settings.patient', defaultMessage: '患者使用' },
        settings: [
          {
            icon: <VisibilityIcon />,
            text: messages.display,
            url: '/settings/display'
          },
          {
            icon: <ScanningIcon />,
            text: messages.scanning,
            url: '/settings/scanning'
          },
          {
            icon: <NavigationIcon />,
            text: messages.navigation,
            url: '/settings/navigation'
          },
          { icon: <RecordVoiceOverIcon />, text: messages.speech, url: '/settings/speech' },
          { icon: <LanguageIcon />, text: messages.language, url: '/settings/language' }
        ]
      },
      {
        subheader: { id: 'settings.family', defaultMessage: '家庭照护' },
        settings: family
      },
      {
        subheader: { id: 'settings.advanced', defaultMessage: '系统进阶' },
        settings: systemSettings
      },
      {
        subheader: { id: 'settings.account', defaultMessage: '账号与关于' },
        settings: [
          ...peopleSettings,
          {
            icon: <HelpIcon />,
            text: messages.userHelp,
            url: '/settings/help'
          },
          {
            icon: <InfoOutlinedIcon />,
            text: messages.about,
            url: '/settings/about'
          },
          {
            icon: <MonetizationOnIcon />,
            text: messages.donate,
            onClick: this.handleDonateClick
          },
          {
            icon: <FeedbackIcon />,
            text: messages.feedback,
            secondary: getProductLinks().support ? null : '反馈入口尚未开放',
            onClick: this.handleFeedbackClick
          }
        ].filter(item => legacyServicesEnabled || item.text !== messages.donate)
      }
    ];
  }

  handleFeedbackClick = () => {
    const { support } = getProductLinks();
    if (support) window.location.href = support;
  };
  handleDonateClick = () => {
    window.open('https://opencollective.com/cboard#backer', '_blank');
  };

  handleGoBack = () => {
    const { history, isDownloadingLang } = this.props;
    if (isDownloadingLang) return; //prevent goBack during downloading
    history.replace('/');
  };

  enableTour = () => {
    const { disableTour } = this.props;
    disableTour({ isSettingsTourEnabled: true });
  };

  AddSense = () => {
    return (
      !isCordova() && (
        <Paper className="Settings__section">
          <Adsense
            client={ADSENSE_CLIENT}
            slot={ADD_SLOT_SETTINGS_TOP}
            data-adtest={ADSENSE_ON_PRODUCTION ? 'off' : 'on'}
            format="none"
            className="adSense__marker"
          />
        </Paper>
      )
    );
  };

  render() {
    const {
      intl,
      disableTour,
      isSettingsTourEnabled,
      location,
      isDownloadingLang
    } = this.props;
    const isSettingsLocation = location.pathname === '/settings';
    return (
      <FullScreenDialog
        className="Settings"
        open
        title={<FormattedMessage {...messages.settings} />}
        onClose={this.handleGoBack}
        buttons={
          isSettingsLocation &&
          !isSettingsTourEnabled &&
          !isDownloadingLang && (
            <div className="Settings_EnableTour_Button">
              <IconButton
                label={intl.formatMessage(messages.enableTour)}
                onClick={this.enableTour} //Enable tour
              >
                <LiveHelpIcon />
              </IconButton>
            </div>
          )
        }
      >
        {/*<this.AddSense />*/}
        {(isDownloadingLang && (
          <div className="Settings__spinner-container">
            <CircularProgress
              size={60}
              className="Settings__loading-Spinner"
              thickness={4}
            />
          </div>
        )) ||
          this.getSettingsSections().map(({ subheader, settings }, index) => (
            <SettingsSection
              subheader={subheader}
              settings={settings}
              key={index}
            >
              {subheader.id === 'settings.family' && (
                <EmergencyCustomSlotSettings />
              )}
            </SettingsSection>
          ))}
        {isSettingsLocation && !isDownloadingLang && <ReceiverSettings />}
        {isSettingsLocation && isSettingsTourEnabled && (
          <SettingsTour
            intl={intl}
            disableTour={disableTour}
            isSettingsTourEnabled={isSettingsTourEnabled}
          />
        )}
      </FullScreenDialog>
    );
  }
}

Settings.propTypes = propTypes;

export default Settings;
