import React, { useEffect, useState } from 'react';
import { Button } from '@material-ui/core';
import { Link } from 'react-router-dom';
import {
  getBackupReminder, readStorageStatus, requestStoragePersistence
} from '../../common/communicationSupport/storagePersistence';
import {
  loadCommunicationHistory, loadCommunicationSavedPhrases, loadPersonalImagePreferences
} from '../../common/communicationSupport/localData';

const reminderKey = 'tuyujia-local-backup-reminded';

export default function StorageProtection({ onBackup }) {
  const [status, setStatus] = useState(null);
  const [reminder, setReminder] = useState(null);
  useEffect(() => {
    let current = true;
    readStorageStatus().then(next => {
      if (!current) return;
      setStatus(next);
      try {
        const hasLocalData = Boolean(loadCommunicationHistory().length ||
          loadCommunicationSavedPhrases().length || loadPersonalImagePreferences().length);
        const previous = Number(localStorage.getItem(reminderKey)) || undefined;
        setReminder(getBackupReminder({ status: next, hasLocalData, lastReminderAt: previous }));
      } catch (error) {
        // Storage denial leaves the caregiver controls available.
      }
    });
    return () => { current = false; };
  }, []);
  const dismiss = () => {
    try { localStorage.setItem(reminderKey, String(Date.now())); } catch (_) {}
    setReminder(null);
  };
  return (
    <div className="Settings__section">
      <h3>本机资料与可用空间</h3>
      <div>{status?.estimate
        ? '此站点已使用约 ' + Math.round(status.estimate.usedRatio * 100) + '% 的浏览器配额'
        : '浏览器未提供可用空间估算'}</div>
      <div>{status?.persistence === 'granted' ? '浏览器已允许保留本机资料' : '浏览器仍可能回收本机资料'}</div>
      <Button size="small" onClick={async () => {
        await requestStoragePersistence();
        setStatus(await readStorageStatus());
      }}>保护本机资料</Button>
      {reminder && (
        <div role="status">
          {reminder.reason === 'low-space' ? '本机空间快用完了，可以先备份。' : '有本机资料，可以留一份备份。'}
          <Button size="small" component={Link} to="/settings/export" onClick={dismiss}>导出图板 OBZ</Button>
          <Button size="small" onClick={() => { dismiss(); onBackup(); }}>备份本机资料 ZIP</Button>
          <Button size="small" onClick={dismiss}>稍后</Button>
        </div>
      )}
    </div>
  );
}
