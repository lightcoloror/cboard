import React from 'react';
import { mount } from 'enzyme';
import { act } from 'react-dom/test-utils';
import API from '../../../api';
import { readPersonalImageBlob } from './PersonalImageManager.component';
import ExpressionPictureSearch from './ExpressionPictureSearch.component';

jest.mock('../../../api', () => ({
  downloadCommunicationPictogram: jest.fn()
}));
jest.mock('./PersonalImageManager.component', () => ({
  readPersonalImageBlob: jest.fn()
}));

test('does not show stale suggestions after retaining a degree word as text', async () => {
  const onAdd = jest.fn();
  const onOnlineSearch = jest
    .fn()
    .mockResolvedValue([
      { id: 'quantity', label: '少许', image: '/quantity.png' },
      { id: 'clock', label: '一点整', image: '/clock.png' }
    ]);
  const output = [{ label: '轻声' }];
  const wrapper = mount(
    <ExpressionPictureSearch
      boards={[]}
      output={output}
      onAdd={onAdd}
      onOnlineSearch={onOnlineSearch}
    />
  );
  wrapper.find('input').simulate('change', { target: { value: '一点' } });
  await act(async () => {
    wrapper.find('form').simulate('submit');
  });
  wrapper.update();

  expect(onOnlineSearch).toHaveBeenCalledWith('一点');
  expect(wrapper.find('img')).toHaveLength(0);
  wrapper
    .find('button')
    .filterWhere(button => button.text() === '保留文字：一点')
    .simulate('click');
  expect(onAdd).toHaveBeenCalledWith({
    label: '一点',
    vocalization: '一点',
    textOnly: true
  });
  wrapper.setProps({ output: [...output, { label: '一点', textOnly: true }] });
  expect(wrapper.find('img')).toHaveLength(0);
  expect(wrapper.find('[role="status"]')).toHaveLength(0);
  wrapper.unmount();
});

describe('adopting online pictogram bytes', () => {
  const picture = {
    id: 'public-example',
    label: '打开',
    image: '/pictograms/arasaac/42/image',
    pictogramAttribution: { provider: 'arasaac', originalId: '42' }
  };
  const bytes = new Blob(['test'], { type: 'image/png' });
  const localImage = 'data:image/png;base64,dGVzdA==';

  async function openSearch(onAdd) {
    const wrapper = mount(
      <ExpressionPictureSearch
        boards={[]}
        output={[]}
        onAdd={onAdd}
        onOnlineSearch={async () => [picture]}
      />
    );
    wrapper.find('input').simulate('change', { target: { value: '打开' } });
    await act(async () => {
      wrapper.find('form').simulate('submit');
    });
    return wrapper.update();
  }

  function pick(wrapper) {
    wrapper.find('button[aria-label="加入图卡：打开"]').simulate('click');
  }

  beforeEach(() => {
    API.downloadCommunicationPictogram.mockReset().mockResolvedValue(bytes);
    readPersonalImageBlob.mockReset().mockResolvedValue(localImage);
  });

  test('adds a locally readable copy with original public attribution', async () => {
    const onAdd = jest.fn();
    const wrapper = await openSearch(onAdd);
    await act(async () => {
      pick(wrapper);
    });
    expect(API.downloadCommunicationPictogram).toHaveBeenCalledWith(picture);
    expect(readPersonalImageBlob).toHaveBeenCalledWith(bytes);
    expect(onAdd).toHaveBeenCalledWith({
      ...picture,
      vocalization: '打开',
      image: localImage
    });
    wrapper.unmount();
  });

  test('leaves the word available if the media request fails', async () => {
    API.downloadCommunicationPictogram.mockRejectedValue(new Error('offline'));
    const onAdd = jest.fn();
    const wrapper = await openSearch(onAdd);
    await act(async () => {
      pick(wrapper);
    });
    wrapper.update();
    expect(onAdd).not.toHaveBeenCalled();
    expect(wrapper.text()).toContain('可重试或保留文字');
    wrapper
      .find('button')
      .filterWhere(button => button.text() === '保留文字：打开')
      .simulate('click');
    expect(onAdd).toHaveBeenCalledWith({
      label: '打开',
      vocalization: '打开',
      textOnly: true
    });
    wrapper.unmount();
  });

  test('does not apply a late download to an edited sequence', async () => {
    let finish;
    API.downloadCommunicationPictogram.mockImplementation(
      () =>
        new Promise(resolve => {
          finish = resolve;
        })
    );
    const onAdd = jest.fn();
    const wrapper = await openSearch(onAdd);
    await act(async () => {
      pick(wrapper);
    });
    wrapper.setProps({ output: [{ label: '你' }] });
    await act(async () => {
      finish(bytes);
    });
    expect(onAdd).not.toHaveBeenCalled();
    wrapper.unmount();
  });
});
