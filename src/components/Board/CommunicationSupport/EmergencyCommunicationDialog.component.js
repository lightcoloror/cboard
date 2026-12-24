import React, { useEffect, useState } from 'react';
import PropTypes from 'prop-types';
import Dialog from '@material-ui/core/Dialog';
import DialogContent from '@material-ui/core/DialogContent';
import DialogTitle from '@material-ui/core/DialogTitle';
import {
  EMERGENCY_COMMUNICATION_PHRASES,
  buildEmergencyCommunicationFallback
} from '../../../common/communicationSupport/emergencyCommunication';
import { PATIENT_ACTION_IDS } from '../../../common/communicationSupport/patientActionLanguage';
import PatientActionButton from './PatientActionButton.component';
import PatientVisualIcon from './PatientVisualIcons';

export default function EmergencyCommunicationDialog({
  open,
  onClose,
  onSpeak,
  onStop,
  onConfirm
}) {
  const [selected, setSelected] = useState(null);
  const [hasSystemVoice, setHasSystemVoice] = useState(false);
  const [stoppedNotice, setStoppedNotice] = useState(false);
  const [failedImages, setFailedImages] = useState({});

  useEffect(() => {
    if (!open) return undefined;
    const engine = window.speechSynthesis;
    function updateVoices() {
      try {
        setHasSystemVoice(Boolean(engine?.getVoices?.()?.length));
      } catch (_) {
        setHasSystemVoice(false);
      }
    }
    updateVoices();
    engine?.addEventListener?.('voiceschanged', updateVoices);
    return () => engine?.removeEventListener?.('voiceschanged', updateVoices);
  }, [open]);

  useEffect(
    () => {
      if (!open) {
        setSelected(null);
        setStoppedNotice(false);
        setFailedImages({});
      }
    },
    [open]
  );

  function markImageFailed(id) {
    setFailedImages(current =>
      current[id] ? current : { ...current, [id]: true }
    );
  }

  function selectPhrase(phrase) {
    const fallback = buildEmergencyCommunicationFallback(phrase.id);
    if (!fallback) return;
    setSelected(phrase);
    setStoppedNotice(false);
    if (hasSystemVoice) onSpeak(fallback.text);
    onConfirm({
      contractVersion: 1,
      direction: 'express',
      sentence: fallback.text,
      labels: [phrase.label],
      output: []
    });
  }

  return (
    <Dialog
      fullScreen
      PaperProps={{ style: { backgroundColor: '#ffffff', opacity: 1 } }}
      BackdropProps={{ style: { backgroundColor: '#283d37', opacity: 1 } }}
      open={open}
      onClose={onClose}
      aria-labelledby="communication-emergency-title"
    >
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          gap: 8,
          padding: 'max(8px, env(safe-area-inset-top)) max(20px, env(safe-area-inset-right)) 8px max(20px, env(safe-area-inset-left))',
          boxSizing: 'border-box'
        }}
      >
        <PatientActionButton action={PATIENT_ACTION_IDS.back} color="primary" variant="contained"
          onClick={onClose} label="返回" ariaLabel="返回沟通" style={{ minWidth: 48, minHeight: 48 }} />
        <DialogTitle id="communication-emergency-title" style={{ padding: 0 }}>
          <span className="CommunicationSupportPanel__iconStatus">
            <PatientVisualIcon kind="sos" size={22} />
            <span>紧急求助</span>
          </span>
        </DialogTitle>
        <PatientActionButton
          action={PATIENT_ACTION_IDS.stop}
          className="CommunicationSupportPanel__emergencyStop"
          color="secondary"
          variant="outlined"
          disabled={!hasSystemVoice || typeof onStop !== 'function'}
          onClick={() => {
            if (typeof onStop === 'function') {
              onStop();
              setStoppedNotice(true);
            }
          }}
          label="停止播报"
          ariaLabel="停止播报"
          style={{ minWidth: 48, minHeight: 48, marginInlineStart: 'auto' }}
        />
      </div>
      <DialogContent className="CommunicationSupportPanel__emergencyScreen">
        <p className={hasSystemVoice
          ? 'CommunicationSupportPanel__emergencyHint'
          : 'CommunicationSupportPanel__emergencyHint CommunicationSupportPanel__emergencyHint--silent'}>
          <PatientVisualIcon kind={hasSystemVoice ? 'speak' : 'silentScreen'} size={22} />
          <span>
            {hasSystemVoice
              ? '点击一句立即朗读；文字会同时放大显示，便于无法听清时直接查看。'
              : '当前设备无可用语音，请直接向对方展示大字'}
          </span>
        </p>
        {stoppedNotice && (
          <div className="CommunicationSupportPanel__emergencySafeToast" aria-live="polite">
            <PatientVisualIcon kind="stop" size={18} />
            <span>已立即停止播报，急救大字保持显示</span>
          </div>
        )}
        {selected && (
          <div
            className="CommunicationSupportPanel__emergencyDisplay"
            role="status"
            aria-live="assertive"
          >
            {selected.image && (
              <img
                className="CommunicationSupportPanel__emergencyDisplayPictogram"
                src={selected.image}
                alt=""
                hidden={Boolean(failedImages[`display-${selected.id}`])}
                onError={event => {
                  if (event?.currentTarget) event.currentTarget.hidden = true;
                  markImageFailed(`display-${selected.id}`);
                }}
              />
            )}
            {(!selected.image || failedImages[`display-${selected.id}`]) && (
              <PatientVisualIcon
                kind="sos"
                size={44}
                className="CommunicationSupportPanel__emergencyFallbackIcon"
              />
            )}
            <span>{selected.text}</span>
          </div>
        )}
        <div className="CommunicationSupportPanel__emergencyGrid">
          {EMERGENCY_COMMUNICATION_PHRASES.map(phrase => (
            <button
              className={`CommunicationSupportPanel__emergencyPhrase CommunicationSupportPanel__emergencyPhrase--${
                phrase.tone
              }`}
              key={phrase.id}
              data-emergency-phrase={phrase.id}
              aria-label={`${hasSystemVoice ? "朗读" : "显示"}紧急短句：${phrase.text}`}
              onClick={() => selectPhrase(phrase)}
            >
              {phrase.image && (
                <img
                  className="CommunicationSupportPanel__emergencyPictogram"
                  src={phrase.image}
                  alt=""
                  hidden={Boolean(failedImages[phrase.id])}
                  onError={event => {
                    if (event?.currentTarget) event.currentTarget.hidden = true;
                    markImageFailed(phrase.id);
                  }}
                />
              )}
              {(!phrase.image || failedImages[phrase.id]) && (
                <PatientVisualIcon
                  kind="sos"
                  size={34}
                  className="CommunicationSupportPanel__emergencyFallbackIcon"
                />
              )}
              <span className="CommunicationSupportPanel__emergencyPhraseLabel">
                {phrase.label}
              </span>
              {hasSystemVoice && <span
                className="CommunicationSupportPanel__emergencyPhraseSound"
                aria-hidden="true"
              >
                ▶
              </span>}
            </button>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}

EmergencyCommunicationDialog.propTypes = {
  open: PropTypes.bool,
  onClose: PropTypes.func.isRequired,
  onSpeak: PropTypes.func.isRequired,
  onStop: PropTypes.func,
  onConfirm: PropTypes.func.isRequired
};

EmergencyCommunicationDialog.defaultProps = {
  open: false,
  onStop: null
};
