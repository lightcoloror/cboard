import React, { useState } from 'react';
import PropTypes from 'prop-types';
import Paper from '@material-ui/core/Paper';
import Button from '@material-ui/core/Button';
import pkg from '../../../package.json';
import {
  copySanitizedDiagnostics,
  getAppBuildIdentifier,
  readClientErrorLogs
} from '../../common/communicationSupport/clientErrorTelemetry';

export const APP_RELEASE_HIGHLIGHTS = [
  '新增异常页面兜底、沟通界面屏幕防熄屏、5 秒误删撤回与离线状态提示。',
  '朗读设置区新增一键试听测试音与 3 点无声排查提示，离线即可自检。',
  '备份区新增本地存储空间水位条、换机 3 步搬家指引与添加到桌面引导。',
  '全流程坚持离线可用与隐私脱敏，诊断信息不含对话正文、姓名与私照。'
];

export const OPEN_SOURCE_ATTRIBUTIONS = [
  {
    name: 'ARASAAC 象形图库',
    license: 'CC BY-NC-SA 4.0',
    detail: '由 Sergio Palao 设计，阿拉贡政府（ARASAAC）提供。'
  },
  {
    name: 'Mulberry Symbols',
    license: 'CC BY-SA 2.0 UK',
    detail: '免费开源 AAC 符号集，遵循署名-相同方式共享许可。'
  },
  {
    name: 'Cboard 开源基座',
    license: 'GPL-3.0',
    detail: '图语家基于开源 AAC 项目 Cboard 构建并面向中文照护场景增强。'
  }
];

export default function AboutTuyujiaCard({
  appVersion = pkg.version,
  buildIdentifier,
  onCopyDiagnostics = copySanitizedDiagnostics,
  readErrorLogs = readClientErrorLogs
}) {
  const [copyStatus, setCopyStatus] = useState('');
  const resolvedBuild = buildIdentifier || getAppBuildIdentifier();
  const recentLogCount = (() => {
    try {
      const logs = readErrorLogs();
      return Array.isArray(logs) ? logs.length : 0;
    } catch (_) {
      return 0;
    }
  })();

  async function handleCopy() {
    try {
      const result = await onCopyDiagnostics();
      setCopyStatus(
        result?.ok
          ? '已复制脱敏诊断信息，粘贴到反馈渠道即可协助定位问题（不含对话正文、姓名与私照）。'
          : '当前浏览器暂不支持自动复制，请稍后重试或截图版本标识反馈。'
      );
    } catch (_) {
      setCopyStatus('复制脱敏诊断信息失败，请稍后重试。');
    }
  }

  return (
    <Paper
      className="Settings__aboutCard"
      data-testid="settings-about-tuyujia"
    >
      <div className="Settings__aboutHeader">
        <h4>关于图语家</h4>
        <div className="Settings__aboutBadges" data-testid="about-version-meta">
          <span className="Settings__aboutBadge">应用版本 v{appVersion}</span>
          <span className="Settings__aboutBadge">构建标识 {resolvedBuild}</span>
        </div>
      </div>

      <div className="Settings__aboutBlock">
        <strong>近期更新要点</strong>
        <ul className="Settings__aboutList">
          {APP_RELEASE_HIGHLIGHTS.map((item, idx) => (
            <li key={idx}>{item}</li>
          ))}
        </ul>
      </div>

      <div
        className="Settings__aboutBlock"
        data-testid="about-cc-attributions"
      >
        <strong>开源图标与许可署名</strong>
        <ul className="Settings__aboutList">
          {OPEN_SOURCE_ATTRIBUTIONS.map(item => (
            <li key={item.name}>
              <strong>
                {item.name}（{item.license}）：
              </strong>
              <span>{item.detail}</span>
            </li>
          ))}
        </ul>
      </div>

      <div className="Settings__aboutDiagnostics">
        <div className="Settings__aboutDiagnosticsText">
          <strong>脱敏诊断与反馈指引</strong>
          <p className="Settings__cardHint">
            遇到朗读无声、页面异常或导入问题时，点击下方按钮即可复制脱敏诊断包（已含版本、浏览器环境与最近{' '}
            {recentLogCount}{' '}
            条脱敏日志，自动剔除对话正文、姓名与私照），再通过反馈渠道粘贴发给我们。
          </p>
        </div>
        <Button
          type="button"
          variant="outlined"
          color="primary"
          data-testid="about-copy-diagnostics-btn"
          onClick={handleCopy}
        >
          一键复制脱敏诊断与反馈信息
        </Button>
      </div>

      {copyStatus && (
        <p
          role="status"
          aria-live="polite"
          data-testid="about-copy-diagnostics-status"
          className="Settings__aboutCopyStatus"
        >
          {copyStatus}
        </p>
      )}
    </Paper>
  );
}

AboutTuyujiaCard.propTypes = {
  appVersion: PropTypes.string,
  buildIdentifier: PropTypes.string,
  onCopyDiagnostics: PropTypes.func,
  readErrorLogs: PropTypes.func
};
