describe('Azure Speech configuration', () => {
  const originalKey = process.env.REACT_APP_AZURE_SPEECH_KEY;

  afterEach(() => {
    if (originalKey === undefined) {
      delete process.env.REACT_APP_AZURE_SPEECH_KEY;
    } else {
      process.env.REACT_APP_AZURE_SPEECH_KEY = originalKey;
    }
    jest.resetModules();
  });

  it('does not provide an implicit subscription key when unconfigured', () => {
    process.env.REACT_APP_AZURE_SPEECH_KEY = '';
    jest.resetModules();

    const { AZURE_SPEECH_SUBSCR_KEY } = require('./constants');

    expect(AZURE_SPEECH_SUBSCR_KEY).toBe('');
  });

  it('uses an explicitly configured subscription key', () => {
    process.env.REACT_APP_AZURE_SPEECH_KEY = 'configured-test-key';
    jest.resetModules();

    const { AZURE_SPEECH_SUBSCR_KEY } = require('./constants');

    expect(AZURE_SPEECH_SUBSCR_KEY).toBe('configured-test-key');
  });
});

describe('offline API and upstream service policy', () => {
  const originalLocation = window.location;
  const keys = [
    'REACT_APP_DEV_API_URL',
    'REACT_APP_ENABLE_LEGACY_SERVICES',
    'REACT_APP_CARE_COLLABORATION'
  ];
  const originalFlags = keys.map(key => process.env[key]);

  afterEach(() => {
    Object.defineProperty(window, 'location', { value: originalLocation });
    keys.forEach((key, index) => {
      if (originalFlags[index] === undefined) delete process.env[key];
      else process.env[key] = originalFlags[index];
    });
    jest.resetModules();
  });

  it.each(['127.0.0.1:4173', '[::1]:4173', 'localhost:4173'])(
    'uses the current origin for %s',
    host => {
      delete process.env.REACT_APP_DEV_API_URL;
      delete window.location;
      Object.defineProperty(window, 'location', {
        configurable: true,
        value: new URL(`http://${host}`)
      });
      expect(require('./constants').API_URL).toBe(`http://${host}/api/`);
    }
  );

  it.each([
    ['false', 'false', false],
    ['true', 'true', false],
    ['true', 'false', true]
  ])('gates legacy services with flags %s and %s', (enabled, care, expected) => {
    process.env.REACT_APP_ENABLE_LEGACY_SERVICES = enabled;
    process.env.REACT_APP_CARE_COLLABORATION = care;
    expect(require('./legacyServices').legacyServicesEnabled).toBe(expected);
  });
});
