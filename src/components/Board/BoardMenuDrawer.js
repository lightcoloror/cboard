import React, { useEffect, useRef, useState } from 'react';
import PropTypes from 'prop-types';
import { UPDATE_STATUS_MESSAGES } from '../Settings/Tuyujia/releaseChannel';
import BoardMotionDialog from './BoardMotionDialog';
import { DEFAULT_BOARD_ACCESSIBILITY } from './boardAccessibility';
import { isScreenWakeLockSupported } from '../../common/communicationSupport/screenWakeLock';
import { Link } from 'react-router-dom';
import ExpressImeIcon from './ExpressImeIcons';
import { handleDialogInput } from './externalInputGuard';
import CueGuidedFinderDialog from './CommunicationSupport/CueGuidedFinderDialog.component';
import ExpressionPictureSearch from './CommunicationSupport/ExpressionPictureSearch.component';
import CommunicationMethodPreferencesSection from './CommunicationSupport/CommunicationMethodPreferencesSection.component';

/**
 * L1 "☰ 更多与设置" Side Drawer + Secondary Tool Modal.
 * Consolidates gallery switching, picture search, remote prepared boards,
 * listen-numbers, scanner control, display accessibility, board editing,
 * lock/account, 6-tab care management, and advanced settings.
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
  onDeactivateScanner,
  isLocked,
  isSelecting,
  onToggleLock,
  onToggleBoardEdit,
  navigationMenu,
  onOpenAccessibility,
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
  const lastTool = useRef(null);
  const version = process.env.REACT_APP_RELEASE_COMMIT?.slice(0, 7);
  useEffect(() => {
    if (activeTool) lastTool.current = activeTool;
  }, [activeTool]);
  const visibleTool = activeTool || lastTool.current;
  const {
    tapDedupMs,
    touchRelease,
    leftHanded,
    beginnerMask,
    keepScreenAwake
  } = accessibility;
  const screenAwakeEnabled = keepScreenAwake !== false;
  const wakeLockSupported = isScreenWakeLockSupported();
  const handClass = leftHanded ? ' ExpressImeMenu--leftHanded' : '';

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
        className="ExpressImeDrawerDialog"
        disableEscapeKeyDown
        onKeyDown={event =>
          handleDialogInput(event, {
            onBack: closeAll,
            onStop: onStopSpeech,
            isSpeaking,
            isScannerActive
          })
        }
        PaperProps={{ className: 'ExpressImeDrawerPaper' }}
      >
        <div className={`ExpressImeDrawerLayout${handClass}`}>
          <div
            className="ExpressImeDrawer"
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

            <h3>无障碍与运行控制</h3>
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
            <fieldset className="BoardAccessibilitySettings">
              <legend>图卡操作与新手模式</legend>
              <label className="BoardAccessibilitySettings__row">
                <span>防手抖重复点按</span>
                <select
                  value={tapDedupMs}
                  onChange={event => onAccessibilityChange('tapDedupMs', Number(event.target.value))}
                >
                  <option value={0}>关闭</option>
                  <option value={250}>轻度（250 ms）</option>
                  <option value={350}>标准（350 ms）</option>
                  <option value={450}>重度（450 ms）</option>
                </select>
              </label>
              <label className="BoardAccessibilitySettings__row">
                <input
                  type="checkbox"
                  checked={touchRelease}
                  onChange={event => onAccessibilityChange('touchRelease', event.target.checked)}
                />
                <span>抬手才选中</span>
              </label>
              {touchRelease && (
                <small>按住片刻再滑向目标图卡，抬手选中。直接滑动可滚动图板。</small>
              )}
              <label className="BoardAccessibilitySettings__row">
                <input
                  type="checkbox"
                  checked={leftHanded}
                  onChange={event => onAccessibilityChange('leftHanded', event.target.checked)}
                />
                <span>右偏瘫左手单手模式</span>
              </label>
              <label className="BoardAccessibilitySettings__row">
                <input
                  type="checkbox"
                  checked={beginnerMask}
                  onChange={event => onAccessibilityChange('beginnerMask', event.target.checked)}
                />
                <span>新手精简（关闭即全显）</span>
              </label>
              <label
                className="BoardAccessibilitySettings__row"
                style={{ minHeight: 48 }}
              >
                <input
                  type="checkbox"
                  checked={screenAwakeEnabled}
                  onChange={event =>
                    onAccessibilityChange('keepScreenAwake', event.target.checked)
                  }
                />
                <ExpressImeIcon kind="screenAwake" size={20} />
                <span>沟通时屏幕常亮</span>
              </label>
              <small role="note">
                {!screenAwakeEnabled
                  ? '已关闭，按设备系统设置自动熄屏'
                  : wakeLockSupported
                  ? '指图和等对方看屏时不熄屏，离开沟通页自动恢复'
                  : '当前浏览器暂不支持自动常亮，点图与播报正常可用'}
              </small>
            </fieldset>
            <button
              type="button"
              className="ExpressImeDrawerRow"
              disabled={updateInProgress && !isScannerActive}
              onClick={() => {
                if (isScannerActive && onDeactivateScanner) {
                  onDeactivateScanner();
                  closeAll();
                } else {
                  openTool('scanner');
                }
              }}
            >
              <span className="ExpressImeDrawerRow__lead">
                <ExpressImeIcon kind="stop" size={20} />
                <span>扫描模式与急停</span>
              </span>
              <small>{isScannerActive ? '运行中·点此停' : '已关闭'}</small>
            </button>
            <button
              type="button"
              className="ExpressImeDrawerRow"
              onClick={() => {
                closeAll();
                if (onOpenAccessibility) onOpenAccessibility();
              }}
            >
              <span className="ExpressImeDrawerRow__lead">
                <ExpressImeIcon kind="allCards" size={20} />
                <span>显示与易用性</span>
              </span>
              <small>字号对比语速</small>
            </button>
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

            <h3>图板编辑与账户安全</h3>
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

            {navigationMenu && (
              <div className="ExpressImeDrawer__navbarBox">
                {navigationMenu}
              </div>
            )}

            <h3>照护资料管理与更多设置</h3>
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
                className="ExpressImeDrawerRow ExpressImeDrawerLink"
                onClick={closeAll}
              >
                <span className="ExpressImeDrawerRow__lead">
                  <ExpressImeIcon kind="settings" size={20} />
                  <span>全部系统设置</span>
                </span>
                <small>语音/图库/隐私</small>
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
                <span>使用引导（三步入门）</span>
              </span>
              <small>随时重新查看</small>
            </button>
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
        className="ExpressImeOverlayDialog"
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
        <div className={`ExpressImeCandPage${handClass}`}>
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
                {isScannerActive && (
                  <button
                    type="button"
                    className="ExpressImeModalBtn ExpressImeModalBtn--danger"
                    onClick={() => {
                      if (onDeactivateScanner) onDeactivateScanner();
                      closeAll();
                    }}
                  >
                    <ExpressImeIcon kind="stop" size={20} />
                    <span>立即停止自动扫描</span>
                  </button>
                )}
                {!demoMode && (
                  <Link
                    to="/settings/scanning"
                    className="ExpressImeModalBtn ExpressImeDrawerLink"
                    onClick={closeAll}
                  >
                    <ExpressImeIcon kind="settings" size={20} />
                    <span>前往扫描详细参数设置</span>
                  </Link>
                )}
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
                {!demoMode && (
                  <Link
                    to="/settings/speech"
                    className="ExpressImeModalBtn ExpressImeDrawerLink"
                    onClick={closeAll}
                  >
                    <ExpressImeIcon kind="speak" size={20} />
                    <span>打开声音与语音引擎设置</span>
                  </Link>
                )}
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
  onDeactivateScanner: PropTypes.func,
  isLocked: PropTypes.bool,
  isSelecting: PropTypes.bool,
  onToggleLock: PropTypes.func,
  onToggleBoardEdit: PropTypes.func,
  navigationMenu: PropTypes.node,
  onOpenAccessibility: PropTypes.func,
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
  onDeactivateScanner: null,
  isLocked: true,
  isSelecting: false,
  onToggleLock: null,
  onToggleBoardEdit: null,
  navigationMenu: null,
  onOpenAccessibility: null,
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
