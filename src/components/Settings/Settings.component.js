import Display from './Display';
import Navigation from './Navigation';
import Speech from './Speech';
import ReadingPreferences from './ReadingPreferences';
import { DeviceSettings } from '../Board/BoardAccessibilitySettings';
import { updateCommunicationMethodPreferences } from '../../common/communicationSupport/localData';
import ReleaseChannelSettings from './Tuyujia/ReleaseChannel.component';
import ClientDiagnosticsSettings from './ClientDiagnosticsSettings.component';
import SpeechAudioTestCard from './SpeechAudioTestCard.component';
import AboutTuyujiaCard from './AboutTuyujiaCard.component';
import DeviceMigrationGuide from './DeviceMigrationGuide.component';
import SettingsPreview from './SettingsPreview';
import React, { PureComponent } from 'react';
import { legacyServicesEnabled } from '../../legacyServices';
import { getProductLinks } from '../../productLinks';
import PropTypes from 'prop-types';
import { FormattedMessage, intlShape } from 'react-intl';
import { Link } from 'react-router-dom';
import Button from '@material-ui/core/Button';
import Switch from '@material-ui/core/Switch';
import Divider from '@material-ui/core/Divider';
import List from '@material-ui/core/List';
import ListItem from '@material-ui/core/ListItem';
import ListItemText from '@material-ui/core/ListItemText';
import InfoOutlinedIcon from '@material-ui/icons/InfoOutlined';
import CloudDownloadIcon from '@material-ui/icons/CloudDownload';
import CloudUploadIcon from '@material-ui/icons/CloudUpload';
import FeedbackIcon from '@material-ui/icons/Feedback';
import PersonIcon from '@material-ui/icons/Person';
import MonetizationOnIcon from '@material-ui/icons/MonetizationOn';
import HelpIcon from '@material-ui/icons/Help';
import ChatIcon from '@material-ui/icons/Chat';
import DashboardIcon from '@material-ui/icons/Dashboard';
import EditIcon from '@material-ui/icons/Edit';
import LockIcon from '@material-ui/icons/Lock';
import PhotoLibraryIcon from '@material-ui/icons/PhotoLibrary';
import FolderSpecialIcon from '@material-ui/icons/FolderSpecial';
import ContactMailIcon from '@material-ui/icons/ContactMail';
import FullscreenIcon from '@material-ui/icons/Fullscreen';
import AppsIcon from '@material-ui/icons/Apps';
import PrintBoardButton from '../UI/PrintBoardButton';
import StorageProtection from './StorageProtection';
import CommunicatorDialog from '../Communicator/CommunicatorDialog';
import CommunicationMethodPreferencesSection from '../Board/CommunicationSupport/CommunicationMethodPreferencesSection.component';

import messages from './Settings.messages';
import SettingsSection from './SettingsSection.component';
import ReceiverSettings from './ReceiverSettings.component';
import AiAssistanceSettings from './AiAssistanceSettings.component';
import EmergencyCustomSlotSettings from './EmergencyCustomSlotSettings.component';
import FullScreenDialog from '../UI/FullScreenDialog';
import Paper from '@material-ui/core/Paper';
import UserIcon from '../UI/UserIcon';
import { toggleFixedLayout } from '../Board/fixedLayout';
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
const SCANNER_DELAY_OPTIONS = [
  { value: 750, label: '0.75秒' },
  { value: 1000, label: '1秒' },
  { value: 2000, label: '2秒' },
  { value: 3000, label: '3秒' },
  { value: 5000, label: '5秒' }
];

const SCANNER_STRATEGY_OPTIONS = [
  { value: 'automatic', label: '自动扫描' },
  { value: 'manual', label: '手动按键' }
];

const propTypes = {
  isLogged: PropTypes.bool.isRequired,
  logout: PropTypes.func.isRequired,
  user: PropTypes.object.isRequired,
  intl: intlShape.isRequired,
  isDownloadingLang: PropTypes.bool,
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

export class Settings extends PureComponent {
  state = { communicatorDialogOpen: false };

  componentDidMount() {
    this.restoreSection();
  }

  componentDidUpdate(previous) {
    if (previous.location !== this.props.location || (previous.isDownloadingLang && !this.props.isDownloadingLang)) {
      this.restoreSection();
    }
  }

  restoreSection() {
    const { hash, search } = this.props.location;
    const section = new URLSearchParams(search).get('section');
    const target = section === 'advanced' ? 'settings-section-scanner' : hash?.slice(1);
    if (target?.startsWith('settings-section-')) this.handleScrollToSection(target);
  }

  navigateWithBoardAction = action => {
    const { history } = this.props;
    if (!history) return;
    const target = {
      pathname: '/native-board',
      state: { boardAction: action }
    };
    if (typeof history.replace === 'function') {
      history.replace(target);
    } else if (typeof history.push === 'function') {
      history.push(target);
    }
  };

  openManagedBoard = boardId => {
    this.setState({ communicatorDialogOpen: false });
    this.props.history.replace('/native-board/' + encodeURIComponent(boardId));
  };

  handleToggleLiveMode = () => {
    const {
      navigationSettings = {},
      updateNavigationSettings,
      isLiveMode,
      changeLiveMode
    } = this.props;
    const nextLiveMode = !navigationSettings.liveMode;
    if (!nextLiveMode && isLiveMode && changeLiveMode) {
      changeLiveMode();
    }
    if (updateNavigationSettings) {
      updateNavigationSettings({
        ...navigationSettings,
        liveMode: nextLiveMode
      });
    }
  };

  handleToggleDarkTheme = () => {
    const { displaySettings = {}, updateDisplaySettings } = this.props;
    if (updateDisplaySettings) {
      updateDisplaySettings({
        ...displaySettings,
        darkThemeActive: !displaySettings.darkThemeActive
      });
    }
  };

  handleToggleHideOutput = () => {
    const { displaySettings = {}, updateDisplaySettings } = this.props;
    if (updateDisplaySettings) {
      updateDisplaySettings({
        ...displaySettings,
        hideOutputActive: !displaySettings.hideOutputActive
      });
    }
  };

  handleToggleScanner = () => {
    const {
      scannerSettings = {},
      activateScanner,
      deactivateScanner,
      updateScannerSettings
    } = this.props;
    updateCommunicationMethodPreferences({ inputMode: scannerSettings.active ? 'direct' : 'scan' });
    if (scannerSettings.active) {
      if (deactivateScanner) {
        deactivateScanner();
      } else if (updateScannerSettings) {
        updateScannerSettings({ active: false });
      }
    } else if (activateScanner) {
      activateScanner();
    } else if (updateScannerSettings) {
      updateScannerSettings({ active: true });
    }
  };

  handleScannerPatch = patch => {
    const { updateScannerSettings } = this.props;
    if (updateScannerSettings) {
      updateScannerSettings(patch);
    }
  };

  handleToggleFixedGrid = () => {
    const { activeBoard, updateBoard } = this.props;
    if (activeBoard && updateBoard) {
      updateBoard(toggleFixedLayout(activeBoard));
    } else {
      this.navigateWithBoardAction('edit');
    }
  };

  handleToggleFullscreen = async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch (_) {
      window.alert('无法进入或退出全屏，请检查浏览器是否支持全屏并允许操作。');
    }
  };

  handleScrollToSection = sectionId => {
    if (typeof document === 'undefined') return;
    const target = document.getElementById(sectionId);
    if (target && typeof target.scrollIntoView === 'function') {
      target.focus({ preventScroll: true });
      target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  renderAdvancedInlineControls(scannerOnly) {
    const {
      displaySettings = {},
      navigationSettings = {},
      scannerSettings = {},
      activeBoard
    } = this.props;
    const isScannerActive = Boolean(scannerSettings.active);
    const scannerDelay = Number(scannerSettings.delay || 2000);
    const scannerStrategy = scannerSettings.strategy || 'automatic';
    const isFixedGrid = Boolean(activeBoard?.isFixed);

    return (
      <div
        className="Settings__advancedControls"
        data-testid={scannerOnly ? "settings-scanner-panel" : "settings-advanced-panel"}
      >
        <Divider />
        <List disablePadding>
          {!scannerOnly && <>
          <ListItem
            divider
            className="Settings__advancedRow"
            data-testid="settings-advanced-live-mode"
          >
            <ListItemText
              primary="实时打字模式"
              secondary="默认关闭，不占用主输出栏；开启后可在表达栏实时输入文字混排朗读"
            />
            <Switch
              color="primary"
              checked={Boolean(navigationSettings.liveMode)}
              inputProps={{ 'aria-label': '实时打字混排朗读' }}
              onChange={this.handleToggleLiveMode}
            />
          </ListItem>

          <ListItem
            divider
            className="Settings__advancedRow"
            data-testid="settings-advanced-dark-mode"
          >
            <ListItemText
              primary="暗黑模式（夜间深色外观）"
              secondary="默认浅色外观；开启后整站切换为低眩光深色界面"
            />
            <Switch
              color="primary"
              checked={Boolean(displaySettings.darkThemeActive)}
              inputProps={{ 'aria-label': '暗黑模式' }}
              onChange={this.handleToggleDarkTheme}
            />
          </ListItem>

          <ListItem
            divider
            className="Settings__advancedRow"
            data-testid="settings-advanced-hide-output"
          >
            <ListItemText
              primary="隐藏输出栏"
              secondary="默认关闭（保持输出栏空态常驻）；开启后隐藏顶部拼句输出栏"
            />
            <Switch
              color="primary"
              checked={Boolean(displaySettings.hideOutputActive)}
              inputProps={{ 'aria-label': '隐藏输出栏' }}
              onChange={this.handleToggleHideOutput}
            />
          </ListItem>

          <ListItem
            divider
            className="Settings__advancedRow"
            data-testid="settings-advanced-fixed-grid"
          >
            <ListItemText
              primary="固定网格模式"
              secondary={
                activeBoard
                  ? isFixedGrid
                    ? '当前图板已锁定固定格位，图卡位置固定不变'
                    : '默认自适应网格；开启后当前图板按固定行列锁定卡位'
                  : '进入图板编辑条开启或调整固定行列网格'
              }
            />
            <Switch
              color="primary"
              checked={isFixedGrid}
              inputProps={{ 'aria-label': '固定网格模式' }}
              onChange={this.handleToggleFixedGrid}
            />
          </ListItem>
          </>}
          {scannerOnly && (
          <ListItem
            className="Settings__advancedScannerBlock"
            data-testid="settings-advanced-scanner"
          >
            <div className="Settings__advancedScannerInner">
              <div className="Settings__advancedScannerHead">
                <ListItemText
                  primary="扫描模式启停与调速"
                  secondary={
                    isScannerActive
                      ? `运行中 · 间隔 ${scannerDelay / 1000} 秒 · ${
                          scannerStrategy === 'manual' ? '手动按键' : '自动扫描'
                        }`
                      : '面向外接开关/单键扫描用户；激活后主屏随时可急停'
                  }
                />
                <Button
                  type="button"
                  data-testid="settings-scanner-toggle"
                  variant={isScannerActive ? 'contained' : 'outlined'}
                  color={isScannerActive ? 'secondary' : 'primary'}
                  onClick={this.handleToggleScanner}
                >
                  {isScannerActive ? '停止扫描' : '开启扫描'}
                </Button>
              </div>

              <div
                className="Settings__advancedSegRow"
                data-testid="settings-scanner-delay"
                role="group"
                aria-label="扫描速度"
              >
                <span className="Settings__advancedSegLabel">扫描速度</span>
                <div className="Settings__advancedSegBtns">
                  {SCANNER_DELAY_OPTIONS.map(option => {
                    const active = scannerDelay === option.value;
                    return (
                      <button
                        key={option.value}
                        type="button"
                        className={
                          active
                            ? 'Settings__segBtn is-active'
                            : 'Settings__segBtn'
                        }
                        aria-pressed={active}
                        onClick={() =>
                          this.handleScannerPatch({ delay: option.value })
                        }
                      >
                        {option.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div
                className="Settings__advancedSegRow"
                data-testid="settings-scanner-strategy"
                role="group"
                aria-label="扫描方式"
              >
                <span className="Settings__advancedSegLabel">扫描方式</span>
                <div className="Settings__advancedSegBtns">
                  {SCANNER_STRATEGY_OPTIONS.map(option => {
                    const active = scannerStrategy === option.value;
                    return (
                      <button
                        key={option.value}
                        type="button"
                        className={
                          active
                            ? 'Settings__segBtn is-active'
                            : 'Settings__segBtn'
                        }
                        aria-pressed={active}
                        onClick={() =>
                          this.handleScannerPatch({ strategy: option.value })
                        }
                      >
                        {option.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </ListItem>
          )}
        </List>
      </div>
    );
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

    const boardManagementSettings = [
      {
        icon: <DashboardIcon />,
        text: { id: 'settings.boards.manage', defaultMessage: '管理我的多图板集' },
        secondary: '新建、切换、删除图板与设置首页图板',
        testId: 'settings-manage-boards-btn',
        onClick: () => this.setState({ communicatorDialogOpen: true })
      },
      {
        icon: <EditIcon />,
        text: { id: 'settings.boards.edit', defaultMessage: '图板编辑与解锁' },
        secondary: '解锁后增删改图卡、拖拽排序与调整固定网格',
        testId: 'settings-board-edit-btn',
        onClick: () => this.navigateWithBoardAction('edit')
      },
      {
        icon: <LockIcon />,
        text: { id: 'settings.boards.lock', defaultMessage: '账户与防误触锁定' },
        secondary: '一键锁定或解锁图板，防止沟通时误触修改',
        testId: 'settings-board-lock-btn',
        onClick: () => this.navigateWithBoardAction('toggleLock')
      },
      {
        icon: <CloudUploadIcon />,
        text: messages.export,
        secondary: '导出 OBZ / PDF / Cboard，或直接打印当前图板',
        url: '/settings/export',
        testId: 'settings-print-board-btn',
        rightContent: <PrintBoardButton visibleLabel="打印图板" />
      },
      {
        icon: <CloudDownloadIcon />,
        text: messages.import,
        secondary: '导入 OBZ / OBF / JSON 图板包',
        url: '/settings/import'
      },
      {
        icon: <PhotoLibraryIcon />,
        text: {
          id: 'settings.boards.customPhotos',
          defaultMessage: '自定义照片与补图管理'
        },
        secondary: '管理本机自拍照片、自定义词卡与补图队列',
        testId: 'settings-custom-photos-btn',
        onClick: () => this.navigateWithBoardAction('management:personal-images')
      },
      {
        icon: <AppsIcon />,
        text: {
          id: 'settings.boards.simpleMode',
          defaultMessage: '极简表达与听数字'
        },
        secondary: '切换到三张大卡极简表达，或打开听数字工具',
        testId: 'settings-simple-expression-btn',
        onClick: () => this.navigateWithBoardAction('simpleExpression'),
        rightContent: (
          <Button
            color="primary"
            variant="outlined"
            size="small"
            component={Link}
            to="/listen-numbers"
          >
            听数字
          </Button>
        )
      }
    ];

    const familySettings = [
      {
        icon: <FolderSpecialIcon />,
        text: {
          id: 'settings.family.management',
          defaultMessage: '照护资料与历史管理'
        },
        secondary: '常用语、沟通历史、私图与本地备份',
        testId: 'settings-care-management-btn',
        onClick: () => this.navigateWithBoardAction('management:phrases')
      },
      {
        icon: <ContactMailIcon />,
        text: {
          id: 'settings.family.passport',
          defaultMessage: '沟通护照（给对方看）'
        },
        secondary: '向医护或陌生人展示的大字沟通方式名片',
        testId: 'settings-passport-btn',
        onClick: () => this.navigateWithBoardAction('passport')
      },
      {
        icon: <DashboardIcon />,
        text: {
          id: 'settings.family.remoteBoards',
          defaultMessage: '家属远程备好图组'
        },
        secondary: '查看家属远程准备的临时图组，不覆盖原图板',
        testId: 'settings-remote-boards-btn',
        onClick: () => this.navigateWithBoardAction('tool:remote')
      },
      {
        icon: <ChatIcon />,
        text: messages.communicationSupport,
        url: `/settings/${COMMUNICATION_SUPPORT_ROUTE_SEGMENTS.default}`
      }
    ];

    if (process.env.REACT_APP_CARE_COLLABORATION === 'true') {
      familySettings.unshift({
        icon: <PersonIcon />,
        text: { id: 'settings.care', defaultMessage: '患者档案与家庭协作' },
        secondary: '切换患者档案、家庭协同与多端同步',
        url: '/care'
      });
    }

    const advancedLinks = [
      {
        icon: <FullscreenIcon />,
        text: {
          id: 'settings.advanced.fullscreen',
          defaultMessage: '浏览器窗口全屏'
        },
        secondary: '切换整页全屏显示',
        testId: 'settings-advanced-fullscreen',
        onClick: this.handleToggleFullscreen
      }
    ];
    advancedLinks.push(
      ...[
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
    );

    const section = (key, title, settings = []) => ({
      id: 'settings.' + key,
      sectionId: 'settings-section-' + key,
      testId: 'settings-section-' + key,
      subheader: {id:'settings.group.'+key, defaultMessage:title},
      settings
    });
    return [
      section('display','显示与外观',advancedLinks.slice(0,1)),
      section('operation','操作与防误触'),
      section('patient','朗读与说出图'),
      section('family','家庭照护与急救',familySettings),
      section('boards','图板与备份',boardManagementSettings),
      section('scanner','开关扫描与档案'),
      section('system','账号、诊断与更新',[{
        icon:<InfoOutlinedIcon />, text:{id:'settings.diagnostics',defaultMessage:'设备与语音诊断'},
        onClick:() => this.navigateWithBoardAction('tool:network')
      }, {
        icon: <FolderSpecialIcon />,
        text: { id: 'settings.deviceData', defaultMessage: '本机数据与清除' },
        onClick: () => this.navigateWithBoardAction('management:device-data')
      }, ...advancedLinks.slice(1)])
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

  renderCategoryBar(sections) {
    return <nav className="Settings__categoryBar" data-testid="settings-category-nav" aria-label="设置分类导航">
      {sections.map(({sectionId,subheader}) =>
        <button key={sectionId} className="Settings__categoryPill" onClick={() => this.handleScrollToSection(sectionId)}>{subheader.defaultMessage}</button>)}
    </nav>;
  }
  render() {
    const {
      location,
      isDownloadingLang
    } = this.props;
    const sections = this.getSettingsSections();
    const managingBoards = this.state.communicatorDialogOpen;
    const closeBoardManagement = () => this.setState({ communicatorDialogOpen: false });
    const isSettingsLocation = location.pathname === '/settings';

    return (
      <FullScreenDialog
        className="Settings"
        open
        transition="fade"
        transitionDuration={0}
        title={managingBoards ? '管理我的多图板集' : '全部设置'}
        onClose={managingBoards ? closeBoardManagement : this.handleGoBack}
        fullWidth
        contentClassName="Settings__content"
      >
        {managingBoards ? (
          <CommunicatorDialog open embedded onClose={closeBoardManagement}
            onOpenBoard={this.openManagedBoard} />
        ) : (
          <div className="Settings__workspace">
            {isSettingsLocation &&
              !isDownloadingLang &&
              this.renderCategoryBar(sections)}

            <div className="Settings__groups">
            {(isDownloadingLang && (
              <div className="Settings__spinner-container">
                <CircularProgress
                  size={60}
                  className="Settings__loading-Spinner"
                  thickness={4}
                />
              </div>
            )) ||
              sections.map(
                ({ subheader, settings, sectionId, testId, id }, index) => (
                  <SettingsSection
                    subheader={subheader}
                    settings={settings}
                    sectionId={sectionId}
                    testId={testId}
                    key={id || index}
                    previews={id !== 'settings.system' && <>
                      <SettingsPreview kind={id.split('.')[1]} delay={this.props.scannerSettings?.delay} />
                      {id === 'settings.display' && <SettingsPreview kind="layout" />}
                      {id === 'settings.scanner' && <SettingsPreview kind="profiles" />}
                    </>}
                  >

                    {id === 'settings.display' && <>
                      <Display embedded history={this.props.history} />
                      {this.renderAdvancedInlineControls(false)}
                    </>}
                    {id === 'settings.operation' && <>
                      <div><DeviceSettings /><CommunicationMethodPreferencesSection view="methods" /></div>
                      <Navigation embedded history={this.props.history} />
                    </>}
                    {id === 'settings.patient' && (
                      <ReadingPreferences
                        boards={this.props.boards}
                        intl={this.props.intl}
                        receiverSettings={
                          <>
                            <ReceiverSettings />
                            <AiAssistanceSettings />
                          </>
                        }
                      >
                        <SpeechAudioTestCard />
                        <Button color="primary" data-testid="settings-audio-status-btn"
                          onClick={() => this.navigateWithBoardAction('tool:network')}>没声音？试听排查</Button>
                        <Speech embedded history={this.props.history} />
                      </ReadingPreferences>
                    )}
                    {id === 'settings.scanner' && this.renderAdvancedInlineControls(true)}
                    {id === 'settings.scanner' && <CommunicationMethodPreferencesSection view="profiles"
                      onPreferencesChange={(_, {switchedProfile, reset}) => {
                        if (switchedProfile || reset) {
                          this.props.cancelSpeech?.();
                          this.props.deactivateScanner?.();
                          if (switchedProfile) updateCommunicationMethodPreferences({inputMode:'direct'});
                        }
                      }} />}
                    {id === 'settings.system' && (
                      <>
                        <ReleaseChannelSettings embedded history={this.props.history} />
                        <ClientDiagnosticsSettings />
                        <AboutTuyujiaCard />
                      </>
                    )}
                    {id === 'settings.family' && <EmergencyCustomSlotSettings />}
                    {id === 'settings.boards' && (
                      <>
                        <StorageProtection onBackup={() => this.navigateWithBoardAction('management:device-data')} />
                        <DeviceMigrationGuide onExportZip={() => this.navigateWithBoardAction('management:device-data')} />
                      </>
                    )}
                  </SettingsSection>
                )
              )}
            </div>
          </div>
        )}

      </FullScreenDialog>
    );
  }
}

Settings.propTypes = propTypes;

export default Settings;
