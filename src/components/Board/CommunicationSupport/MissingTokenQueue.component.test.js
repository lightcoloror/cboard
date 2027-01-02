import React from 'react';
import { mount } from 'enzyme';
import { act } from 'react-dom/test-utils';
import MissingTokenQueue from './MissingTokenQueue.component';

jest.mock('../Symbol', () => {
  return function MockSymbol(props) {
    return <div className="MockSymbol">{props.label}</div>;
  };
});

jest.mock('../../UI/InputImage', () => {
  return function MockInputImage(props) {
    return (
      <button
        className="MockInputImage"
        data-allow-capture={props.allowCapture ? 'true' : 'false'}
        onClick={() => props.onChange({ type: 'image/png' })}
      >
        选择测试图片
      </button>
    );
  };
});

const record = {
  id: 'missing-1',
  normalizedToken: '头晕',
  status: 'new',
  occurrenceCount: 3,
  rawTextSamples: ['我还是头晕'],
  updatedAt: 30
};

const candidate = {
  id: 'home:dizzy',
  boardName: '身体',
  displayLabel: '头晕图卡',
  labels: ['眩晕'],
  synonyms: [],
  tile: {
    id: 'dizzy',
    label: '头晕图卡',
    image: '/dizzy.png'
  }
};

describe('MissingTokenQueue', () => {
  test('automatically resolves a unique local exact match without caregiver attribution', () => {
    const onReview = jest.fn(() => ({ ...record, status: 'resolved' }));

    mount(
      <MissingTokenQueue
        records={[record]}
        catalog={[{ ...candidate, labels: ['头晕'] }]}
        onReview={onReview}
      />
    );

    expect(onReview).toHaveBeenCalledWith('missing-1', {
      status: 'resolved',
      resolvedPictogramId: 'dizzy',
      source: 'catalog-auto',
      reviewedByCaregiver: false
    });
  });

  test('shows the full pending count and retained automatic-resolution evidence', () => {
    const pendingRecords = Array.from({ length: 25 }, (_, index) => ({
      ...record,
      id: `pending-${index}`,
      normalizedToken: `缺词-${index}`,
      updatedAt: 100 - index
    }));
    const wrapper = mount(
      <MissingTokenQueue
        records={[
          ...pendingRecords,
          {
            ...record,
            id: 'catalog-resolved',
            normalizedToken: '叉子',
            status: 'resolved',
            source: 'catalog-auto'
          }
        ]}
        catalog={[]}
        onReview={jest.fn()}
      />
    );

    expect(wrapper.text()).toContain('待处理 25');
    expect(wrapper.text()).toContain('本机 CBoard 已自动解决 1 个过期缺图词。');
  });

  test('shows caregiver evidence and resolves a token to an existing tile', () => {
    const onReview = jest.fn(() => ({ ...record, status: 'resolved' }));
    const wrapper = mount(
      <MissingTokenQueue
        records={[record]}
        catalog={[candidate]}
        onReview={onReview}
      />
    );

    expect(wrapper.text()).toContain('头晕');
    expect(wrapper.text()).toContain('出现次数：3');
    expect(wrapper.text()).toContain('最近原句：我还是头晕');

    wrapper
      .find('ForwardRef(Button)')
      .filterWhere(node => node.text() === '关联图卡')
      .first()
      .simulate('click');
    wrapper.update();
    wrapper
      .find('button.CommunicationSupportPanel__swapOption')
      .first()
      .simulate('click');

    expect(onReview).toHaveBeenCalledWith('missing-1', {
      status: 'resolved',
      resolvedPictogramId: 'dizzy',
      source: 'caregiver'
    });
  });

  test('supports ignore and restore without exposing storage errors', () => {
    const onReview = jest
      .fn()
      .mockReturnValueOnce({ ...record, status: 'ignored' })
      .mockImplementationOnce(() => {
        throw new Error('storage unavailable');
      });
    const wrapper = mount(
      <MissingTokenQueue records={[record]} catalog={[]} onReview={onReview} />
    );

    wrapper
      .find('ForwardRef(Button)')
      .filterWhere(node => node.text() === '忽略')
      .first()
      .simulate('click');
    expect(onReview).toHaveBeenCalledWith('missing-1', { status: 'ignored' });

    wrapper.setProps({ records: [{ ...record, status: 'ignored' }] });
    wrapper
      .find('ForwardRef(Button)')
      .filterWhere(node => node.text() === '恢复待处理')
      .first()
      .simulate('click');
    wrapper.update();

    expect(wrapper.text()).toContain('维护结果保存失败，请稍后重试。');
  });

  test('resolves a missing token with a device-private compressed image', async () => {
    const onReview = jest.fn(() => ({ ...record, status: 'resolved' }));
    const wrapper = mount(
      <MissingTokenQueue
        records={[record]}
        catalog={[]}
        onReview={onReview}
        readPrivateImage={() =>
          Promise.resolve('data:image/png;base64,private')
        }
      />
    );

    wrapper
      .find('ForwardRef(Button)')
      .filterWhere(node => node.text() === '选择本机图片')
      .first()
      .simulate('click');
    wrapper.update();

    await act(async () => {
      await wrapper.find('button.MockInputImage').prop('onClick')();
    });
    wrapper.update();

    expect(onReview).toHaveBeenCalledWith(
      'missing-1',
      expect.objectContaining({
        status: 'resolved',
        resolvedPictogramId: 'device_private_missing_missing-1',
        source: 'device-private',
        reviewedByCaregiver: true,
        resolvedPictogram: expect.objectContaining({
          label: '头晕',
          image: 'data:image/png;base64,private',
          source: expect.objectContaining({
            provider: 'device-private',
            license: '用户提供，仅限本机使用'
          })
        })
      })
    );
    expect(wrapper.text()).toContain(
      '已为“头晕”保存本机私有图片，下次生成会直接使用。'
    );
  });

  test('withholds generation before lookup, after failure and while suggestions remain', async () => {
    const generate = jest.fn();
    const wrapper = mount(<MissingTokenQueue records={[record]} catalog={[]} onReview={jest.fn()}
      onlineSearchAvailable onSearchOnline={async () => ({ incomplete: true })}
      aiImageGenerationAvailable onGeneratePictogram={generate} />);
    expect(wrapper.text()).not.toContain('AI 生成图符');
    await act(async () => {
      await wrapper.find('ForwardRef(Button)').filterWhere(node => node.text() === '在线搜索缺图').first().prop('onClick')();
    });
    wrapper.update();
    expect(wrapper.text()).not.toContain('AI 生成图符');
    wrapper.setProps({ records: [{ ...record, status: 'suggested', libraryChecked: true }] });
    expect(wrapper.text()).not.toContain('AI 生成图符');
    wrapper.setProps({ records: [{ ...record, libraryChecked: true, nextLibraryPage: 1 }] });
    expect(wrapper.text()).not.toContain('AI 生成图符');
    expect(wrapper.text()).toContain('继续查下一批');
    expect(generate).not.toHaveBeenCalled();
    wrapper.unmount();
  });

  test.each([['关盒', '先后两个状态'], ['不要', '整句情景卡'], ['或者', '整句情景卡']])(
    'prevents single-image generation for %s even after a miss', async (normalizedToken, hint) => {
      const generate = jest.fn();
      const wrapper = mount(<MissingTokenQueue records={[{ ...record, normalizedToken, libraryChecked: true }]}
        catalog={[]} onReview={jest.fn()} aiImageGenerationAvailable onGeneratePictogram={generate} />);
      await act(async () => {
        await wrapper.find('ForwardRef(Button)').filterWhere(n => n.text() === 'AI 生成图符').first().prop('onClick')();
      });
      wrapper.update();
      expect(wrapper.text()).toContain(hint);
      expect(generate).not.toHaveBeenCalled();
      wrapper.unmount();
    }
  );

  test.each([['头晕', undefined], ['豆浆', { requiresBlindAB: true, requiresHumanReview: true }]])(
    'keeps %s as a preview while blind comparison and human review are outstanding',
    async (normalizedToken, route) => {
      const review = jest.fn();
      const generate = jest.fn().mockResolvedValue({
        route, visualReview: 'clear', blob: new Blob(['preview'], { type: 'image/png' }),
        provider: 'local', model: 'fixture', generationId: 'preview'
      });
      const wrapper = mount(<MissingTokenQueue records={[{ ...record, normalizedToken, libraryChecked: true }]}
        catalog={[]} onReview={review} aiImageGenerationAvailable onGeneratePictogram={generate}
        readPrivateImage={async () => 'data:image/png;base64,aW1hZ2U='} />);
      await act(async () => {
        await wrapper.find('ForwardRef(Button)').filterWhere(n => n.text() === 'AI 生成图符').first().prop('onClick')();
      });
      wrapper.update();
      expect(document.body.textContent).toContain('无字盲选');
      const confirm = wrapper.find('ForwardRef(Button)').filterWhere(n => n.text() === '确认并保存').last();
      expect(confirm.prop('disabled')).toBe(true);
      act(() => confirm.prop('onClick')());
      expect(review).not.toHaveBeenCalled();
      wrapper.unmount();
    }
  );

  test('explains a declined route without showing the candidate', async () => {
    const generate = jest.fn().mockRejectedValue({
      response: { status: 422, data: { error: { route: { recommendation: 'verify_label' } } } }
    });
    const wrapper = mount(<MissingTokenQueue records={[{ ...record, libraryChecked: true }]}
      catalog={[]} onReview={jest.fn()} aiImageGenerationAvailable onGeneratePictogram={generate} />);
    await act(async () => {
      await wrapper.find('ForwardRef(Button)').filterWhere(n => n.text() === 'AI 生成图符').first().prop('onClick')();
    });
    wrapper.update();
    expect(wrapper.text()).toContain('核对中文词义');
    wrapper.unmount();
  });

  test('previews an AI pictogram before caregiver confirmation', async () => {
    const onReview = jest.fn(() => ({ ...record, status: 'resolved' }));
    const onGeneratePictogram = jest.fn().mockResolvedValue({
      blob: new Blob(['generated'], { type: 'image/png' }),
      provider: 'openai-compatible',
      model: 'gpt-image-1',
      generationId: 'generation-1',
      useScope: 'device-private'
    });
    const readPrivateImage = jest
      .fn()
      .mockResolvedValue('data:image/png;base64,aW1hZ2U=');
    const wrapper = mount(
      <MissingTokenQueue
        records={[{ ...record, normalizedToken: '豆浆', rawTextSamples: ['我要豆浆'], libraryChecked: true }]}
        catalog={[]}
        onReview={onReview}
        aiImageGenerationAvailable
        onGeneratePictogram={onGeneratePictogram}
        readPrivateImage={readPrivateImage}
      />
    );

    const generateButton = wrapper
      .find('ForwardRef(Button)')
      .filterWhere(node => node.text() === 'AI 生成图符')
      .first();
    await act(async () => {
      await generateButton.prop('onClick')();
      await new Promise(resolve => setTimeout(resolve, 0));
    });
    wrapper.update();

    expect(onGeneratePictogram).toHaveBeenCalledWith(
      { label: '豆浆', libraryStatus: 'missing' },
      expect.objectContaining({ timeout: 30000 })
    );
    expect(readPrivateImage).toHaveBeenCalledWith(expect.any(Blob));
    expect(onReview).not.toHaveBeenCalled();
    expect(
      wrapper
        .find('ForwardRef(Dialog)')
        .last()
        .prop('open')
    ).toBe(true);
    expect(document.body.textContent).toContain('确认 AI 生成图符');
    expect(document.body.textContent).toContain('生成服务：openai-compatible');
    expect(document.body.textContent).toContain('模型：gpt-image-1');
    expect(document.body.textContent).toContain('不能作为公开许可素材');

    const confirmButton = Array.from(document.querySelectorAll('button')).find(
      button => button.textContent === '确认并保存'
    );
    expect(confirmButton).toBeTruthy();
    act(() => {
      confirmButton.click();
    });
    wrapper.update();

    expect(onReview).toHaveBeenCalledWith(
      'missing-1',
      expect.objectContaining({
        status: 'resolved',
        resolvedPictogramId: 'device_private_ai_missing-1_generation-1',
        source: 'device-private',
        reviewedByCaregiver: true,
        resolvedPictogram: expect.objectContaining({
          label: '豆浆',
          image: 'data:image/png;base64,aW1hZ2U=',
          source: expect.objectContaining({
            provider: 'device-private',
            author: '模型：gpt-image-1'
          })
        })
      })
    );
    wrapper.unmount();
  });

  test('searches only pending records and requires caregiver confirmation', async () => {
    const suggestedPictogram = {
      id: 'runtime-dizzy',
      label: '头晕',
      image: 'https://api.example.test/pictograms/arasaac/123/image',
      source: {
        provider: 'arasaac',
        originalId: '123',
        name: 'ARASAAC',
        license: 'CC BY-NC-SA 4.0',
        sourceUrl: 'https://arasaac.org/pictograms/123'
      }
    };
    const alternativePictogram = {
      ...suggestedPictogram,
      id: 'runtime-dizzy-alternative',
      image: 'https://api.example.test/pictograms/arasaac/456/image',
      source: {
        ...suggestedPictogram.source,
        originalId: '456'
      }
    };
    const onSearchOnline = jest.fn().mockResolvedValue({ foundCount: 1 });
    const onReview = jest.fn(() => ({
      ...record,
      status: 'resolved'
    }));
    const wrapper = mount(
      <MissingTokenQueue
        records={[record]}
        catalog={[]}
        onReview={onReview}
        onlineSearchAvailable
        onSearchOnline={onSearchOnline}
        downloadOnlineImage={() =>
          Promise.resolve(new Blob(['pixels'], { type: 'image/png' }))
        }
        readPrivateImage={() =>
          Promise.resolve('data:image/png;base64,cGl4ZWxz')
        }
      />
    );

    await act(async () => {
      wrapper
        .find('ForwardRef(Button)')
        .filterWhere(node => node.text() === '在线搜索缺图')
        .first()
        .simulate('click');
      await Promise.resolve();
    });
    wrapper.update();
    expect(onSearchOnline).toHaveBeenCalledWith(['missing-1']);

    wrapper.setProps({
      records: [
        {
          ...record,
          status: 'suggested',
          suggestedPictogram,
          suggestedPictograms: [suggestedPictogram, alternativePictogram]
        }
      ]
    });
    await act(async () => {
      wrapper
        .find('ForwardRef(Button)')
        .filterWhere(node => node.text() === '确认使用')
        .at(1)
        .simulate('click');
    });

    expect(onReview).toHaveBeenCalledWith('missing-1', {
      status: 'resolved',
      resolvedPictogramId: 'runtime-dizzy-alternative',
      resolvedPictogram: expect.objectContaining({
        id: alternativePictogram.id,
        image: 'data:image/png;base64,cGl4ZWxz'
      }),
      source: 'online',
      destinationBoardId: 'tuyujia-reviewed-common-v1'
    });
  });
});

test('preselects drinking and sends the manual category with a private picture', async () => {
  const onReview = jest.fn(() => ({ ...record, status: 'resolved' }));
  const wrapper = mount(
    <MissingTokenQueue records={[{ ...record, normalizedToken: '奶茶' }]} catalog={[]}
      destinationOptions={[{ id: 'HJmKTw2vT-', label: '饮品' }, { id: 'custom', label: '自定义' }]}
      onReview={onReview}
      readPrivateImage={jest.fn().mockResolvedValue('data:image/png;base64,YQ==')}
    />
  );
  expect(wrapper.find('select').prop('value')).toBe('HJmKTw2vT-');
  wrapper.find('select').simulate('change', { target: { value: 'custom' } });
  wrapper.find('button').filterWhere(button => button.text() === '选择本机图片').first().simulate('click');
  await act(async () => {
    await wrapper.find('button.MockInputImage').prop('onClick')();
  });
  expect(onReview).toHaveBeenCalledWith('missing-1', expect.objectContaining({
    source: 'device-private', destinationBoardId: 'custom'
  }));
});

test('passes allowCapture to InputImage and preserves gif mediaType for animated uploads', async () => {
  const onReview = jest.fn(() => ({ ...record, status: 'resolved' }));
  const gifDataUrl = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==';
  const wrapper = mount(
    <MissingTokenQueue
      records={[record]}
      catalog={[]}
      onReview={onReview}
      readPrivateImage={jest.fn().mockResolvedValue(gifDataUrl)}
    />
  );
  wrapper
    .find('button')
    .filterWhere(button => button.text() === '选择本机图片')
    .first()
    .simulate('click');
  wrapper.update();
  const inputImage = wrapper.find('MockInputImage');
  expect(inputImage.prop('allowCapture')).toBe(true);
  await act(async () => {
    await inputImage.prop('onChange')(
      { type: 'image/gif' },
      'nod.gif',
      { type: 'image/gif' },
      'image/gif'
    );
  });
  expect(onReview).toHaveBeenCalledWith(
    'missing-1',
    expect.objectContaining({
      status: 'resolved',
      resolvedPictogram: expect.objectContaining({
        image: gifDataUrl,
        mediaType: 'gif'
      })
    })
  );
  wrapper.unmount();
});

test('passes 30s timeout and AbortSignal to AI generation and allows cancellation', async () => {
  let receivedOptions = null;
  const onGeneratePictogram = jest.fn((_req, options) => {
    receivedOptions = options;
    return new Promise((_resolve, reject) => {
      options.signal.addEventListener('abort', () => {
        const error = new Error('canceled');
        error.code = 'ERR_CANCELED';
        reject(error);
      });
    });
  });
  const checkedRecord = { ...record, libraryChecked: true, nextLibraryPage: 0 };
  const wrapper = mount(
    <MissingTokenQueue
      records={[checkedRecord]}
      catalog={[]}
      onReview={jest.fn()}
      aiImageGenerationAvailable
      onGeneratePictogram={onGeneratePictogram}
    />
  );
  wrapper
    .find('button')
    .filterWhere(button => button.text().includes('AI 生成图符'))
    .first()
    .simulate('click');
  wrapper.update();
  expect(onGeneratePictogram).toHaveBeenCalledWith(
    { label: '头晕', libraryStatus: 'missing' },
    expect.objectContaining({
      timeout: 30000,
      signal: expect.any(AbortSignal)
    })
  );
  expect(receivedOptions.signal.aborted).toBe(false);
  await act(async () => {
    wrapper
      .find('button')
      .filterWhere(button => button.text().includes('取消生成'))
      .first()
      .simulate('click');
  });
  wrapper.update();
  expect(receivedOptions.signal.aborted).toBe(true);
  expect(wrapper.text()).toContain('已取消 AI 生图');
  wrapper.unmount();
});
