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
import {
  FULL, readRuntimeTier, subscribeRuntimeTier
} from '../../common/communicationSupport/runtimeTier';

export class SpeechProvider extends Component {
  static propTypes = {
    children: PropTypes.node.isRequired,
    ttsEngine: PropTypes.object,
    setTtsEngine: PropTypes.func,
    syncLocalVoices: PropTypes.func,
    authToken: PropTypes.string
  };

  directoryRequest = 0;

  refreshDirectory = async () => {
    const request = ++this.directoryRequest;
    const account = this.props.authToken;
    const current = () => this.mounted && request === this.directoryRequest &&
      account === this.props.authToken && readRuntimeTier() === FULL;
    // Let the App online handler update Redux before consulting its connection flag.
    await Promise.resolve();
    if (!current()) return;
    try {
      const voices = await this.props.getVoices(current);
      if (current() && voices?.length) await this.props.updateLangSpeechStatus(voices);
    } catch (err) {
      console.error('Error getting voices:', err.message);
    }
  };

  async componentDidMount() {
    this.mounted = true;
    const {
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
      if (!this.mounted) return;
      this.stopWatchingTier = subscribeRuntimeTier(this.refreshDirectory);
      await this.refreshDirectory();
    }
    if (this.mounted) setCurrentVoiceSource();
  }

  componentDidUpdate(prevProps) {
    if (prevProps.authToken !== this.props.authToken) {
      tts.syncCloudFallbackSession?.();
    }
  }

  componentWillUnmount() {
    this.mounted = false;
    this.stopWatchingTier?.();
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
