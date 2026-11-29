import { defineMessages } from 'react-intl';

export default defineMessages({
  refreshPage: {
    id: 'cboard.components.Notifications.refreshPage',
    defaultMessage: 'Refresh page'
  },
  cloudSpeakErrorAlert: {
    id: 'cboard.components.Notifications.cloudSpeakErrorAlert',
    defaultMessage:
      'Your internet connection is insufficient to reproduce an online voice properly.'
  },
  localSpeechUnavailableAlert: {
    id: 'cboard.components.Notifications.localSpeechUnavailableAlert',
    defaultMessage:
      'Device speech playback is unavailable in this browser. Visual communication still works.'
  },
  changeVoiceOnError: {
    id: 'cboard.components.Notifications.changeVoiceOnError',
    defaultMessage: 'Change the voice'
  },
  cloudVoiceIsSetedAlert: {
    id: 'cboard.components.Notifications.cloudVoiceIsSetedAlert',
    defaultMessage:
      'An online voice was set. An Internet connection is required during its use.'
  }
});
