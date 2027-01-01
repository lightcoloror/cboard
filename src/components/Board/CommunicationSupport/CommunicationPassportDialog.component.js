import React, { useCallback, useEffect, useRef, useState } from 'react';
import PropTypes from 'prop-types';
import Dialog from '@material-ui/core/Dialog';
import TextField from '@material-ui/core/TextField';
import Button from '@material-ui/core/Button';
import { instantBoardDialog } from '../BoardMotionDialog';
import ExpressImeIcon from '../ExpressImeIcons';
import floorHolder from '../../../common/communicationSupport/floorHolder.json';
import {
  PASSPORT_EMERGENCY_FIELD_LIMITS,
  PASSPORT_PRESET_TIPS,
  buildCommunicationPassportSpokenText,
  clearCommunicationPassport,
  hasOptionalEmergencyInfo,
  loadCommunicationPassport,
  saveCommunicationPassport
} from '../../../common/communicationSupport/communicationPassport';
import {
  COMMUNICATION_METHOD_PREFERENCES_CHANGED_EVENT,
  getCommunicationMethodPassportTips,
  loadCommunicationMethodPreferences
} from '../../../common/communicationSupport/communicationMethodPreferences';
import CommunicationMethodPreferencesSection from './CommunicationMethodPreferencesSection.component';
import './CommunicationPassportDialog.css';

export function CommunicationPassportSettingsSection({ onSaved }) {
  const [passport, setPassport] = useState(() => loadCommunicationPassport());
  const [enabledIds, setEnabledIds] = useState(() => passport.enabledTipIds);
  const [contactLabel, setContactLabel] = useState(
    () => passport.optionalEmergency.contactLabel
  );
  const [contactNumber, setContactNumber] = useState(
    () => passport.optionalEmergency.contactNumber
  );
  const [careCaution, setCareCaution] = useState(
    () => passport.optionalEmergency.careCaution
  );
  const [errorMsg, setErrorMsg] = useState('');
  const [statusMsg, setStatusMsg] = useState('');

  const handleToggleTip = tipId => {
    setErrorMsg('');
    setStatusMsg('');
    setEnabledIds(prev =>
      prev.includes(tipId) ? prev.filter(id => id !== tipId) : [...prev, tipId]
    );
  };

  const handleSubmit = event => {
    event.preventDefault();
    setErrorMsg('');
    setStatusMsg('');
    const result = saveCommunicationPassport({
      enabledTipIds: enabledIds,
      optionalEmergency: {
        contactLabel,
        contactNumber,
        careCaution
      }
    });
    if (!result.ok) {
      setErrorMsg(result.error);
      return;
    }
    setPassport(result.value);
    setEnabledIds(result.value.enabledTipIds);
    setContactLabel(result.value.optionalEmergency.contactLabel);
    setContactNumber(result.value.optionalEmergency.contactNumber);
    setCareCaution(result.value.optionalEmergency.careCaution);
    setStatusMsg('沟通名片设置已保存在本机，可选紧急信息在展示页保持默认隐藏。');
    if (typeof onSaved === 'function') {
      onSaved(result.value);
    }
  };

  const handleClear = () => {
    clearCommunicationPassport();
    const reset = loadCommunicationPassport();
    setPassport(reset);
    setEnabledIds(reset.enabledTipIds);
    setContactLabel('');
    setContactNumber('');
    setCareCaution('');
    setErrorMsg('');
    setStatusMsg('已清空沟通名片本机自定义内容，恢复默认通用交流提示。');
    if (typeof onSaved === 'function') {
      onSaved(reset);
    }
  };

  return (
    <form
      className="CommunicationPassportSettings"
      onSubmit={handleSubmit}
      noValidate
    >
      <p className="CommunicationSupportPanel__managementHint">
        仅保存在当前设备本机存储，绝不上传网络、不进入在线澄清或公开图板。可选联系信息在展示页默认隐藏，离开或切后台自动重新上锁。
      </p>

      <CommunicationMethodPreferencesSection />

      {errorMsg && (
        <div className="CommunicationPassportSettings__error" role="alert">
          <ExpressImeIcon kind="info" size={20} />
          <span>{errorMsg}</span>
        </div>
      )}

      {statusMsg && (
        <div
          className="CommunicationSupportPanel__environmentNotice"
          role="status"
        >
          <ExpressImeIcon kind="check" size={18} />
          <span>{statusMsg}</span>
        </div>
      )}

      <div role="group" aria-label="通用沟通提示卡片开关">
        {PASSPORT_PRESET_TIPS.map(tip => (
          <label
            key={tip.id}
            className="CommunicationPassportSettings__tipItem"
            style={{ minHeight: 48 }}
          >
            <input
              type="checkbox"
              checked={enabledIds.includes(tip.id)}
              onChange={() => handleToggleTip(tip.id)}
            />
            <ExpressImeIcon kind={tip.iconKind} size={22} />
            <span>{`${tip.title}（${tip.subtitle}）`}</span>
          </label>
        ))}
      </div>

      <TextField
        id="passport-contact-label"
        variant="outlined"
        fullWidth
        label="可选 · 家属称谓（最多 20 字，勿填身份证号）"
        value={contactLabel}
        inputProps={{ maxLength: PASSPORT_EMERGENCY_FIELD_LIMITS.contactLabel + 18 }}
        onChange={event => setContactLabel(event.target.value)}
      />

      <TextField
        id="passport-contact-number"
        variant="outlined"
        fullWidth
        label="可选 · 联系号码（仅纯文本展示，不自动拨号）"
        value={contactNumber}
        inputProps={{ maxLength: PASSPORT_EMERGENCY_FIELD_LIMITS.contactNumber + 18 }}
        onChange={event => setContactNumber(event.target.value)}
      />

      <TextField
        id="passport-care-caution"
        variant="outlined"
        fullWidth
        multiline
        minRows={2}
        label="可选 · 简短照护注意（最多 40 字，如饮水请慢防呛咳）"
        value={careCaution}
        inputProps={{ maxLength: PASSPORT_EMERGENCY_FIELD_LIMITS.careCaution + 18 }}
        onChange={event => setCareCaution(event.target.value)}
      />

      <div className="CommunicationSupportPanel__managementActions">
        <Button
          type="submit"
          color="primary"
          variant="contained"
          style={{ minHeight: 48 }}
        >
          保存沟通名片设置
        </Button>
        <Button
          type="button"
          color="secondary"
          variant="outlined"
          style={{ minHeight: 48 }}
          onClick={handleClear}
        >
          恢复默认并清空紧急项
        </Button>
      </div>
    </form>
  );
}

CommunicationPassportSettingsSection.propTypes = {
  onSaved: PropTypes.func
};

CommunicationPassportSettingsSection.defaultProps = {
  onSaved: null
};

export default function CommunicationPassportDialog({
  open,
  leftHanded,
  isSpeaking,
  speechFailed,
  passportOverride,
  methodPreferencesOverride,
  onClose,
  onEmergency,
  onSpeak,
  onAskToWait,
  onStop,
  onOpenManagement
}) {
  const [passport, setPassport] = useState(() =>
    passportOverride || loadCommunicationPassport()
  );
  const [methodPreferences, setMethodPreferences] = useState(() =>
    methodPreferencesOverride || loadCommunicationMethodPreferences()
  );
  // Transient in-memory state ONLY: never persisted to localStorage
  const [emergencyRevealed, setEmergencyRevealed] = useState(false);
  const [flipped, setFlipped] = useState(false);
  const [localFallbackSpeaking, setLocalFallbackSpeaking] = useState(false);
  const [localMuteHint, setLocalMuteHint] = useState(false);
  const viewportRef = useRef(null);
  const fallbackSpeakingRef = useRef(false);

  const relockSensitiveView = useCallback(() => {
    setEmergencyRevealed(false);
    setFlipped(false);
    setLocalFallbackSpeaking(false);
    if (
      !onStop &&
      typeof window !== 'undefined' &&
      (fallbackSpeakingRef.current ||
        window.speechSynthesis?.speaking ||
        window.speechSynthesis?.pending)
    ) {
      fallbackSpeakingRef.current = false;
      try {
        window.speechSynthesis?.cancel?.();
      } catch (_) {}
    }
  }, [onStop]);

  useEffect(
    () => () => {
      if (
        !onStop &&
        typeof window !== 'undefined' &&
        fallbackSpeakingRef.current
      ) {
        fallbackSpeakingRef.current = false;
        try {
          window.speechSynthesis?.cancel?.();
        } catch (_) {}
      }
    },
    [onStop]
  );

  useEffect(() => {
    relockSensitiveView();
    setLocalMuteHint(false);
    if (open) {
      setPassport(passportOverride || loadCommunicationPassport());
      setMethodPreferences(
        methodPreferencesOverride || loadCommunicationMethodPreferences()
      );
    }
  }, [open, passportOverride, methodPreferencesOverride, relockSensitiveView]);

  useEffect(() => {
    if (!open || methodPreferencesOverride || typeof window === 'undefined') {
      return undefined;
    }
    const handlePrefsSync = () => {
      setMethodPreferences(loadCommunicationMethodPreferences());
    };
    window.addEventListener(
      COMMUNICATION_METHOD_PREFERENCES_CHANGED_EVENT,
      handlePrefsSync
    );
    return () => {
      window.removeEventListener(
        COMMUNICATION_METHOD_PREFERENCES_CHANGED_EVENT,
        handlePrefsSync
      );
    };
  }, [open, methodPreferencesOverride]);

  useEffect(() => {
    if (!open || typeof document === 'undefined') return undefined;

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        relockSensitiveView();
        if (onStop) onStop();
      }
    };
    const handlePageHide = () => {
      relockSensitiveView();
      if (onStop) onStop();
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    if (typeof window !== 'undefined') {
      window.addEventListener('pagehide', handlePageHide);
    }
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      if (typeof window !== 'undefined') {
        window.removeEventListener('pagehide', handlePageHide);
      }
    };
  }, [open, onStop, relockSensitiveView]);

  const handleClose = () => {
    relockSensitiveView();
    if (onClose) onClose();
  };

  const handleToggleFlip = () => {
    const nextFlipped = !flipped;
    setFlipped(nextFlipped);
    if (typeof window !== 'undefined' && viewportRef.current) {
      const scrollFn = () => {
        if (!viewportRef.current) return;
        viewportRef.current.scrollTop = nextFlipped
          ? viewportRef.current.scrollHeight
          : 0;
      };
      if (typeof window.requestAnimationFrame === 'function') {
        window.requestAnimationFrame(scrollFn);
      } else {
        scrollFn();
      }
    }
  };

  const activeSpeaking = Boolean(isSpeaking || localFallbackSpeaking);

  const handleSpeakToggle = () => {
    if (activeSpeaking) {
      fallbackSpeakingRef.current = false;
      setLocalFallbackSpeaking(false);
      if (onStop) {
        onStop();
      } else if (typeof window !== 'undefined') {
        try {
          window.speechSynthesis?.cancel?.();
        } catch (_) {}
      }
      return;
    }

    const text = buildCommunicationPassportSpokenText(
      passport,
      methodPreferences
    );
    if (!text) return;

    if (typeof onSpeak === 'function') {
      setLocalMuteHint(false);
      onSpeak(text);
      return;
    }

    if (
      typeof window !== 'undefined' &&
      window.speechSynthesis &&
      typeof window.SpeechSynthesisUtterance === 'function'
    ) {
      try {
        window.speechSynthesis.cancel();
        const utterance = new window.SpeechSynthesisUtterance(text);
        utterance.lang = 'zh-CN';
        utterance.rate = 0.88;
        utterance.onend = () => {
          fallbackSpeakingRef.current = false;
          setLocalFallbackSpeaking(false);
        };
        utterance.onerror = () => {
          fallbackSpeakingRef.current = false;
          setLocalFallbackSpeaking(false);
          setLocalMuteHint(true);
        };
        setLocalMuteHint(false);
        fallbackSpeakingRef.current = true;
        setLocalFallbackSpeaking(true);
        window.speechSynthesis.speak(utterance);
        return;
      } catch (_) {
        fallbackSpeakingRef.current = false;
      }
    }

    setLocalMuteHint(true);
  };

  if (!open) return null;

  const enabledSet = new Set(passport.enabledTipIds);
  const visibleTips = PASSPORT_PRESET_TIPS.filter(tip =>
    enabledSet.has(tip.id)
  ).concat(getCommunicationMethodPassportTips(methodPreferences));
  const hasEmergency = hasOptionalEmergencyInfo(passport);
  const emergency = passport.optionalEmergency || {};
  const showMuteBanner = Boolean(speechFailed || localMuteHint);

  return (
    <Dialog
      {...instantBoardDialog}
      fullScreen
      open={open}
      onClose={handleClose}
      aria-labelledby="communication-passport-title"
      className="CommunicationPassportDialog"
    >
      <div
        className={
          leftHanded
            ? 'CommunicationPassport CommunicationPassport--leftHanded'
            : 'CommunicationPassport'
        }
      >
        <header className="CommunicationPassport__header">
          <div className="CommunicationPassport__headerGroup">
            <button
              type="button"
              className="CommunicationPassport__topBtn CommunicationPassport__topBtn--back"
              style={{ minWidth: 48, minHeight: 48 }}
              aria-label="返回沟通"
              onClick={handleClose}
            >
              <ExpressImeIcon kind="back" size={20} />
              <span>返回</span>
            </button>
            <h1
              id="communication-passport-title"
              className="CommunicationPassport__title"
            >
              <ExpressImeIcon kind="passportCard" size={22} />
              <span>请这样和我交流</span>
            </h1>
          </div>

          <div className="CommunicationPassport__headerGroup">
            <button
              type="button"
              className="CommunicationPassport__topBtn CommunicationPassport__topBtn--flip"
              style={{ minWidth: 48, minHeight: 48 }}
              aria-pressed={flipped}
              aria-label="面对面翻转名片"
              onClick={handleToggleFlip}
            >
              <ExpressImeIcon kind="flipCard" size={20} />
              <span>翻转</span>
            </button>
            {onEmergency && (
              <button
                type="button"
                className="CommunicationPassport__topBtn CommunicationPassport__topBtn--sos"
                style={{ minWidth: 48, minHeight: 48 }}
                aria-label="紧急求助"
                onClick={() => {
                  relockSensitiveView();
                  if (onStop) onStop();
                  onEmergency();
                }}
              >
                <ExpressImeIcon kind="sosBell" size={20} />
                <span>求助</span>
              </button>
            )}
          </div>
        </header>

        {flipped && (
          <div className="CommunicationPassport__flipBanner" role="status">
            <ExpressImeIcon kind="flipCard" size={18} />
            <span>已翻转向对面展示，再点「翻转」转回</span>
          </div>
        )}

        <main
          ref={viewportRef}
          className="CommunicationPassport__viewport"
        >
          <div
            className={
              flipped
                ? 'CommunicationPassport__cardBody is-flipped'
                : 'CommunicationPassport__cardBody'
            }
          >
            <section
              className="CommunicationPassport__hero"
              aria-label="核心交流说明"
            >
              <div
                className="CommunicationPassport__heroIcon"
                aria-hidden="true"
              >
                <ExpressImeIcon kind="passportHero" size={54} />
              </div>
              <h2 className="CommunicationPassport__heroTitle">
                {passport.headline}
              </h2>
              <p className="CommunicationPassport__heroSub">
                {passport.subheadline}
              </p>
            </section>

            <div className="CommunicationPassport__tipsGrid">
              {visibleTips.map(tip => (
                <article
                  key={tip.id}
                  className={`CommunicationPassport__tipCard CommunicationPassport__tipCard--${tip.tone}`}
                >
                  <div
                    className="CommunicationPassport__tipIcon"
                    aria-hidden="true"
                  >
                    <ExpressImeIcon kind={tip.iconKind} size={44} />
                  </div>
                  <div className="CommunicationPassport__tipCopy">
                    <h3 className="CommunicationPassport__tipTitle">
                      {tip.title}
                    </h3>
                    <p className="CommunicationPassport__tipSub">
                      {tip.subtitle}
                    </p>
                  </div>
                </article>
              ))}
            </div>

            {hasEmergency && (
              <section
                className="CommunicationPassport__privacyBox"
                aria-label="可选紧急联系与照护注意"
              >
                <button
                  type="button"
                  className="CommunicationPassport__privacyBtn"
                  style={{ minWidth: 48, minHeight: 52 }}
                  aria-expanded={emergencyRevealed}
                  onClick={() => setEmergencyRevealed(prev => !prev)}
                >
                  <ExpressImeIcon
                    kind={emergencyRevealed ? 'privacyUnlock' : 'privacyLock'}
                    size={22}
                  />
                  <span>
                    {emergencyRevealed
                      ? '收起家属联系与照护注意'
                      : '查看家属联系与照护注意（默认隐藏，点此展开）'}
                  </span>
                </button>

                {emergencyRevealed ? (
                  <div className="CommunicationPassport__emergencyPanel">
                    <div className="CommunicationPassport__emergencyHead">
                      <ExpressImeIcon kind="shieldLocal" size={20} />
                      <span>家属联系与照护注意</span>
                    </div>
                    {emergency.contactLabel ? (
                      <div className="CommunicationPassport__emergencyField">
                        <span className="CommunicationPassport__emergencyLabel">
                          <ExpressImeIcon kind="passportCard" size={16} />
                          <span>家属称谓</span>
                        </span>
                        <span className="CommunicationPassport__emergencyValue">
                          {emergency.contactLabel}
                        </span>
                      </div>
                    ) : null}
                    {emergency.contactNumber ? (
                      <div className="CommunicationPassport__emergencyField">
                        <span className="CommunicationPassport__emergencyLabel">
                          <ExpressImeIcon kind="shieldLocal" size={16} />
                          <span>联系号码（纯展示，不自动拨号）</span>
                        </span>
                        <span className="CommunicationPassport__emergencyValue">
                          {emergency.contactNumber}
                        </span>
                      </div>
                    ) : null}
                    {emergency.careCaution ? (
                      <div className="CommunicationPassport__emergencyField">
                        <span className="CommunicationPassport__emergencyLabel">
                          <ExpressImeIcon kind="info" size={16} />
                          <span>照护注意</span>
                        </span>
                        <span className="CommunicationPassport__emergencyValue">
                          {emergency.careCaution}
                        </span>
                      </div>
                    ) : null}
                    <div className="CommunicationPassport__emergencyNote">
                      <ExpressImeIcon kind="info" size={18} />
                      <span>
                        仅限当面查看，不会自动拨号或发送消息；返回或切后台自动重新隐藏。
                      </span>
                    </div>
                  </div>
                ) : null}
              </section>
            )}

            {showMuteBanner && (
              <div
                className="CommunicationPassport__statusStrip"
                role="status"
              >
                <ExpressImeIcon kind="muteToPicture" size={24} />
                <span>暂时无法发声，请直接让对方看屏幕大字</span>
              </div>
            )}

            <div className="CommunicationPassport__metaFooter">
              <div className="CommunicationPassport__localBadge" role="note">
                <ExpressImeIcon kind="shieldLocal" size={16} />
                <span>纯本机离线名片，不上传网络</span>
              </div>
              {onOpenManagement && (
                <button
                  type="button"
                  className="CommunicationPassport__manageBtn"
                  style={{ minWidth: 180, minHeight: 48 }}
                  onClick={() => {
                    relockSensitiveView();
                    if (onStop) onStop();
                    onOpenManagement();
                  }}
                >
                  <ExpressImeIcon kind="settings" size={18} />
                  <span>家属编辑显示项</span>
                </button>
              )}
            </div>
          </div>
        </main>

        <footer className="CommunicationPassport__footer">
          {onAskToWait && (
            <Button onClick={onAskToWait} aria-label={floorHolder.text} startIcon={<ExpressImeIcon kind="speak" size={22} />}>
              {floorHolder.text}
            </Button>
          )}
          <button
            type="button"
            className="CommunicationPassport__speakBtn"
            style={{ minWidth: 48, minHeight: 52 }}
            aria-pressed={activeSpeaking}
            onClick={handleSpeakToggle}
          >
            <ExpressImeIcon
              kind={activeSpeaking ? 'stop' : 'speak'}
              size={24}
            />
            <span>{activeSpeaking ? '停止播报' : '朗读提示'}</span>
          </button>
        </footer>
      </div>
    </Dialog>
  );
}

CommunicationPassportDialog.propTypes = {
  open: PropTypes.bool,
  leftHanded: PropTypes.bool,
  isSpeaking: PropTypes.bool,
  speechFailed: PropTypes.bool,
  passportOverride: PropTypes.object,
  methodPreferencesOverride: PropTypes.object,
  onClose: PropTypes.func.isRequired,
  onEmergency: PropTypes.func,
  onSpeak: PropTypes.func,
  onAskToWait: PropTypes.func,
  onStop: PropTypes.func,
  onOpenManagement: PropTypes.func
};

CommunicationPassportDialog.defaultProps = {
  open: false,
  leftHanded: false,
  isSpeaking: false,
  speechFailed: false,
  passportOverride: null,
  methodPreferencesOverride: null,
  onEmergency: null,
  onSpeak: null,
  onStop: null,
  onOpenManagement: null
};
