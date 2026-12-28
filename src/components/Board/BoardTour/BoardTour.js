import React from 'react';
import PropTypes from 'prop-types';
import { createPortal } from 'react-dom';
import ActionScene from '../ActionScene';
import './BoardTour.css';

export default function BoardTour({
  isRootBoardTourEnabled,
  disableTour,
  reopen,
  onClose,
  onSelectPath
}) {
  if (!isRootBoardTourEnabled && !reopen) return null;

  const close = () => {
    if (disableTour) {
      disableTour({
        isRootBoardTourEnabled: false,
        isUnlockedTourEnabled: false
      });
    }
    if (onClose) onClose();
  };

  const handlePath = pathKey => {
    close();
    if (onSelectPath) onSelectPath(pathKey);
  };

  return createPortal(
    <div className="TuyujiaWelcomeOverlay">
      <section
        className="TuyujiaWelcome"
        role="dialog"
        aria-modal="true"
        aria-labelledby="tuyujia-welcome-title"
      >
        <div className="TuyujiaWelcome__hero">
          <div>
            <h1 id="tuyujia-welcome-title">欢迎使用图语家</h1>
            <p className="TuyujiaWelcome__intro">看图直达三条主路径，也可从极简三键开始</p>
          </div>
        </div>

        <button
          type="button"
          className="TuyujiaWelcome__card TuyujiaWelcome__pathBtn"
          onClick={() => handlePath('express')}
        >
          <ActionScene kind="express" width={148} />
          <span className="TuyujiaWelcome__cardBody">
            <strong>我想表达</strong>
            <span>点图卡拼句子、播报或句内调序</span>
          </span>
        </button>

        <button
          type="button"
          className="TuyujiaWelcome__card TuyujiaWelcome__pathBtn TuyujiaWelcome__pathBtn--simple"
          onClick={() => handlePath('simple')}
        >
          <ActionScene kind="simple" width={148} />
          <span className="TuyujiaWelcome__cardBody">
            <strong>极简三键上手</strong>
            <span>去厕所、换姿势、休息</span>
          </span>
        </button>

        <button
          type="button"
          className="TuyujiaWelcome__card TuyujiaWelcome__pathBtn TuyujiaWelcome__pathBtn--receive"
          onClick={() => handlePath('understand')}
        >
          <ActionScene kind="receive" width={148} />
          <span className="TuyujiaWelcome__cardBody">
            <strong>我想让对方听懂</strong>
            <span>全屏大字给 TA 看，或「我说，出图给他看」</span>
          </span>
        </button>

        <button
          type="button"
          className="TuyujiaWelcome__card TuyujiaWelcome__pathBtn TuyujiaWelcome__pathBtn--help"
          onClick={() => handlePath('help')}
        >
          <ActionScene kind="help" width={64} />
          <span className="TuyujiaWelcome__cardBody">
            <strong>我需要帮助</strong>
            <span>主屏上方红色「求助」键随时可按，发声中点红键即停</span>
          </span>
        </button>

        <button
          className="TuyujiaWelcome__start"
          type="button"
          onClick={close}
        >
          <ActionScene kind="enter" width={36} />
          <span>开始使用</span>
        </button>
      </section>
    </div>,
    document.body
  );
}

BoardTour.propTypes = {
  isRootBoardTourEnabled: PropTypes.bool,
  disableTour: PropTypes.func,
  reopen: PropTypes.bool,
  onClose: PropTypes.func,
  onSelectPath: PropTypes.func
};

BoardTour.defaultProps = {
  isRootBoardTourEnabled: false,
  disableTour: null,
  reopen: false,
  onClose: null,
  onSelectPath: null
};
