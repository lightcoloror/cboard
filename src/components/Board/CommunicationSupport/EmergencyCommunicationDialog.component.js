import React, { useEffect, useRef, useState } from 'react';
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

export default function EmergencyCommunicationDialog({
  open,
  onClose,
  onSpeak,
  onStop,
  onConfirm
}) {
  const [selected, setSelected] = useState(null);
  const [speechFailure, setSpeechFailure] = useState(null);
  const speechRun = useRef(0);

  useEffect(() => {
    if (!open) {
      setSelected(null);
      setSpeechFailure(null);
    }
    return () => { speechRun.current += 1; };
  }, [open]);

  function stopSpeech() {
    speechRun.current += 1;
    onStop?.();
  }

  function closeDialog() {
    if (selected) stopSpeech();
    onClose();
  }

  function selectPhrase(phrase) {
    const fallback = buildEmergencyCommunicationFallback(phrase.id);
    if (!fallback) return;
    setSelected(phrase);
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

  return (
    <Dialog
      fullScreen
      PaperProps={{ style: { backgroundColor: '#ffffff', opacity: 1 } }}
      BackdropProps={{ style: { backgroundColor: '#283d37', opacity: 1 } }}
      open={open}
      onClose={closeDialog}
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
          onClick={closeDialog} label="返回" ariaLabel="返回沟通" style={{ minWidth: 44, minHeight: 44 }} />
        <DialogTitle id="communication-emergency-title" style={{ padding: 0 }}>紧急求助</DialogTitle>
        <PatientActionButton
          action={PATIENT_ACTION_IDS.stop}
          className="CommunicationSupportPanel__emergencyStop"
          color="secondary"
          variant="outlined"
          disabled={typeof onStop !== 'function'}
          onClick={stopSpeech}
          label="停止播报"
          ariaLabel="停止播报"
          style={{ minWidth: 48, minHeight: 48, marginInlineStart: 'auto' }}
        />
      </div>
      <DialogContent className="CommunicationSupportPanel__emergencyScreen">
        <p className="CommunicationSupportPanel__emergencyHint">
          点击一句即可放大给对方看，并尝试朗读。
        </p>
        {speechFailure && (
          <p role="status" className="CommunicationSupportPanel__emergencyHint">
            {speechFailure.message || '暂时无法播放声音，请直接向对方展示大字。'}{' '}
            {speechFailure.suggestLogin && speechFailure.hint}
            {speechFailure.suggestEnableCloud && <a href="/settings/speech">开启云端朗读</a>}
          </p>
        )}
        {selected && (
          <div
            className="CommunicationSupportPanel__emergencyDisplay"
            role="status"
            aria-live="assertive"
          >
            {selected.text}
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
              aria-label={`显示并朗读紧急短句：${phrase.text}`}
              onClick={() => selectPhrase(phrase)}
            >
              <img
                className="CommunicationSupportPanel__emergencyPictogram"
                src={phrase.image}
                alt=""
                onError={event => {
                  event.currentTarget.hidden = true;
                }}
              />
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
  onClose: PropTypes.func.isRequired,
  onSpeak: PropTypes.func.isRequired,
  onStop: PropTypes.func,
  onConfirm: PropTypes.func.isRequired
};

EmergencyCommunicationDialog.defaultProps = {
  open: false,
  onStop: null
};
