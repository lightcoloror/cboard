import React, { Component } from 'react';
import PropTypes from 'prop-types';
import { connect } from 'react-redux';

import tts from './tts';
import { getStore } from '../../store';
import {
  getVoices,
  syncLocalVoices,
  getTtsEngines,
  getTtsDefaultEngine,
  updateLangSpeechStatus,
  setTtsEngine,
  setCurrentVoiceSource
} from './SpeechProvider.actions';
import { isAndroid } from '../../cordova-util';

export class SpeechProvider extends Component {
  static propTypes = {
    children: PropTypes.node.isRequired,
    ttsEngine: PropTypes.object,
    setTtsEngine: PropTypes.func,
    syncLocalVoices: PropTypes.func,
    authToken: PropTypes.string
  };

  async componentDidMount() {
    const {
      getVoices,
      updateLangSpeechStatus,
      getTtsEngines,
      getTtsDefaultEngine,
      ttsEngine,
      setTtsEngine,
      setCurrentVoiceSource,
      elevenLabsApiKey
    } = this.props;

    if (elevenLabsApiKey) {
      tts.initElevenLabsInstance(elevenLabsApiKey);
    }

    tts.syncCloudFallbackSession?.();
    this.stopWatchingSpeechAccount = getStore()?.subscribe?.(() =>
      tts.syncCloudFallbackSession?.()
    );
    this.stopWatchingPlatformVoices = tts.observePlatformVoices(
      this.props.syncLocalVoices
    );
    if (tts.isSupported()) {
      if (isAndroid()) {
        getTtsEngines();
        getTtsDefaultEngine();

        const defaultEngine = tts.getTtsDefaultEngine();

        if (
          ttsEngine &&
          ttsEngine.name &&
          defaultEngine &&
          defaultEngine.name &&
          ttsEngine.name !== defaultEngine.name
        ) {
          try {
            await setTtsEngine(ttsEngine.name);
          } catch (err) {
            console.error('Error setting TTS engine:', err.message);
          }
        }
      }
      try {
        const voices = await getVoices();
        if (voices && voices.length) await updateLangSpeechStatus(voices);
      } catch (err) {
        console.error('Error getting voices:', err.message);
      }
    }
    setCurrentVoiceSource();
  }

  componentDidUpdate(prevProps) {
    if (prevProps.authToken !== this.props.authToken) {
      tts.syncCloudFallbackSession?.();
    }
  }

  componentWillUnmount() {
    this.stopWatchingSpeechAccount?.();
    this.stopWatchingPlatformVoices?.();
    tts.clearCloudFallbackSession?.();
  }

  render() {
    const { children } = this.props;

    return React.Children.only(children);
  }
}

const mapStateToProps = state => ({
  ttsEngine: state.speech.ttsEngine,
  elevenLabsApiKey: state.speech.elevenLabsApiKey,
  authToken: state.app?.userData?.authToken || null
});

const mapDispatchToProps = {
  getVoices,
  syncLocalVoices,
  getTtsEngines,
  getTtsDefaultEngine,
  setTtsEngine,
  updateLangSpeechStatus,
  setCurrentVoiceSource
};

export default connect(
  mapStateToProps,
  mapDispatchToProps
)(SpeechProvider);
