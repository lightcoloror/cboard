import React from 'react';
import { shallow } from 'enzyme';
import { shallowMatchSnapshot } from '../../../common/test_utils';
import Speech from './Speech.component';

jest.mock('./Speech.messages', () => {
  return {
    higher: {
      id: 'cboard.components.Settings.Speech.higher',
      defaultMessage: 'Higher'
    },
    lower: {
      id: 'cboard.components.Settings.Speech.lower',
      defaultMessage: 'Lower'
    },
    faster: {
      id: 'cboard.components.Settings.Speech.faster',
      defaultMessage: 'Faster'
    },
    slower: {
      id: 'cboard.components.Settings.Speech.slower',
      defaultMessage: 'Slower'
    },
    pitch: {
      id: 'cboard.components.Settings.Speech.pitch',
      defaultMessage: 'Pitch'
    },
    pitchDescription: {
      id: 'cboard.components.Settings.Speech.pitchDescription',
      defaultMessage: 'Make the voice use a higher or lower pitch'
    },
    rate: {
      id: 'cboard.components.Settings.Speech.rate',
      defaultMessage: 'Rate'
    },
    rateDescription: {
      id: 'cboard.components.Settings.Speech.rateDescription',
      defaultMessage: 'Make the voice speak faster or slower'
    },
    speech: {
      id: 'cboard.components.Settings.Speech.speech',
      defaultMessage: 'Speech'
    },
    sampleSentence: {
      id: 'cboard.components.Settings.Speech.sampleSentence',
      defaultMessage: 'Hi! This is my voice.'
    },
    voice: {
      id: 'cboard.components.Settings.Speech.voice',
      defaultMessage: 'Voice'
    }
  };
});

describe('Speech tests', () => {
  test('default renderer', () => {
    shallowMatchSnapshot(<Speech isVoiceOpen={false} voice={{}} />);
  });

  test('removes frontend ElevenLabs API Key form while keeping local voice, pitch, and rate controls', () => {
    const intl = { formatMessage: msg => msg?.defaultMessage || '' };
    const wrapper = shallow(
      <Speech
        intl={intl}
        isVoiceOpen={false}
        langVoices={[]}
        voice={{ name: '中文女声', voiceSource: 'local' }}
        pitch={1}
        rate={1}
      />
    ).dive();

    expect(wrapper.find('[name="elevenlabs-api-key"]')).toHaveLength(0);
    expect(wrapper.find('a[href="https://elevenlabs.io"]')).toHaveLength(0);
    expect(wrapper.find('[aria-label="Voice"]')).toHaveLength(1);
    expect(wrapper.find('[aria-label="Pitch"]')).toHaveLength(1);
    expect(wrapper.find('[aria-label="Rate"]')).toHaveLength(1);
  });
});
