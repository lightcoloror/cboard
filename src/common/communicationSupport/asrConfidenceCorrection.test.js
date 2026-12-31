import React from 'react';
import ReactDOM from 'react-dom';
import { act } from 'react-dom/test-utils';
import {
  buildAsrCorrectionSuggestions,
  extractBoardHotwords,
  extractPublicCareHotwords
} from './asrConfidenceCorrection';
import ReceiverLoopPanel from '../../components/Board/CommunicationSupport/ReceiverLoopPanel.component';

function renderPanel(props = {}) {
  const container = document.createElement('div');
  document.body.appendChild(container);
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
        historyItems={[]}
        onJumpBoard={() => {}}
        {...props}
      />,
      container
    );
  });
  return {
    container,
    cleanup: () => {
      ReactDOM.unmountComponentAtNode(container);
      document.body.removeChild(container);
    }
  };
}

function setInputValueAndSelect(input, value, start, end) {
  const setter = Object.getOwnPropertyDescriptor(
    window.HTMLTextAreaElement.prototype,
    'value'
  ).set;
  act(() => {
    setter.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });
  act(() => {
    input.focus();
    input.setSelectionRange(start, end);
  });
}

describe('H05 ASR confidence correction & selected-span editing', () => {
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

  it('replaces only the selected span (饮水便茶 -> 饮水定茶), preserves names/negation, guards empty selection, and supports restore', () => {
    const { container, cleanup } = renderPanel();
    try {
      const input = container.querySelector('#receiver-input');
      // 1. Replace only "便" with "定" while preserving person name and negation
      const source = '陈阿姨唔想饮水便茶';
      const targetIndex = source.indexOf('便');
      setInputValueAndSelect(input, source, targetIndex, targetIndex + 1);

      const details = container.querySelector(
        '[data-testid="selected-speech-correction"]'
      );
      expect(details).toBeTruthy();
      expect(details.open).toBe(false);

      const dingBtn = Array.from(details.querySelectorAll('button')).find(
        b => b.textContent.trim() === '定'
      );
      act(() => {
        dingBtn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      });
      expect(input.value).toBe('陈阿姨唔想饮水定茶');
      expect(input.selectionStart).toBe(targetIndex + 1);
      expect(input.selectionEnd).toBe(targetIndex + 1);

      // 2. Empty selection MUST NOT delete or alter text
      act(() => {
        input.setSelectionRange(2, 2);
      });
      const delBtn = Array.from(details.querySelectorAll('button')).find(
        b => b.textContent.includes('删除选中的多听文字')
      );
      act(() => {
        delBtn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      });
      expect(input.value).toBe('陈阿姨唔想饮水定茶');
      expect(container.textContent).toContain('请先在原话中选中要替换的一段。');

      // 3. Cancel / restore original text brings back the exact utterance
      const restoreBtn = Array.from(container.querySelectorAll('button')).find(
        b => b.textContent.includes('取消修改恢复原话')
      );
      expect(restoreBtn).toBeTruthy();
      act(() => {
        restoreBtn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      });
      expect(input.value).toBe(source);
    } finally {
      cleanup();
    }
  });

  it('deletes only the selected extra characters when a non-empty span is selected', () => {
    const { container, cleanup } = renderPanel();
    try {
      const input = container.querySelector('#receiver-input');
      const source = '阿明不要啊冷水';
      const extraIndex = source.indexOf('啊');
      setInputValueAndSelect(input, source, extraIndex, extraIndex + 1);

      const details = container.querySelector(
        '[data-testid="selected-speech-correction"]'
      );
      const delBtn = Array.from(details.querySelectorAll('button')).find(
        b => b.textContent.includes('删除选中的多听文字')
      );
      act(() => {
        delBtn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      });
      expect(input.value).toBe('阿明不要冷水');
    } finally {
      cleanup();
    }
  });

  it('keeps the selected-span tool hidden when input is empty (R-013 first-screen cleanliness)', () => {
    const { container, cleanup } = renderPanel();
    try {
      expect(
        container.querySelector('[data-testid="selected-speech-correction"]')
      ).toBeNull();
    } finally {
      cleanup();
    }
  });

  it('no-op replacement with identical word does not trigger correction origin banner', () => {
    const { container, cleanup } = renderPanel();
    try {
      const input = container.querySelector('#receiver-input');
      setInputValueAndSelect(input, '饮水定茶', 2, 3);
      const details = container.querySelector(
        '[data-testid="selected-speech-correction"]'
      );
      const dingBtn = Array.from(details.querySelectorAll('button')).find(
        b => b.textContent.trim() === '定'
      );
      act(() => {
        dingBtn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      });
      expect(input.value).toBe('饮水定茶');
      expect(container.textContent).not.toContain('取消修改恢复原话');
    } finally {
      cleanup();
    }
  });

  it('shows one-tap phonetic correction chip after speech recognition, updates input, and supports restore', () => {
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
    const { container, cleanup } = renderPanel({ speech });
    try {
      const voiceBtn = Array.from(container.querySelectorAll('button')).find(
        b => b.textContent.includes('按一下对着说')
      );
      expect(voiceBtn).toBeTruthy();

      act(() => {
        voiceBtn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      });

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

      const restoreBtn = Array.from(container.querySelectorAll('button')).find(
        b => b.textContent.includes('取消修改恢复原话')
      );
      expect(restoreBtn).toBeTruthy();
      act(() => {
        restoreBtn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      });
      expect(input.value).toBe('想严查');
    } finally {
      window.__tuyujiaLastSenseVoiceMeta = prevMeta;
      cleanup();
    }
  });

  it('never leaks family names into network hotwords while keeping local phonetic correction active', () => {
    const prevMeta = window.__tuyujiaLastSenseVoiceMeta;
    let triggerSpeech = null;
    let vocabulary;
    const speech = {
      isAvailable: true,
      isListening: false,
      audioLevel: 0,
      audioLevelAvailable: false,
      interimText: '',
      error: '',
      startListening: (cb, options) => {
        triggerSpeech = cb;
        vocabulary = options.vocabulary;
      },
      stopListening: jest.fn()
    };
    const { container, cleanup } = renderPanel({
      speech,
      boards: [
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
      ]
    });
    try {
      const voiceBtn = Array.from(container.querySelectorAll('button')).find(
        b => b.textContent.includes('按一下对着说')
      );
      act(() => {
        voiceBtn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      });

      expect(vocabulary).toBeUndefined();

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
      cleanup();
    }
  });
});
