import React, { useCallback, useEffect, useState } from 'react';
import PropTypes from 'prop-types';
import ExpressImeIcon from '../ExpressImeIcons';
import {
  COMMUNICATION_METHOD_OPTION_COPY,
  COMMUNICATION_METHOD_PREFERENCES_CHANGED_EVENT,
  getActiveCommunicationMethodProfileId,
  listCommunicationMethodProfiles,
  loadCommunicationMethodPreferences,
  resetCommunicationMethodPreferences,
  switchCommunicationMethodProfile,
  updateCommunicationMethodPreferences
} from '../../../common/communicationSupport/communicationMethodPreferences';

const BOOLEAN_METHOD_ITEMS = [
  COMMUNICATION_METHOD_OPTION_COPY.preferRealPhotos,
  COMMUNICATION_METHOD_OPTION_COPY.shortPhraseSegmentation,
  COMMUNICATION_METHOD_OPTION_COPY.fewerCandidates
];

const INPUT_MODE_ITEMS = [
  COMMUNICATION_METHOD_OPTION_COPY.inputModeDirect,
  COMMUNICATION_METHOD_OPTION_COPY.inputModeScan
];

export default function CommunicationMethodPreferencesSection({
  view = 'all',
  storage,
  scopeKey,
  onPreferencesChange
}) {
  const readSnapshot = useCallback(() => {
    const opts = {
      ...(storage !== undefined ? { storage } : {}),
      ...(scopeKey !== undefined ? { scopeKey } : {})
    };
    const activeProfileId = getActiveCommunicationMethodProfileId(opts);
    const profiles = listCommunicationMethodProfiles(opts);
    const preferences = loadCommunicationMethodPreferences({
      ...opts,
      profileId: activeProfileId
    });
    return { activeProfileId, profiles, preferences };
  }, [storage, scopeKey]);

  const [snapshot, setSnapshot] = useState(readSnapshot);
  const [statusMsg, setStatusMsg] = useState('');
  const [statusDegraded, setStatusDegraded] = useState(false);

  useEffect(() => {
    setSnapshot(readSnapshot());
  }, [readSnapshot]);

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const handleSync = () => {
      setSnapshot(readSnapshot());
    };
    window.addEventListener(
      COMMUNICATION_METHOD_PREFERENCES_CHANGED_EVENT,
      handleSync
    );
    return () => {
      window.removeEventListener(
        COMMUNICATION_METHOD_PREFERENCES_CHANGED_EVENT,
        handleSync
      );
    };
  }, [readSnapshot]);

  const buildOpts = extra => ({
    ...(storage !== undefined ? { storage } : {}),
    ...(scopeKey !== undefined ? { scopeKey } : {}),
    ...extra
  });

  const handleSwitchProfile = nextProfileId => {
    if (nextProfileId === snapshot.activeProfileId) return;
    const result = switchCommunicationMethodProfile(
      nextProfileId,
      buildOpts()
    );
    const nextSnap = readSnapshot();
    setSnapshot(nextSnap);
    const matchedProfile = nextSnap.profiles.find(
      item => item.id === result.profileId
    );
    const label = matchedProfile ? matchedProfile.label : result.profileId;
    setStatusDegraded(Boolean(result.degraded));
    setStatusMsg(
      result.degraded
        ? result.error
        : `已切换到「${label}」，沟通偏好按该档案独立生效。`
    );
    if (typeof onPreferencesChange === 'function' && result.value) {
      onPreferencesChange(result.value, {
        profileId: result.profileId,
        switchedProfile: true,
        hasStoredRecord: Boolean(result.hasStoredRecord)
      });
    }
  };

  const handleToggleBoolean = key => {
    const nextVal = !snapshot.preferences[key];
    const result = updateCommunicationMethodPreferences(
      { [key]: nextVal },
      buildOpts({ profileId: snapshot.activeProfileId })
    );
    setSnapshot(readSnapshot());
    setStatusDegraded(Boolean(result.degraded));
    setStatusMsg(
      result.degraded
        ? result.error
        : '沟通偏好已保存在本机，熟悉图卡顺序保持不变。'
    );
    if (typeof onPreferencesChange === 'function' && result.value) {
      onPreferencesChange(result.value, {
        profileId: snapshot.activeProfileId,
        hasStoredRecord: true
      });
    }
  };

  const handleSelectInputMode = nextMode => {
    if (snapshot.preferences.inputMode === nextMode) return;
    const result = updateCommunicationMethodPreferences(
      { inputMode: nextMode },
      buildOpts({ profileId: snapshot.activeProfileId })
    );
    setSnapshot(readSnapshot());
    setStatusDegraded(Boolean(result.degraded));
    setStatusMsg(
      result.degraded
        ? result.error
        : nextMode === 'scan'
        ? '已切换为开关自动扫描，主屏随时可一按停止，图卡位置不变。'
        : '已切换为手指直接指认，图卡位置不变。'
    );
    if (typeof onPreferencesChange === 'function' && result.value) {
      onPreferencesChange(result.value, {
        profileId: snapshot.activeProfileId,
        hasStoredRecord: true
      });
    }
  };

  const handleResetDefaults = () => {
    const result = resetCommunicationMethodPreferences(
      buildOpts({ profileId: snapshot.activeProfileId })
    );
    const nextSnap = readSnapshot();
    setSnapshot(nextSnap);
    const matchedProfile = nextSnap.profiles.find(
      item => item.id === snapshot.activeProfileId
    );
    const label = matchedProfile ? matchedProfile.label : snapshot.activeProfileId;
    setStatusDegraded(Boolean(result.degraded));
    setStatusMsg(
      result.degraded
        ? result.error
        : `已将「${label}」恢复默认设置，其他档案不受影响。`
    );
    if (typeof onPreferencesChange === 'function' && result.value) {
      onPreferencesChange(result.value, {
        profileId: snapshot.activeProfileId,
        reset: true,
        hasStoredRecord: false
      });
    }
  };

  const { activeProfileId, profiles, preferences } = snapshot;

  return (
    <fieldset className="CommunicationMethodPrefsSection">
      <legend>{view === 'profiles' ? '本机沟通档案' : '好用的沟通办法'}</legend>
      <p className="CommunicationMethodPrefsSection__hint">
        只记录用起来顺手的沟通办法，不用填表，随时可改；仅保存在本机，绝不挪动熟悉的图卡位置。
      </p>

      {view !== 'methods' && (
      <div
        className="CommunicationMethodPrefsSection__profiles"
        role="radiogroup"
        aria-label="切换本地沟通档案"
      >
        {profiles.map(profile => {
          const active = profile.id === activeProfileId;
          return (
            <button
              key={profile.id}
              type="button"
              role="radio"
              aria-checked={active}
              data-profile-id={profile.id}
              className={
                active
                  ? 'CommunicationMethodPrefsSection__profileBtn is-active'
                  : 'CommunicationMethodPrefsSection__profileBtn'
              }
              style={{ minWidth: 48, minHeight: 48 }}
              onClick={() => handleSwitchProfile(profile.id)}
            >
              <ExpressImeIcon
                kind={active ? 'check' : 'passportCard'}
                size={18}
              />
              <span>{profile.label}</span>
            </button>
          );
        })}
      </div>
      )}

      {view !== 'profiles' && (
      <div
        className="CommunicationMethodPrefsSection__list"
        role="group"
        aria-label="好用的展示与候选办法"
      >
        {BOOLEAN_METHOD_ITEMS.map(item => (
          <label
            key={item.id}
            className="CommunicationMethodPrefsSection__row"
            style={{ minHeight: 48 }}
          >
            <input
              type="checkbox"
              data-pref-key={item.key}
              checked={Boolean(preferences[item.key])}
              onChange={() => handleToggleBoolean(item.key)}
            />
            <ExpressImeIcon kind={item.iconKind} size={20} />
            <span className="CommunicationMethodPrefsSection__copy">
              <strong>{item.title}</strong>
              <small>{item.subtitle}</small>
            </span>
          </label>
        ))}
      </div>
      )}

      {view === 'all' && (
      <div
        className="CommunicationMethodPrefsSection__modes"
        role="radiogroup"
        aria-label="选图操作方式"
      >
        {INPUT_MODE_ITEMS.map(modeItem => {
          const selected = preferences.inputMode === modeItem.value;
          return (
            <button
              key={modeItem.id}
              type="button"
              role="radio"
              aria-checked={selected}
              data-input-mode={modeItem.value}
              className={
                selected
                  ? 'CommunicationMethodPrefsSection__modeBtn is-active'
                  : 'CommunicationMethodPrefsSection__modeBtn'
              }
              style={{ minWidth: 48, minHeight: 48 }}
              onClick={() => handleSelectInputMode(modeItem.value)}
            >
              <ExpressImeIcon kind={modeItem.iconKind} size={20} />
              <span className="CommunicationMethodPrefsSection__copy">
                <strong>{modeItem.title}</strong>
                <small>{modeItem.subtitle}</small>
              </span>
            </button>
          );
        })}
      </div>
      )}

      {view !== 'methods' && (
      <div className="CommunicationMethodPrefsSection__actions">
        <button
          type="button"
          data-action="reset-profile-defaults"
          className="CommunicationMethodPrefsSection__resetBtn"
          style={{ minWidth: 48, minHeight: 48 }}
          onClick={handleResetDefaults}
        >
          <ExpressImeIcon kind="undo" size={18} />
          <span>恢复当前档案默认</span>
        </button>
      </div>

      )}
      {statusMsg && (
        <div
          className={
            statusDegraded
              ? 'CommunicationMethodPrefsSection__status is-warn'
              : 'CommunicationMethodPrefsSection__status'
          }
          role="status"
        >
          <ExpressImeIcon kind={statusDegraded ? 'warn' : 'check'} size={18} />
          <span>{statusMsg}</span>
        </div>
      )}
    </fieldset>
  );
}

CommunicationMethodPreferencesSection.propTypes = {
  storage: PropTypes.object,
  scopeKey: PropTypes.string,
  onPreferencesChange: PropTypes.func
};

CommunicationMethodPreferencesSection.defaultProps = {
  storage: undefined,
  scopeKey: undefined,
  onPreferencesChange: null
};
