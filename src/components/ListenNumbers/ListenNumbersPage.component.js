import React, { useEffect, useState } from 'react';
import { useHistory, useLocation } from 'react-router-dom';
import Button from '@material-ui/core/Button';
import IconButton from '@material-ui/core/IconButton';
import ArrowBackIcon from '@material-ui/icons/ArrowBack';
import MicIcon from '@material-ui/icons/Mic';
import ReplayIcon from '@material-ui/icons/Replay';
import StopIcon from '@material-ui/icons/Stop';
import WarningIcon from '@material-ui/icons/Warning';
import InfoIcon from '@material-ui/icons/Info';
import LocalOfferIcon from '@material-ui/icons/LocalOffer';
import ShoppingCartIcon from '@material-ui/icons/ShoppingCart';
import { useListenNumbers } from './ListenNumbersContext';
import './ListenNumbers.css';
import { markListenNumbersEntered } from './boardReturnSnapshot';

const AMOUNT_UNITS = ['元', '¥', '$', '€', '£', '港元', '美元'];
const isAmount = item => AMOUNT_UNITS.includes(item.unit);

export function ListenNumbersPage() {
  const history = useHistory();
  const location = useLocation();
  const context = useListenNumbers();
  const [manualPrice, setManualPrice] = useState('');
  const [showManualPrice, setShowManualPrice] = useState(false);
  useEffect(() => {
    markListenNumbersEntered();
  }, []);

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
    microphoneOmniAvailable,
    priceMode,
    priceScene,
    lastQuote,
    hasConflict,
    promoIgnoredNotice,
    hasMicPermission,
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
        <div
          className="listen-numbers-questions"
          role="group"
          aria-label="选择问法"
        >
          <Button
            variant="outlined"
            className="listen-numbers-ask-price"
            startIcon={<LocalOfferIcon />}
            onClick={() => askPrice('item')}
            disabled={status === 'playing'}
          >
            问这件
          </Button>
          <Button
            variant="outlined"
            className="listen-numbers-ask-price"
            startIcon={<ShoppingCartIcon />}
            onClick={() => askPrice('total')}
            disabled={status === 'playing'}
          >
            问总价
          </Button>
        </div>
        {status === 'playing' && (
          <p role="status">
            {priceScene === 'total' ? '正在问总价' : '正在问这件的价格'}（粤语 /
            普通话）…
          </p>
        )}
        {!isAvailable && (
          <div className="listen-numbers-alert warning">
            <WarningIcon />
            <span>
              当前浏览器不支持语音识别功能，请在 Chrome 或 Edge 中使用。
            </span>
          </div>
        )}

        {status !== 'listening' && (
          <Button
            className="listen-numbers-manual-toggle"
            variant="outlined"
            onClick={() => setShowManualPrice(value => !value)}
            aria-expanded={
              showManualPrice ||
              !isAvailable ||
              errorType === 'permission-denied' ||
              errorType === 'not-supported'
            }
          >
            手动输入价格
          </Button>
        )}
        {(showManualPrice ||
          !isAvailable ||
          errorType === 'permission-denied' ||
          errorType === 'not-supported') && (
          <div className="listen-numbers-manual-price">
            <label htmlFor="manual-price">对方直接输入价格</label>
            <input
              id="manual-price"
              type="text"
              inputMode="decimal"
              value={manualPrice}
              onChange={event => setManualPrice(event.target.value)}
            />
            {manualPrice && (
              <output
                className="listen-numbers-manual-readout"
                aria-live="polite"
              >
                {manualPrice} 元
              </output>
            )}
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
                  {item.label && <span>{item.label}</span>}
                  <span className="hero-value">{item.value}</span>
                  {item.unit && (
                    <span className="hero-unit">
                      {item.unit}
                      {item.per && '／' + item.per}
                    </span>
                  )}
                </div>
              ))}
            </div>
            {hasConflict && (
              <div className="listen-numbers-notice-box partial-conflict-notice">
                <InfoIcon />
                <p className="notice-title" role="status">
                  部分内容未听清，请核对报价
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

        {promoIgnoredNotice &&
          (displayedItems.length === 0 || status === 'listening') && (
            <div
              className="listen-numbers-notice-box"
              role="status"
              data-testid="promo-ignored-notice"
            >
              <InfoIcon />
              <p className="notice-title">{promoIgnoredNotice}</p>
            </div>
          )}

        {displayedItems.length === 0 &&
          rawTranscript &&
          status === 'listening' && (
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
          <div className="listen-numbers-idle-tip" role="status">
            <InfoIcon />
            <p>
              {hasMicPermission
                ? '选问法后会自动收听。对方已经在说时，可点「开始听」。'
                : '尚未授权麦克风，暂未开始收听。点「问这件」「问总价」或「开始听」后才会申请麦克风权限；授权后下次点「听数字」将直接开听。'}
            </p>
          </div>
        )}
        {lastQuote && (
          <details className="listen-numbers-transcript-box">
            <summary>
              上次听到（{lastQuote.scene === 'total' ? '问总价' : '问这件'}）
            </summary>
            <p>
              {lastQuote.cards
                .map(
                  item =>
                    item.value +
                    (item.unit || '') +
                    (item.per ? '／' + item.per : '')
                )
                .join('、')}
            </p>
          </details>
        )}
      </main>

      <footer className="listen-numbers-footer">
        <Button
          variant="contained"
          color="secondary"
          size="large"
          startIcon={<StopIcon />}
          onClick={stopListening}
          disabled={!active}
          className="listen-numbers-action-btn"
        >
          停止
        </Button>
        <Button
          variant="contained"
          color="primary"
          size="large"
          startIcon={<ReplayIcon />}
          disabled={!isAvailable || active}
          onClick={() => restartListening()}
          className="listen-numbers-action-btn"
        >
          {status === 'idle' ? '开始听' : '再听一次'}
        </Button>
      </footer>
      <p className="listen-numbers-privacy">
        {microphoneOmniAvailable
          ? '收听时语音会先发到阿里云百炼识别，失败后使用普通语音识别。请先取得说话者同意。'
          : '语音由设备或浏览器的语音服务识别。'}
        图语家不保存这次录音和转录。
      </p>
    </div>
  );
}

export default ListenNumbersPage;
