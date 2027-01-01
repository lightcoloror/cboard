import React from 'react';
import { connect } from 'react-redux';
import VoiceRecorder from './VoiceRecorder.component';
import useAccountMediaSource from '../Board/useAccountMediaSource';

const VoiceRecorderContainer = ({ src, ...props }) =>
  <VoiceRecorder {...props} src={useAccountMediaSource(src)} />;

const mapStateToProps = ({ app: { userData } }, ownProps) => ({
  ...ownProps,
  user: userData.email ? userData : null
});

export default connect(mapStateToProps)(VoiceRecorderContainer);
