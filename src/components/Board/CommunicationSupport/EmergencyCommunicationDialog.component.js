import React, { useEffect, useRef, useState } from 'react';
import PropTypes from 'prop-types';
import Dialog from '@material-ui/core/Dialog';
import { instantBoardDialog } from '../BoardMotionDialog';
import DialogContent from '@material-ui/core/DialogContent';
import DialogTitle from '@material-ui/core/DialogTitle';
import {
  EMERGENCY_CUSTOM_SLOT_CHANGED_EVENT,
  buildEmergencyCommunicationFallback,
  getEmergencyCommunicationPhrases,
  loadEmergencyCustomSlot
} from '../../../common/communicationSupport/emergencyCommunication';
import { PATIENT_ACTION_IDS } from '../../../common/communicationSupport/patientActionLanguage';
import PatientActionButton from './PatientActionButton.component';
import PatientVisualIcon from './PatientVisualIcons';
import PatientPictogram from './PatientPictogram';
import {
  attachExternalInputLifecycle,
  handleDialogInput
} from '../externalInputGuard';

export default function EmergencyCommunicationDialog({
  open,
  isScannerActive,
  onClose,
  onSpeak,
  onStop,
  onConfirm
}) {
  const [selected, setSelected] = useState(null);
  const [customSlot, setCustomSlot] = useState(loadEmergencyCustomSlot);
  const [stoppedNotice, setStoppedNotice] = useState(false);
  const [failedImages, setFailedImages] = useState({});
  const [speechFailure, setSpeechFailure] = useState(null);
  const speechRun = useRef(0);
  const phrases = getEmergencyCommunicationPhrases(customSlot);

  useEffect(() => {
    const syncCustomSlot = event => {
      setCustomSlot(event?.detail || loadEmergencyCustomSlot());
    };
    window.addEventListener(EMERGENCY_CUSTOM_SLOT_CHANGED_EVENT, syncCustomSlot);
    return () => {
      window.removeEventListener(
        EMERGENCY_CUSTOM_SLOT_CHANGED_EVENT,
        syncCustomSlot
      );
    };
  }, []);

  useEffect(() => {
    if (open) {
      setCustomSlot(loadEmergencyCustomSlot());
      return () => { speechRun.current += 1; };
    }
    setSelected(null);
    setSpeechFailure(null);
    setStoppedNotice(false);
    setFailedImages({});
    return () => {
      speechRun.current += 1;
    };
  }, [open]);

  useEffect(() => {
    if (!open || !selected || stoppedNotice) return undefined;
    return attachExternalInputLifecycle({
      onSafeSuspend: () => {
        speechRun.current += 1;
        onStop?.();
        setStoppedNotice(true);
      }
    });
  }, [open, onStop, selected, stoppedNotice]);

  function stopSpeech() {
    speechRun.current += 1;
    onStop?.();
  }

  function closeDialog() {
    if (selected) stopSpeech();
    onClose();
  }

  function markImageFailed(id) {
    setFailedImages(current =>
      current[id] ? current : { ...current, [id]: true }
    );
  }

  function selectPhrase(phrase) {
    const fallback = buildEmergencyCommunicationFallback(phrase.id, customSlot);
    if (!fallback) return;
    setSelected(phrase);
    setStoppedNotice(false);
    const run = ++speechRun.current;
    setSpeechFailure(null);
    onSpeak(fallback.text, event => {
      if (speechRun.current === run && event?.error && event.reason !== 'stopped') {
        setSpeechFailure(event);
      }
    });
    onConfirm({
      contractVersion: 1,
      direction: 'express',
      sentence: fallback.text,
      labels: [phrase.label],
      output: []
    });
  }

  function handleDialogKeyDown(event) {
    handleDialogInput(event, {
      isSpeaking: Boolean(selected && !stoppedNotice),
      isScannerActive,
      onBack: closeDialog,
      onStop: () => {
        stopSpeech();
        setSpeechFailure(null);
        setStoppedNotice(true);
      }
    });
  }

  return (
    <Dialog
      {...instantBoardDialog}
      // Keep transient scanner notifications behind urgent actions.
      style={{ zIndex: 1500 }}
      transitionDuration={0}
      fullScreen
      PaperProps={{
        style: { backgroundColor: '#ffffff', opacity: 1 }
      }}
      BackdropProps={{ style: { backgroundColor: '#283d37', opacity: 1 } }}
      open={open}
      onClose={closeDialog}
      disableEscapeKeyDown
      onKeyDown={handleDialogKeyDown}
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
          onClick={closeDialog} label="返回" ariaLabel="返回沟通" style={{ minWidth: 48, minHeight: 48 }} />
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
          disabled={typeof onStop !== 'function'}
          onClick={() => {
            stopSpeech();
            setSpeechFailure(null);
            setStoppedNotice(true);
          }}
          label="停止播报"
          ariaLabel="停止播报"
          style={{ minWidth: 48, minHeight: 48, marginInlineStart: 'auto' }}
        />
      </div>
      <DialogContent className="CommunicationSupportPanel__emergencyScreen">
        <div role="note" className="CommunicationSupportPanel__iconStatus">
          <PatientVisualIcon kind="emergencyCall" size={28} />
          <span>仅作辅助沟通，非医疗诊断；紧急情况请直接拨打 120</span>
        </div>
        <p className="CommunicationSupportPanel__emergencyHint">
          <PatientVisualIcon kind="speak" size={22} />
          <span>点击一句即可放大并尝试朗读。如果听不到，请直接向对方展示大字。</span>
        </p>
        {stoppedNotice && (
          <div className="CommunicationSupportPanel__emergencySafeToast" aria-live="polite">
            <PatientVisualIcon kind="stop" size={18} />
            <span>已立即停止播报，急救大字保持显示</span>
          </div>
        )}
        {speechFailure && (
          <p role="status" className="CommunicationSupportPanel__emergencyHint CommunicationSupportPanel__emergencyHint--silent">
            <PatientVisualIcon kind="silentScreen" size={22} />
            <span>
              {speechFailure.message || '暂时无法播放声音，请直接向对方展示大字。'}{' '}
              {speechFailure.suggestLogin && speechFailure.hint}
              {speechFailure.suggestEnableCloud && <a href="/settings/speech">开启云端朗读</a>}
            </span>
          </p>
        )}
        {selected && (
          <div
            className="CommunicationSupportPanel__emergencyDisplay"
            role="status"
            aria-live="assertive"
          >
            <PatientPictogram image={failedImages[selected.id] ? null : selected.image}
              kind={selected.id} size={112}
              className="CommunicationSupportPanel__emergencyDisplayPictogram" />
            <span>{selected.text}</span>
          </div>
        )}
        <div className="CommunicationSupportPanel__emergencyGrid">
          {phrases.filter(
            phrase => phrase.id !== selected?.id
          ).map(phrase => (
            <button
              className={`CommunicationSupportPanel__emergencyPhrase CommunicationSupportPanel__emergencyPhrase--${
                phrase.tone
              }`}
              key={phrase.id}
              data-emergency-phrase={phrase.id}
              aria-label={`显示并朗读紧急短句：${phrase.text}`}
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
                  kind={phrase.id}
                  size={44}
                  className="CommunicationSupportPanel__emergencyPictogram CommunicationSupportPanel__emergencyFallbackIcon"
                />
              )}
              <span className="CommunicationSupportPanel__emergencyPhraseLabel">
                {phrase.label}
              </span>
            </button>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}

EmergencyCommunicationDialog.propTypes = {
  open: PropTypes.bool,
  isScannerActive: PropTypes.bool,
  onClose: PropTypes.func.isRequired,
  onSpeak: PropTypes.func.isRequired,
  onStop: PropTypes.func,
  onConfirm: PropTypes.func.isRequired
};

EmergencyCommunicationDialog.defaultProps = {
  open: false,
  isScannerActive: false,
  onStop: null
};
