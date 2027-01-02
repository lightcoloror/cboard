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
  RECEIVER_LANGUAGE_PERSISTENCE_MODES,
  RECEIVER_LANGUAGE_PERSISTENCE_OPTIONS,
  RECEIVER_PREFERENCES_CHANGED_EVENT,
  updateReceiverPreferences
} from '../../common/communicationSupport/receiverPreferences';
import {
  EXTERNAL_SHARE_PRIVATE_MEDIA_POLICY_CHANGED_EVENT,
  EXTERNAL_SHARE_PRIVATE_MEDIA_POLICY_OPTIONS,
  loadExternalSharePrivateMediaPolicy,
  saveExternalSharePrivateMediaPolicy
} from '../../common/communicationSupport/externalSharePrivateMediaPolicy';

export default function ReceiverSettings() {
  const [prefs, setPrefs] = useState(loadReceiverPreferences);
  const [privateSharePolicy, setPrivateSharePolicy] = useState(
    loadExternalSharePrivateMediaPolicy
  );
  const [saveFailed, setSaveFailed] = useState(false);

  useEffect(() => {
    const sync = event => {
      setPrefs(event?.detail || loadReceiverPreferences());
    };
    const syncSharePolicy = event => {
      setPrivateSharePolicy(
        event?.detail?.policy || loadExternalSharePrivateMediaPolicy()
      );
    };
    window.addEventListener(RECEIVER_PREFERENCES_CHANGED_EVENT, sync);
    window.addEventListener(
      EXTERNAL_SHARE_PRIVATE_MEDIA_POLICY_CHANGED_EVENT,
      syncSharePolicy
    );
    return () => {
      window.removeEventListener(RECEIVER_PREFERENCES_CHANGED_EVENT, sync);
      window.removeEventListener(
        EXTERNAL_SHARE_PRIVATE_MEDIA_POLICY_CHANGED_EVENT,
        syncSharePolicy
      );
    };
  }, []);

  function updateField(key, value) {
    const result = updateReceiverPreferences({ [key]: value });
    setPrefs(result.preferences);
    setSaveFailed(!result.ok);
  }

  function updatePrivateSharePolicy(value) {
    const result = saveExternalSharePrivateMediaPolicy(value);
    setPrivateSharePolicy(result.policy);
    setSaveFailed(!result.ok);
  }

  const isRememberMode =
    prefs.languagePersistenceMode ===
    RECEIVER_LANGUAGE_PERSISTENCE_MODES.rememberSwitch;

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
            secondary={
              isRememberMode
                ? '决定「说出图」默认按普通话还是粤语识别；接收端角标切换时也会同步记住'
                : '决定「说出图」默认按普通话还是粤语识别；接收端角标仅本次临时切换，下次恢复默认'
            }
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
            primary="角标切换记忆模式"
            secondary={
              isRememberMode
                ? '当前：角标随切随记，每次在接收端点击角标切换都会持久化保存'
                : '当前：固定默认语言，允许接收端角标临时切换，下次或新会话恢复默认'
            }
          />
          <Select
            className="Settings__receiverLangModeSelect"
            inputProps={{ 'aria-label': '角标切换记忆模式' }}
            value={prefs.languagePersistenceMode}
            onChange={event =>
              updateField('languagePersistenceMode', event.target.value)
            }
          >
            {RECEIVER_LANGUAGE_PERSISTENCE_OPTIONS.map(option => (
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
        <ListItem divider>
          <ListItemText
            primary="慢语速长停顿（2.2s）"
            secondary="说话中间停顿较长（约 1.5–2.2 秒）时开启，防止句子被提前截断；默认 1.35 秒"
          />
          <Switch
            color="primary"
            checked={prefs.slowSpeechPause}
            inputProps={{ 'aria-label': '慢语速长停顿（2.2s）' }}
            onChange={event =>
              updateField('slowSpeechPause', event.target.checked)
            }
          />
        </ListItem>
        <ListItem divider>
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
        <ListItem>
          <ListItemText
            primary="外部分享私有图策略"
            secondary="微信导出及外部图片分享遇到本机私图时的默认处理方式（自动记住）"
          />
          <Select
            className="Settings__receiverSharePolicySelect"
            inputProps={{ 'aria-label': '外部分享私有图策略' }}
            value={privateSharePolicy}
            onChange={event => updatePrivateSharePolicy(event.target.value)}
          >
            {EXTERNAL_SHARE_PRIVATE_MEDIA_POLICY_OPTIONS.map(option => (
              <MenuItem key={option.value} value={option.value}>
                {option.label}
              </MenuItem>
            ))}
          </Select>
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
