import * as actions from './Login.actions';
import { LOGIN_SUCCESS, LOGOUT } from './Login.constants';
import { CHANGE_VOICE } from './../../../providers/SpeechProvider/SpeechProvider.constants';
import configureMockStore from 'redux-mock-store';
import thunk from 'redux-thunk';
import API from '../../../api';
const middlewares = [thunk];
const mockStore = configureMockStore(middlewares);

jest.mock('../../../api/api');

beforeAll(() => {
  global.fetch = jest.fn().mockResolvedValue({ ok: true, status: 200 });
  window.alert = jest.fn();
});

jest.mock('../../../appInsights', () => ({
  appInsights: {
    setAuthenticatedUserContext: jest.fn(),
    clearAuthenticatedUserContext: jest.fn()
  }
}));

const { appInsights } = require('../../../appInsights');

const mockBoard = {
  name: 'tewt',
  id: '12345678901234567',
  tiles: [{ id: '1234', loadBoard: '456456456456456456456' }],
  isPublic: false,
  email: 'asd@qwe.com',
  markToUpdate: true
};

let initialState;
initialState = {
  app: {
    userData: {
      authToken: 'mock-existing',
      email: 'anything@cboard.io',
      id: '5bcfa4ed494b20000f8ab98b',
      lastlogin: '2018-10-23T22:47:09.367Z',
      locale: 'en-US',
      name: 'martin bedouret',
      provider: '',
      role: 'user'
    }
  },
  language: { lang: 'en-US' },
  communicator: {
    activeCommunicatorId: 'cboard_default',
    communicators: [
      {
        author: 'Cboard Team',
        boards: ['root'],
        description: "Cboard's default communicator",
        email: 'support@cboard.io',
        id: 'cboard_default',
        name: "Cboard's Communicator",
        rootBoard: 'root'
      }
    ]
  },
  speech: {
    voices: [],
    ttsEngines: [],
    ttsDefaultEngine: {},
    ttsEngine: {},
    langs: [],
    options: {
      lang: '',
      voiceURI: null,
      pitch: 1.0,
      rate: 1.0,
      volume: 1
    },
    isSpeaking: false
  },
  board: {
    boards: [mockBoard]
  }
};

const voicesMock = [
  {
    lang: 'es-ES',
    voiceURI: 'Español-español-mock',
    voiceSource: 'local',
    name: 'ESPAÑOL ES'
  },
  {
    lang: 'en-GB',
    voiceURI:
      'urn:moz-tts:sapi:Microsoft Hazel Desktop - English (Great Britain)?en-GB',
    voiceSource: 'local',
    name: 'Microsoft Hazel Desktop - English (Great Britain)'
  }
];

const userData = {
  authToken: 'mock-session',
  birthdate: '2018-10-23T22:47:09.367Z',
  boards: [{}],
  communicators: [{}],
  email: 'anything@cboaryd.io',
  id: '5bcfa4ed494b20000f8ab98b',
  lastlogin: '2018-10-23T22:47:09.367Z',
  locale: 'en-US',
  name: 'martin bedouret'
};
describe('actions', () => {
  it('should create an action to loginSuccess', () => {
    const store = mockStore(initialState);
    const expectedAction = {
      type: LOGIN_SUCCESS,
      payload: userData
    };
    store.dispatch(actions.loginSuccess(userData));
    const loginActions = store.getActions();
    expect(loginActions).toContainEqual(expectedAction);
  });

  it('updates only first-login state and never resubmits the login email', async () => {
    API.updateUser = jest.fn().mockResolvedValue({});
    const store = mockStore(initialState);

    store.dispatch(
      actions.loginSuccess({
        ...userData,
        isFirstLogin: true,
        email: 'first-login@example.test'
      })
    );
    await Promise.resolve();

    expect(API.updateUser).toHaveBeenCalledWith({
      id: userData.id,
      isFirstLogin: false
    });
  });
  it('should create an action to logout', async () => {
    const store = mockStore(initialState);
    const expectedAction = {
      type: LOGOUT
    };
    await store.dispatch(actions.logout());
    const logoutActions = store.getActions();
    expect(logoutActions).toContainEqual(expectedAction);
  });
  it('should create an action to login', () => {
    const store = mockStore(initialState);
    const user = { email: 'test', password: '1122' };
    store
      .dispatch(actions.login(user, 'local'))
      .then(data => {
        expect(data).toEqual();
      })
      .catch(e => {
        throw new Error(e.message);
      });
  });
  it('should reuse the login success flow for phone verification login', async () => {
    const loginWithPhone = jest.spyOn(API, 'loginWithPhone');
    const store = mockStore(initialState);
    const credentials = {
      phone: '13800138000',
      phoneVerificationToken: 'a'.repeat(64)
    };

    await store.dispatch(actions.loginWithPhone(credentials));

    expect(loginWithPhone).toHaveBeenCalledWith(
      credentials.phone,
      credentials.phoneVerificationToken
    );
    expect(
      store.getActions().some(action => action.type === LOGIN_SUCCESS)
    ).toBe(true);
    loginWithPhone.mockRestore();
  });
  it('should log in and don t change voice', async () => {
    const initialSpeech = {
      voices: [
        {
          lang: 'en-GB',
          voiceURI:
            'urn:moz-tts:sapi:Microsoft Hazel Desktop - English (Great Britain)?en-GB',
          voiceSource: 'local',
          name: 'Microsoft Hazel Desktop - English (Great Britain)'
        }
      ],
      options: {
        voiceURI:
          'urn:moz-tts:sapi:Microsoft Hazel Desktop - English (Great Britain)?en-GB',
        lang: 'en-GB'
      }
    };
    initialState = { ...initialState, speech: initialSpeech };
    const storeWithSpeech = mockStore(initialState);
    const user = { email: 'test', password: '1122' };

    await storeWithSpeech
      .dispatch(actions.login(user, 'local'))
      .catch(() => {});

    const dispatchedActions = storeWithSpeech.getActions();

    expect(dispatchedActions[dispatchedActions.length - 1].type).not.toBe(
      CHANGE_VOICE
    );
  });
  it('should log in and change voice corresponding to the app language', async () => {
    const initialSpeech = {
      voices: voicesMock,
      options: {
        voiceURI:
          'urn:moz-tts:sapi:Microsoft Hazel Desktop - English (Great Britain)?en-GB',
        lang: 'en-GB'
      }
    };
    initialState = {
      ...initialState,
      speech: initialSpeech,
      language: { lang: 'es-ES' }
    };
    const storeWithSpeech = mockStore(initialState);
    const user = { email: 'test', password: '1122' };
    await storeWithSpeech
      .dispatch(actions.login(user, 'local'))
      .catch(() => {});

    const dispatchedActions = storeWithSpeech.getActions();
    const changeVoiceAction = dispatchedActions[dispatchedActions.length - 1];
    expect(changeVoiceAction.type).toBe(CHANGE_VOICE);
    expect(changeVoiceAction.lang.substring(0, 2)).toBe(
      initialState.language.lang.substring(0, 2)
    );
    expect(changeVoiceAction.voiceURI).toBe('Español-español-mock');
  });
  it('should log in and change voice corresponding to the app language even if the voice dialect is not equal to the app dialect', async () => {
    const initialSpeech = {
      voices: [
        {
          lang: 'es-CO',
          voiceURI: 'Español-Colombian-mock',
          voiceSource: 'local',
          name: 'ESPAÑOL Colombian'
        },
        {
          lang: 'en-GB',
          voiceURI:
            'urn:moz-tts:sapi:Microsoft Hazel Desktop - English (Great Britain)?en-GB',
          voiceSource: 'local',
          name: 'Microsoft Hazel Desktop - English (Great Britain)'
        }
      ],
      options: {
        voiceURI:
          'urn:moz-tts:sapi:Microsoft Hazel Desktop - English (Great Britain)?en-GB',
        lang: 'en-GB'
      }
    };
    initialState = {
      ...initialState,
      speech: initialSpeech,
      language: { lang: 'es-ES' }
    };
    const storeWithSpeech = mockStore(initialState);
    const user = { email: 'test', password: '1122' };
    await storeWithSpeech
      .dispatch(actions.login(user, 'local'))
      .catch(() => {});

    const dispatchedActions = storeWithSpeech.getActions();
    const changeVoiceAction = dispatchedActions[dispatchedActions.length - 1];
    expect(changeVoiceAction.type).toBe(CHANGE_VOICE);
    expect(changeVoiceAction.lang.substring(0, 2)).toBe(
      initialState.language.lang.substring(0, 2)
    );
    expect(changeVoiceAction.voiceURI).toBe('Español-Colombian-mock');
    expect(changeVoiceAction.lang).not.toBe(initialState.language.lang);
  });
  it('should log in and change voice to voice stored on DB', async () => {
    const initialSpeech = {
      voices: voicesMock,
      options: {
        voiceURI: 'Español-Colombiano-mock',
        lang: 'es-ES'
      }
    };
    initialState = {
      ...initialState,
      speech: initialSpeech,
      language: { lang: 'en-GB' }
    };
    const storeWithSpeech = mockStore(initialState);
    const user = { email: 'test', password: '1122' };
    await storeWithSpeech
      .dispatch(actions.login(user, 'local'))
      .catch(() => {});

    const dispatchedActions = storeWithSpeech.getActions();
    const changeVoiceAction = dispatchedActions[dispatchedActions.length - 1];
    expect(changeVoiceAction.type).toBe(CHANGE_VOICE);
    expect(changeVoiceAction.lang.substring(0, 2)).toBe(
      initialState.language.lang.substring(0, 2)
    );
  });
  it('should log in and change voice to voice stored on DB even if the voice dialect is not equal to the app dialect', async () => {
    const initialSpeech = {
      voices: voicesMock,
      options: {
        voiceURI: 'Español-Colombiano-mock',
        lang: 'es-ES'
      }
    };
    initialState = {
      ...initialState,
      speech: initialSpeech,
      language: { lang: 'en-US' }
    };
    const storeWithSpeech = mockStore(initialState);
    const user = { email: 'test', password: '1122' };
    await storeWithSpeech
      .dispatch(actions.login(user, 'local'))
      .catch(() => {});

    const dispatchedActions = storeWithSpeech.getActions();
    const changeVoiceAction = dispatchedActions[dispatchedActions.length - 1];
    expect(changeVoiceAction.type).toBe(CHANGE_VOICE);
    expect(changeVoiceAction.lang.substring(0, 2)).toBe(
      initialState.language.lang.substring(0, 2)
    );
    expect(changeVoiceAction.voiceURI).toBe(
      'urn:moz-tts:sapi:Microsoft Hazel Desktop - English (Great Britain)?en-GB'
    );
    expect(changeVoiceAction.lang).not.toBe(initialState.language.lang);
  });
  it('should set empty voice if voices are unavailable for the app language', async () => {
    const initialSpeech = {
      voices: [
        {
          lang: 'es-ES',
          voiceURI: 'Español-Colombiano-mock',
          voiceSource: 'local',
          name: 'Español-Colombiano-mock'
        }
      ],
      options: {
        voiceURI: 'Español-Colombiano-mock',
        lang: 'es-ES'
      }
    };
    initialState = {
      ...initialState,
      speech: initialSpeech,
      language: { lang: 'en-GB' }
    };
    const storeWithSpeech = mockStore(initialState);
    const user = { email: 'test', password: '1122' };
    await storeWithSpeech
      .dispatch(actions.login(user, 'local'))
      .catch(() => {});

    const dispatchedActions = storeWithSpeech.getActions();
    const changeVoiceAction = dispatchedActions[dispatchedActions.length - 1];
    expect(changeVoiceAction.type).toBe(CHANGE_VOICE);
    expect(changeVoiceAction.lang.substring(0, 2)).not.toBe(
      initialState.language.lang.substring(0, 2)
    );
    expect(changeVoiceAction.voiceURI).toBe('empty voices');
  });
  it('if speech options lang is null set the initial state', async () => {
    const initialSpeech = {
      voices: [],
      options: {
        voiceURI: 'empty voices',
        lang: null
      }
    };
    initialState = {
      ...initialState,
      speech: initialSpeech,
      language: { lang: null }
    };
    const storeWithSpeech = mockStore(initialState);
    const user = { email: 'test', password: '1122' };
    await storeWithSpeech
      .dispatch(actions.login(user, 'local'))
      .catch(() => {});

    const dispatchedActions = storeWithSpeech.getActions();
    const changeVoiceAction = dispatchedActions[dispatchedActions.length - 1];
    expect(changeVoiceAction.type).toBe(CHANGE_VOICE);
    expect(changeVoiceAction.lang).toBe('');
    expect(changeVoiceAction.voiceURI).toBe('empty voices');
  });
  it('if any voice is available and speech options lang is the initial state should not dispatch change voice', async () => {
    const initialSpeech = {
      voices: [],
      options: {
        voiceURI: 'empty voices',
        lang: ''
      }
    };
    initialState = {
      ...initialState,
      speech: initialSpeech,
      language: { lang: 'en-US' }
    };
    const storeWithSpeech = mockStore(initialState);
    const user = { email: 'test', password: '1122' };
    await storeWithSpeech
      .dispatch(actions.login(user, 'local'))
      .catch(() => {});

    const dispatchedActions = storeWithSpeech.getActions();
    const changeVoiceAction = dispatchedActions[dispatchedActions.length - 1];
    expect(changeVoiceAction.type).not.toBe(CHANGE_VOICE);
  });
});
it('does not call google analytics on web login when legacy services are disabled by default', async () => {
  window.gtag = jest.fn();
  const store = mockStore(initialState);
  const user = { email: 'test', password: '1122' };

  await store.dispatch(actions.login(user, 'local'));
  expect(window.gtag).not.toHaveBeenCalled();
});

it('should set google analytics user id after login - ANDROID IOS', async () => {
  window.cordova = jest.fn(() => true);
  window.cordova.platformId = 'notElectron';
  window.FirebasePlugin = {
    setUserId: jest.fn(),
    logEvent: jest.fn()
  };

  const store = mockStore(initialState);
  const user = { email: 'test', password: '1122' };

  await store.dispatch(actions.login(user, 'local'));
  expect(window.FirebasePlugin.setUserId).toHaveBeenCalledWith(userData.id);
});

it('does not set App Insights authenticated user context on login when legacy services are disabled by default', async () => {
  appInsights.setAuthenticatedUserContext.mockClear();
  const store = mockStore(initialState);

  store.dispatch(actions.loginSuccess(userData));

  expect(appInsights.setAuthenticatedUserContext).not.toHaveBeenCalled();
});

it('does not clear App Insights authenticated user context on logout when legacy services are disabled by default', async () => {
  appInsights.clearAuthenticatedUserContext.mockClear();
  const store = mockStore(initialState);

  await store.dispatch(actions.logout());

  expect(appInsights.clearAuthenticatedUserContext).not.toHaveBeenCalled();
});
