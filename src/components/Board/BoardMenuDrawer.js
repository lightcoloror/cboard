import SyncButton from '../Communicator/CommunicatorToolbar/SyncButton/SyncButton';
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

/**
 * Three-layer "☰ 更多与设置" Side Drawer + Secondary Tool Modal.
 * - Block 1 (常用设置): High-frequency patient controls only (guide, sentence tools,
 *   high contrast, font size, speech rate, anti-shake/one-hand/keep-awake,
 *   recognition language, emergency slot #9).
 * - Block 2 (更多设置 ›): Collapsed card entry to /settings.
 * - Block 3 (高级设置 ›): Collapsed card entry to /settings/advanced.
 * Low-frequency board/print/scanner/edit/account settings live in /settings.
 * Zero engineering issue codes in any visible label or aria-label.
 */

export default function BoardMenuDrawer({
  signedIn,
  quickUnlock,
  isLocked,
  onToggleLock,
  open,
  initialTool,
  onClose,
  onStopSpeech,
  isSpeaking,
  hasWaitingUpdate,
  updateInProgress,
  updateStatus,
  onSafeUpdate,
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
  onDeactivateScanner,
  careReturnPath,
  isDark,
  preferences,
  onPreferencesChange,
  onOpenGuide,
  onToggleTools,
  extraTools,
  accessibility,
  onAccessibilityChange,
  highContrast,
  onToggleHighContrast,
  audioStatus,
  onTestSpeech,
  demoMode
}) {
  const [activeTool, setActiveTool] = useState(initialTool || null);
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
    if (open && initialTool) {
      setActiveTool(initialTool);
    } else if (!open) {
      setActiveTool(null);
    }
  }, [open, initialTool]);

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

  const effectivePrefs =
    preferences || localPrefs || DEFAULT_COMMUNICATION_PREFERENCES;
  const visibleTool = activeTool || lastTool.current;
  const { leftHanded } = accessibility;
  const handClass = leftHanded ? ' ExpressImeMenu--leftHanded' : '';
  const darkClass = isDark ? ' is-dark' : '';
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

  function closeTool() {
    if (initialTool) {
      closeAll();
    } else {
      setActiveTool(null);
    }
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
        BackdropProps={{ style: { backgroundColor: 'transparent' } }}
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
              {signedIn && <SyncButton />}
              {quickUnlock && onToggleLock && (
                <button type="button" onClick={() => { closeAll(); onToggleLock(); }}>
                  {isLocked ? '一键解锁' : '锁定图板'}
                </button>
              )}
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

            {isScannerActive && onDeactivateScanner && (
              <button
                type="button"
                data-testid="drawer-scanner-emergency-stop"
                className="ExpressImeDrawerRow ExpressImeDrawerRow--danger"
                onClick={() => {
                  onDeactivateScanner();
                  closeAll();
                }}
              >
                <span className="ExpressImeDrawerRow__lead">
                  <ExpressImeIcon kind="stop" size={20} />
                  <span>立即停止自动扫描</span>
                </span>
                <small>急停</small>
              </button>
            )}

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

            <div data-testid="drawer-common-settings">
              <h3>常用设置</h3>
            </div>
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
              <small>新手引导</small>
            </button>

            {onToggleTools && (
              <button
                type="button"
                className="ExpressImeDrawerRow"
                aria-pressed={extraTools}
                onClick={() => {
                  closeAll();
                  onToggleTools();
                }}
              >
                <span className="ExpressImeDrawerRow__lead">
                  <ExpressImeIcon kind="savedPhrases" size={22} />
                  <span>{extraTools ? '收起句子工具' : '展开句子工具'}</span>
                </span>
                <small>联想与常用句</small>
              </button>
            )}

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
                  : '图卡位置不变'}
              </small>
            </button>

            <div
              className="ExpressImeDrawerCard"
              data-testid="drawer-font-size"
            >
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

            <div
              className="ExpressImeDrawerCard"
              data-testid="drawer-speech-rate"
            >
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
                <span>默认语音识别语言</span>
              </div>
              <div
                className="ExpressImeDrawerSegGroup"
                role="group"
                aria-label="默认语音识别语言"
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

            {!demoMode && (
              <div
                className="ExpressImeDrawer__navCards"
                data-testid="drawer-settings-entries"
              >
                <Link
                  to="/settings"
                  data-testid="drawer-more-settings-link"
                  className="ExpressImeDrawerRow ExpressImeDrawerLink ExpressImeDrawerRow--moreSettings"
                  onClick={closeAll}
                >
                  <span className="ExpressImeDrawerRow__lead">
                    <ExpressImeIcon kind="settings" size={20} />
                    <span className="ExpressImeDrawerRow__text">
                      <span>更多设置</span>
                      <small>图板管理、打印导入、照护与语音</small>
                    </span>
                  </span>
                  <span
                    className="ExpressImeDrawerRow__chevron"
                    aria-hidden="true"
                  >
                    <ExpressImeIcon kind="forward" size={18} />
                  </span>
                </Link>

                <Link
                  to="/settings/advanced"
                  data-testid="drawer-advanced-settings-link"
                  className="ExpressImeDrawerRow ExpressImeDrawerLink ExpressImeDrawerRow--advancedSettings"
                  onClick={closeAll}
                >
                  <span className="ExpressImeDrawerRow__lead">
                    <ExpressImeIcon kind="sliders" size={20} />
                    <span className="ExpressImeDrawerRow__text">
                      <span>高级设置</span>
                      <small>实时打字、暗黑模式、扫描与网格</small>
                    </span>
                  </span>
                  <span
                    className="ExpressImeDrawerRow__chevron"
                    aria-hidden="true"
                  >
                    <ExpressImeIcon kind="forward" size={18} />
                  </span>
                </Link>
              </div>
            )}

            <footer
              className={
                highContrast
                  ? 'ExpressImeDrawer__release CommunicationSupportHighContrast'
                  : 'ExpressImeDrawer__release'
              }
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
                  kind={
                    updateStatus === 'error' || updateStatus === 'offline'
                      ? 'warn'
                      : 'info'
                  }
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
          originalSentence={output
            .map(item => item.label || item.vocalization)
            .join('')}
          onReturn={closeTool}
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
        onClose={closeTool}
        aria-label="辅助工具与设置"
        className={`ExpressImeOverlayDialog${darkClass}`}
        disableEscapeKeyDown
        onKeyDown={event =>
          handleDialogInput(event, {
            onBack: closeTool,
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
              onClick={closeTool}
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
                    : 'muteToPicture'
                }
                size={20}
              />
              <span>
                {visibleTool === 'search'
                  ? '按词搜图入句'
                  : visibleTool === 'remote'
                  ? '家属远程备好图组'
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
                  <span>
                    本机图库优先匹配；点选图卡可直接加入当前表达句栏。
                  </span>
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
                  <span>
                    家属远程备好图组不覆盖原有图板，可点选入句、跳过或不用这组。
                  </span>
                </p>
                {remotePreparedBoards.length === 0 ? (
                  <div className="ExpressImeEmptyCard" role="status">
                    <ExpressImeIcon kind="folder" size={28} />
                    <span>
                      当前暂无待使用的远程备图组，可在照护资料管理中授权备图。
                    </span>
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

            {visibleTool === 'network' && (
              <div className="ExpressImeToolCard">
                <div
                  className="ExpressImeStatusBanner ExpressImeStatusBanner--ok"
                  role="status"
                >
                  <ExpressImeIcon kind="check" size={20} />
                  <span>
                    离线核心词卡、拼句、全屏大字与紧急求助均本机直接可用。
                  </span>
                </div>
                <div
                  className="ExpressImeStatusBanner ExpressImeStatusBanner--warn"
                  role="status"
                >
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
  initialTool: PropTypes.string,
  onClose: PropTypes.func.isRequired,
  onStopSpeech: PropTypes.func,
  isSpeaking: PropTypes.bool,
  hasWaitingUpdate: PropTypes.bool,
  updateInProgress: PropTypes.bool,
  updateStatus: PropTypes.string,
  onSafeUpdate: PropTypes.func,
  galleries: PropTypes.arrayOf(PropTypes.object),
  activeGalleryId: PropTypes.string,
  onSelectGallery: PropTypes.func,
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
  onOpenPrintBoard: PropTypes.func,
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
  initialTool: null,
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
  onSelectGallery: () => {},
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
  onOpenPrintBoard: null,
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
