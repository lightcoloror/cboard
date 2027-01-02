import React, { useState } from 'react';
import Paper from '@material-ui/core/Paper';
import List from '@material-ui/core/List';
import ListItem from '@material-ui/core/ListItem';
import ListItemText from '@material-ui/core/ListItemText';
import Switch from '@material-ui/core/Switch';
import Button from '@material-ui/core/Button';
import {
  copySanitizedDiagnostics,
  getAnonymousErrorReportingEnabled,
  readClientErrorLogs,
  setAnonymousErrorReportingEnabled
} from '../../common/communicationSupport/clientErrorTelemetry';

export default function ClientDiagnosticsSettings() {
  const [
    anonymousErrorReportingEnabled,
    setAnonymousErrorReportingEnabledState
  ] = useState(() => getAnonymousErrorReportingEnabled());
  const [copyStatus, setCopyStatus] = useState('');
  const errorCount = readClientErrorLogs().length;

  function handleToggleReporting(event) {
    const next = Boolean(event?.target?.checked);
    setAnonymousErrorReportingEnabled(next);
    setAnonymousErrorReportingEnabledState(next);
  }

  async function handleCopyDiagnostics() {
    const result = await copySanitizedDiagnostics();
    setCopyStatus(
      result.ok
        ? '已复制脱敏诊断信息（不含对话正文、姓名与私照）'
        : '当前浏览器不支持自动复制，请稍后重试'
    );
  }

  return (
    <Paper
      className="Settings__diagnosticsCard"
      data-testid="settings-client-diagnostics"
      style={{ marginTop: 12, padding: '8px 16px' }}
    >
      <List disablePadding>
        <ListItem divider disableGutters>
          <ListItemText
            primary="匿名错误上报（默认关闭）"
            secondary="关闭时不会对外发送任何日志；手动开启后仅在出错时向自有后端发送脱敏错误摘要，绝不含对话正文、姓名、自定义图卡或照片。"
          />
          <Switch
            color="primary"
            checked={anonymousErrorReportingEnabled}
            onChange={handleToggleReporting}
            inputProps={{
              'aria-label': '匿名错误上报',
              'data-testid': 'settings-anonymous-error-reporting-switch'
            }}
          />
        </ListItem>
        <ListItem disableGutters style={{ flexWrap: 'wrap', gap: 12 }}>
          <ListItemText
            primary="脱敏诊断信息"
            secondary={`本机环形日志已记录 ${errorCount} 条（最多保留最近 30 条，已剥离正文、Token 与私照）`}
          />
          <Button
            type="button"
            variant="outlined"
            color="primary"
            data-testid="settings-copy-diagnostics-btn"
            onClick={handleCopyDiagnostics}
          >
            一键复制脱敏诊断信息
          </Button>
        </ListItem>
      </List>
      {copyStatus && (
        <p
          role="status"
          aria-live="polite"
          data-testid="settings-copy-diagnostics-status"
          style={{ margin: '6px 0 8px', fontSize: '0.875rem', color: '#146152' }}
        >
          {copyStatus}
        </p>
      )}
    </Paper>
  );
}
