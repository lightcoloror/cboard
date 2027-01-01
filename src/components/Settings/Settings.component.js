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
import LiveHelpIcon from '@material-ui/icons/LiveHelp';
import ChatIcon from '@material-ui/icons/Chat';
import DashboardIcon from '@material-ui/icons/Dashboard';
import EditIcon from '@material-ui/icons/Edit';
import LockIcon from '@material-ui/icons/Lock';
import PhotoLibraryIcon from '@material-ui/icons/PhotoLibrary';
import SearchIcon from '@material-ui/icons/Search';
import FolderSpecialIcon from '@material-ui/icons/FolderSpecial';
import ContactMailIcon from '@material-ui/icons/ContactMail';
import FullscreenIcon from '@material-ui/icons/Fullscreen';
import VolumeUpIcon from '@material-ui/icons/VolumeUp';
import AppsIcon from '@material-ui/icons/Apps';
import IconButton from '../UI/IconButton';
import PrintBoardButton from '../UI/PrintBoardButton';
import CommunicatorDialog from '../Communicator/CommunicatorDialog';
import CommunicationMethodPreferencesSection from '../Board/CommunicationSupport/CommunicationMethodPreferencesSection.component';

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
  state = {
    releaseInfo: resolveReleaseChannel(),
    communicatorDialogOpen: false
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

  isAdvancedView() {
    const { location } = this.props;
    const pathname = location?.pathname || '';
    const search = location?.search || '';
    if (pathname === '/settings/advanced') return true;
    try {
      const params = new URLSearchParams(search);
      return params.get('section') === 'advanced';
    } catch (_) {
      return false;
    }
  }

  navigateWithBoardAction = action => {
    const { history } = this.props;
    if (!history) return;
    const target = {
      pathname: '/',
      state: { boardAction: action }
    };
    if (typeof history.replace === 'function') {
      history.replace(target);
    } else if (typeof history.push === 'function') {
      history.push(target);
    }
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
      updateBoard({
        ...activeBoard,
        isFixed: !activeBoard.isFixed
      });
    } else {
      this.navigateWithBoardAction('edit');
    }
  };

  handleToggleFullscreen = () => {
    try {
      if (!document.fullscreenElement) {
        document.documentElement.requestFullscreen?.();
      } else {
        document.exitFullscreen?.();
      }
    } catch (_) {}
  };

  handleScrollToSection = sectionId => {
    if (typeof document === 'undefined') return;
    const target = document.getElementById(sectionId);
    if (target && typeof target.scrollIntoView === 'function') {
      target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  renderAdvancedInlineControls() {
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
        data-testid="settings-advanced-panel"
      >
        <Divider />
        <List disablePadding>
          <ListItem
            divider
            className="Settings__advancedRow"
            data-testid="settings-advanced-live-mode"
          >
            <ListItemText
              primary="实时打字混排朗读（LiveMode）"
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
        icon: <SearchIcon />,
        text: {
          id: 'settings.boards.pictureFinder',
          defaultMessage: '按线索找图与按词搜图'
        },
        secondary: '不知道名字时按线索找图，或直接按词搜图入句',
        testId: 'settings-picture-finder-btn',
        onClick: () => this.navigateWithBoardAction('tool:cues'),
        rightContent: (
          <Button
            color="primary"
            variant="outlined"
            size="small"
            onClick={() => this.navigateWithBoardAction('tool:search')}
          >
            按词搜图
          </Button>
        )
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

    const patientSettings = [
      {
        icon: <VisibilityIcon />,
        text: messages.display,
        secondary: '字号、字体、标签位置、放大输出栏、防手抖/单手/常亮',
        url: '/settings/display'
      },
      {
        icon: <RecordVoiceOverIcon />,
        text: messages.speech,
        secondary: '朗读语速、音调与本机音色选择',
        url: '/settings/speech'
      },
      {
        icon: <NavigationIcon />,
        text: messages.navigation,
        secondary: '返回/翻页大按钮、文件夹朗读、静默拼句与 4 位 PIN 锁',
        url: '/settings/navigation'
      },
      {
        icon: <VolumeUpIcon />,
        text: {
          id: 'settings.patient.audioStatus',
          defaultMessage: '微信/离线与语音状态检测'
        },
        secondary: '核查离线可用性并试听播报音量',
        testId: 'settings-audio-status-btn',
        onClick: () => this.navigateWithBoardAction('tool:network')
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
        icon: <ScanningIcon />,
        text: messages.scanning,
        secondary: '扫描模式完整参数与外接开关详细配置',
        url: '/settings/scanning'
      },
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
      advancedLinks.push({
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

    const allSections = [
      {
        id: 'settings.boards',
        sectionId: 'settings-section-boards',
        testId: 'settings-section-boards',
        subheader: { id: 'settings.boards', defaultMessage: '图库与图板管理' },
        settings: boardManagementSettings
      },
      {
        id: 'settings.patient',
        sectionId: 'settings-section-patient',
        testId: 'settings-section-patient',
        subheader: { id: 'settings.patient', defaultMessage: '患者与语音' },
        settings: patientSettings
      },
      {
        id: 'settings.family',
        sectionId: 'settings-section-family',
        testId: 'settings-section-family',
        subheader: { id: 'settings.family', defaultMessage: '家庭照护' },
        settings: familySettings
      },
      {
        id: 'settings.advanced',
        sectionId: 'settings-section-advanced',
        testId: 'settings-section-advanced',
        subheader: { id: 'settings.advanced', defaultMessage: '高级设置' },
        settings: advancedLinks
      }
    ];

    if (this.isAdvancedView()) {
      return allSections.filter(section => section.id === 'settings.advanced');
    }
    return allSections;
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

  renderCategoryBar(advancedOnly) {
    if (advancedOnly) {
      return (
        <nav
          className="Settings__categoryBar"
          aria-label="设置视图切换"
          data-testid="settings-category-nav"
        >
          <Link
            to="/settings"
            className="Settings__categoryPill"
            data-testid="settings-nav-all"
          >
            全部设置
          </Link>
          <span
            className="Settings__categoryPill is-active"
            aria-current="page"
            data-testid="settings-nav-advanced"
          >
            高级设置
          </span>
        </nav>
      );
    }

    return (
      <nav
        className="Settings__categoryBar"
        aria-label="设置分类导航"
        data-testid="settings-category-nav"
      >
        <button
          type="button"
          className="Settings__categoryPill"
          onClick={() => this.handleScrollToSection('settings-section-boards')}
        >
          图库与图板
        </button>
        <button
          type="button"
          className="Settings__categoryPill"
          onClick={() => this.handleScrollToSection('settings-section-patient')}
        >
          患者与语音
        </button>
        <button
          type="button"
          className="Settings__categoryPill"
          onClick={() => this.handleScrollToSection('settings-section-family')}
        >
          家庭照护
        </button>
        <Link
          to="/settings/advanced"
          className="Settings__categoryPill Settings__categoryPill--advanced"
          data-testid="settings-nav-advanced"
        >
          高级设置
        </Link>
      </nav>
    );
  }

  render() {
    const {
      intl,
      disableTour,
      isSettingsTourEnabled,
      location,
      isDownloadingLang
    } = this.props;
    const advancedOnly = this.isAdvancedView();
    const isSettingsLocation =
      location.pathname === '/settings' ||
      location.pathname === '/settings/advanced';

    return (
      <FullScreenDialog
        className="Settings"
        open
        title={
          advancedOnly ? (
            '高级设置'
          ) : (
            <FormattedMessage {...messages.settings} />
          )
        }
        onClose={this.handleGoBack}
        buttons={
          isSettingsLocation &&
          !advancedOnly &&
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
        {isSettingsLocation &&
          !isDownloadingLang &&
          this.renderCategoryBar(advancedOnly)}

        {(isDownloadingLang && (
          <div className="Settings__spinner-container">
            <CircularProgress
              size={60}
              className="Settings__loading-Spinner"
              thickness={4}
            />
          </div>
        )) ||
          this.getSettingsSections().map(
            ({ subheader, settings, sectionId, testId, id }, index) => (
              <SettingsSection
                subheader={subheader}
                settings={settings}
                sectionId={sectionId}
                testId={testId}
                key={id || index}
              >
                {id === 'settings.patient' && (
                  <div className="Settings__patientExtras">
                    <ReceiverSettings />
                    <div className="Settings__methodPrefsWrap">
                      <CommunicationMethodPreferencesSection />
                    </div>
                  </div>
                )}
                {id === 'settings.family' && <EmergencyCustomSlotSettings />}
                {id === 'settings.advanced' &&
                  this.renderAdvancedInlineControls()}
              </SettingsSection>
            )
          )}

        {this.state.communicatorDialogOpen && (
          <CommunicatorDialog
            open
            onClose={() => this.setState({ communicatorDialogOpen: false })}
          />
        )}

        {isSettingsLocation && !advancedOnly && isSettingsTourEnabled && (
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
