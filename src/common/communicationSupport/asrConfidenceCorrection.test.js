import React from 'react';
import ReactDOM from 'react-dom';
import { act } from 'react-dom/test-utils';
import {
  buildAsrCorrectionSuggestions,
  extractBoardHotwords,
  extractPublicCareHotwords
} from './asrConfidenceCorrection';
import ReceiverLoopPanel from '../../components/Board/CommunicationSupport/ReceiverLoopPanel.component';

describe('ASR confidence correction & phonetic suggestion chip', () => {
  it('keeps extractPublicCareHotwords strictly limited to static public care terms', () => {
    const publicHw = extractPublicCareHotwords();
    expect(publicHw).toContain('眼镜盒');
    expect(publicHw).toContain('吃药');
    expect(publicHw).toContain('屙尿');
    expect(publicHw).not.toContain('小林');
    expect(publicHw).not.toContain('小林子');
  });

  it('extracts prioritized device-local hotwords from family/care boards', () => {
    const boards = [
      {
        id: 'family',
        name: '家人',
        tiles: [
          { id: '1', label: '小林' },
          { id: '2', label: '小林子' },
          { id: '3', label: '？' }
        ]
      },
      {
        id: 'daily',
        name: '日常',
        tiles: [
          { id: '4', label: '眼镜盒' },
          { id: '5', label: 'go', loadBoard: 'x' }
        ]
      }
    ];
    const hw = extractBoardHotwords(boards);
    expect(hw).toContain('小林');
    expect(hw).toContain('小林子');
    expect(hw).toContain('眼镜盒');
    expect(hw).not.toContain('？');
    expect(hw).not.toContain('go');
  });

  it('merges server SenseVoice CTC low-confidence phonetic suggestions with local Cantonese/hotword rules', () => {
    const suggestions = buildAsrCorrectionSuggestions(
      '小临想安利',
      {
        avgConfidence: 0.58,
        lowConfidenceSpans: [
          { text: '安', confidence: 0.34 },
          { text: '临', confidence: 0.41 }
        ],
        phoneticSuggestions: [
          {
            original: '安利',
            suggested: '屙尿',
            replacement_text: '小临想屙尿',
            reason: '去厕所 / 粤语近音纠偏',
            confidence: 0.88,
            source: 'cantonese_care'
          }
        ]
      },
      ['小林']
    );
    expect(suggestions.map(s => s.suggested)).toContain('屙尿');
    expect(suggestions.map(s => s.suggested)).toContain('小林');
  });

  it('shows one-tap phonetic correction chip in ReceiverLoopPanel after speech recognition and updates input on click', () => {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const prevMeta = window.__tuyujiaLastSenseVoiceMeta;
    let triggerSpeech = null;
    const speech = {
      isAvailable: true,
      isListening: false,
      audioLevel: 0,
      audioLevelAvailable: false,
      interimText: '',
      error: '',
      startListening: cb => {
        triggerSpeech = cb;
      },
      stopListening: jest.fn()
    };

    try {
      act(() => {
        ReactDOM.render(
          <ReceiverLoopPanel
            boards={[
              {
                id: 'b1',
                name: '日常',
                tiles: [
                  { id: 't1', label: '想', image: '/symbols/want.svg' },
                  { id: 't2', label: '喝水', image: '/symbols/drink.svg' },
                  { id: 't3', label: '饮茶', image: '/symbols/tea.svg' }
                ]
              }
            ]}
            speech={speech}
            historyItems={[]}
            onJumpBoard={() => {}}
          />,
          container
        );
      });

      const voiceBtn = Array.from(container.querySelectorAll('button')).find(
        b => b.textContent.includes('语音输入')
      );
      expect(voiceBtn).toBeTruthy();

      act(() => {
        voiceBtn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      });
      expect(typeof triggerSpeech).toBe('function');

      window.__tuyujiaLastSenseVoiceMeta = {
        text: '想严查',
        detectedLang: 'yue',
        avgConfidence: 0.55,
        lowConfidenceSpans: [{ text: '严', confidence: 0.35 }],
        phoneticSuggestions: [
          {
            original: '严查',
            suggested: '饮茶',
            replacement_text: '想饮茶',
            reason: '喝茶 / 粤语近音纠偏',
            confidence: 0.88,
            source: 'cantonese_care'
          }
        ]
      };

      act(() => {
        triggerSpeech('想严查');
      });

      const region = container.querySelector('[aria-label="语音同音纠偏建议"]');
      expect(region).toBeTruthy();
      expect(region.textContent).toContain('严查');
      expect(region.textContent).toContain('饮茶');

      const chipBtn = region.querySelector('button');
      act(() => {
        chipBtn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      });

      const input = container.querySelector('#receiver-input');
      expect(input.value).toBe('想饮茶');
      expect(
        container.querySelector('[aria-label="语音同音纠偏建议"]')
      ).toBeNull();
    } finally {
      window.__tuyujiaLastSenseVoiceMeta = prevMeta;
      ReactDOM.unmountComponentAtNode(container);
      document.body.removeChild(container);
    }
  });

  it('never leaks family names into network hotwords while keeping local phonetic correction active', () => {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const prevMeta = window.__tuyujiaLastSenseVoiceMeta;
    const prevPublicHw = window.__tuyujiaSenseVoicePublicHotwords;
    const prevLegacyHw = window.__tuyujiaSenseVoiceHotwords;
    let triggerSpeech = null;
    const speech = {
      isAvailable: true,
      isListening: false,
      audioLevel: 0,
      audioLevelAvailable: false,
      interimText: '',
      error: '',
      startListening: cb => {
        triggerSpeech = cb;
      },
      stopListening: jest.fn()
    };

    try {
      window.__tuyujiaSenseVoiceHotwords = ['旧隐私词'];
      act(() => {
        ReactDOM.render(
          <ReceiverLoopPanel
            boards={[
              {
                id: 'family',
                name: '家人',
                tiles: [
                  {
                    id: '1',
                    label: '小林',
                    personId: 'p1',
                    image: '/symbols/p1.png'
                  },
                  { id: '2', label: '小林子', image: '/symbols/p2.png' }
                ]
              },
              {
                id: 'daily',
                name: '日常',
                tiles: [{ id: '3', label: '喝水', image: '/symbols/drink.svg' }]
              }
            ]}
            speech={speech}
            historyItems={[]}
            onJumpBoard={() => {}}
          />,
          container
        );
      });

      const voiceBtn = Array.from(container.querySelectorAll('button')).find(
        b => b.textContent.includes('语音输入')
      );
      act(() => {
        voiceBtn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      });

      expect(window.__tuyujiaSenseVoiceHotwords).toBeUndefined();
      expect(window.__tuyujiaSenseVoicePublicHotwords).toContain('吃药');
      expect(window.__tuyujiaSenseVoicePublicHotwords).not.toContain('小林');
      expect(window.__tuyujiaSenseVoicePublicHotwords).not.toContain('小林子');

      window.__tuyujiaLastSenseVoiceMeta = {
        text: '小临想喝水',
        detectedLang: 'zh',
        avgConfidence: 0.62,
        lowConfidenceSpans: [{ text: '临', confidence: 0.38 }],
        phoneticSuggestions: []
      };

      act(() => {
        triggerSpeech('小临想喝水');
      });

      const region = container.querySelector('[aria-label="语音同音纠偏建议"]');
      expect(region).toBeTruthy();
      expect(region.textContent).toContain('小临');
      expect(region.textContent).toContain('小林');
    } finally {
      window.__tuyujiaLastSenseVoiceMeta = prevMeta;
      window.__tuyujiaSenseVoicePublicHotwords = prevPublicHw;
      window.__tuyujiaSenseVoiceHotwords = prevLegacyHw;
      ReactDOM.unmountComponentAtNode(container);
      document.body.removeChild(container);
    }
  });
});
