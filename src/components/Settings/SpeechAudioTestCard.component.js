import React, { useState } from 'react';
import PropTypes from 'prop-types';
import { connect } from 'react-redux';
import Paper from '@material-ui/core/Paper';
import Button from '@material-ui/core/Button';
import VolumeUpIcon from '@material-ui/icons/VolumeUp';
import { speak } from '../../providers/SpeechProvider/SpeechProvider.actions';

export const AUDIO_TEST_PHRASE = '你好，这是图语家试听测试音，请确认能否听清。';

export const MUTE_TROUBLESHOOTING_TIPS = [
  {
    id: 'silent-switch',
    title: '手机静音拨片 / 静音开关',
    detail: '检查机身侧边静音拨片或控制中心静音开关，确认未开启静音或勿扰拦截。'
  },
  {
    id: 'media-volume',
    title: '媒体音量',
    detail: '按音量加键调高「媒体音量」（注意不是只调铃声音量）。'
  },
  {
    id: 'bluetooth-audio',
    title: '蓝牙耳机 / 外接设备占用',
    detail: '确认声音没有被已连接的蓝牙耳机、助听器或外接音箱占走，必要时先断开蓝牙再试。'
  }
];

export function hasLocalSpeechEngine(
  voices = [],
  win = typeof window !== 'undefined' ? window : null
) {
  const localVoices = Array.isArray(voices)
    ? voices.filter(
        voice =>
          voice && (!voice.voiceSource || voice.voiceSource === 'local')
      )
    : [];
  const hasWebSpeech = Boolean(
    win &&
      win.speechSynthesis &&
      typeof win.speechSynthesis.speak === 'function'
  );
  if (hasWebSpeech) return true;
  return localVoices.length > 0;
}

export function SpeechAudioTestCard({
  speak: speakAction,
  voices = [],
  checkSpeechEngine = hasLocalSpeechEngine
}) {
  const [status, setStatus] = useState({ tone: 'idle', text: '' });
  const [testing, setTesting] = useState(false);

  const handleTestAudio = () => {
    if (!checkSpeechEngine(voices)) {
      setTesting(false);
      setStatus({
        tone: 'error',
        text:
          '当前浏览器未检测到可用的本地发音引擎，请更换系统自带浏览器（如 Safari、Chrome 或 Edge）或检查系统语音包；急用时可直接给对方看大字。'
      });
      return;
    }

    if (typeof speakAction !== 'function') {
      setTesting(false);
      setStatus({
        tone: 'error',
        text:
          '朗读模块尚未就绪，请刷新页面后重试；急用时可直接给对方看大字。'
      });
      return;
    }

    setTesting(true);
    setStatus({ tone: 'info', text: '正在通过本机语音试播测试音…' });

    const handleComplete = event => {
      setTesting(false);
      if (event?.error && event?.reason !== 'stopped') {
        setStatus({
          tone: 'error',
          text:
            event.message ||
            '试听播报异常，暂未能发出声音。请依次核对下方 3 点设备设置，或直接给对方看大字。'
        });
        return;
      }
      if (event?.reason === 'stopped') {
        setStatus({ tone: 'info', text: '已停止试听。' });
        return;
      }
      setStatus({
        tone: 'success',
        text: '测试音已触发播报。如果仍听不到声音，请依次核对下方 3 点排查提示。'
      });
    };

    try {
      const maybePromise = speakAction(AUDIO_TEST_PHRASE, handleComplete, {
        playbackOwner: 'settings-audio-test',
        onSpeechStatus: speechStatus => {
          if (speechStatus?.status === 'failed') {
            setTesting(false);
            setStatus({
              tone: 'error',
              text:
                speechStatus.detail?.message ||
                '试听播报异常，暂未能发出声音。请依次核对下方 3 点设备设置，或直接给对方看大字。'
            });
          }
        }
      });
      if (maybePromise && typeof maybePromise.catch === 'function') {
        maybePromise.catch(() => {
          setTesting(false);
          setStatus({
            tone: 'error',
            text:
              '试听播报异常，暂未能发出声音。请依次核对下方 3 点设备设置，或直接给对方看大字。'
          });
        });
      }
    } catch (_) {
      setTesting(false);
      setStatus({
        tone: 'error',
        text:
          '试听播报异常，暂未能发出声音。请依次核对下方 3 点设备设置，或直接给对方看大字。'
      });
    }
  };

  return (
    <Paper
      className="Settings__audioTestCard"
      data-testid="settings-audio-test-card"
    >
      <div className="Settings__audioTestHeader">
        <div className="Settings__audioTestHeading">
          <h4>一键试听与无声排查</h4>
          <p className="Settings__cardHint">
            直接复用本机离线语音链路试播一句测试音，无需联网即可验证手机是否正常发声。
          </p>
        </div>
        <Button
          type="button"
          variant="contained"
          color="primary"
          disabled={testing}
          startIcon={<VolumeUpIcon />}
          data-testid="settings-speech-test-btn"
          className="Settings__audioTestBtn"
          onClick={handleTestAudio}
        >
          {testing ? '正在试听…' : '一键试听测试音'}
        </Button>
      </div>

      {status.text && (
        <p
          role={status.tone === 'error' ? 'alert' : 'status'}
          aria-live="polite"
          data-testid="settings-speech-test-status"
          className={`Settings__audioTestStatus is-${status.tone}`}
        >
          {status.text}
        </p>
      )}

      <div
        className="Settings__muteTipsBox"
        data-testid="settings-speech-mute-tips"
      >
        <strong className="Settings__muteTipsTitle">
          听不到声音？先检查这 3 点：
        </strong>
        <ol className="Settings__muteTipsList">
          {MUTE_TROUBLESHOOTING_TIPS.map(tip => (
            <li key={tip.id}>
              <strong>{tip.title}：</strong>
              <span>{tip.detail}</span>
            </li>
          ))}
        </ol>
      </div>
    </Paper>
  );
}

SpeechAudioTestCard.propTypes = {
  speak: PropTypes.func,
  voices: PropTypes.arrayOf(PropTypes.object),
  checkSpeechEngine: PropTypes.func
};

const mapStateToProps = state => ({
  voices: state.speech?.voices || []
});

export default connect(mapStateToProps, { speak })(SpeechAudioTestCard);
