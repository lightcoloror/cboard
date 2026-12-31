import React, { useEffect, useState } from 'react';
import Paper from '@material-ui/core/Paper';
import List from '@material-ui/core/List';
import ListItem from '@material-ui/core/ListItem';
import ListItemText from '@material-ui/core/ListItemText';
import ListSubheader from '@material-ui/core/ListSubheader';
import Switch from '@material-ui/core/Switch';
import Select from '@material-ui/core/Select';
import MenuItem from '@material-ui/core/MenuItem';
import {
  loadReceiverPreferences,
  RECEIVER_LANGUAGE_OPTIONS,
  RECEIVER_PREFERENCES_CHANGED_EVENT,
  saveReceiverPreferences
} from '../../common/communicationSupport/receiverPreferences';

export default function ReceiverSettings() {
  const [prefs, setPrefs] = useState(loadReceiverPreferences);
  const [saveFailed, setSaveFailed] = useState(false);

  useEffect(() => {
    const sync = event => {
      setPrefs(event?.detail || loadReceiverPreferences());
    };
    window.addEventListener(RECEIVER_PREFERENCES_CHANGED_EVENT, sync);
    return () => {
      window.removeEventListener(RECEIVER_PREFERENCES_CHANGED_EVENT, sync);
    };
  }, []);

  function updateField(key, value) {
    const next = { ...prefs, [key]: value };
    const result = saveReceiverPreferences(next);
    setPrefs(result.preferences);
    setSaveFailed(!result.ok);
  }

  return (
    <Paper
      className="Settings__section Settings__receiverSection"
      data-testid="receiver-settings-section"
    >
      <List
        subheader={
          <ListSubheader component="div">说出图识别与输入</ListSubheader>
        }
      >
        <ListItem divider>
          <ListItemText
            primary="识别语言偏好"
            secondary="决定「说出图」默认按普通话还是粤语识别；也可在接收端标题右上角临时切换"
          />
          <Select
            className="Settings__receiverLangSelect"
            inputProps={{ 'aria-label': '识别语言偏好' }}
            value={prefs.recognitionLanguage}
            onChange={event =>
              updateField('recognitionLanguage', event.target.value)
            }
          >
            {RECEIVER_LANGUAGE_OPTIONS.map(option => (
              <MenuItem key={option.value} value={option.value}>
                {option.label}
              </MenuItem>
            ))}
          </Select>
        </ListItem>
        <ListItem divider>
          <ListItemText
            primary="说话轻时打开（收音灵敏度）"
            secondary="默认自动平衡；说话声音偏轻时开启，更容易收音"
          />
          <Switch
            color="primary"
            checked={prefs.weakVoiceSafeMode}
            inputProps={{ 'aria-label': '说话轻时打开（收音灵敏度）' }}
            onChange={event =>
              updateField('weakVoiceSafeMode', event.target.checked)
            }
          />
        </ListItem>
        <ListItem>
          <ListItemText
            primary="图片识字（OCR）"
            secondary="默认关闭；开启后在「说出图」输入框右侧显示小相机图标"
          />
          <Switch
            color="primary"
            checked={prefs.imageOcrEnabled}
            inputProps={{ 'aria-label': '图片识字（OCR）' }}
            onChange={event =>
              updateField('imageOcrEnabled', event.target.checked)
            }
          />
        </ListItem>
      </List>
      {saveFailed && (
        <p role="status" className="Settings__receiverError">
          偏好未保存，请重试
        </p>
      )}
    </Paper>
  );
}
