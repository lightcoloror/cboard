import React, { useState } from 'react';
import { isScreenWakeLockSupported } from '../../common/communicationSupport/screenWakeLock';
import ExpressImeIcon from './ExpressImeIcons';
import { loadBoardAccessibility, saveBoardAccessibility } from './boardAccessibility';

export function DeviceSettings() {
  const [settings, setSettings] = useState(loadBoardAccessibility);
  const [failed, setFailed] = useState(false);
  function change(key, value) {
    const next = { ...settings, [key]: value };
    setSettings(next);
    setFailed(!saveBoardAccessibility(next));
  }
  return <>
    <BoardAccessibilitySettings accessibility={settings} onAccessibilityChange={change} />
    {failed && <p role="status">设备偏好未保存，请重试</p>}
  </>;
}

export default function BoardAccessibilitySettings({ accessibility, onAccessibilityChange }) {
  const {
    tapDedupMs,
    touchRelease,
    leftHanded,
    beginnerMask,
    keepScreenAwake,
    animatedTilesStill
  } = accessibility;
  const screenAwakeEnabled = keepScreenAwake !== false;
  const wakeLockSupported = isScreenWakeLockSupported();
  return (
    <fieldset className="BoardAccessibilitySettings">
      <legend>图卡操作与新手模式</legend>
      <label className="BoardAccessibilitySettings__row">
        <span>防手抖重复点按</span>
        <select
          value={tapDedupMs}
          onChange={event => onAccessibilityChange('tapDedupMs', Number(event.target.value))}
        >
          <option value={0}>关闭</option>
          <option value={250}>轻度（250 ms）</option>
          <option value={350}>标准（350 ms）</option>
          <option value={450}>重度（450 ms）</option>
        </select>
      </label>
      <label className="BoardAccessibilitySettings__row">
        <input
          type="checkbox"
          checked={touchRelease}
          onChange={event => onAccessibilityChange('touchRelease', event.target.checked)}
        />
        <span>抬手才选中</span>
      </label>
      {touchRelease && (
        <small>按住片刻再滑向目标图卡，抬手选中。直接滑动可滚动图板。</small>
      )}
      <label className="BoardAccessibilitySettings__row">
        <span>动图播放</span>
        <select
          value={animatedTilesStill ? 'still' : 'interactive'}
          onChange={event => onAccessibilityChange('animatedTilesStill', event.target.value === 'still')}
        >
          <option value="interactive">点击/悬停时播放（推荐）</option>
          <option value="still">全部静止</option>
        </select>
      </label>
      <label className="BoardAccessibilitySettings__row">
        <input
          type="checkbox"
          checked={leftHanded}
          onChange={event => onAccessibilityChange('leftHanded', event.target.checked)}
        />
        <span>右偏瘫左手单手模式</span>
      </label>
      <label className="BoardAccessibilitySettings__row">
        <input
          type="checkbox"
          checked={beginnerMask}
          onChange={event => onAccessibilityChange('beginnerMask', event.target.checked)}
        />
        <span>新手精简（关闭即全显）</span>
      </label>
      <label
        className="BoardAccessibilitySettings__row"
        style={{ minHeight: 48 }}
      >
        <input
          type="checkbox"
          checked={screenAwakeEnabled}
          onChange={event =>
            onAccessibilityChange('keepScreenAwake', event.target.checked)
          }
        />
        <ExpressImeIcon kind="screenAwake" size={20} />
        <span>沟通时屏幕常亮</span>
      </label>
      <small role="note">
        {!screenAwakeEnabled
          ? '已关闭，按设备系统设置自动熄屏'
          : wakeLockSupported
          ? '指图和等对方看屏时不熄屏，离开沟通页自动恢复'
          : '当前浏览器暂不支持自动常亮，点图与播报正常可用'}
      </small>
    </fieldset>
  );
}
