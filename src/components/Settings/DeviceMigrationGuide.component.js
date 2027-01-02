import React, { useEffect, useState } from 'react';
import PropTypes from 'prop-types';
import { Link } from 'react-router-dom';
import Paper from '@material-ui/core/Paper';
import Button from '@material-ui/core/Button';

export function isStandaloneDisplayMode(
  nav = typeof navigator !== 'undefined' ? navigator : undefined,
  win = typeof window !== 'undefined' ? window : undefined
) {
  try {
    if (nav?.standalone === true) return true;
    if (
      typeof win?.matchMedia === 'function' &&
      (win.matchMedia('(display-mode: standalone)')?.matches ||
        win.matchMedia('(display-mode: fullscreen)')?.matches)
    ) {
      return true;
    }
    return false;
  } catch (_) {
    return false;
  }
}

export default function DeviceMigrationGuide({
  onExportZip,
  checkStandalone = isStandaloneDisplayMode,
  initialDeferredPrompt = null
}) {
  const [installExpanded, setInstallExpanded] = useState(false);
  const [deferredPrompt, setDeferredPrompt] = useState(initialDeferredPrompt);
  const [installStatus, setInstallStatus] = useState('');
  const standalone = checkStandalone();

  useEffect(() => {
    if (standalone || typeof window === 'undefined') return undefined;
    const handleBeforeInstallPrompt = event => {
      if (typeof event?.preventDefault === 'function') {
        event.preventDefault();
      }
      setDeferredPrompt(event);
    };
    const handleAppInstalled = () => {
      setDeferredPrompt(null);
      setInstallStatus('已添加到桌面，下次可直接从手机桌面图标打开。');
    };
    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);
    return () => {
      window.removeEventListener(
        'beforeinstallprompt',
        handleBeforeInstallPrompt
      );
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, [standalone]);

  async function handlePromptInstall() {
    if (!deferredPrompt || typeof deferredPrompt.prompt !== 'function') return;
    try {
      await deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice;
      if (choice?.outcome === 'accepted') {
        setInstallStatus('已确认添加到桌面，请稍候片刻即可在桌面看到图标。');
      } else {
        setInstallStatus('已取消本次添加，随时可以再次点击安装或按下方步骤操作。');
      }
    } catch (_) {
      setInstallStatus('浏览器未弹出安装框，请按下方步骤手动添加到桌面。');
    } finally {
      setDeferredPrompt(null);
    }
  }

  return (
    <Paper
      className="Settings__migrationCard"
      data-testid="device-migration-card"
    >
      <h4>换机 3 步搬家</h4>
      <p className="Settings__cardHint">
        更换手机或平板时，按以下 3 步即可把图板、常用语和本机照片完整带到新设备：
      </p>
      <ol className="Settings__migrationSteps">
        <li>
          <strong>导出整库 ZIP：</strong>
          <span>在旧手机点击「导出整库 ZIP」，保存带验真的完整备份文件（也可导出 OBZ 图板包）。</span>
        </li>
        <li>
          <strong>发给新手机：</strong>
          <span>打开微信「文件传输助手」，把刚导出的备份文件发到新手机并存到本机文件。</span>
        </li>
        <li>
          <strong>新手机导入恢复：</strong>
          <span>在新手机打开图语家「全部设置 → 图板与备份」，点击「新手机导入恢复」选中该文件即可。</span>
        </li>
      </ol>

      <div className="Settings__migrationActions">
        <Button
          type="button"
          variant="contained"
          color="primary"
          size="small"
          data-testid="migration-export-zip-btn"
          onClick={() => onExportZip && onExportZip()}
        >
          导出整库 ZIP
        </Button>
        <Button
          variant="outlined"
          color="primary"
          size="small"
          component={Link}
          to="/settings/export"
          data-testid="migration-export-obz-btn"
        >
          导出图板 OBZ
        </Button>
        <Button
          variant="outlined"
          color="primary"
          size="small"
          component={Link}
          to="/settings/import"
          data-testid="migration-import-restore-btn"
        >
          新手机导入恢复
        </Button>
      </div>

      {!standalone && (
        <div
          className="Settings__pwaGuide"
          data-testid="pwa-install-guide"
        >
          <div className="Settings__pwaGuideHeader">
            <Button
              type="button"
              variant="text"
              color="primary"
              size="small"
              aria-expanded={installExpanded}
              aria-controls="settings-pwa-install-guide-body"
              data-testid="pwa-install-guide-toggle"
              onClick={() => setInstallExpanded(prev => !prev)}
            >
              添加到桌面（像 App 一样一键打开）
              <span aria-hidden="true" style={{ marginLeft: 4 }}>
                {installExpanded ? '▴' : '▾'}
              </span>
            </Button>

            {deferredPrompt && (
              <Button
                type="button"
                variant="outlined"
                color="primary"
                size="small"
                data-testid="pwa-install-prompt-btn"
                onClick={handlePromptInstall}
              >
                一键添加到桌面
              </Button>
            )}
          </div>

          {installStatus && (
            <p
              role="status"
              aria-live="polite"
              data-testid="pwa-install-status"
              className="Settings__pwaInstallStatus"
            >
              {installStatus}
            </p>
          )}

          {installExpanded && (
            <div
              id="settings-pwa-install-guide-body"
              className="Settings__pwaGuideBody"
              data-testid="pwa-install-guide-body"
            >
              <div>
                <strong>iOS Safari 添加步骤：</strong>
                <span>
                  点击底部（或地址栏旁）「分享」图标 → 向上滑动菜单选择「添加到主屏幕」→ 点击右上角「添加」。
                </span>
              </div>
              <div>
                <strong>Android Chrome / Edge 添加步骤：</strong>
                <span>
                  点击浏览器右上角「⋮」或底部「≡」菜单 → 选择「添加到主屏幕」或「安装应用」→ 确认添加。
                </span>
              </div>
            </div>
          )}
        </div>
      )}
    </Paper>
  );
}

DeviceMigrationGuide.propTypes = {
  onExportZip: PropTypes.func,
  checkStandalone: PropTypes.func,
  initialDeferredPrompt: PropTypes.object
};
