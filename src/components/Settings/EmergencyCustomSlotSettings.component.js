import React, { useEffect, useState } from 'react';
import Button from '@material-ui/core/Button';
import Divider from '@material-ui/core/Divider';
import List from '@material-ui/core/List';
import ListItem from '@material-ui/core/ListItem';
import ListItemText from '@material-ui/core/ListItemText';
import MenuItem from '@material-ui/core/MenuItem';
import Select from '@material-ui/core/Select';
import TextField from '@material-ui/core/TextField';
import {
  buildEmergencyCustomPhrase,
  EMERGENCY_CUSTOM_SLOT_CHANGED_EVENT,
  EMERGENCY_CUSTOM_SLOT_MAX_LENGTH,
  EMERGENCY_CUSTOM_SLOT_PRESETS,
  loadEmergencyCustomSlot,
  saveEmergencyCustomSlot
} from '../../common/communicationSupport/emergencyCommunication';

export default function EmergencyCustomSlotSettings() {
  const [slot, setSlot] = useState(loadEmergencyCustomSlot);
  const [draftText, setDraftText] = useState(() => loadEmergencyCustomSlot().customText);
  const [saveFailed, setSaveFailed] = useState(false);
  const [savedNotice, setSavedNotice] = useState('');

  useEffect(() => {
    const sync = event => {
      const next = event?.detail || loadEmergencyCustomSlot();
      setSlot(next);
      setDraftText(next.customText || '');
    };
    window.addEventListener(EMERGENCY_CUSTOM_SLOT_CHANGED_EVENT, sync);
    return () => {
      window.removeEventListener(EMERGENCY_CUSTOM_SLOT_CHANGED_EVENT, sync);
    };
  }, []);

  function persist(next, notice = '') {
    const result = saveEmergencyCustomSlot(next);
    setSlot(result.slot);
    setDraftText(result.slot.customText);
    setSaveFailed(!result.ok);
    setSavedNotice(result.ok ? notice : '');
  }

  function handleModeChange(event) {
    const nextMode = event.target.value;
    persist(
      { ...slot, mode: nextMode, customText: draftText },
      nextMode === 'custom' ? '' : '已切换第 9 格急救短句'
    );
  }

  function handleCustomSubmit(event) {
    event.preventDefault();
    const trimmed = String(draftText || '').trim();
    persist(
      { mode: 'custom', customText: trimmed },
      trimmed
        ? '已保存自定义紧急求助短句'
        : '自定义短句为空，当前回退显示居家预设'
    );
  }

  const activePhrase = buildEmergencyCustomPhrase(slot);

  return (
    <div
      className="Settings__emergencySlot"
      data-testid="emergency-custom-slot-settings"
    >
      <Divider />
      <List disablePadding>
        <ListItem className="Settings__emergencySlotRow">
          <ListItemText
            primary="紧急求助第 9 格（场景/自定义）"
            secondary={`当前展示「${activePhrase.label}」，点击朗读「${activePhrase.text}」`}
          />
          <Select
            className="Settings__emergencySlotSelect"
            inputProps={{ 'aria-label': '紧急求助第 9 格设置' }}
            value={slot.mode}
            onChange={handleModeChange}
          >
            <MenuItem value="home">
              {`${EMERGENCY_CUSTOM_SLOT_PRESETS.home.title}（${EMERGENCY_CUSTOM_SLOT_PRESETS.home.label}）`}
            </MenuItem>
            <MenuItem value="hospital">
              {`${EMERGENCY_CUSTOM_SLOT_PRESETS.hospital.title}（${EMERGENCY_CUSTOM_SLOT_PRESETS.hospital.label}）`}
            </MenuItem>
            <MenuItem value="custom">家属自定义短句</MenuItem>
          </Select>
        </ListItem>
      </List>
      {slot.mode === 'custom' && (
        <form
          className="Settings__emergencySlotCustomForm"
          onSubmit={handleCustomSubmit}
        >
          <TextField
            className="Settings__emergencySlotInput"
            variant="outlined"
            size="small"
            value={draftText}
            placeholder="例如：我有低血糖，请给我糖"
            inputProps={{
              'aria-label': '自定义紧急求助短句',
              maxLength: EMERGENCY_CUSTOM_SLOT_MAX_LENGTH
            }}
            onChange={event => {
              setDraftText(event.target.value);
              setSavedNotice('');
            }}
          />
          <Button
            className="Settings__emergencySlotSave"
            type="submit"
            color="primary"
            variant="contained"
          >
            保存短句
          </Button>
        </form>
      )}
      {savedNotice && !saveFailed && (
        <p role="status" className="Settings__emergencySlotStatus">
          {savedNotice}
        </p>
      )}
      {saveFailed && (
        <p role="status" className="Settings__receiverError">
          偏好未保存，请重试
        </p>
      )}
    </div>
  );
}
