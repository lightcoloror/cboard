import React from 'react';
import { shallow } from 'enzyme';
import API from '../../../api';
import zhMessages from '../../../translations/zh-CN.communication';
import reviewedMulberryTerms from '../../../common/communicationSupport/reviewedMulberryTerms.json';
import SymbolSearch, {
  SymbolSearch as SymbolSearchComponent
} from './SymbolSearch.component';

jest.mock('../../../api', () => ({
  __esModule: true,
  default: {
    globalsymbolsPictogramsSearch: jest.fn()
  }
}));

jest.mock('./SymbolSearch.messages', () => {
  return {
    searchSymbolLibrary: {
      id: 'cboard.components.SymbolSearch.searchSymbolLibrary',
      defaultMessage: 'Search symbol library'
    },
    uploadAnImage: {
      id: 'cboard.components.InputImage.uploadImage',
      defaultMessage: 'Upload an image'
    }
  };
});

jest.mock('../../../api/cboard-symbols', () => ({
  searchCboardSymbols: jest.fn(),
  mapArasaacToCboardSkinTone: jest.fn()
}));

jest.mock('../../../api/mulberry-symbols.json', () => ({
  __esModule: true,
  default: []
}));

describe('SymbolSearch tests', () => {
  const props = {
    intl: {
      formatMessage: jest.fn(),
      locale: 'en-US'
    },
    open: true,
    maxSuggestions: 7,
    onChange: jest.fn(),
    onClose: jest.fn()
  };

  beforeEach(() => {
    jest.clearAllMocks();
  });

  test.each([
    ['打开盒子', 'tuyujia', 'open-box', '3'],
    ['你', 'tuyujia', 'you', '3'],
    ['帮帮我', 'tuyujia', 'help-me', '3'],
    ['害怕', 'tuyujia', 'scared', '3'],
    ['肚子饿', 'tuyujia', 'hungry', '3'],
    ['喊叫', 'tuyujia', 'shout', '3'],
    ['下楼', 'arasaac', '6053', '2'],
    ['冷饮', 'globalsymbols', '63000', '1'],
    ['开灯', 'arasaac', '8103', '2'],
    ['关灯', 'arasaac', '8027', '2'],
    ['洗脸', 'globalsymbols', '59359', '1'],
    ['拉', 'globalsymbols', '58853', '1']
  ])('prefers the bundled %s picture only when its library is enabled', async (label, provider, originalId, index) => {
    const wrapper = shallow(<SymbolSearchComponent {...props} />);
    const search = wrapper.instance();
    search.fetchArasaacSuggestions = jest.fn();
    search.fetchGlobalsymbolsSuggestions = jest.fn();
    search.fetchCboardSymbolsSuggestions = jest.fn();
    props.onChange.mockResolvedValue();
    search.getSuggestions(label);
    expect(search.fetchArasaacSuggestions).not.toHaveBeenCalled();
    expect(search.fetchGlobalsymbolsSuggestions).not.toHaveBeenCalled();
    expect(search.fetchCboardSymbolsSuggestions).not.toHaveBeenCalled();
    const suggestion = wrapper.state('suggestions')[0];
    await search.handleSuggestionSelected(null, { suggestion });
    expect(props.onChange).toHaveBeenCalledWith(expect.objectContaining({
      label, image: expect.stringMatching(new RegExp('/' + originalId + '\\.(?:png|svg|webp)$')),
      pictogramAttribution: expect.objectContaining({ provider, originalId })
    }));
    wrapper.setState({ symbolSets: wrapper.state('symbolSets').map(set =>
      set.id === index ? { ...set, enabled: false } : set) });
    search.getSuggestions(label);
    expect(wrapper.state('suggestions')).not.toContainEqual(suggestion);
  });

  test('keeps boxing separate from containers in the Mulberry index', () => {
    const search = new SymbolSearchComponent({ ...props,
      intl: { locale: 'zh-CN', formatMessage: () => '盒子' }
    });
    search.symbols = search.translateSymbols([{ id: 'symbol.sport.toBox', src: '/symbols/mulberry/box_,_to.svg' }]);
    expect(search.getMulberrySuggestions('盒子')).toEqual([]);
    expect(search.getMulberrySuggestions('打拳')[0].translatedId).toBe('拳击');
  });

  test.each([
    ['装满', '装满', '/symbols/tuyujia/fill-up-static.svg', 'tuyujia', 'fill-up-static'],
    ['倒满', '装满', '/symbols/tuyujia/fill-up-static.svg', 'tuyujia', 'fill-up-static'],
    ['说不出话', '我说不出话', '/symbols/tuyujia/cant-speak.svg', 'tuyujia', 'cant-speak'],
    ['寻找', '找', '/symbols/tuyujia/find.svg', 'tuyujia', 'find'],
    ['冷水', '冷水', '/symbols/tuyujia/cold-water.svg', 'tuyujia', 'cold-water'],
    ['凉白开', '冷水', '/symbols/tuyujia/cold-water.svg', 'tuyujia', 'cold-water'],
    ['冰水', '冰水', '/symbols/tuyujia/ice-water.svg', 'tuyujia', 'ice-water'],
    ['不舒服', '我不舒服', '/symbols/tuyujia/uncomfortable.svg', 'tuyujia', 'uncomfortable'],
    ['叫医生', '请叫医生', '/symbols/tuyujia/call-doctor.svg', 'tuyujia', 'call-doctor'],
    ['叫家人', '请叫家人', '/symbols/tuyujia/call-family.svg', 'tuyujia', 'call-family'],
    ['护士', '护士', '/symbols/jellow/6308.png', 'globalsymbols', '6308'],
    ['再说一遍', '再说一次', '/symbols/tuyujia/say-again.webp', 'tuyujia', 'say-again'],
    ['递给我', '递给我', '/symbols/tuyujia/hand-to-me.svg', 'tuyujia', 'hand-to-me'],
    ['外卖饭盒', '外卖饭盒', '/symbols/tuyujia/takeaway-box-commons-70059284.png', 'wikimedia-commons', '70059284'],
    ['打电话', '打电话', '/symbols/arasaac/toCallOut.png', 'arasaac', '36306']
  ])('offers the confirmed local picture for %s with its attribution', (query, label, src, provider, originalId) => {
    const wrapper = shallow(<SymbolSearchComponent {...props} />);
    const search = wrapper.instance();
    search.fetchArasaacSuggestions = jest.fn();
    search.fetchGlobalsymbolsSuggestions = jest.fn();
    search.fetchCboardSymbolsSuggestions = jest.fn();
    search.getSuggestions(query);
    expect(wrapper.state('suggestions')[0]).toMatchObject({
      translatedId: label, src, pictogramAttribution: { provider, originalId }
    });
  });

  test('finds reviewed Chinese aliases and orders the three reviewed inventory candidates before truncation', () => {
    const search = new SymbolSearchComponent({ ...props,
      intl: { locale: 'zh-CN', formatMessage: ({ id }) => zhMessages[id] || id },
      maxSuggestions: 100
    });
    search.symbols = search.translateSymbols(jest.requireActual('../../../api/mulberry-symbols.json'));
    for (const [file, { zh, synonymsZh = [], excludeQueries = [] }] of Object.entries(reviewedMulberryTerms)) {
      const src = `/symbols/mulberry/${file}`;
      for (const query of [...(zh ? [zh] : []), ...synonymsZh]) {
        expect(search.getMulberrySuggestions(query)).toContainEqual(expect.objectContaining({ src }));
      }
      for (const query of excludeQueries) {
        expect(search.getMulberrySuggestions(query)).not.toContainEqual(expect.objectContaining({ src }));
      }
    }
    expect(search.getMulberrySuggestions('猫饼图')).toEqual([]);
    const limited = new SymbolSearchComponent({ ...search.props, maxSuggestions: 1 });
    limited.symbols = search.symbols;
    for (const [query, file] of [['香肠', 'sausages_2.svg'], ['指甲锉', 'nail_file.svg'], ['薯条', 'chips_packet.svg']]) {
      expect(limited.getMulberrySuggestions(query)).toEqual([
        expect.objectContaining({ src: `/symbols/mulberry/${file}` })
      ]);
    }
  });

  test.each([
    ['close_,_to.svg', '合上盖子', '合上盖子'],
    ['chips_packet.svg', '盒装薯条', '盒装薯条'],
    ['ground.svg', '泥土', '地面'],
    ['ground.svg', '土地', '地面'],
    ['lost.svg', '迷路', '不知所措', 'symbol.peopleDescriptive.lost'],
    ['lost.svg', '找不到方向', '不知所措', 'symbol.peopleDescriptive.lost'],
    ['inside_room.svg', '里面', '室内房间', 'symbol.descriptivePosition.insideRoom'],
    ['inside_room.svg', '室内', '室内房间', 'symbol.descriptivePosition.insideRoom'],
    ['inside_out.svg', '反转', '穿反了'],
    ['inside_out.svg', '里外反', '穿反了'],
    ['grandfather.svg', '外公', '爷爷', 'symbol.peopleRelationship.grandfather'],
    ['grandmother.svg', '外婆', '奶奶', 'symbol.peopleRelationship.grandmother'],
    ['grandparents.svg', '外公外婆', '爷爷奶奶'],
    ['grandparents.svg', '祖父母', '爷爷奶奶'],
    ['cook_1a.svg', '厨师', '厨师']
  ])('looks up %s by %s and displays %s', (file, query, label, id = 'fixture') => {
    const search = new SymbolSearchComponent({ ...props,
      intl: { locale: 'zh-CN', formatMessage: message => zhMessages[message.id] || '未校订' }
    });
    const src = '/symbols/mulberry/' + file;
    search.symbols = search.translateSymbols([{ id, src }]);
    expect(search.getMulberrySuggestions(query)).toEqual([
      expect.objectContaining({ src, translatedId: label })
    ]);
  });

  test.each([
    ['zh-CN', '油炸锅', '油炸锅'],
    ['zh-CN', '炸鸡', '油炸锅'],
    ['en-US', 'deep fryer', 'deep fryer'],
    ['en-US', 'deep fried chicken', 'deep fryer']
  ])('finds the reviewed fryer by %s query %s', (locale, query, label) => {
    const search = new SymbolSearchComponent({ ...props,
      intl: { locale, formatMessage: () => 'legacy label' }
    });
    search.symbols = search.translateSymbols([{
      id: 'symbol.foodMealsAndSnacks.deepFriedChicken',
      src: '/symbols/mulberry/deep_fried_chicken.svg'
    }]);
    expect(search.getMulberrySuggestions(query)).toEqual([
      expect.objectContaining({ translatedId: label })
    ]);
  });

  test('keeps reviewed earrings searchable by their existing synonym', () => {
    const search = new SymbolSearchComponent({ ...props,
      intl: { locale: 'zh-CN', formatMessage: () => '耳环' }
    });
    search.symbols = search.translateSymbols([{
      id: 'symbol.clothesJewellery.earrings', src: '/symbols/mulberry/earrings.svg'
    }]);
    expect(search.getMulberrySuggestions('耳饰')[0].translatedId).toBe('耳环');
    expect(search.getMulberrySuggestions('耳机')).toEqual([]);
  });

  test('shows the reviewed juice consistency label without the old straw term', () => {
    const search = new SymbolSearchComponent({ ...props,
      intl: { locale: 'en-US', formatMessage: () => 'drink consistency juice straw' }
    });
    search.symbols = search.translateSymbols([{
      id: 'symbol.foodFeedingAndEating.drinkConsistencyJuiceStraw',
      src: '/symbols/mulberry/drink_consistency_juice_straw.svg'
    }]);
    expect(search.getMulberrySuggestions('drink consistency')[0].translatedId)
      .toBe('drink consistency (juice)');
    expect(search.getMulberrySuggestions('straw')).toEqual([]);
  });

  test('default renderer', () => {
    const wrapper = shallow(<SymbolSearch {...props} />);
    expect(wrapper).toMatchSnapshot();
  });

  test('passes Global Symbols attribution with the selected candidate', async () => {
    const attribution = {
      provider: 'globalsymbols',
      originalId: '314',
      name: 'Global Symbols / Mulberry Symbols',
      license: 'CC BY-SA 4.0',
      author: 'Paxtoncrafts Charitable Trust',
      sourceUrl: 'https://globalsymbols.com/uploads/apple.svg'
    };
    API.globalsymbolsPictogramsSearch.mockResolvedValue([
      {
        id: 42,
        text: 'apple',
        picto: {
          id: 314,
          image_url:
            'https://api.example.test/pictograms/globalsymbols/signed/image'
        },
        pictogramAttribution: attribution
      }
    ]);
    props.onChange.mockResolvedValue();
    const wrapper = shallow(<SymbolSearchComponent {...props} />);

    wrapper.setState({ online: true });
    await wrapper.instance().fetchGlobalsymbolsSuggestions('apple');
    const suggestion = wrapper.state('suggestions')[0];
    await wrapper.instance().handleSuggestionSelected(null, { suggestion });

    expect(suggestion.pictogramAttribution).toEqual(attribution);
    expect(props.onChange).toHaveBeenCalledWith({
      image: 'https://api.example.test/pictograms/globalsymbols/signed/image',
      keyPath: undefined,
      label: 'apple',
      labelKey: undefined,
      pictogramAttribution: attribution
    });
    expect(props.onClose).toHaveBeenCalled();
  });

  test('shows attribution before selecting an external candidate', () => {
    const wrapper = shallow(<SymbolSearchComponent {...props} />);
    const renderedSuggestion = shallow(
      wrapper.instance().renderSuggestion(
        {
          translatedId: 'apple',
          src: 'https://api.example.test/pictograms/globalsymbols/image',
          pictogramAttribution: {
            provider: 'globalsymbols',
            originalId: '314',
            name: 'Global Symbols / Mulberry Symbols',
            license: 'CC BY-SA 4.0',
            author: 'Paxtoncrafts Charitable Trust',
            sourceUrl: 'https://globalsymbols.com/uploads/apple.svg'
          }
        },
        { query: 'apple', isHighlighted: false }
      )
    );

    expect(
      renderedSuggestion.hasClass('SymbolSearch__Suggestion--attributed')
    ).toBe(true);
    expect(renderedSuggestion.find('.SymbolSearch__Attribution').text()).toBe(
      'Global Symbols / Mulberry Symbols · ' +
        '作者：Paxtoncrafts Charitable Trust · CC BY-SA 4.0'
    );
  });

  test('does not reserve attribution space for bundled candidates', () => {
    const wrapper = shallow(<SymbolSearchComponent {...props} />);
    const renderedSuggestion = shallow(
      wrapper.instance().renderSuggestion(
        {
          translatedId: 'apple',
          src: '/symbols/mulberry/apple.svg'
        },
        { query: 'apple', isHighlighted: false }
      )
    );

    expect(
      renderedSuggestion.hasClass('SymbolSearch__Suggestion--attributed')
    ).toBe(false);
    expect(renderedSuggestion.find('.SymbolSearch__Attribution')).toHaveLength(
      0
    );
  });
});
