import React, { useCallback, useEffect, useState } from 'react';
import { Button } from '@material-ui/core';
import { Link } from 'react-router-dom';
import {
  DEVICE_BACKUP_CHANGED_EVENT,
  getBackupHealthState,
  getBackupReminder,
  isNonStandaloneSafari,
  loadDeviceBackupMeta,
  readStorageStatus,
  requestStoragePersistence
} from '../../common/communicationSupport/storagePersistence';
import {
  loadCommunicationHistory,
  loadCommunicationSavedPhrases,
  loadPersonalImagePreferences
} from '../../common/communicationSupport/localData';
import { summarizeStorageQuota } from './storageQuotaHelpers';

const reminderKey = 'tuyujia-local-backup-reminded';

function formatBackupTime(timestamp) {
  if (!Number.isFinite(timestamp)) return '';
  try {
    const date = new Date(timestamp);
    const yyyy = date.getFullYear();
    const mm = String(date.getMonth() + 1).padStart(2, '0');
    const dd = String(date.getDate()).padStart(2, '0');
    const hh = String(date.getHours()).padStart(2, '0');
    const min = String(date.getMinutes()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd} ${hh}:${min}`;
  } catch {
    return '';
  }
}

function reminderCopy(reason) {
  if (reason === 'low-space') {
    return '本机空间快用完了，建议先导出备份 ZIP。';
  }
  if (reason === 'write-failed') {
    return '本机写入曾失败，建议立即导出可恢复备份 ZIP。';
  }
  if (reason === 'device-backup-due') {
    return '距上次已验真备份已超过 7 天且有新改动，建议更新备份 ZIP。';
  }
  return '本机有新增资料尚未留存已验真副本，建议先导出一份 ZIP 备份。';
}

export default function StorageProtection({ onBackup }) {
  const [status, setStatus] = useState(null);
  const [reminder, setReminder] = useState(null);
  const [health, setHealth] = useState(() => getBackupHealthState());
  const safariHint = isNonStandaloneSafari();

  const refreshState = useCallback(nextStatus => {
    try {
      const hasLocalData = Boolean(
        loadCommunicationHistory().length ||
          loadCommunicationSavedPhrases().length ||
          loadPersonalImagePreferences().length
      );
      const meta = loadDeviceBackupMeta();
      const nextHealth = getBackupHealthState({
        hasLocalData,
        meta,
        status: nextStatus
      });
      setHealth(nextHealth);
      const previous = Number(localStorage.getItem(reminderKey)) || undefined;
      setReminder(
        getBackupReminder({
          status: nextStatus,
          hasLocalData,
          changedSinceDeviceBackup: nextHealth.changedSinceDeviceBackup,
          lastBackupAt: nextHealth.lastVerifiedBackupAt ?? undefined,
          lastReminderAt: previous
        })
      );
    } catch (error) {
      // Storage denial leaves the caregiver controls available.
    }
  }, []);

  useEffect(() => {
    let current = true;
    let latestStatus = null;
    readStorageStatus().then(next => {
      if (!current) return;
      latestStatus = next;
      setStatus(next);
      refreshState(next);
    });
    const handleMetaChange = () => {
      if (current) refreshState(latestStatus);
    };
    window.addEventListener(DEVICE_BACKUP_CHANGED_EVENT, handleMetaChange);
    window.addEventListener('storage', handleMetaChange);
    return () => {
      current = false;
      window.removeEventListener(DEVICE_BACKUP_CHANGED_EVENT, handleMetaChange);
      window.removeEventListener('storage', handleMetaChange);
    };
  }, [refreshState]);

  const dismiss = () => {
    try {
      localStorage.setItem(reminderKey, String(Date.now()));
    } catch (_) {}
    setReminder(null);
  };

  const verifiedTimeText = formatBackupTime(health.lastVerifiedBackupAt);
  const quotaSummary = summarizeStorageQuota(status?.estimate);

  return (
    <div
      className="Settings__section Settings__storageCard"
      data-testid="storage-protection-section"
    >
      <h3>本机资料与可用空间</h3>
      <div
        data-testid="backup-health-state"
        data-backup-state={health.state}
        style={{ marginBottom: 6, lineHeight: 1.5 }}
      >
        <strong>备份状态：{health.label}</strong>
        {' · '}
        {health.state === 'unbacked'
          ? '尚未生成已验真可恢复 ZIP 副本（本机已存≠已备份）'
          : health.state === 'stale'
          ? `最近已验真副本：${verifiedTimeText}，有新改动或已超期，建议重新备份`
          : `最近已验真副本：${verifiedTimeText}${
              health.changedSinceDeviceBackup ? '（之后有新改动）' : ''
            }`}
      </div>
      <div className="Settings__quotaPanel" data-testid="storage-quota-panel">
        {quotaSummary.supported ? (
          <>
            <div
              className="Settings__quotaSummary"
              data-testid="storage-quota-summary"
            >
              <span>
                已用 <strong>{quotaSummary.usageText}</strong> / 总配额{' '}
                <strong>{quotaSummary.quotaText}</strong>
              </span>
              <span
                className={
                  quotaSummary.isHighUsage
                    ? 'Settings__quotaPercent is-high'
                    : 'Settings__quotaPercent'
                }
              >
                {quotaSummary.percent}%
              </span>
            </div>
            <div
              className="Settings__quotaTrack"
              role="progressbar"
              aria-label="本地存储空间占用"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={quotaSummary.clampedPercent}
              data-testid="storage-quota-bar"
            >
              <div
                className={
                  quotaSummary.isHighUsage
                    ? 'Settings__quotaFill is-high'
                    : 'Settings__quotaFill'
                }
                style={{ width: `${quotaSummary.clampedPercent}%` }}
              />
            </div>
            {quotaSummary.isHighUsage && (
              <div
                role="status"
                aria-live="polite"
                className="Settings__quotaWarning"
                data-testid="storage-quota-warning"
              >
                本地存储空间占用已超过 75%，建议导出备份或清理冗余缓存（系统绝不会自动删除您的数据）。
              </div>
            )}
          </>
        ) : (
          <div
            className="Settings__quotaFallback"
            data-testid="storage-quota-fallback"
          >
            浏览器暂未提供可用空间估算，不影响正常使用与导出备份。
          </div>
        )}
      </div>
      <div>
        {status?.persistence === 'granted'
          ? '浏览器已允许保留本机资料（换机/清缓存仍需靠 ZIP 副本恢复）'
          : '浏览器仍可能回收本机资料'}
      </div>
      {safariHint && (
        <div
          role="note"
          data-testid="safari-backup-hint"
          style={{
            marginTop: 6,
            padding: '6px 10px',
            borderRadius: 8,
            background: '#fff8e1',
            color: '#5d4037',
            fontSize: 13
          }}
        >
          Safari 浏览器长期未打开可能自动清理本机资料，建议「添加到主屏幕」并定期导出本机备份 ZIP。
        </div>
      )}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 6 }}>
        <Button
          size="small"
          onClick={async () => {
            await requestStoragePersistence();
            const next = await readStorageStatus();
            setStatus(next);
            refreshState(next);
          }}
        >
          保护本机资料
        </Button>
        <Button size="small" onClick={() => onBackup && onBackup()}>
          备份本机资料 ZIP
        </Button>
      </div>
      {reminder && (
        <div role="status" style={{ marginTop: 8 }}>
          <div>{reminderCopy(reminder.reason)}</div>
          <Button
            size="small"
            component={Link}
            to="/settings/export"
            onClick={dismiss}
          >
            导出图板 OBZ
          </Button>
          <Button
            size="small"
            onClick={() => {
              dismiss();
              onBackup && onBackup();
            }}
          >
            备份本机资料 ZIP
          </Button>
          <Button size="small" onClick={dismiss}>
            稍后
          </Button>
        </div>
      )}
    </div>
  );
}
