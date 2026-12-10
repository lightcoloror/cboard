import React, { useLayoutEffect, useRef, useState } from 'react';
import PropTypes from 'prop-types';
import Button from '@material-ui/core/Button';
import Dialog from '@material-ui/core/Dialog';
import DialogActions from '@material-ui/core/DialogActions';
import DialogContent from '@material-ui/core/DialogContent';
import DialogTitle from '@material-ui/core/DialogTitle';
import { COMMUNICATION_ONBOARDING_CONTENT } from '../../../common/communicationSupport/communicationOnboarding';
import { requestMicrophoneAuthorization } from '../../ListenNumbers/ListenNumbersContext';

export default function CommunicationOnboardingDialog({
  open,
  onComplete,
  onRequestVoicePermission
}) {
  const content = COMMUNICATION_ONBOARDING_CONTENT;
  const [isRequestingMic, setIsRequestingMic] = useState(false);
  const sessionRef = useRef(null);

  useLayoutEffect(
    () => {
      if (!open) return undefined;
      sessionRef.current = { completed: false, requesting: false };
      setIsRequestingMic(false);
      return () => {
        sessionRef.current = null;
      };
    },
    [open]
  );

  function handleCompleteWithoutVoice() {
    const session = sessionRef.current;
    if (!session || session.completed) return;
    session.completed = true;
    setIsRequestingMic(false);
    onComplete();
  }

  async function handleEnableVoiceAndComplete() {
    const session = sessionRef.current;
    if (!session || session.completed || session.requesting) return;
    const isAbandoned = () =>
      sessionRef.current !== session || session.completed;
    const requester =
      onRequestVoicePermission || requestMicrophoneAuthorization;
    session.requesting = true;
    setIsRequestingMic(true);
    try {
      await requester({ isAbandoned });
    } catch (error) {
      // Do not block onboarding if microphone access fails or is denied.
    }
    if (!isAbandoned()) handleCompleteWithoutVoice();
  }

  return (
    <Dialog
      fullScreen
      open={open}
      aria-labelledby="communication-onboarding-title"
    >
      <DialogTitle id="communication-onboarding-title">
        {content.eyebrow}
      </DialogTitle>
      <DialogContent className="CommunicationSupportPanel__onboardingScreen">
        <div className="CommunicationSupportPanel__onboardingCard">
          <p className="CommunicationSupportPanel__onboardingKicker">
            第一次只需了解三件事
          </p>
          <h2>{content.title}</h2>
          <div className="CommunicationSupportPanel__onboardingSteps">
            {content.steps.map((step, index) => (
              <section
                className="CommunicationSupportPanel__onboardingStep"
                key={step.id}
              >
                <span aria-hidden="true">0{index + 1}</span>
                <div>
                  <h3>{step.title}</h3>
                  <p>{step.description}</p>
                </div>
              </section>
            ))}
          </div>
          <p className="CommunicationSupportPanel__onboardingPrivacy">
            核心沟通不依赖网络。语音、AI
            和在线补图不可用时，仍可继续点图、分词、人工修正和展示。
          </p>
          <p className="CommunicationSupportPanel__onboardingVoiceHint">
            点「开启语音并开始使用」会提前申请麦克风权限，方便后续一键使用「听数字」和语音接收；也可以先不用语音，随时再开启。
          </p>
        </div>
      </DialogContent>
      <DialogActions
        disableSpacing
        className="CommunicationSupportPanel__onboardingActions"
      >
        <Button
          variant="outlined"
          color="primary"
          onClick={handleCompleteWithoutVoice}
        >
          先不用语音，直接开始
        </Button>
        <Button
          color="primary"
          variant="contained"
          disabled={isRequestingMic}
          onClick={handleEnableVoiceAndComplete}
        >
          {isRequestingMic ? '正在开启语音...' : '开启语音并开始使用'}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

CommunicationOnboardingDialog.propTypes = {
  open: PropTypes.bool,
  onComplete: PropTypes.func.isRequired,
  onRequestVoicePermission: PropTypes.func
};

CommunicationOnboardingDialog.defaultProps = {
  open: false,
  onRequestVoicePermission: null
};
