/* global __TYJ_EMERGENCY_FALLBACKS__ */
import React, { useEffect, useRef, useState } from 'react';
import PropTypes from 'prop-types';
import Dialog from '@material-ui/core/Dialog';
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
import { StaticFirstImage } from '../animatedTileMedia';
import { instantBoardDialog } from '../BoardMotionDialog';
import {
  attachExternalInputLifecycle,
  handleDialogInput
} from '../externalInputGuard';
import { useScreenWakeLock } from '../../../common/communicationSupport/screenWakeLock';

export const EMERGENCY_PAIN_BODY_PARTS = Object.freeze([
  Object.freeze({ id: 'head', label: '头', image: '/symbols/mulberry/head.svg' }),
  Object.freeze({ id: 'throat', label: '喉咙', image: '/symbols/mulberry/throat.svg' }),
  Object.freeze({ id: 'chest', label: '胸口', image: '/symbols/mulberry/heart.svg' }),
  Object.freeze({ id: 'stomach', label: '肚子', image: '/symbols/mulberry/stomach.svg' }),
  Object.freeze({ id: 'back', label: '背/腰', image: '/symbols/mulberry/back.svg' }),
  Object.freeze({ id: 'arm', label: '手臂', image: '/symbols/mulberry/arm.svg' }),
  Object.freeze({ id: 'leg', label: '腿', image: '/symbols/mulberry/leg.svg' }),
  Object.freeze({ id: 'foot', label: '脚', image: '/symbols/mulberry/foot.svg' })
]);

export const EMERGENCY_PAIN_SCALE = Object.freeze([
  Object.freeze({ score: 0, label: '不疼', image: '/symbols/tuyujia/pain-scale-1-none.svg' }),
  Object.freeze({ score: 1, label: '极轻', image: '/symbols/tuyujia/pain-scale-2-mild.svg' }),
  Object.freeze({ score: 2, label: '很轻', image: '/symbols/tuyujia/pain-scale-2-mild.svg' }),
  Object.freeze({ score: 3, label: '有点疼', image: '/symbols/tuyujia/pain-scale-3-moderate.svg' }),
  Object.freeze({ score: 4, label: '轻中度', image: '/symbols/tuyujia/pain-scale-3-moderate.svg' }),
  Object.freeze({ score: 5, label: '有些疼', image: '/symbols/tuyujia/pain-scale-3-moderate.svg' }),
  Object.freeze({ score: 6, label: '比较疼', image: '/symbols/tuyujia/pain-scale-4-severe.svg' }),
  Object.freeze({ score: 7, label: '很疼', image: '/symbols/tuyujia/pain-scale-4-severe.svg' }),
  Object.freeze({ score: 8, label: '非常疼', image: '/symbols/tuyujia/pain-scale-4-severe.svg' }),
  Object.freeze({ score: 9, label: '剧烈疼', image: '/symbols/tuyujia/pain-scale-5-extreme.svg' }),
  Object.freeze({ score: 10, label: '难忍', image: '/symbols/tuyujia/pain-scale-5-extreme.svg' })
]);

function buildPainDetailSentence(part, scaleItem) {
  if (part && scaleItem) {
    return scaleItem.score === 0
      ? `我${part.label}现在不疼`
      : `我${part.label}痛，疼痛程度 ${scaleItem.score} 分，${scaleItem.label}`;
  }
  if (part) return `我${part.label}痛`;
  if (scaleItem) {
    return scaleItem.score === 0
      ? '我现在不疼，0 分'
      : `疼痛程度 ${scaleItem.score} 分，${scaleItem.label}`;
  }
  return '我很痛';
}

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
  const [painDetailOpen, setPainDetailOpen] = useState(false);
  const [painPartId, setPainPartId] = useState(null);
  const [painScore, setPainScore] = useState(null);
  useScreenWakeLock(Boolean(open));
  const speechRun = useRef(0);
  const phrases = getEmergencyCommunicationPhrases(customSlot);
  const selectedPainPart =
    EMERGENCY_PAIN_BODY_PARTS.find(part => part.id === painPartId) || null;
  const selectedPainScale =
    painScore === null
      ? null
      : EMERGENCY_PAIN_SCALE.find(item => item.score === painScore) || null;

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
      setSelected(null);
      setSpeechFailure(null);
      setStoppedNotice(false);
      setFailedImages({});
      setPainDetailOpen(false);
      setPainPartId(null);
      setPainScore(null);
      setCustomSlot(loadEmergencyCustomSlot());
      return () => { speechRun.current += 1; };
    }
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
    if (selected || painDetailOpen) stopSpeech();
    onClose();
  }

  function speakEmergencyText(text) {
    setStoppedNotice(false);
    const run = ++speechRun.current;
    setSpeechFailure(null);
    onSpeak(text, event => {
      if (speechRun.current === run && event?.error && event.reason !== 'stopped') {
        setSpeechFailure(event);
      }
    });
  }

  function selectPainPart(part) {
    setPainPartId(part.id);
    speakEmergencyText(buildPainDetailSentence(part, selectedPainScale));
  }

  function selectPainScore(scaleItem) {
    setPainScore(scaleItem.score);
    speakEmergencyText(buildPainDetailSentence(selectedPainPart, scaleItem));
  }

  function markImageFailed(image) {
    setFailedImages(current =>
      current[image] ? current : { ...current, [image]: true }
    );
  }

  function selectPhrase(phrase, replay = false) {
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
    if (replay) return;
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
      isSpeaking: Boolean((selected || painDetailOpen) && !stoppedNotice),
      isScannerActive,
      onBack: painDetailOpen ? () => setPainDetailOpen(false) : closeDialog,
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
      className="CommunicationSupportPanel__emergencyDialog"
      hideBackdrop
      // Keep transient scanner notifications behind urgent actions.
      style={{ zIndex: 1500 }}
      fullScreen
      PaperProps={{
        style: { backgroundColor: '#ffffff' }
      }}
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
        <PatientActionButton
          action={PATIENT_ACTION_IDS.back}
          color="primary"
          variant="contained"
          onClick={painDetailOpen ? () => setPainDetailOpen(false) : closeDialog}
          label={painDetailOpen ? '返回急救页' : '返回'}
          ariaLabel={painDetailOpen ? '返回主紧急求助页' : '返回沟通'}
          style={{ minWidth: 48, minHeight: 48 }}
        />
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
        <div role="note" className="CommunicationSupportPanel__iconStatus CommunicationSupportPanel__emergencyNote">
          <PatientVisualIcon kind="emergencyCall" size={28} />
          <span>仅作辅助沟通，非医疗诊断；紧急情况请直接拨打 120</span>
        </div>
        {painDetailOpen ? (
          <section
            className="CommunicationSupportPanel__painDetail"
            data-testid="emergency-pain-detail-panel"
            aria-label="疼痛部位与程度"
          >
            <button
              type="button"
              className="CommunicationSupportPanel__emergencyDisplay CommunicationSupportPanel__painDetailDisplay"
              data-selected={Boolean(selectedPainPart || selectedPainScale)}
              onClick={() =>
                speakEmergencyText(
                  buildPainDetailSentence(selectedPainPart, selectedPainScale)
                )
              }
            >
              <span>
                {selectedPainPart || selectedPainScale
                  ? buildPainDetailSentence(selectedPainPart, selectedPainScale)
                  : '点选部位或疼痛程度，立即朗读'}
              </span>
            </button>

            <h3 className="CommunicationSupportPanel__painDetailHeading">
              指哪里痛（8 个常见部位）
            </h3>
            <div
              className="CommunicationSupportPanel__painPartsGrid"
              role="group"
              aria-label="常见疼痛部位"
            >
              {EMERGENCY_PAIN_BODY_PARTS.map(part => {
                const active = painPartId === part.id;
                return (
                  <button
                    key={part.id}
                    type="button"
                    data-pain-part={part.id}
                    aria-pressed={active}
                    className={`CommunicationSupportPanel__painPartBtn${
                      active ? ' is-active' : ''
                    }`}
                    onClick={() => selectPainPart(part)}
                  >
                    <img
                      src={part.image}
                      alt=""
                      className="CommunicationSupportPanel__painPartImg"
                    />
                    <span>{part.label}</span>
                  </button>
                );
              })}
            </div>

            <h3 className="CommunicationSupportPanel__painDetailHeading">
              有多痛（0–10 表情疼痛尺）
            </h3>
            <div
              className="CommunicationSupportPanel__painScaleGrid"
              role="group"
              aria-label="0到10表情疼痛尺"
            >
              {EMERGENCY_PAIN_SCALE.map(item => {
                const active = painScore === item.score;
                return (
                  <button
                    key={item.score}
                    type="button"
                    data-pain-score={String(item.score)}
                    aria-pressed={active}
                    aria-label={`${item.score} 分，${item.label}`}
                    className={`CommunicationSupportPanel__painScaleBtn CommunicationSupportPanel__painScaleBtn--tier${
                      item.score === 0
                        ? '0'
                        : item.score <= 2
                        ? '1'
                        : item.score <= 5
                        ? '2'
                        : item.score <= 8
                        ? '3'
                        : '4'
                    }${active ? ' is-active' : ''}`}
                    onClick={() => selectPainScore(item)}
                  >
                    <img
                      src={item.image}
                      alt=""
                      className="CommunicationSupportPanel__painScaleImg"
                    />
                    <strong className="CommunicationSupportPanel__painScaleNum">
                      {item.score}
                    </strong>
                    <span className="CommunicationSupportPanel__painScaleText">
                      {item.label}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="CommunicationSupportPanel__painDetailFooter">
              <button
                type="button"
                data-testid="emergency-pain-detail-back"
                className="CommunicationSupportPanel__painBackBtn"
                onClick={() => setPainDetailOpen(false)}
              >
                返回主紧急求助页
              </button>
            </div>
          </section>
        ) : (
          <>
            <button
              type="button"
              disabled={!selected}
              onClick={() => selectPhrase(selected, true)}
              className="CommunicationSupportPanel__emergencyDisplay"
              data-selected={Boolean(selected)}
            >
              <span>{selected?.text}</span>
              {!selected && <p className="CommunicationSupportPanel__emergencyHint">点选短句，放大并朗读</p>}
            </button>
            <div className="CommunicationSupportPanel__emergencyGrid">
              {phrases.map(phrase => (
                <button
                  className={`CommunicationSupportPanel__emergencyPhrase CommunicationSupportPanel__emergencyPhrase--${
                    phrase.tone
                  }`}
                  key={phrase.id}
                  data-emergency-phrase={phrase.id}
                  aria-pressed={selected?.id === phrase.id}
                  aria-label={`显示并朗读紧急短句：${phrase.text}`}
                  onClick={() => selectPhrase(phrase)}
                >
                  {phrase.image && (
                    <StaticFirstImage
                      className="CommunicationSupportPanel__emergencyPictogram"
                      src={phrase.image}
                      alt=""
                      hidden={Boolean(failedImages[phrase.image])}
                      onError={event => {
                        if (event?.currentTarget) event.currentTarget.hidden = true;
                        markImageFailed(phrase.image);
                      }}
                    />
                  )}
                  {phrase.image && failedImages[phrase.image] && (
                    <img
                      src={__TYJ_EMERGENCY_FALLBACKS__[phrase.image]}
                      className="CommunicationSupportPanel__emergencyPictogram CommunicationSupportPanel__emergencyFallbackIcon"
                      alt=""
                    />
                  )}
                  {!phrase.image && (
                    <PatientVisualIcon kind="textCard" size={44}
                      className="CommunicationSupportPanel__emergencyPictogram" />
                  )}
                  <span className="CommunicationSupportPanel__emergencyPhraseLabel">
                    {phrase.label}
                  </span>
                </button>
              ))}
            </div>
            {selected?.id === 'pain' && (
              <div className="CommunicationSupportPanel__painDetailEntryWrap">
                <button
                  type="button"
                  data-testid="emergency-pain-detail-entry"
                  className="CommunicationSupportPanel__painDetailEntryBtn"
                  onClick={() => setPainDetailOpen(true)}
                >
                  指哪里痛 / 有多痛
                </button>
              </div>
            )}
          </>
        )}
        <div role="status">
        {stoppedNotice && (
          <div className="CommunicationSupportPanel__emergencySafeToast">
            <PatientVisualIcon kind="stop" size={18} />
            <span>已立即停止播报，急救大字保持显示</span>
          </div>
        )}
        {speechFailure && (
          <p className="CommunicationSupportPanel__emergencyHint CommunicationSupportPanel__emergencyHint--silent">
            <PatientVisualIcon kind="silentScreen" size={22} />
            <span>
              {speechFailure.message || '暂时无法播放声音，请直接向对方展示大字。'}{' '}
              {speechFailure.suggestLogin && speechFailure.hint}
              {speechFailure.suggestEnableCloud && <a href="/settings/speech">开启云端朗读</a>}
            </span>
          </p>
        )}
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
