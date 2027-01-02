import React from 'react';
import { shallow } from 'enzyme';
import { TileEditor as TileEditorComponent } from './TileEditor.component';

jest.mock('../../../api', () => ({
  __esModule: true,
  default: {
    uploadFile: jest.fn(),
    suggestCommunicationPictogramMetadata: jest.fn(),
    removeCommunicationImageBackground: jest.fn()
  }
}));

jest.mock('./TileEditor.messages', () => {
  const actual = jest.requireActual('./TileEditor.messages');
  const base = (actual && actual.default) || {};
  const fallback = new Proxy(base, {
    get(target, prop) {
      if (prop === '__esModule') return true;
      return target[prop] || { id: `tileEditor.${String(prop)}`, defaultMessage: String(prop) };
    }
  });
  return { __esModule: true, default: fallback };
});

const intl = {
  formatMessage: ({ defaultMessage, id }) => defaultMessage || id
};

describe('TileEditor N04 custom audio invalidation on label edit', () => {
  test('clears bound custom sound and shows status notice when label changes', () => {
    const wrapper = shallow(
      <TileEditorComponent
        intl={intl}
        open
        editingTiles={[
          {
            id: 'tile-1',
            label: '喝水',
            vocalization: '',
            sound: 'data:audio/mp3;base64,AAA=',
            soundBoundText: '喝水',
            soundInvalidated: false,
            type: 'button',
            backgroundColor: '#FFF'
          }
        ]}
        boards={[]}
        board={{ id: 'b-1', tiles: [] }}
        onClose={jest.fn()}
        onCreateTile={jest.fn()}
        onEditTiles={jest.fn()}
        onCreateBoard={jest.fn()}
        onSwitchBoard={jest.fn()}
        userData={{}}
      />
    );

    const instance = wrapper.instance();
    expect(instance.currentTileProp('sound')).toBe('data:audio/mp3;base64,AAA=');

    instance.handleLabelChange({ target: { value: '不喝水' } });
    wrapper.update();

    expect(instance.currentTileProp('sound')).toBe('');
    expect(instance.currentTileProp('soundBoundText')).toBe('');
    expect(instance.currentTileProp('soundInvalidated')).toBe(true);
    expect(wrapper.state('audioImportStatus')).toContain('已自动失效');
    expect(
      wrapper.find('[data-testid="tile-sound-invalidated-notice"]').exists()
    ).toBe(true);
  });

  test('binds soundBoundText when recording/updating a new sound', () => {
    const wrapper = shallow(
      <TileEditorComponent
        intl={intl}
        open
        editingTiles={[
          {
            id: 'tile-2',
            label: '吃饭',
            vocalization: '',
            sound: '',
            type: 'button',
            backgroundColor: '#FFF'
          }
        ]}
        boards={[]}
        board={{ id: 'b-1', tiles: [] }}
        onClose={jest.fn()}
        onCreateTile={jest.fn()}
        onEditTiles={jest.fn()}
        onCreateBoard={jest.fn()}
        onSwitchBoard={jest.fn()}
        userData={{}}
      />
    );

    const instance = wrapper.instance();
    instance.handleSoundChange('data:audio/mp3;base64,BBB=');
    wrapper.update();

    expect(instance.currentTileProp('sound')).toBe('data:audio/mp3;base64,BBB=');
    expect(instance.currentTileProp('soundBoundText')).toBe('吃饭');
    expect(instance.currentTileProp('soundInvalidated')).toBe(false);
  });
});
