import React from 'react';
import { shallowMatchSnapshot } from '../../../common/test_utils';
import { mount, shallow } from 'enzyme';
import InputImage, {
  ANIMATED_IMAGE_MAX_BYTES,
  InputImage as InputImageComponent, detectAnimatedImage
} from './InputImage.component';
import { compressPhoto } from '../../../common/communicationSupport/photoCompressGuard';
import { readAndCompressImage } from 'browser-image-resizer';

jest.mock('../../../common/communicationSupport/photoCompressGuard', () => ({
  compressPhoto: jest.fn(file => Promise.resolve(file))
}));
jest.mock('browser-image-resizer', () => ({
  readAndCompressImage: jest.fn(file => Promise.resolve(file))
}));

jest.mock('../../../api/api');

jest.mock('./InputImage.messages', () => {
  return {
    animationTooLarge: { id: 'test.animationTooLarge' },
    opaqueBackground: { id: 'test.opaqueBackground' },
    transparencyUnverified: { id: 'test.transparencyUnverified' },
    uploadImage: {
      id: 'cboard.components.InputImage.uploadImage',
      defaultMessage: 'Upload image'
    }
  };
});

describe('InputImage tests', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  test('default render ', () => {
    const onChange = jest.fn();
    const setIsLoadingImage = jest.fn();
    const wrapper = mount(
      <InputImage
        disabled={false}
        onChange={onChange}
        setIsLoadingImage={setIsLoadingImage}
      />
    );
    expect(wrapper).toMatchSnapshot();
  });
  test('on buttton click', () => {
    const onChange = jest.fn();
    const setIsLoadingImage = jest.fn();
    const event = {
      target: {
        files: [new File(['foo'], 'foo.txt')]
      }
    };
    const wrapper = mount(
      <InputImage
        user={{ email: 'test' }}
        disabled={false}
        onChange={onChange}
        setIsLoadingImage={setIsLoadingImage}
      />
    );
    wrapper.find('input').prop('onChange')(event);
  });

  test('preserves an animated GIF instead of flattening it through canvas', async () => {
    const onChange = jest.fn();
    const gif = new File(['GIF89a'], 'drink.gif', { type: 'image/gif' });
    const input = new InputImageComponent({
      intl: { formatMessage: jest.fn() },
      onChange,
      setIsLoadingImage: jest.fn()
    });

    await input.resizeImage(gif);

    expect(readAndCompressImage).not.toHaveBeenCalled();
    expect(onChange).toHaveBeenCalledWith(gif, 'drink.gif', gif, 'image/gif');
  });

  test.each([
    ['motion.webp', 'image/webp', ['RIFF', new Uint8Array([12, 0, 0, 0]), 'WEBPANMF', new Uint8Array(4)]],
    ['motion.svg', 'image/svg+xml', ['<svg xmlns="http://www.w3.org/2000/svg"><animateMotion/></svg>']],
    ['motion.svg', 'image/svg+xml', ['<svg xmlns="http://www.w3.org/2000/svg"><style>@keyframes move{}</style></svg>']]
  ])('passes through %s with its original bytes', async (name, type, bytes) => {
    const file = new File(bytes, name, { type });
    const onChange = jest.fn();
    const input = new InputImageComponent({ onChange });
    await input.resizeImage(file);
    expect(onChange).toHaveBeenCalledWith(file, name, file, type);
    expect(readAndCompressImage).not.toHaveBeenCalled();
    expect(compressPhoto).not.toHaveBeenCalled();
  });

  test('does not mistake ANIM text inside a static chunk for a WebP animation', async () => {
    const file = new File(['RIFF', new Uint8Array([16, 0, 0, 0]), 'WEBPVP8 ',
      new Uint8Array([4, 0, 0, 0]), 'ANIM'], 'static.webp', { type: 'image/webp' });
    await expect(detectAnimatedImage(file, file.name)).resolves.toBe('');
  });

  test.each(['gif', 'webp', 'svg'])('rejects oversized %s before processing', async extension => {
    const onChange = jest.fn();
    const wrapper = shallow(<InputImageComponent
      intl={{ formatMessage: message => message.id }}
      onChange={onChange} setIsLoadingImage={jest.fn()} />);
    const file = new File([new Uint8Array(ANIMATED_IMAGE_MAX_BYTES + 1)], 'large.' + extension);
    await wrapper.instance().resizeImage(file);
    expect(onChange).not.toHaveBeenCalled();
    expect(wrapper.find('[role="status"]').text()).toBe('test.animationTooLarge');
  });

  test.each(['scope','unmount','newer'])('ignores delayed compressed image and loading result after %s', async mode => {
    let finish;
    compressPhoto.mockImplementationOnce(()=>new Promise(resolve=>{finish=resolve;}));
    let current=true;
    const onChange=jest.fn(),setIsLoadingImage=jest.fn();
    const input=new InputImageComponent({onChange,setIsLoadingImage,createChangeGuard:()=>()=>current});
    const file=new File(['geometry'],'synthetic.png',{type:'image/png'});
    const pending=input.handleChange({target:{files:[file]}});
    await Promise.resolve();
    if(mode==='scope') current=false;
    if(mode==='unmount') input.componentWillUnmount();
    if(mode==='newer') input.beginChange();
    finish(file); await pending;
    expect(onChange).not.toHaveBeenCalled();
    expect(setIsLoadingImage.mock.calls).toEqual([[true]]);
  });
});

test.each([['transparent', null], ['opaque', 'test.opaqueBackground'], ['inset matte', 'test.opaqueBackground']])(
  'checks %s pixels before offering the photo to the tile editor',
  async (kind, expectedNotice) => {
    readAndCompressImage.mockImplementation(file => Promise.resolve(file));
    const pixels = new Uint8ClampedArray(5 * 5 * 4);
    for (let y = 0; y < 5; y++) {
      for (let x = 0; x < 5; x++) {
        const visible = kind === 'opaque' || (kind === 'inset matte' && x > 0 && x < 4 && y > 0 && y < 4);
        if (visible) pixels.set([251, 250, 248, 255], (y * 5 + x) * 4);
      }
    }
    pixels.set([0, 0, 0, 255], 12 * 4);
    const drawImage = jest.fn();
    const context = jest.spyOn(HTMLCanvasElement.prototype, 'getContext')
      .mockReturnValue({ drawImage, getImageData: () => ({ data: pixels }) });
    const OriginalImage = global.Image;
    const { createObjectURL, revokeObjectURL } = URL;
    URL.createObjectURL = jest.fn(() => 'blob:synthetic');
    URL.revokeObjectURL = jest.fn();
    global.Image = class {
      naturalWidth = 5;
      naturalHeight = 5;
      async decode() {}
    };
    const onChange = jest.fn(() => expect(drawImage).toHaveBeenCalledTimes(1));
    const wrapper = shallow(<InputImageComponent
      intl={{ formatMessage: ({ id }) => id }}
      checkSymbolTransparency
      onChange={onChange}
      setIsLoadingImage={jest.fn()}
    />);
    try {
      const file = new File(['synthetic'], 'icon.png', { type: 'image/png' });
      await wrapper.instance().resizeImage(file);
      expect(onChange).toHaveBeenCalledWith(file, 'icon.png', file);
      const notice = wrapper.find('[role="status"]');
      if (expectedNotice) expect(notice.text()).toBe(expectedNotice);
      else expect(notice).toHaveLength(0);
      expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:synthetic');
    } finally {
      wrapper.unmount();
      global.Image = OriginalImage;
      URL.createObjectURL = createObjectURL;
      URL.revokeObjectURL = revokeObjectURL;
      context.mockRestore();
    }
  }
);
