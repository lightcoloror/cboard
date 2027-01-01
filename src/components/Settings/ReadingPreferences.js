import React from 'react';
import Button from '@material-ui/core/Button';
import { loadCommunicationPreferences, saveCommunicationPreferences } from '../../common/communicationSupport/localData';
import {
  SELECTED_TILE_AUTO_READ_DELAYS,
  toggleCommunicationBoardVisibility,
  updateCommunicationPreferences
} from '../../common/communicationSupport/communicationPreferences';
import { resolveCommunicationBoardName } from '../../common/communicationSupport/resolvers';

export default function ReadingPreferences({ boards = [], intl, children, receiverSettings }) {
  const [value,setValue] = React.useState(loadCommunicationPreferences);
  const [expanded, setExpanded] = React.useState(false);
  const [error,setError] = React.useState(false);
  function onChange(next) {
    try {
      setValue(saveCommunicationPreferences(next));
      setError(false);
    } catch (_) { setError(true); }
  }
  const hiddenBoardIds = new Set(value.hiddenBoardIds || []);
  const visibleBoardCount = boards.filter(
    board => !hiddenBoardIds.has(board.id)
  ).length;

  function patch(changes) {
    onChange(updateCommunicationPreferences(value, changes));
  }

  return <>
    <div>
      {children}
      <section>
          <div className="CommunicationSupportPanel__preferenceRow">
            <strong>亲选图卡自动朗读</strong>
            <Button
              color="primary"
              aria-pressed={Boolean(value.selectedTileAutoReadEnabled)}
              variant={
                value.selectedTileAutoReadEnabled ? 'contained' : 'outlined'
              }
              onClick={() =>
                patch({
                  selectedTileAutoReadEnabled: !value.selectedTileAutoReadEnabled
                })
              }
            >
              {value.selectedTileAutoReadEnabled ? '已开启' : '已关闭（默认）'}
            </Button>
          </div>
          <p className="CommunicationSupportPanel__hint">
            默认关闭，升级不会自动开启。开启后只按原序读本人亲选图卡，不读 AI
            或组合句；首次开启建议从 15 秒试起。
          </p>
          <div className="CommunicationSupportPanel__preferenceGroup">
            <strong>自动朗读等待时间</strong>
            <div className="CommunicationSupportPanel__preferenceOptions">
              {SELECTED_TILE_AUTO_READ_DELAYS.map(seconds => (
                <Button
                  key={seconds}
                  color="primary"
                  disabled={!value.selectedTileAutoReadEnabled}
                  variant={
                    value.selectedTileAutoReadDelaySeconds === seconds
                      ? 'contained'
                      : 'outlined'
                  }
                  onClick={() =>
                    patch({ selectedTileAutoReadDelaySeconds: seconds })
                  }
                >
                  {seconds} 秒
                </Button>
              ))}
            </div>
          </div>
      </section>
    </div>
    {receiverSettings}

    <section className="CommunicationSupportPanel__preferenceSection Settings__matchingBoards">
      <h4>接收匹配板块</h4>
      <p className="CommunicationSupportPanel__hint">
        隐藏只影响图语家双向沟通的文字匹配，不删除 CBoard 板块。
      </p>
      <Button
        color="primary"
        variant="outlined"
        aria-expanded={expanded}
        aria-controls="settings-matching-board-list"
        onClick={() => setExpanded(!expanded)}
      >
        选择参与匹配的图板（已选 {visibleBoardCount} 项）
        <span aria-hidden="true">{expanded ? '▴' : '▾'}</span>
      </Button>
      {error && <p role="alert">偏好未保存，请重试</p>}
      <div
        id="settings-matching-board-list"
        className="CommunicationSupportPanel__boardVisibilityList"
        hidden={!expanded}
      >
        {expanded && boards.map(board => {
          const hidden = hiddenBoardIds.has(board.id);
          const boardName =
            resolveCommunicationBoardName(board, intl) || board.id;
          return (
            <div
              className="CommunicationSupportPanel__boardVisibilityRow"
              key={board.id}
            >
              <strong>{boardName}</strong>
              <Button
                color="primary"
                size="small"
                variant={hidden ? 'outlined' : 'contained'}
                disabled={!hidden && visibleBoardCount <= 1}
                onClick={() =>
                  onChange(
                    toggleCommunicationBoardVisibility(value, board.id)
                  )
                }
              >
                {hidden ? '恢复' : '隐藏'}
              </Button>
            </div>
          );
        })}
      </div>
    </section>

  </>;
}
