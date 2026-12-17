import React from 'react';
import { useHistory, useLocation } from 'react-router-dom';
import Button from '@material-ui/core/Button';
import IconButton from '@material-ui/core/IconButton';
import ArrowBackIcon from '@material-ui/icons/ArrowBack';
import MicIcon from '@material-ui/icons/Mic';
import ReplayIcon from '@material-ui/icons/Replay';
import StopIcon from '@material-ui/icons/Stop';
import WarningIcon from '@material-ui/icons/Warning';
import InfoIcon from '@material-ui/icons/Info';
import { useListenNumbers } from './ListenNumbersContext';
import PendingAudioResults from '../../common/communicationSupport/PendingAudioResults';
import './ListenNumbers.css';

const AMOUNT_UNITS = ['元', '¥', '$', '€', '£', '港元', '美元'];
const isAmount = item => AMOUNT_UNITS.includes(item.unit);

export function ListenNumbersPage() {
  const history = useHistory();
  const location = useLocation();
  const context = useListenNumbers();

  if (!context) return null;

  const {
    status,
    errorType,
    recognizedItems,
    rawTranscript,
    interimText,
    audioLevel,
    isListening,
    isAvailable,
    recognitionStatus,
    audioRecoveryAvailable,
    pressToRecord,
    retryAudioOutbox,
    priceMode,
    hasConflict,
    askPrice,
    restartListening,
    stopListening
  } = context;

  const handleBack = () => {
    stopListening();
    if (location.state?.fromBoard) history.goBack();
    else history.replace('/board/root');
  };

  const displayedItems = [
    ...recognizedItems.filter(isAmount),
    ...recognizedItems.filter(item => !isAmount(item))
  ];
  const active = status === 'playing' || status === 'listening' || isListening;

  return (
    <div className="listen-numbers-page">
      <header className="listen-numbers-header">
        <IconButton
          onClick={handleBack}
          aria-label="返回上一页"
          className="listen-numbers-back-btn"
        >
          <ArrowBackIcon fontSize="large" />
        </IconButton>
        <h1 className="listen-numbers-title">听数字</h1>
      </header>

      <main className="listen-numbers-content">
        <Button
          variant="outlined"
          className="listen-numbers-ask-price"
          onClick={askPrice}
          disabled={status === 'playing'}
        >
          <span className="listen-numbers-price-symbol" aria-hidden="true">
            <span className="listen-numbers-coin">¥</span>
            <span>?</span>
          </span>
          问价
        </Button>
        {status === 'playing' && (
          <p role="status">正在连续问价（粤语 / 普通话）…</p>
        )}
        {!isAvailable && (
          <div className="listen-numbers-alert warning">
            <WarningIcon />
            <span>
              当前浏览器不支持语音识别功能，请在 Chrome 或 Edge 中使用。
            </span>
          </div>
        )}

        {isListening && (
          <div className="listen-numbers-listening-status" role="status">
            <MicIcon className="pulse-icon" />
            <span className="listening-text">
              正在收听对方说话（普通话 / 粤语）...
            </span>
            {interimText && <p className="interim-text">状态：{interimText}</p>}
            <div
              style={{
                width: 140,
                height: 4,
                background: '#e0e0e0',
                borderRadius: 2,
                margin: '8px auto 0',
                overflow: 'hidden'
              }}
            >
              <div
                style={{
                  width: `${Math.min(
                    100,
                    Math.round((audioLevel || 0) * 100)
                  )}%`,
                  height: '100%',
                  background: '#4caf50',
                  transition: 'width 0.08s ease-out'
                }}
              />
            </div>
          </div>
        )}

        {displayedItems.length > 0 && (
          <div className="listen-numbers-results" role="status">
            <div
              className="listen-numbers-cards-container"
              aria-label="听到的数字"
            >
              {displayedItems.map((item, idx) => (
                <div
                  key={idx}
                  className={`listen-numbers-hero-card ${
                    isAmount(item) ? 'currency-card' : 'quantity-card'
                  }`}
                >
                  <span className="hero-value">{item.value}</span>
                  {item.unit && <span className="hero-unit">{item.unit}</span>}
                </div>
              ))}
            </div>
            {hasConflict && (
              <div className="listen-numbers-notice-box partial-conflict-notice">
                <InfoIcon />
                <p className="notice-title" role="status">
                  部分内容未听清，仅显示已确认的数字
                </p>
              </div>
            )}
            {rawTranscript && (
              <div className="listen-numbers-transcript-box">
                <span className="transcript-label">识别到的话：</span>
                <span className="transcript-content">"{rawTranscript}"</span>
              </div>
            )}
          </div>
        )}

        {displayedItems.length === 0 && rawTranscript && (
          <div className="listen-numbers-results" role="status">
            <div className="listen-numbers-transcript-box">
              <span className="transcript-label">识别到的话：</span>
              <span className="transcript-content">"{rawTranscript}"</span>
            </div>
            <p
              className="notice-title"
              style={{
                marginTop: 8,
                fontSize: '0.9rem',
                color: '#666',
                textAlign: 'center'
              }}
            >
              （暂未检测到价格数字，继续收听中…）
            </p>
          </div>
        )}

        {status === 'no-numbers' && (
          <div className="listen-numbers-notice-box">
            <InfoIcon />
            <p className="notice-title" role="status">
              {priceMode ? '没听清价格，请再听一次' : '没听到明确的数字'}
            </p>
            {rawTranscript && (
              <p className="transcript-content">识别到的话：{rawTranscript}</p>
            )}
          </div>
        )}

        {status === 'error' && (
          <div className="listen-numbers-alert error" role="alert">
            <WarningIcon />
            <span>{errorType}</span>
          </div>
        )}

        {status === 'listening' && !isListening && (
          <p role="status">正在打开麦克风，首次使用请允许访问。</p>
        )}
        {status === 'idle' && !isListening && isAvailable && (
          <div className="listen-numbers-idle-tip">
            <InfoIcon />
            <p>
              点「问价」或「开始听」，直接收听对方报价（同时支持普通话与粤语）。
            </p>
          </div>
        )}
        {!active && <PendingAudioResults speech={context} onUse={context.useRecoveredAudio} />}
      </main>

      <footer className="listen-numbers-footer">
        {(audioRecoveryAvailable ||
          ['audio_queued', 'audio_queue_paused'].includes(recognitionStatus)) &&
          retryAudioOutbox && (
            <Button
              onClick={() => {
                void retryAudioOutbox();
              }}
            >
              重试同步录音
            </Button>
          )}
        {active ? (
          <Button
            variant="contained"
            color="secondary"
            size="large"
            startIcon={<StopIcon />}
            onClick={stopListening}
            className="listen-numbers-action-btn"
          >
            停止
          </Button>
        ) : (
          <Button
            variant="contained"
            color="primary"
            size="large"
            startIcon={<ReplayIcon />}
            disabled={!isAvailable}
            onPointerDown={pressToRecord}
            onClick={restartListening}
            className="listen-numbers-action-btn"
          >
            {status === 'idle' ? '开始听' : '再听一次'}
          </Button>
        )}
      </footer>
      <p className="listen-numbers-privacy">
        使用图语家语音识别时，录音会暂存在当前浏览器，识别结果保存后清理原录音。
      </p>
    </div>
  );
}

export default ListenNumbersPage;
