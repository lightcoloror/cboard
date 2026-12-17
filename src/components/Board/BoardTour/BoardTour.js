import React from 'react';
import { createPortal } from 'react-dom';
import ActionPictogramIcon from '../CommunicationSupport/ActionPictogramIcon';
import './BoardTour.css';

export default function BoardTour({ isRootBoardTourEnabled, disableTour, reopen, onClose }) {
  if (!isRootBoardTourEnabled && !reopen) return null;
  const close = () => {
    disableTour({ isRootBoardTourEnabled: false, isUnlockedTourEnabled: false });
    if (onClose) onClose();
  };
  return createPortal(
    <div className="TuyujiaWelcomeOverlay">
      <section className="TuyujiaWelcome" role="dialog" aria-modal="true" aria-labelledby="tuyujia-welcome-title">
        <h1 id="tuyujia-welcome-title">欢迎使用图语家</h1>
        <p className="TuyujiaWelcome__intro">3 秒上手，轻松沟通</p>
        <div className="TuyujiaWelcome__card">
          <ActionPictogramIcon kind="receive" size={40} />
          <div><h2>我说，出图给 TA 看</h2><p>家属点一下说话或打字，自动转成清晰大图给老人看。</p></div>
        </div>
        <div className="TuyujiaWelcome__card">
          <ActionPictogramIcon kind="express" size={40} />
          <div><h2>TA 点图，帮 TA 说</h2><p>老人点常用图卡（喝水、哪里疼、上厕所等），直接表达需求。</p></div>
        </div>
        <button className="TuyujiaWelcome__start" type="button" onClick={close}>开始使用</button>
      </section>
    </div>, document.body
  );
}
