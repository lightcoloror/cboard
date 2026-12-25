import React, { useRef, useState } from 'react';
import PropTypes from 'prop-types';
import ShareButton from '../SymbolOutput/ShareButton';
import { shareExpressionPhrase } from '../../../../common/communicationSupport/shareExpressionPhrase';

import './PhraseShare.css';

const PhraseShare = ({
  label,
  phrase,
  onShareClick,
  onNotify,
  disabled,
  style,
  hidden,
  increaseOutputButtons
}) => {
  const [statusMessage, setStatusMessage] = useState('');
  const isSharingRef = useRef(false);

  async function handleClick(event) {
    if (disabled || hidden || isSharingRef.current) return null;
    isSharingRef.current = true;
    try {
      if (typeof onShareClick === 'function') {
        return await onShareClick(event);
      }
      const result = await shareExpressionPhrase(phrase);
      setStatusMessage(result.message || '');
      if (typeof onNotify === 'function' && result.message) {
        onNotify(result.message, result.ok ? 'check' : 'info');
      }
      return result;
    } finally {
      isSharingRef.current = false;
    }
  }

  const accessibleLabel =
    typeof label === 'string' && label.trim() ? label.trim() : '分享短句';

  return (
    <React.Fragment>
      <ShareButton
        aria-label={accessibleLabel}
        color="inherit"
        disabled={disabled}
        onClick={handleClick}
        style={style}
        hidden={hidden}
        className={
          increaseOutputButtons ? 'Output__button__lg' : 'Output__button__sm'
        }
      />
      {statusMessage ? (
        <span
          className="PhraseShare__liveStatus"
          role="status"
          aria-live="polite"
        >
          {statusMessage}
        </span>
      ) : null}
    </React.Fragment>
  );
};

PhraseShare.defaultProps = {
  label: '分享短句',
  phrase: '',
  disabled: false,
  hidden: false,
  increaseOutputButtons: false,
  onShareClick: null,
  onNotify: null,
  style: undefined
};

PhraseShare.propTypes = {
  label: PropTypes.string,
  phrase: PropTypes.string,
  disabled: PropTypes.bool,
  hidden: PropTypes.bool,
  increaseOutputButtons: PropTypes.bool,
  onShareClick: PropTypes.func,
  onNotify: PropTypes.func,
  style: PropTypes.object
};

export default PhraseShare;
