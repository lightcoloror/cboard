import React, { useEffect, useState } from 'react';
import Paper from '@material-ui/core/Paper';
import List from '@material-ui/core/List';
import ListItem from '@material-ui/core/ListItem';
import ListItemText from '@material-ui/core/ListItemText';
import ListSubheader from '@material-ui/core/ListSubheader';
import Switch from '@material-ui/core/Switch';
import Button from '@material-ui/core/Button';
import Dialog from '@material-ui/core/Dialog';
import DialogTitle from '@material-ui/core/DialogTitle';
import DialogContent from '@material-ui/core/DialogContent';
import DialogActions from '@material-ui/core/DialogActions';
import {
  AI_ASSISTANCE_PREFERENCES_CHANGED_EVENT,
  AI_CONTEXT_DATA_MODES,
  AI_CONTEXT_DATA_MODE_OPTIONS,
  extractAiAssistancePreferences,
  loadAiAssistancePreferences,
  updateAiAssistancePreferences
} from '../../common/communicationSupport/communicationPreferences';
import {
  COMMUNICATION_PREFERENCES_CHANGED_EVENT,
  loadCommunicationPreferences,
  saveCommunicationPreferences
} from '../../common/communicationSupport/localData';

export default function AiAssistanceSettings() {
  const [prefs, setPrefs] = useState(() =>
    extractAiAssistancePreferences(loadCommunicationPreferences())
  );
  const [rawConfirmOpen, setRawConfirmOpen] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);

  useEffect(() => {
    const syncFromBoardStorage = event => {
      setPrefs(
        extractAiAssistancePreferences(
          event?.detail || loadAiAssistancePreferences()
        )
      );
    };
    const syncFromCommPrefs = event => {
      setPrefs(
        extractAiAssistancePreferences(
          event?.detail || loadCommunicationPreferences()
        )
      );
    };
    window.addEventListener(
      AI_ASSISTANCE_PREFERENCES_CHANGED_EVENT,
      syncFromBoardStorage
    );
    window.addEventListener(
      COMMUNICATION_PREFERENCES_CHANGED_EVENT,
      syncFromCommPrefs
    );
    return () => {
      window.removeEventListener(
        AI_ASSISTANCE_PREFERENCES_CHANGED_EVENT,
        syncFromBoardStorage
      );
      window.removeEventListener(
        COMMUNICATION_PREFERENCES_CHANGED_EVENT,
        syncFromCommPrefs
      );
    };
  }, []);

  function persistPatch(changes) {
    const boardResult = updateAiAssistancePreferences(changes);
    let commOk = true;
    try {
      const currentComm = loadCommunicationPreferences();
      saveCommunicationPreferences({
        ...currentComm,
        ...boardResult.preferences
      });
    } catch (_) {
      commOk = false;
    }
    setPrefs(boardResult.preferences);
    setSaveFailed(!boardResult.ok && !commOk);
  }

  function handleSelectDataMode(mode) {
    if (mode === prefs.aiContextDataMode) return;
    if (mode === AI_CONTEXT_DATA_MODES.raw) {
      setRawConfirmOpen(true);
      return;
    }
    persistPatch({ aiContextDataMode: mode });
  }

  function handleConfirmRawMode() {
    setRawConfirmOpen(false);
    persistPatch({ aiContextDataMode: AI_CONTEXT_DATA_MODES.raw });
  }

  return (
    <Paper
      className="Settings__section Settings__aiAssistanceSection"
      data-testid="ai-assistance-settings-section"
    >
      <List
        subheader={
          <ListSubheader component="div">
            AI 辅助与数据提供范围
          </ListSubheader>
        }
      >
        <ListItem divider className="Settings__aiModeItem">
          <div className="Settings__aiModeBlock">
            <div className="Settings__aiModeHeader">
              <strong>AI 数据提供方式（上下文范围）</strong>
              <span className="Settings__aiModeBadge" data-testid="ai-context-data-mode-current">
                {
                  (
                    AI_CONTEXT_DATA_MODE_OPTIONS.find(
                      item => item.value === prefs.aiContextDataMode
                    ) || AI_CONTEXT_DATA_MODE_OPTIONS[0]
                  ).shortLabel
                }
              </span>
            </div>
            <p className="Settings__aiModeHint">
              控制澄清与联想推荐可附带的最近对话范围；无论选择哪一档，本机私有照片均绝不随文本上传。
            </p>
            <div
              className="Settings__aiModeRadios"
              role="radiogroup"
              aria-label="AI 数据提供方式"
              data-testid="ai-context-data-mode-group"
            >
              {AI_CONTEXT_DATA_MODE_OPTIONS.map(option => {
                const selected = prefs.aiContextDataMode === option.value;
                return (
                  <button
                    key={option.value}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    data-testid={`ai-context-mode-${option.value}`}
                    className={`Settings__aiModeCard${
                      selected ? ' is-selected' : ''
                    }`}
                    onClick={() => handleSelectDataMode(option.value)}
                  >
                    <span className="Settings__aiModeCardTop">
                      <span
                        className={`Settings__aiModeDot${
                          selected ? ' is-selected' : ''
                        }`}
                        aria-hidden="true"
                      />
                      <span className="Settings__aiModeCardTitle">
                        {option.label}
                      </span>
                    </span>
                    <span className="Settings__aiModeCardDesc">
                      {option.description}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </ListItem>

        <ListItem divider>
          <ListItemText
            primary="允许 AI 推荐参考私有图卡名称"
            secondary="默认关闭。开启后 AI 联想推荐可参考本机私有图卡的名称（仅传 ID 与名称，绝不上传私有照片）。"
          />
          <Switch
            color="primary"
            checked={Boolean(prefs.aiRecommendPrivateTileNames)}
            inputProps={{
              'aria-label': '允许 AI 推荐参考私有图卡名称',
              'data-testid': 'ai-recommend-private-names-switch'
            }}
            onChange={event =>
              persistPatch({
                aiRecommendPrivateTileNames: Boolean(event.target.checked)
              })
            }
          />
        </ListItem>

        <ListItem divider data-testid="ai-capability-sentence-polish">
          <ListItemText
            primary="AI 句子润色与双向澄清"
            secondary="开启后在表达端提供符合原意的流畅候选句与歧义澄清排序；关闭后仍可用本地规则。"
          />
          <Switch
            color="primary"
            checked={Boolean(prefs.aiSentencePolishEnabled)}
            inputProps={{
              'aria-label': 'AI 句子润色与双向澄清',
              'data-testid': 'ai-sentence-polish-switch'
            }}
            onChange={event =>
              persistPatch({
                aiSentencePolishEnabled: Boolean(event.target.checked)
              })
            }
          />
        </ListItem>

        <ListItem divider data-testid="ai-capability-tile-recommend">
          <ListItemText
            primary="AI 联想图卡推荐"
            secondary="开启后在白名单图卡范围内智能排序下一张图卡；关闭后仅使用本机规则推荐。"
          />
          <Switch
            color="primary"
            checked={Boolean(prefs.aiTileRecommendationEnabled)}
            inputProps={{
              'aria-label': 'AI 联想图卡推荐',
              'data-testid': 'ai-tile-recommend-switch'
            }}
            onChange={event =>
              persistPatch({
                aiTileRecommendationEnabled: Boolean(event.target.checked)
              })
            }
          />
        </ListItem>

        <ListItem divider data-testid="ai-capability-resegment">
          <ListItemText
            primary="AI 接收分词与粤语纠偏"
            secondary="开启后在「说出图」允许按需请求 AI 优化分词和粤语表达；关闭后仅走离线词表。"
          />
          <Switch
            color="primary"
            checked={Boolean(prefs.aiResegmentationEnabled)}
            inputProps={{
              'aria-label': 'AI 接收分词与粤语纠偏',
              'data-testid': 'ai-resegment-switch'
            }}
            onChange={event =>
              persistPatch({
                aiResegmentationEnabled: Boolean(event.target.checked)
              })
            }
          />
        </ListItem>

        <ListItem data-testid="ai-capability-online-search">
          <ListItemText
            primary="在线图库补图搜索"
            secondary="开启后遇到缺图词可联网搜索公共 AAC 图库；关闭后仅从本机图库选图。"
          />
          <Switch
            color="primary"
            checked={Boolean(prefs.onlinePictogramSearchEnabled)}
            inputProps={{
              'aria-label': '在线图库补图搜索',
              'data-testid': 'ai-online-search-switch'
            }}
            onChange={event =>
              persistPatch({
                onlinePictogramSearchEnabled: Boolean(event.target.checked)
              })
            }
          />
        </ListItem>
      </List>

      {saveFailed && (
        <p role="status" className="Settings__receiverError">
          AI 偏好未保存，请重试
        </p>
      )}

      <Dialog
        open={rawConfirmOpen}
        onClose={() => setRawConfirmOpen(false)}
        aria-labelledby="ai-raw-context-confirm-title"
        data-testid="ai-raw-context-confirm-dialog"
      >
        <DialogTitle id="ai-raw-context-confirm-title">
          确认开启「原样不脱敏提供」？
        </DialogTitle>
        <DialogContent>
          <p className="Settings__aiRawConfirmText">
            切换到此档后，AI 澄清与推荐会原样附带最近 1–3
            句对话中的姓名称呼，以便更准确区分人物与对象。
          </p>
          <p className="Settings__aiRawConfirmText">
            <strong>隐私边界不变：</strong>
            本机私有照片、音频及完整病历仍绝不会随文本上传。确认后会持久化记住此设置，您可随时切回「脱敏」或「不提供上下文」。
          </p>
        </DialogContent>
        <DialogActions>
          <Button
            color="default"
            data-testid="ai-raw-context-cancel-btn"
            onClick={() => setRawConfirmOpen(false)}
          >
            取消
          </Button>
          <Button
            color="primary"
            variant="contained"
            data-testid="ai-raw-context-confirm-btn"
            onClick={handleConfirmRawMode}
          >
            我已知情，确认开启
          </Button>
        </DialogActions>
      </Dialog>
    </Paper>
  );
}
