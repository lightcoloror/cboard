import React, { useEffect, useRef, useState } from 'react';
import PropTypes from 'prop-types';
import { UPDATE_STATUS_MESSAGES } from '../Settings/Tuyujia/releaseChannel';
import BoardMotionDialog from './BoardMotionDialog';
import { DEFAULT_BOARD_ACCESSIBILITY } from './boardAccessibility';
import BoardAccessibilitySettings from './BoardAccessibilitySettings';
import { Link } from 'react-router-dom';
import ExpressImeIcon from './ExpressImeIcons';
import { handleDialogInput } from './externalInputGuard';
import CueGuidedFinderDialog from './CommunicationSupport/CueGuidedFinderDialog.component';
import ExpressionPictureSearch from './CommunicationSupport/ExpressionPictureSearch.component';
import CommunicationMethodPreferencesSection from './CommunicationSupport/CommunicationMethodPreferencesSection.component';
import {
  DEFAULT_COMMUNICATION_PREFERENCES,
  updateCommunicationPreferences
} from '../../common/communicationSupport/communicationPreferences';
import {
  loadCommunicationPreferences,
  saveCommunicationPreferences
} from '../../common/communicationSupport/localData';
import {
  loadReceiverPreferences,
  RECEIVER_LANGUAGE_OPTIONS,
  RECEIVER_PREFERENCES_CHANGED_EVENT,
  updateReceiverPreferences
} from '../../common/communicationSupport/receiverPreferences';
import {
  buildEmergencyCustomPhrase,
  EMERGENCY_CUSTOM_SLOT_CHANGED_EVENT,
  EMERGENCY_CUSTOM_SLOT_MAX_LENGTH,
  EMERGENCY_CUSTOM_SLOT_PRESETS,
  loadEmergencyCustomSlot,
  saveEmergencyCustomSlot
} from '../../common/communicationSupport/emergencyCommunication';

const DRAWER_FONT_OPTIONS = [
  { value: 'normal', label: '正常' },
  { value: 'large', label: '大' },
  { value: 'extra-large', label: '超大' }
];

const DRAWER_SPEECH_RATE_OPTIONS = [
  { value: 0.7, label: '慢速' },
  { value: 1, label: '正常' },
  { value: 1.3, label: '快速' }
];

const DRAWER_EMERGENCY_MODES = [
  { value: 'home', label: '居家' },
  { value: 'hospital', label: '医院' },
  { value: 'custom', label: '自定义' }
];

const DRAWER_SCANNER_DELAY_OPTIONS = [
  { value: 750, label: '0.75秒' },
  { value: 1000, label: '1秒' },
  { value: 2000, label: '2秒' },
  { value: 3000, label: '3秒' },
  { value: 5000, label: '5秒' }
];

const DRAWER_SCANNER_STRATEGY_OPTIONS = [
  { value: 'automatic', label: '自动扫描' },
  { value: 'manual', label: '手动按键' }
];

/**
 * Two-layer "☰ 更多与设置" Side Drawer + Secondary Tool Modal.
 * Layer 1 presents the most frequent settings & quick actions directly
 * with unified persistence; Layer 2 provides a single "更多设置" entry to /settings.
 * Zero engineering issue codes in any visible label or aria-label.
 */
export default function BoardMenuDrawer({
  open,
  onClose,
  onStopSpeech,
  isSpeaking,
  hasWaitingUpdate,
  updateInProgress,
  updateStatus,
  onSafeUpdate,
  galleries,
  activeGalleryId,
  onSelectGallery,
  boards,
  intl,
  output,
  onAddSymbolToOutput,
  remotePreparedBoards,
  onSkipRemoteBoard,
  onRejectRemoteBoard,
  onPickRemoteTile,
  hasDeferredDraft,
  onOpenDeferredDraft,
  isScannerActive,
  scannerSettings,
  onActivateScanner,
  onDeactivateScanner,
  onUpdateScannerSettings,
  isLocked,
  isSelecting,
  onToggleLock,
  onToggleBoardEdit,
  onOpenCommunicatorDialog,
  onOpenDefaultBoardSelector,
  onOpenPrintBoard,
  onOpenBoardShare,
  careReturnPath,
  isDark,
  preferences,
  onPreferencesChange,
  onOpenManagement,
  onOpenPassport,
  onOpenGuide,
  onSimpleExpression,
  onToggleTools,
  extraTools,
  showSignIn,
  accessibility,
  onAccessibilityChange,
  highContrast,
  onToggleHighContrast,
  audioStatus,
  onTestSpeech,
  onMethodPreferencesChange,
  demoMode
}) {
  const [activeTool, setActiveTool] = useState(null);
  const [localPrefs, setLocalPrefs] = useState(loadCommunicationPreferences);
  const [receiverPrefs, setReceiverPrefs] = useState(loadReceiverPreferences);
  const [emergencySlot, setEmergencySlot] = useState(loadEmergencyCustomSlot);
  const [emergencyDraft, setEmergencyDraft] = useState(
    () => loadEmergencyCustomSlot().customText
  );
  const [emergencyNotice, setEmergencyNotice] = useState('');
  const lastTool = useRef(null);
  const version = process.env.REACT_APP_RELEASE_COMMIT?.slice(0, 7);
  useEffect(() => {
    if (activeTool) lastTool.current = activeTool;
  }, [activeTool]);
  useEffect(() => {
    const syncReceiver = event => {
      setReceiverPrefs(event?.detail || loadReceiverPreferences());
    };
    const syncEmergency = event => {
      const next = event?.detail || loadEmergencyCustomSlot();
      setEmergencySlot(next);
      setEmergencyDraft(next.customText || '');
    };
    window.addEventListener(RECEIVER_PREFERENCES_CHANGED_EVENT, syncReceiver);
    window.addEventListener(EMERGENCY_CUSTOM_SLOT_CHANGED_EVENT, syncEmergency);
    return () => {
      window.removeEventListener(
        RECEIVER_PREFERENCES_CHANGED_EVENT,
        syncReceiver
      );
      window.removeEventListener(
        EMERGENCY_CUSTOM_SLOT_CHANGED_EVENT,
        syncEmergency
      );
    };
  }, []);
  const effectivePrefs = preferences || localPrefs || DEFAULT_COMMUNICATION_PREFERENCES;
  const visibleTool = activeTool || lastTool.current;
  const { leftHanded } = accessibility;
  const handClass = leftHanded ? ' ExpressImeMenu--leftHanded' : '';
  const darkClass = isDark ? ' is-dark' : '';
  const effectiveScannerSettings = scannerSettings || {
    active: Boolean(isScannerActive),
    delay: 2000,
    strategy: 'automatic'
  };
  const activeEmergencyPhrase = buildEmergencyCustomPhrase(emergencySlot);

  function patchPreferences(changes) {
    const next = updateCommunicationPreferences(effectivePrefs, changes);
    if (onPreferencesChange) {
      onPreferencesChange(next);
    } else {
      try {
        setLocalPrefs(saveCommunicationPreferences(next));
      } catch (_) {}
    }
  }

  function handleSelectReceiverLanguage(langValue) {
    const saved = updateReceiverPreferences({ recognitionLanguage: langValue });
    setReceiverPrefs(saved.preferences);
  }

  function handleEmergencyModeChange(mode) {
    const result = saveEmergencyCustomSlot({
      ...emergencySlot,
      mode,
      customText: emergencyDraft
    });
    setEmergencySlot(result.slot);
    setEmergencyDraft(result.slot.customText);
    setEmergencyNotice(
      result.ok
        ? mode === 'custom'
          ? ''
          : `第 9 格已设为「${buildEmergencyCustomPhrase(result.slot).label}」`
        : '偏好未保存，请重试'
    );
  }

  function handleEmergencyCustomSubmit(event) {
    event.preventDefault();
    const trimmed = String(emergencyDraft || '').trim();
    const result = saveEmergencyCustomSlot({
      mode: 'custom',
      customText: trimmed
    });
    setEmergencySlot(result.slot);
    setEmergencyDraft(result.slot.customText);
    setEmergencyNotice(
      result.ok
        ? trimmed
          ? '已保存自定义紧急短句'
          : '自定义短句为空，当前回退居家预设'
        : '偏好未保存，请重试'
    );
  }

  function closeAll() {
    setActiveTool(null);
    onClose();
  }

  function openTool(toolKey) {
    setActiveTool(toolKey);
  }

  function toggleBrowserFullscreen() {
    try {
      if (!document.fullscreenElement) {
        document.documentElement.requestFullscreen?.();
      } else {
        document.exitFullscreen?.();
      }
    } catch (_) {}
  }

  return (
    <>
      <BoardMotionDialog
        fullScreen
        open={open && !activeTool}
        onClose={closeAll}
        aria-label="更多功能与设置"
        className={`ExpressImeDrawerDialog${darkClass}`}
        disableEscapeKeyDown
        onKeyDown={event =>
          handleDialogInput(event, {
            onBack: closeAll,
            onStop: onStopSpeech,
            isSpeaking,
            isScannerActive
          })
        }
        PaperProps={{ className: `ExpressImeDrawerPaper${darkClass}` }}
      >
        <div className={`ExpressImeDrawerLayout${handClass}${darkClass}`}>
          <div
            className={`ExpressImeDrawer${darkClass}`}
            role="region"
            aria-label="更多与设置面板"
          >
            <div className="ExpressImeDrawer__head">
              <strong className="ExpressImeDrawer__brand">
                <ExpressImeIcon kind="menu" size={20} />
                <span>更多与设置</span>
              </strong>
              <button
                type="button"
                className="ExpressImeTopBtn"
                onClick={closeAll}
                aria-label="关闭更多菜单"
              >
                <ExpressImeIcon kind="close" size={18} />
                <span>关闭</span>
              </button>
            </div>

            {careReturnPath && (
              <Link
                to={careReturnPath}
                data-testid="drawer-return-care-link"
                className="ExpressImeDrawerRow ExpressImeDrawerLink"
                onClick={closeAll}
              >
                <span className="ExpressImeDrawerRow__lead">
                  <ExpressImeIcon kind="back" size={20} />
                  <span>返回家庭协作视图</span>
                </span>
                <small>患者档案与同步</small>
              </Link>
            )}
            <button
              type="button"
              className="ExpressImeDrawerRow"
              onClick={() => {
                closeAll();
                if (onOpenGuide) onOpenGuide();
              }}
            >
              <span className="ExpressImeDrawerRow__lead">
                <ExpressImeIcon kind="info" size={20} />
                <span>怎么用（三步入门）</span>
              </span>
              <small>随时重新查看</small>
            </button>

            {onToggleTools && (
              <button type="button" className="ExpressImeDrawerRow"
                aria-pressed={extraTools} onClick={() => { closeAll(); onToggleTools(); }}>
                <span className="ExpressImeDrawerRow__lead">
                  <ExpressImeIcon kind="savedPhrases" size={32} />
                  <span>{extraTools ? '收起句子工具' : '展开句子工具'}</span>
                </span>
                <small>联想、常用句、全屏展示与分享</small>
              </button>
            )}
            {showSignIn && (
              <Link to="/login-signup" className="ExpressImeDrawerRow ExpressImeDrawerLink"
                onClick={closeAll}>
                <span className="ExpressImeDrawerRow__lead">
                  <ExpressImeIcon kind="passportCard" size={32} />
                  <span>登录或注册</span>
                </span>
              </Link>
            )}
            {onSimpleExpression && (
              <button
                type="button"
                className="ExpressImeDrawerRow"
                style={{ minHeight: 48 }}
                disabled={updateInProgress}
                onClick={() => {
                  closeAll();
                  onSimpleExpression();
                }}
              >
                <span className="ExpressImeDrawerRow__lead">
                  <ExpressImeIcon kind="expressCompact" size={24} />
                  <span>极简表达</span>
                </span>
                <small>三张大卡，随时返回完整图板</small>
              </button>
            )}
            <h3>切换当前图库</h3>
            <div
              className="ExpressImeGalleryPicker"
              role="radiogroup"
              aria-label="选择当前图库"
            >
              {galleries.map(g => {
                const active = g.id === activeGalleryId;
                return (
                  <button
                    key={g.id}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    className={
                      active
                        ? 'ExpressImeGalleryOpt is-active'
                        : 'ExpressImeGalleryOpt'
                    }
                    onClick={() => {
                      onSelectGallery(g);
                      closeAll();
                    }}
                  >
                    <span className="ExpressImeGalleryOpt__lead">
                      <ExpressImeIcon
                        kind={g.isCustom ? 'home' : 'galleryGrid'}
                        size={26}
                      />
                      <span>
                        <strong>{g.name}</strong>
                        <small>{g.description}</small>
                      </span>
                    </span>
                    {active && (
                      <span className="ExpressImeGalleryBadge">
                        <ExpressImeIcon kind="check" size={14} />
                        <span>使用中</span>
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
            {onOpenCommunicatorDialog && (
              <button
                type="button"
                className="ExpressImeDrawerRow"
                data-testid="drawer-manage-boards-btn"
                disabled={updateInProgress}
                onClick={() => {
                  closeAll();
                  onOpenCommunicatorDialog();
                }}
              >
                <span className="ExpressImeDrawerRow__lead">
                  <ExpressImeIcon kind="folder" size={20} />
                  <span>管理全部图板 / 公开图板库</span>
                </span>
                <small>增删改与设首页</small>
              </button>
            )}
            {onOpenDefaultBoardSelector && (
              <button
                type="button"
                className="ExpressImeDrawerRow"
                data-testid="drawer-default-board-selector-btn"
                disabled={updateInProgress}
                onClick={() => {
                  closeAll();
                  onOpenDefaultBoardSelector();
                }}
              >
                <span className="ExpressImeDrawerRow__lead">
                  <ExpressImeIcon kind="galleryGrid" size={20} />
                  <span>切换默认首页模板</span>
                </span>
                <small>Classic / Advanced / PicSeePal</small>
              </button>
            )}

            <h3>表达与备图工具</h3>
            <button
              type="button"
              className="ExpressImeDrawerRow"
              style={{ minHeight: 48 }}
              disabled={updateInProgress}
              onClick={() => {
                closeAll();
                if (onOpenPassport) onOpenPassport();
              }}
            >
              <span className="ExpressImeDrawerRow__lead">
                <ExpressImeIcon kind="passportCard" size={22} />
                <span>沟通护照（给对方看）</span>
              </span>
              <small>交流方式大字名片</small>
            </button>
            {hasDeferredDraft && (
              <button
                type="button"
                className="ExpressImeDrawerRow"
                onClick={() => {
                  closeAll();
                  if (onOpenDeferredDraft) onOpenDeferredDraft();
                }}
              >
                <span className="ExpressImeDrawerRow__lead">
                  <ExpressImeIcon kind="inbox" size={20} />
                  <span>待恢复草稿箱</span>
                </span>
                <small>查看未完成句</small>
              </button>
            )}
            <button
              type="button"
              className="ExpressImeDrawerRow"
              disabled={updateInProgress}
              onClick={() => openTool('cues')}
            >
              <span className="ExpressImeDrawerRow__lead">
                <ExpressImeIcon kind="search" size={20} />
                <span>不知道名字？按线索找图</span>
              </span>
            </button>
            <button
              type="button"
              className="ExpressImeDrawerRow"
              disabled={updateInProgress}
              onClick={() => openTool('search')}
            >
              <span className="ExpressImeDrawerRow__lead">
                <ExpressImeIcon kind="search" size={20} />
                <span>按词搜图入句</span>
              </span>
              <small>点选直入句栏</small>
            </button>
            <button
              type="button"
              className="ExpressImeDrawerRow"
              disabled={updateInProgress}
              onClick={() => openTool('remote')}
            >
              <span className="ExpressImeDrawerRow__lead">
                <ExpressImeIcon kind="folder" size={20} />
                <span>家属远程备好图组</span>
              </span>
              <small>
                {remotePreparedBoards.length
                  ? `${remotePreparedBoards.length} 组可用`
                  : '不覆盖原图板'}
              </small>
            </button>
            <Link
              to="/listen-numbers"
              className="ExpressImeDrawerRow ExpressImeDrawerLink"
              onClick={closeAll}
            >
              <span className="ExpressImeDrawerRow__lead">
                <ExpressImeIcon kind="numbers" size={20} />
                <span>听数字（价格/数量）</span>
              </span>
              <small>金额放大播报</small>
            </Link>

            <h3>沟通偏好（按需选用）</h3>
            <CommunicationMethodPreferencesSection
              onPreferencesChange={onMethodPreferencesChange}
            />

            <h3>常用设置</h3>
            <button
              type="button"
              className={
                highContrast
                  ? 'ExpressImeDrawerRow ExpressImeDrawerRow--highContrastActive'
                  : 'ExpressImeDrawerRow'
              }
              aria-pressed={Boolean(highContrast)}
              onClick={() => onToggleHighContrast && onToggleHighContrast()}
            >
              <span className="ExpressImeDrawerRow__lead">
                <ExpressImeIcon kind="sunContrast" size={20} />
                <span>强光 / 高对比大字</span>
              </span>
              <small>
                {highContrast
                  ? '已开启 · 图卡位置不变'
                  : '只增强对比度和字号，图卡位置不变'}
              </small>
            </button>

            <div className="ExpressImeDrawerCard" data-testid="drawer-font-size">
              <div className="ExpressImeDrawerCard__head">
                <ExpressImeIcon kind="allCards" size={18} />
                <span>字体大小</span>
              </div>
              <div
                className="ExpressImeDrawerSegGroup"
                role="group"
                aria-label="字体大小"
              >
                {DRAWER_FONT_OPTIONS.map(option => {
                  const active =
                    (effectivePrefs.fontSize || 'normal') === option.value;
                  return (
                    <button
                      key={option.value}
                      type="button"
                      className={
                        active
                          ? 'ExpressImeDrawerSegBtn is-active'
                          : 'ExpressImeDrawerSegBtn'
                      }
                      aria-pressed={active}
                      onClick={() =>
                        patchPreferences({ fontSize: option.value })
                      }
                    >
                      <ExpressImeIcon
                        kind={active ? 'check' : 'allCards'}
                        size={16}
                      />
                      <span>{option.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="ExpressImeDrawerCard" data-testid="drawer-speech-rate">
              <div className="ExpressImeDrawerCard__head">
                <ExpressImeIcon kind="speak" size={18} />
                <span>朗读语速</span>
              </div>
              <div
                className="ExpressImeDrawerSegGroup"
                role="group"
                aria-label="朗读语速"
              >
                {DRAWER_SPEECH_RATE_OPTIONS.map(option => {
                  const active =
                    Number(effectivePrefs.speechRate ?? 1) === option.value;
                  return (
                    <button
                      key={option.value}
                      type="button"
                      className={
                        active
                          ? 'ExpressImeDrawerSegBtn is-active'
                          : 'ExpressImeDrawerSegBtn'
                      }
                      aria-pressed={active}
                      onClick={() =>
                        patchPreferences({ speechRate: option.value })
                      }
                    >
                      <ExpressImeIcon
                        kind={active ? 'check' : 'speak'}
                        size={16}
                      />
                      <span>{option.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <BoardAccessibilitySettings
              accessibility={accessibility}
              onAccessibilityChange={onAccessibilityChange}
            />

            <div
              className="ExpressImeDrawerCard"
              data-testid="drawer-receiver-language"
            >
              <div className="ExpressImeDrawerCard__head">
                <ExpressImeIcon kind="receiveCompact" size={18} />
                <span>说出图识别语言</span>
              </div>
              <div
                className="ExpressImeDrawerSegGroup"
                role="group"
                aria-label="说出图识别语言"
              >
                {RECEIVER_LANGUAGE_OPTIONS.map(option => {
                  const active =
                    receiverPrefs.recognitionLanguage === option.value;
                  return (
                    <button
                      key={option.value}
                      type="button"
                      className={
                        active
                          ? 'ExpressImeDrawerSegBtn is-active'
                          : 'ExpressImeDrawerSegBtn'
                      }
                      aria-pressed={active}
                      onClick={() => handleSelectReceiverLanguage(option.value)}
                    >
                      <ExpressImeIcon
                        kind={active ? 'check' : 'receiveCompact'}
                        size={16}
                      />
                      <span>{option.shortLabel}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div
              className="ExpressImeDrawerCard"
              data-testid="drawer-emergency-slot"
            >
              <div className="ExpressImeDrawerCard__head">
                <ExpressImeIcon kind="sosBell" size={18} />
                <span>紧急求助第 9 格</span>
              </div>
              <small className="ExpressImeDrawerCard__sub">
                当前：「{activeEmergencyPhrase.label}」
              </small>
              <div
                className="ExpressImeDrawerSegGroup"
                role="group"
                aria-label="紧急求助第 9 格"
              >
                {DRAWER_EMERGENCY_MODES.map(option => {
                  const active = emergencySlot.mode === option.value;
                  return (
                    <button
                      key={option.value}
                      type="button"
                      className={
                        active
                          ? 'ExpressImeDrawerSegBtn is-active'
                          : 'ExpressImeDrawerSegBtn'
                      }
                      aria-pressed={active}
                      title={
                        EMERGENCY_CUSTOM_SLOT_PRESETS[option.value]?.text ||
                        '家属自定义紧急短句'
                      }
                      onClick={() => handleEmergencyModeChange(option.value)}
                    >
                      <ExpressImeIcon
                        kind={active ? 'check' : 'sosBell'}
                        size={16}
                      />
                      <span>{option.label}</span>
                    </button>
                  );
                })}
              </div>
              {emergencySlot.mode === 'custom' && (
                <form
                  className="ExpressImeDrawerCustomForm"
                  onSubmit={handleEmergencyCustomSubmit}
                >
                  <input
                    type="text"
                    className="ExpressImeDrawerCustomInput"
                    aria-label="自定义紧急求助短句"
                    placeholder="例如：我有低血糖，请给我糖"
                    maxLength={EMERGENCY_CUSTOM_SLOT_MAX_LENGTH}
                    value={emergencyDraft}
                    onChange={event => {
                      setEmergencyDraft(event.target.value);
                      setEmergencyNotice('');
                    }}
                  />
                  <button
                    type="submit"
                    className="ExpressImeDrawerSegBtn is-active"
                  >
                    <ExpressImeIcon kind="check" size={16} />
                    <span>保存</span>
                  </button>
                </form>
              )}
              {emergencyNotice && (
                <div className="ExpressImeHintLine" role="status">
                  <ExpressImeIcon kind="info" size={16} />
                  <span>{emergencyNotice}</span>
                </div>
              )}
            </div>

            <h3>运行与图板管理</h3>
            <button
              type="button"
              className="ExpressImeDrawerRow"
              data-testid="drawer-scanner-entry"
              disabled={updateInProgress && !isScannerActive}
              onClick={() => openTool('scanner')}
            >
              <span className="ExpressImeDrawerRow__lead">
                <ExpressImeIcon kind="stop" size={20} />
                <span>扫描模式与急停</span>
              </span>
              <small>
                {isScannerActive
                  ? `运行中·${(Number(effectiveScannerSettings.delay) || 2000) / 1000}秒`
                  : '已关闭·开启与调速'}
              </small>
            </button>
            {onOpenPrintBoard && (
              <button
                type="button"
                className="ExpressImeDrawerRow"
                data-testid="drawer-print-board-btn"
                disabled={updateInProgress}
                onClick={() => {
                  closeAll();
                  onOpenPrintBoard();
                }}
              >
                <span className="ExpressImeDrawerRow__lead">
                  <ExpressImeIcon kind="allCards" size={20} />
                  <span>打印当前图板（PDF）</span>
                </span>
                <small>一键生成纸质备份</small>
              </button>
            )}
            {!demoMode && onOpenBoardShare && (
              <button
                type="button"
                className="ExpressImeDrawerRow"
                data-testid="drawer-share-board-btn"
                disabled={updateInProgress}
                onClick={() => {
                  closeAll();
                  onOpenBoardShare();
                }}
              >
                <span className="ExpressImeDrawerRow__lead">
                  <ExpressImeIcon kind="shareUp" size={20} />
                  <span>分享当前图板</span>
                </span>
                <small>公开与复制链接</small>
              </button>
            )}
            <button
              type="button"
              className="ExpressImeDrawerRow"
              disabled={updateInProgress}
              onClick={() => openTool('network')}
            >
              <span className="ExpressImeDrawerRow__lead">
                <ExpressImeIcon kind="muteToPicture" size={22} />
                <span>微信/离线与语音状态</span>
              </span>
              <small>离线正常可用</small>
            </button>
            <button
              type="button"
              className="ExpressImeDrawerRow"
              onClick={() => {
                toggleBrowserFullscreen();
                closeAll();
              }}
            >
              <span className="ExpressImeDrawerRow__lead">
                <ExpressImeIcon kind="fullShow" size={20} />
                <span>浏览器窗口全屏</span>
              </span>
              <small>整页全屏显示</small>
            </button>
            <button
              type="button"
              className="ExpressImeDrawerRow"
              onClick={() => {
                closeAll();
                if (onToggleBoardEdit) onToggleBoardEdit();
              }}
            >
              <span className="ExpressImeDrawerRow__lead">
                <ExpressImeIcon kind="edit" size={20} />
                <span>图板编辑 / 增删图卡</span>
              </span>
              <small>{isSelecting ? '退出编辑' : '读写分离管理'}</small>
            </button>
            <button
              type="button"
              className="ExpressImeDrawerRow"
              onClick={() => {
                if (onToggleLock) onToggleLock();
              }}
            >
              <span className="ExpressImeDrawerRow__lead">
                <ExpressImeIcon kind="lock" size={20} />
                <span>账户与防误触锁定</span>
              </span>
              <small>{isLocked ? '已锁定' : '未锁定'}</small>
            </button>
            {!demoMode && (
              <button
                type="button"
                className="ExpressImeDrawerRow"
                onClick={() => {
                  closeAll();
                  if (onOpenManagement) onOpenManagement();
                }}
              >
                <span className="ExpressImeDrawerRow__lead">
                  <ExpressImeIcon kind="folder" size={20} />
                  <span>照护资料与历史管理</span>
                </span>
                <small>常用语/私图/备份</small>
              </button>
            )}
            {!demoMode && (
              <Link
                to="/settings"
                data-testid="drawer-more-settings-link"
                className="ExpressImeDrawerRow ExpressImeDrawerLink ExpressImeDrawerRow--moreSettings"
                onClick={closeAll}
              >
                <span className="ExpressImeDrawerRow__lead">
                  <ExpressImeIcon kind="settings" size={20} />
                  <span>更多设置</span>
                </span>
                <small>完整系统设置</small>
              </Link>
            )}
            <footer
              className={highContrast ? 'ExpressImeDrawer__release CommunicationSupportHighContrast' : 'ExpressImeDrawer__release'}
            >
              <div>{version ? `当前版本 ${version}` : '当前版本未知'}</div>
              <button
                type="button"
                className="ExpressImeModalBtn ExpressImeDrawer__safeUpdate"
                onClick={onSafeUpdate}
                disabled={updateInProgress}
              >
                <ExpressImeIcon kind="refresh" size={20} />
                <span>{hasWaitingUpdate ? '立即切新版' : '检查更新'}</span>
              </button>
              <div className="ExpressImeHintLine" role="status">
                <ExpressImeIcon
                  kind={updateStatus === 'error' || updateStatus === 'offline' ? 'warn' : 'info'}
                  size={18}
                />
                <span>{UPDATE_STATUS_MESSAGES[updateStatus]}</span>
              </div>
            </footer>
          </div>
          <button
            type="button"
            className="ExpressImeDrawerBackdrop"
            aria-label="关闭侧边菜单遮罩"
            onClick={closeAll}
          />
        </div>
      </BoardMotionDialog>

      {open && activeTool === 'cues' && (
        <CueGuidedFinderDialog
          open
          boards={boards}
          intl={intl}
          originalItems={output}
          originalSentence={output.map(item => item.label || item.vocalization).join('')}
          onReturn={closeAll}
          onConfirm={({ tile, candidate }) => {
            if (onAddSymbolToOutput) {
              onAddSymbolToOutput({
                ...tile,
                boardId: candidate.boardId || tile.boardId,
                label: candidate.displayLabel
              });
            }
            closeAll();
          }}
        />
      )}

      <BoardMotionDialog
        fullScreen
        open={Boolean(open && activeTool && activeTool !== 'cues')}
        onClose={() => setActiveTool(null)}
        aria-label="辅助工具与设置"
        className={`ExpressImeOverlayDialog${darkClass}`}
        disableEscapeKeyDown
        onKeyDown={event =>
          handleDialogInput(event, {
            onBack: () => setActiveTool(null),
            onStop: onStopSpeech,
            isSpeaking,
            isScannerActive
          })
        }
      >
        <div className={`ExpressImeCandPage${handClass}${darkClass}`}>
          <header className="ExpressImeFullscreen__head">
            <button
              type="button"
              className="ExpressImeTopBtn"
              onClick={() => setActiveTool(null)}
              aria-label="返回更多菜单"
            >
              <ExpressImeIcon kind="back" size={18} />
              <span>返回</span>
            </button>
            <strong className="ExpressImeFullscreen__title">
              <ExpressImeIcon
                kind={
                  visibleTool === 'search'
                    ? 'search'
                    : visibleTool === 'remote'
                    ? 'folder'
                    : visibleTool === 'scanner'
                    ? 'stop'
                    : 'muteToPicture'
                }
                size={20}
              />
              <span>
                {visibleTool === 'search'
                  ? '按词搜图入句'
                  : visibleTool === 'remote'
                  ? '家属远程备好图组'
                  : visibleTool === 'scanner'
                  ? '扫描模式与急停'
                  : '微信/离线与语音状态'}
              </span>
            </strong>
            <span className="ExpressImeTopSpacer" aria-hidden="true" />
          </header>

          <div className="ExpressImeCandMain">
            {visibleTool === 'search' && (
              <div className="ExpressImeToolCard">
                <p className="ExpressImeHintLine">
                  <ExpressImeIcon kind="info" size={18} />
                  <span>本机图库优先匹配；点选图卡可直接加入当前表达句栏。</span>
                </p>
                <ExpressionPictureSearch
                  boards={boards}
                  intl={intl}
                  output={output}
                  onAdd={tile => {
                    if (onAddSymbolToOutput) onAddSymbolToOutput(tile);
                    closeAll();
                  }}
                />
              </div>
            )}

            {visibleTool === 'remote' && (
              <div className="ExpressImeToolCard">
                <p className="ExpressImeHintLine">
                  <ExpressImeIcon kind="info" size={18} />
                  <span>家属远程备好图组不覆盖原有图板，可点选入句、跳过或不用这组。</span>
                </p>
                {remotePreparedBoards.length === 0 ? (
                  <div className="ExpressImeEmptyCard" role="status">
                    <ExpressImeIcon kind="folder" size={28} />
                    <span>当前暂无待使用的远程备图组，可在照护资料管理中授权备图。</span>
                  </div>
                ) : (
                  remotePreparedBoards.map(preparedBoard => (
                    <div
                      key={preparedBoard.id}
                      className="ExpressImeToolSection"
                    >
                      <strong>{preparedBoard.name}</strong>
                      <div className="ExpressImeRemoteGrid">
                        {(preparedBoard.tiles || []).map(tile => (
                          <button
                            key={tile.id}
                            type="button"
                            className="ExpressImeRemoteTile"
                            onClick={() => {
                              onPickRemoteTile(preparedBoard, tile);
                              closeAll();
                            }}
                          >
                            {tile.image ? (
                              <img src={tile.image} alt="" />
                            ) : (
                              <ExpressImeIcon kind="textCard" size={36} />
                            )}
                            <span>{tile.label}</span>
                          </button>
                        ))}
                      </div>
                      <div className="ExpressImeConfirmedGrid">
                        <button
                          type="button"
                          className="ExpressImeModalBtn"
                          onClick={() => onSkipRemoteBoard(preparedBoard.id)}
                        >
                          <ExpressImeIcon kind="undo" size={18} />
                          <span>跳过这组</span>
                        </button>
                        <button
                          type="button"
                          className="ExpressImeModalBtn ExpressImeModalBtn--wrong"
                          onClick={() => onRejectRemoteBoard(preparedBoard.id)}
                        >
                          <ExpressImeIcon kind="noCircle" size={18} />
                          <span>不用这组</span>
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            )}

            {visibleTool === 'scanner' && (
              <div className="ExpressImeToolCard">
                <p className="ExpressImeHintLine">
                  <ExpressImeIcon kind="info" size={18} />
                  <span>
                    无障碍扫描激活时，主屏第 2 键自动翻红变为「停止」，随时可一按急停。
                  </span>
                </p>
                {isScannerActive ? (
                  <button
                    type="button"
                    data-testid="drawer-scanner-toggle"
                    className="ExpressImeModalBtn ExpressImeModalBtn--danger"
                    onClick={() => {
                      if (onDeactivateScanner) onDeactivateScanner();
                      closeAll();
                    }}
                  >
                    <ExpressImeIcon kind="stop" size={20} />
                    <span>立即停止自动扫描</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    data-testid="drawer-scanner-toggle"
                    className="ExpressImeModalBtn ExpressImeModalBtn--primary"
                    onClick={() => {
                      if (onActivateScanner) {
                        onActivateScanner();
                      } else if (onUpdateScannerSettings) {
                        onUpdateScannerSettings({ active: true });
                      }
                      closeAll();
                    }}
                  >
                    <ExpressImeIcon kind="play" size={20} />
                    <span>开启自动扫描</span>
                  </button>
                )}

                <div
                  className="ExpressImeDrawerCard"
                  data-testid="drawer-scanner-delay"
                >
                  <div className="ExpressImeDrawerCard__head">
                    <ExpressImeIcon kind="clock" size={18} />
                    <span>扫描速度（切换间隔）</span>
                  </div>
                  <div
                    className="ExpressImeDrawerSegGroup"
                    role="group"
                    aria-label="扫描速度"
                  >
                    {DRAWER_SCANNER_DELAY_OPTIONS.map(option => {
                      const active =
                        Number(effectiveScannerSettings.delay || 2000) ===
                        option.value;
                      return (
                        <button
                          key={option.value}
                          type="button"
                          className={
                            active
                              ? 'ExpressImeDrawerSegBtn is-active'
                              : 'ExpressImeDrawerSegBtn'
                          }
                          aria-pressed={active}
                          onClick={() => {
                            if (onUpdateScannerSettings) {
                              onUpdateScannerSettings({ delay: option.value });
                            }
                          }}
                        >
                          <ExpressImeIcon
                            kind={active ? 'check' : 'clock'}
                            size={16}
                          />
                          <span>{option.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div
                  className="ExpressImeDrawerCard"
                  data-testid="drawer-scanner-strategy"
                >
                  <div className="ExpressImeDrawerCard__head">
                    <ExpressImeIcon kind="settings" size={18} />
                    <span>扫描方式</span>
                  </div>
                  <div
                    className="ExpressImeDrawerSegGroup"
                    role="group"
                    aria-label="扫描方式"
                  >
                    {DRAWER_SCANNER_STRATEGY_OPTIONS.map(option => {
                      const active =
                        (effectiveScannerSettings.strategy || 'automatic') ===
                        option.value;
                      return (
                        <button
                          key={option.value}
                          type="button"
                          className={
                            active
                              ? 'ExpressImeDrawerSegBtn is-active'
                              : 'ExpressImeDrawerSegBtn'
                          }
                          aria-pressed={active}
                          onClick={() => {
                            if (onUpdateScannerSettings) {
                              onUpdateScannerSettings({
                                strategy: option.value
                              });
                            }
                          }}
                        >
                          <ExpressImeIcon
                            kind={active ? 'check' : 'settings'}
                            size={16}
                          />
                          <span>{option.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}

            {visibleTool === 'network' && (
              <div className="ExpressImeToolCard">
                <div className="ExpressImeStatusBanner ExpressImeStatusBanner--ok" role="status">
                  <ExpressImeIcon kind="check" size={20} />
                  <span>离线核心词卡、拼句、全屏大字与紧急求助均本机直接可用。</span>
                </div>
                <div className="ExpressImeStatusBanner ExpressImeStatusBanner--warn" role="status">
                  <ExpressImeIcon kind="muteToPicture" size={24} />
                  <span>
                    {(audioStatus && audioStatus.headline) ||
                      '浏览器无法读取手机音量开关，请点此试听'}
                    。请按侧面音量+键或拨回响铃，试听不会加入句栏。
                  </span>
                </div>
                <button
                  type="button"
                  className="ExpressImeModalBtn ExpressImeModalBtn--primary"
                  onClick={() => onTestSpeech && onTestSpeech()}
                >
                  <ExpressImeIcon kind="speak" size={20} />
                  <span>测试播报</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </BoardMotionDialog>
    </>
  );
}

BoardMenuDrawer.propTypes = {
  open: PropTypes.bool,
  onClose: PropTypes.func.isRequired,
  onStopSpeech: PropTypes.func,
  isSpeaking: PropTypes.bool,
  hasWaitingUpdate: PropTypes.bool,
  updateInProgress: PropTypes.bool,
  updateStatus: PropTypes.string,
  onSafeUpdate: PropTypes.func,
  galleries: PropTypes.arrayOf(PropTypes.object),
  activeGalleryId: PropTypes.string,
  onSelectGallery: PropTypes.func.isRequired,
  boards: PropTypes.arrayOf(PropTypes.object),
  intl: PropTypes.object,
  output: PropTypes.arrayOf(PropTypes.object),
  onAddSymbolToOutput: PropTypes.func,
  remotePreparedBoards: PropTypes.arrayOf(PropTypes.object),
  onSkipRemoteBoard: PropTypes.func,
  onRejectRemoteBoard: PropTypes.func,
  onPickRemoteTile: PropTypes.func,
  hasDeferredDraft: PropTypes.bool,
  onOpenDeferredDraft: PropTypes.func,
  isScannerActive: PropTypes.bool,
  scannerSettings: PropTypes.shape({
    active: PropTypes.bool,
    delay: PropTypes.number,
    strategy: PropTypes.string
  }),
  onActivateScanner: PropTypes.func,
  onDeactivateScanner: PropTypes.func,
  onUpdateScannerSettings: PropTypes.func,
  isLocked: PropTypes.bool,
  isSelecting: PropTypes.bool,
  onToggleLock: PropTypes.func,
  onToggleBoardEdit: PropTypes.func,
  onOpenCommunicatorDialog: PropTypes.func,
  onOpenDefaultBoardSelector: PropTypes.func,
  onOpenPrintBoard: PropTypes.func,
  onOpenBoardShare: PropTypes.func,
  careReturnPath: PropTypes.string,
  isDark: PropTypes.bool,
  preferences: PropTypes.object,
  onPreferencesChange: PropTypes.func,
  onOpenManagement: PropTypes.func,
  onOpenPassport: PropTypes.func,
  onOpenGuide: PropTypes.func,
  onSimpleExpression: PropTypes.func,
  onToggleTools: PropTypes.func,
  extraTools: PropTypes.bool,
  showSignIn: PropTypes.bool,
  accessibility: PropTypes.shape({
    tapDedupMs: PropTypes.number,
    touchRelease: PropTypes.bool,
    leftHanded: PropTypes.bool,
    beginnerMask: PropTypes.bool,
    keepScreenAwake: PropTypes.bool
  }),
  onAccessibilityChange: PropTypes.func,
  highContrast: PropTypes.bool,
  onToggleHighContrast: PropTypes.func,
  audioStatus: PropTypes.shape({
    systemVolumeState: PropTypes.string,
    appVolumeState: PropTypes.string,
    headline: PropTypes.string,
    guidance: PropTypes.string,
    shouldShowNotice: PropTypes.bool
  }),
  onTestSpeech: PropTypes.func,
  onMethodPreferencesChange: PropTypes.func,
  demoMode: PropTypes.bool
};

BoardMenuDrawer.defaultProps = {
  open: false,
  highContrast: false,
  onToggleHighContrast: null,
  audioStatus: null,
  onTestSpeech: null,
  isSpeaking: false,
  hasWaitingUpdate: false,
  updateInProgress: false,
  updateStatus: null,
  onSafeUpdate: null,
  galleries: [],
  activeGalleryId: '',
  boards: [],
  intl: null,
  output: [],
  onAddSymbolToOutput: null,
  remotePreparedBoards: [],
  onSkipRemoteBoard: () => {},
  onRejectRemoteBoard: () => {},
  onPickRemoteTile: () => {},
  hasDeferredDraft: false,
  onOpenDeferredDraft: null,
  isScannerActive: false,
  scannerSettings: null,
  onActivateScanner: null,
  onDeactivateScanner: null,
  onUpdateScannerSettings: null,
  isLocked: true,
  isSelecting: false,
  onToggleLock: null,
  onToggleBoardEdit: null,
  onOpenCommunicatorDialog: null,
  onOpenDefaultBoardSelector: null,
  onOpenPrintBoard: null,
  onOpenBoardShare: null,
  careReturnPath: '',
  isDark: false,
  preferences: null,
  onPreferencesChange: null,
  onOpenManagement: null,
  onOpenPassport: null,
  onOpenGuide: null,
  onSimpleExpression: null,
  onToggleTools: null,
  extraTools: false,
  showSignIn: false,
  accessibility: DEFAULT_BOARD_ACCESSIBILITY,
  onAccessibilityChange: () => {},
  onMethodPreferencesChange: null,
  demoMode: false
};
