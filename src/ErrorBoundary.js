import React from 'react';
import { boardPreferenceStorage, boardSessionStorage } from './demoMode';
import {
  copySanitizedDiagnostics,
  recordClientError
} from './common/communicationSupport/clientErrorTelemetry';
import { FIXED_EMERGENCY_COMMUNICATION_PHRASES } from './common/communicationSupport/emergencyCommunication';

function speakFallbackText(text) {
  try {
    if (
      typeof window !== 'undefined' &&
      window.speechSynthesis &&
      typeof window.SpeechSynthesisUtterance === 'function'
    ) {
      window.speechSynthesis.cancel();
      const utterance = new window.SpeechSynthesisUtterance(text);
      utterance.lang = 'zh-CN';
      window.speechSynthesis.speak(utterance);
    }
  } catch (_) {
    // Visual emergency display remains usable even without speech synthesis.
  }
}

function stopFallbackSpeech() {
  try {
    if (typeof window !== 'undefined' && window.speechSynthesis) {
      window.speechSynthesis.cancel();
    }
  } catch (_) {}
}

export default class ErrorBoundary extends React.Component {
  state = {
    failed: false,
    emergencyMode: false,
    selectedEmergency: null,
    copyFeedback: ''
  };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error, errorInfo) {
    recordClientError({
      source: 'error-boundary',
      error,
      componentStack: errorInfo?.componentStack || ''
    });
  }

  componentWillUnmount() {
    stopFallbackSpeech();
  }

  handleReloadPreservingDrafts = () => {
    stopFallbackSpeech();
    window.location.reload();
  };

  handleOpenEmergencyCard = () => {
    this.setState({ emergencyMode: true, selectedEmergency: null });
  };

  handleCloseEmergencyCard = () => {
    stopFallbackSpeech();
    this.setState({ emergencyMode: false, selectedEmergency: null });
  };

  handleSelectEmergencyPhrase = phrase => {
    this.setState({ selectedEmergency: phrase });
    speakFallbackText(phrase.text);
  };

  handleCopyDiagnostics = async () => {
    const result = await copySanitizedDiagnostics();
    this.setState({
      copyFeedback: result.ok
        ? '已复制脱敏诊断信息（不含对话正文与私照）'
        : '复制未完成，请手动重试'
    });
  };

  reset = () => {
    stopFallbackSpeech();
    try {
      boardPreferenceStorage().removeItem('tuyujia-last-tab');
      boardSessionStorage().removeItem('tuyujia-wechat-guidance-dismissed');
    } catch (_) {
      // Remount even when browser storage is disabled.
    }
    this.setState({
      failed: false,
      emergencyMode: false,
      selectedEmergency: null,
      copyFeedback: ''
    });
  };

  renderEmergencyFallback() {
    const { selectedEmergency } = this.state;
    const btnStyle = {
      minHeight: 48,
      padding: '10px 16px',
      fontSize: '1rem',
      fontWeight: 600,
      borderRadius: 10,
      cursor: 'pointer'
    };

    return (
      <main
        role="alert"
        lang="zh-CN"
        data-testid="error-boundary-emergency"
        style={{
          padding: 20,
          maxWidth: 720,
          margin: '0 auto',
          background: '#fff',
          color: '#101c2d'
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
            marginBottom: 12
          }}
        >
          <button
            type="button"
            style={{
              ...btnStyle,
              background: '#edf4fb',
              color: '#12497a',
              border: '1px solid #12497a'
            }}
            onClick={this.handleCloseEmergencyCard}
          >
            返回恢复页
          </button>
          <h1 style={{ margin: 0, fontSize: '1.35rem', color: '#b91c1c' }}>
            紧急求助（脱机急救卡）
          </h1>
          <button
            type="button"
            style={{
              ...btnStyle,
              background: '#fff',
              color: '#b91c1c',
              border: '1px solid #b91c1c'
            }}
            onClick={stopFallbackSpeech}
          >
            停止播报
          </button>
        </div>

        <p
          role="note"
          style={{
            margin: '0 0 12px',
            padding: '10px 12px',
            borderRadius: 8,
            background: '#fef2f2',
            color: '#991b1b',
            fontSize: '0.95rem'
          }}
        >
          仅作辅助沟通，非医疗诊断；紧急情况请直接拨打 120
        </p>

        <div
          data-testid="error-boundary-emergency-display"
          style={{
            minHeight: 84,
            padding: 16,
            marginBottom: 14,
            borderRadius: 12,
            border: '2px solid #b91c1c',
            background: selectedEmergency ? '#b91c1c' : '#fff5f5',
            color: selectedEmergency ? '#fff' : '#7f1d1d',
            fontSize: selectedEmergency ? '1.75rem' : '1.05rem',
            fontWeight: 700,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            textAlign: 'center'
          }}
        >
          {selectedEmergency ? selectedEmergency.text : '点选下方急救短句，放大并朗读'}
        </div>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
            gap: 10
          }}
        >
          {FIXED_EMERGENCY_COMMUNICATION_PHRASES.map(phrase => {
            const active = selectedEmergency?.id === phrase.id;
            return (
              <button
                key={phrase.id}
                type="button"
                aria-pressed={active}
                style={{
                  ...btnStyle,
                  minHeight: 60,
                  background: active ? '#991b1b' : '#fff',
                  color: active ? '#fff' : '#101c2d',
                  border: active ? '2px solid #991b1b' : '1.5px solid #cbd5e1'
                }}
                onClick={() => this.handleSelectEmergencyPhrase(phrase)}
              >
                {phrase.label}
              </button>
            );
          })}
        </div>
      </main>
    );
  }

  render() {
    if (!this.state.failed) return this.props.children;
    if (this.state.emergencyMode) return this.renderEmergencyFallback();

    const baseBtnStyle = {
      minHeight: 48,
      fontSize: '1rem',
      fontWeight: 600,
      marginBottom: 12,
      padding: '10px 18px',
      borderRadius: 10,
      cursor: 'pointer',
      display: 'block',
      width: '100%',
      maxWidth: 420,
      textAlign: 'center'
    };

    return (
      <main
        role="alert"
        lang="zh-CN"
        style={{
          padding: 24,
          maxWidth: 520,
          margin: '0 auto',
          color: '#101c2d'
        }}
      >
        <h1 style={{ marginTop: 0, marginBottom: 8 }}>页面暂时无法显示</h1>
        <p style={{ marginTop: 0, marginBottom: 20, lineHeight: 1.6, color: '#334155' }}>
          您的句条草稿、自建图板和个人资料已安全保留在本地，不会被清空。
        </p>

        <button
          type="button"
          data-testid="error-boundary-reload-btn"
          style={{
            ...baseBtnStyle,
            background: '#146152',
            color: '#fff',
            border: 'none'
          }}
          onClick={this.handleReloadPreservingDrafts}
        >
          保留草稿一键刷新（重新加载）
        </button>

        <button
          type="button"
          data-testid="error-boundary-emergency-btn"
          style={{
            ...baseBtnStyle,
            background: '#b91c1c',
            color: '#fff',
            border: 'none'
          }}
          onClick={this.handleOpenEmergencyCard}
        >
          直达急救卡
        </button>

        <button
          type="button"
          data-testid="error-boundary-copy-diagnostics-btn"
          style={{
            ...baseBtnStyle,
            background: '#edf4fb',
            color: '#12497a',
            border: '1px solid #12497a'
          }}
          onClick={this.handleCopyDiagnostics}
        >
          一键复制脱敏诊断信息
        </button>

        {this.state.copyFeedback && (
          <p
            role="status"
            aria-live="polite"
            data-testid="error-boundary-copy-feedback"
            style={{
              margin: '0 0 12px',
              fontSize: '0.95rem',
              color: '#146152'
            }}
          >
            {this.state.copyFeedback}
          </p>
        )}

        <button
          type="button"
          data-testid="error-boundary-reset-btn"
          style={{
            ...baseBtnStyle,
            background: '#fff',
            color: '#334155',
            border: '1px solid #cbd5e1'
          }}
          onClick={this.reset}
        >
          重置临时界面状态（保留个人图与护照）
        </button>
      </main>
    );
  }
}
