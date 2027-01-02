import {
  DEFAULT_EXTERNAL_SHARE_PRIVATE_MEDIA_POLICY,
  EXTERNAL_SHARE_PRIVATE_MEDIA_POLICIES,
  EXTERNAL_SHARE_PRIVATE_MEDIA_POLICY_CHANGED_EVENT,
  EXTERNAL_SHARE_PRIVATE_MEDIA_POLICY_STORAGE_KEY,
  applyExternalSharePrivateMediaPolicy,
  loadExternalSharePrivateMediaPolicy,
  normalizeExternalSharePrivateMediaPolicy,
  resolvePublicReplacementForPrivateItem,
  saveExternalSharePrivateMediaPolicy
} from './externalSharePrivateMediaPolicy';

describe('externalSharePrivateMediaPolicy', () => {
  beforeEach(() => {
    window.localStorage.removeItem(
      EXTERNAL_SHARE_PRIVATE_MEDIA_POLICY_STORAGE_KEY
    );
  });

  afterEach(() => {
    window.localStorage.removeItem(
      EXTERNAL_SHARE_PRIVATE_MEDIA_POLICY_STORAGE_KEY
    );
  });

  test('defaults to ask-each-time, normalizes invalid values, and persists via boardPreferenceStorage', () => {
    expect(DEFAULT_EXTERNAL_SHARE_PRIVATE_MEDIA_POLICY).toBe('ask-each-time');
    expect(loadExternalSharePrivateMediaPolicy()).toBe('ask-each-time');
    expect(normalizeExternalSharePrivateMediaPolicy('bad-value')).toBe(
      'ask-each-time'
    );

    const onChanged = jest.fn();
    window.addEventListener(
      EXTERNAL_SHARE_PRIVATE_MEDIA_POLICY_CHANGED_EVENT,
      onChanged
    );

    const saved = saveExternalSharePrivateMediaPolicy(
      EXTERNAL_SHARE_PRIVATE_MEDIA_POLICIES.replaceWithPublic
    );
    expect(saved).toEqual({ ok: true, policy: 'replace-with-public' });
    expect(loadExternalSharePrivateMediaPolicy()).toBe('replace-with-public');
    expect(onChanged).toHaveBeenCalledTimes(1);
    expect(onChanged.mock.calls[0][0].detail).toEqual({
      policy: 'replace-with-public'
    });

    saveExternalSharePrivateMediaPolicy('allow-private');
    expect(loadExternalSharePrivateMediaPolicy()).toBe('allow-private');

    window.localStorage.setItem(
      EXTERNAL_SHARE_PRIVATE_MEDIA_POLICY_STORAGE_KEY,
      'corrupt'
    );
    expect(loadExternalSharePrivateMediaPolicy()).toBe('ask-each-time');

    window.removeEventListener(
      EXTERNAL_SHARE_PRIVATE_MEDIA_POLICY_CHANGED_EVENT,
      onChanged
    );
  });

  test('replace-with-public maps exact/synonym/semantic public symbols, guards negation, and falls back to text card', () => {
    const publicCatalog = [
      {
        label: '喝水',
        image: '/symbols/arasaac/picinterpreter-care/37207.png',
        communicationSynonyms: '饮水,温水',
        pictogramProvider: 'arasaac',
        pictogramOriginalId: '37207'
      }
    ];
    const privateWater = {
      id: 'device_private_water',
      label: '喝水',
      image: 'blob:http://localhost/private-water',
      source: 'device-private'
    };
    const privateSynonym = {
      id: 'device_private_syn',
      label: '饮水',
      image: 'blob:http://localhost/private-syn',
      source: 'device-private'
    };
    const privateNegated = {
      id: 'device_private_neg',
      label: '不要水',
      image: 'blob:http://localhost/private-neg',
      source: 'device-private'
    };
    const privateUnmatched = {
      id: 'device_private_custom',
      label: '舅舅家的猫',
      image: 'blob:http://localhost/private-cat',
      source: 'device-private'
    };
    const publicCard = {
      id: 'public_want',
      label: '要',
      image: '/symbols/tuyujia/want.svg',
      pictogramProvider: 'tuyujia',
      pictogramOriginalId: 'want'
    };

    const replacedWater = resolvePublicReplacementForPrivateItem(privateWater, {
      publicCatalog
    });
    expect(replacedWater).toMatchObject({
      label: '喝水',
      image: '/symbols/arasaac/picinterpreter-care/37207.png',
      replacedWithPublic: true,
      textOnly: false
    });
    expect(replacedWater.source).toBeUndefined();

    const replacedSyn = resolvePublicReplacementForPrivateItem(privateSynonym, {
      publicCatalog
    });
    expect(replacedSyn.replacedWithPublic).toBe(true);
    expect(replacedSyn.image).toBe('/symbols/arasaac/picinterpreter-care/37207.png');

    // G02: Never drop negation when replacing private card
    const negatedResult = resolvePublicReplacementForPrivateItem(
      privateNegated,
      { publicCatalog }
    );
    expect(negatedResult).toMatchObject({
      label: '不要水',
      image: '',
      textOnly: true,
      replacedWithTextFallback: true
    });

    const fallbackResult = resolvePublicReplacementForPrivateItem(
      privateUnmatched,
      { publicCatalog }
    );
    expect(fallbackResult).toMatchObject({
      label: '舅舅家的猫',
      image: '',
      textOnly: true,
      replacedWithTextFallback: true
    });

    const appliedReplace = applyExternalSharePrivateMediaPolicy(
      [privateWater, privateUnmatched, publicCard],
      {
        policy: EXTERNAL_SHARE_PRIVATE_MEDIA_POLICIES.replaceWithPublic,
        publicCatalog
      }
    );
    expect(appliedReplace.stats).toEqual({
      privateCount: 2,
      includedPrivateCount: 0,
      replacedWithPublicCount: 1,
      fallbackTextCount: 1
    });
    expect(appliedReplace.items[0].image).toBe(
      '/symbols/arasaac/picinterpreter-care/37207.png'
    );
    expect(appliedReplace.items[1]).toMatchObject({
      image: '',
      textOnly: true
    });
    expect(appliedReplace.items[2]).toBe(publicCard);

    const appliedAllow = applyExternalSharePrivateMediaPolicy(
      [privateWater, privateUnmatched],
      {
        policy: EXTERNAL_SHARE_PRIVATE_MEDIA_POLICIES.allowPrivate,
        publicCatalog
      }
    );
    expect(appliedAllow.stats).toEqual({
      privateCount: 2,
      includedPrivateCount: 2,
      replacedWithPublicCount: 0,
      fallbackTextCount: 0
    });
    expect(appliedAllow.items[0].image).toBe(
      'blob:http://localhost/private-water'
    );

    const appliedAsk = applyExternalSharePrivateMediaPolicy(
      [privateWater, privateUnmatched],
      {
        policy: EXTERNAL_SHARE_PRIVATE_MEDIA_POLICIES.askEachTime,
        selectedPrivateIndices: [0],
        publicCatalog
      }
    );
    expect(appliedAsk.stats).toEqual({
      privateCount: 2,
      includedPrivateCount: 1,
      replacedWithPublicCount: 0,
      fallbackTextCount: 1
    });
    expect(appliedAsk.items[0].image).toBe(
      'blob:http://localhost/private-water'
    );
    expect(appliedAsk.items[1]).toMatchObject({ image: '', textOnly: true });
  });
});
