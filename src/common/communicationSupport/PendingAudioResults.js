import React, { useState } from 'react';
import PropTypes from 'prop-types';
import Button from '@material-ui/core/Button';

export default function PendingAudioResults({ speech, onUse }) {
  const [error, setError] = useState(false);
  const [pending, setPending] = useState(null);
  const results = speech?.pendingAudioResults;
  if (!results?.length) return null;

  async function finish(result, discard) {
    setPending(result.audioId);
    setError(false);
    try {
      if (!discard && result.text.trim()) onUse(result.text);
      const released = discard
        ? await speech.abandonAudioResult(result)
        : await speech.acknowledgeAudioResult(result);
      if (!released) setError(true);
    } catch (_) {
      setError(true);
    } finally {
      setPending(null);
    }
  }

  return (
    <section aria-label="待认领的录音结果">
      <p>待认领的录音结果</p>
      <ul>
        {results.map(result => (
          <li key={result.audioId}>
            <span>{result.text.trim() || '未识别出文字'}</span>
            <Button disabled={Boolean(pending)} onClick={() => finish(result, false)}>
              {result.text.trim() ? '使用这段文字' : '确认已查看'}
            </Button>
            <Button disabled={Boolean(pending)} onClick={() => finish(result, true)}>
              放弃这段录音
            </Button>
          </li>
        ))}
      </ul>
      {error && <p role="status">录音状态更新失败，请重试。</p>}
    </section>
  );
}

PendingAudioResults.propTypes = {
  speech: PropTypes.shape({
    pendingAudioResults: PropTypes.array,
    acknowledgeAudioResult: PropTypes.func,
    abandonAudioResult: PropTypes.func
  }),
  onUse: PropTypes.func.isRequired
};
