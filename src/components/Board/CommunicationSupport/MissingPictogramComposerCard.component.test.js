import React from 'react';
import { mount } from 'enzyme';
import { act } from 'react-dom/test-utils';
import MissingPictogramComposerCard from './MissingPictogramComposerCard.component';

const SAMPLE_GIF_B64 = 'R0lGODdhAQABAIAAAP///wAAACwAAAAAAQABAAACAkQBADs=';

async function flushPromises() {
  await Promise.resolve();
  await Promise.resolve();
}

describe('MissingPictogramComposerCard (Step 4)', () => {
  test('renders Tier-1 preview, invokes Tier-2 upgrade, handles circuit breaker without rendering img, and confirms valid DTO', async () => {
    const tier1Response = {
      status: 'ready',
      tier: 'tier1_composed',
      canUpgradeToTier2: true,
      label: '不想吃药',
      mimeType: 'image/gif',
      mediaType: 'gif',
      imageBase64: SAMPLE_GIF_B64,
      license: 'CC BY-SA 2.0',
      attribution: 'Mulberry Symbols',
      recipe: { sourceParts: [{ partId: 'tablets' }] },
      metrics: { gifBytes: 12000, totalMs: 42 }
    };

    const brokenResponse = {
      status: 'circuit_broken',
      tier: 'fallback_text_only',
      circuitBroken: true,
      blockedImageNotReturned: true,
      label: '不想吃药',
      gate: {
        passed: false,
        reason: 'negation_swallowed',
        guesses: ['吃药', '药丸']
      }
    };

    const client = {
      resolve: jest.fn(async ({ forceRefinement }) =>
        forceRefinement ? brokenResponse : tier1Response
      ),
      confirm: jest.fn(async () => ({ saved: true }))
    };
    const onConfirmPictogram = jest.fn();
    const onFallbackTextOnly = jest.fn();

    const wrapper = mount(
      <MissingPictogramComposerCard
        label="不想吃药"
        recordId="rec-1"
        client={client}
        initialResult={tier1Response}
        allowTier2Refinement={true}
        onConfirmPictogram={onConfirmPictogram}
        onFallbackTextOnly={onFallbackTextOnly}
      />
    );

    expect(
      wrapper.find('img.MissingPictogramComposerCard__preview').prop('src')
    ).toBe(`data:image/gif;base64,${SAMPLE_GIF_B64}`);

    // Click confirm on Tier-1 preview
    await act(async () => {
      wrapper
        .find('button')
        .filterWhere(b => b.text().includes('确认并采用'))
        .simulate('click');
      await flushPromises();
    });
    wrapper.update();

    expect(onConfirmPictogram).toHaveBeenCalledTimes(1);
    const confirmedDto = onConfirmPictogram.mock.calls[0][0];
    expect(confirmedDto.label).toBe('不想吃药');
    expect(confirmedDto.source.provider).toBe('mulberry');
    expect(confirmedDto.image).toBe(`data:image/gif;base64,${SAMPLE_GIF_B64}`);

    // Now trigger Tier-2 refinement which hits Stage 3 circuit breaker
    await act(async () => {
      wrapper
        .find('button')
        .filterWhere(b => b.text().includes('融合重绘'))
        .simulate('click');
      await flushPromises();
    });
    wrapper.update();

    expect(client.resolve).toHaveBeenCalledWith({
      label: '不想吃药',
      forceRefinement: true
    });
    expect(wrapper.find('img')).toHaveLength(0);
    expect(
      wrapper.find('.MissingPictogramComposerCard__circuitBroken').text()
    ).toContain('negation_swallowed');

    wrapper
      .find('button')
      .filterWhere(b => b.text().includes('仅使用纯文字卡'))
      .simulate('click');
    expect(onFallbackTextOnly).toHaveBeenCalledWith(
      '不想吃药',
      brokenResponse.gate
    );
  });
});
