import { AppContainer, resetSyncThrottle } from '../App.container';
import { setDemoModeOverride } from '../../../demoMode';
import history from '../../../history';
import React from 'react';
import { shallow } from 'enzyme';

jest.mock('../App.component', () => () => null);
jest.mock('../App.messages', () => ({
  __esModule: true,
  default: {
    newContentAvailable: {
      defaultMessage: 'New content is available; please refresh.'
    },
    contentIsCached: {
      defaultMessage: 'Content is cached for offline use.'
    }
  }
}));

describe('AppContainer.handleDataRefresh', () => {
  const buildInstance = (props = {}) => {
    const instance = new AppContainer();
    instance.props = {
      isLogged: true,
      getApiObjects: jest.fn(() => Promise.resolve()),
      ...props
    };
    return instance;
  };

  const originalOnLine = window.navigator.onLine;

  beforeEach(() => {
    resetSyncThrottle();
    setDemoModeOverride(null);
    Object.defineProperty(window.navigator, 'onLine', {
      value: true,
      configurable: true
    });
    jest.spyOn(console, 'log').mockImplementation(() => {});
  });

  afterEach(() => {
    setDemoModeOverride(null);
    Object.defineProperty(window.navigator, 'onLine', {
      value: originalOnLine,
      configurable: true
    });
    jest.restoreAllMocks();
  });

  it('dispatches a sync when the throttle window has not started', () => {
    const getApiObjects = jest.fn(() => Promise.resolve());
    const instance = buildInstance({ getApiObjects });

    instance.handleDataRefresh('App started');

    expect(getApiObjects).toHaveBeenCalledTimes(1);
  });

  it('skips sync when throttled', () => {
    const getApiObjects = jest.fn(() => Promise.resolve());
    const instance = buildInstance({ getApiObjects });

    instance.handleDataRefresh('App started');
    instance.handleDataRefresh('Tab focused');

    expect(getApiObjects).toHaveBeenCalledTimes(1);
  });

  it('W21 restores once on a connection-only recovery and keeps the app mounted', async () => {
    const previous = Object.getOwnPropertyDescriptor(navigator, 'connection');
    const link = Object.assign(new EventTarget(), { type: 'none' });
    Object.defineProperty(navigator, 'connection', { value: link, configurable: true });
    const sync = jest.fn(() => Promise.resolve());
    const connectivity = jest.fn();
    const profile = jest.fn(() => Promise.resolve());
    const location = jest.fn();
    const wrapper = shallow(<AppContainer
      isLogged lang="zh-CN" dir="ltr" displaySettings={{}}
      intl={{ formatMessage: descriptor => descriptor.defaultMessage }}
      getApiObjects={sync} updateConnectivity={connectivity}
      updateUserDataFromAPI={profile} updateLoggedUserLocation={location}
    />);
    try {
      const instance = wrapper.instance();
      expect(wrapper.prop('runtimeTier')).toBe(0);
      expect(connectivity).toHaveBeenCalledWith({ isConnected: false });
      expect(profile).not.toHaveBeenCalled();
      expect(sync).not.toHaveBeenCalled();
      link.type = '3g';
      link.dispatchEvent(new Event('change'));
      window.dispatchEvent(new Event('online'));
      await Promise.resolve();
      expect(wrapper.prop('runtimeTier')).toBe(1);
      expect(sync).toHaveBeenCalledTimes(1);
      expect(connectivity).toHaveBeenLastCalledWith({ isConnected: true });
      expect(profile).toHaveBeenCalledTimes(1);
      expect(location).not.toHaveBeenCalled();
      link.type = 'wifi';
      link.dispatchEvent(new Event('change'));
      expect(wrapper.prop('runtimeTier')).toBe(2);
      expect(wrapper.instance()).toBe(instance);
      expect(sync).toHaveBeenCalledTimes(1);
      expect(connectivity).toHaveBeenCalledTimes(2);
    } finally {
      wrapper.unmount();
      if (previous) Object.defineProperty(navigator, 'connection', previous);
      else delete navigator.connection;
    }
  });

  it('skips anonymous location lookup on mount when legacy services are disabled by default', () => {
    const updateUnloggedUserLocation = jest.fn();
    const updateLoggedUserLocation = jest.fn();
    const wrapper = shallow(
      <AppContainer
        isLogged={false}
        lang="zh-CN"
        dir="ltr"
        displaySettings={{}}
        intl={{ formatMessage: descriptor => descriptor.defaultMessage }}
        getApiObjects={jest.fn()}
        updateConnectivity={jest.fn()}
        updateUserDataFromAPI={jest.fn()}
        updateLoggedUserLocation={updateLoggedUserLocation}
        updateUnloggedUserLocation={updateUnloggedUserLocation}
      />
    );
    try {
      expect(updateUnloggedUserLocation).not.toHaveBeenCalled();
      expect(updateLoggedUserLocation).not.toHaveBeenCalled();
    } finally {
      wrapper.unmount();
    }
  });

  it('keeps the throttle across a remount (new instance)', () => {
    const getApiObjects = jest.fn(() => Promise.resolve());
    const firstMount = buildInstance({ getApiObjects });
    firstMount.handleDataRefresh('App started');

    const secondMount = buildInstance({ getApiObjects });
    secondMount.handleDataRefresh('App started');

    expect(getApiObjects).toHaveBeenCalledTimes(1);
  });

  it('skips sync when offline', () => {
    Object.defineProperty(window.navigator, 'onLine', {
      value: false,
      configurable: true
    });
    const getApiObjects = jest.fn();
    const instance = buildInstance({ getApiObjects });

    instance.handleDataRefresh('App started');

    expect(getApiObjects).not.toHaveBeenCalled();
  });

  it('skips sync when not logged in', () => {
    const getApiObjects = jest.fn();
    const instance = buildInstance({ isLogged: false, getApiObjects });

    instance.handleDataRefresh('App started');

    expect(getApiObjects).not.toHaveBeenCalled();
  });

  it('never syncs an authenticated browser while it is on the demo route', () => {
    setDemoModeOverride(true);
    const getApiObjects = jest.fn();
    const instance = buildInstance({ isLogged: true, getApiObjects });

    instance.handleDataRefresh('Demo opened');

    expect(getApiObjects).not.toHaveBeenCalled();
  });
});

describe('AppContainer service worker notifications', () => {
  const buildInstance = () => {
    const instance = new AppContainer();
    instance.props = {
      intl: {
        formatMessage: descriptor => descriptor.defaultMessage
      },
      showNotification: jest.fn()
    };
    return instance;
  };

  it('does not interrupt the communication board when another tab activates an update', () => {
    const instance = buildInstance();
    instance.handleNewContentAvailable();
    expect(instance.props.showNotification).not.toHaveBeenCalled();
  });

  it('offers the legacy refresh action outside the communication board', () => {
    const original = history.location.pathname;
    history.replace('/settings');
    try {
      const instance = buildInstance();
      instance.handleNewContentAvailable();
      expect(instance.props.showNotification).toHaveBeenCalledWith(
        'New content is available; please refresh.',
        'refresh'
      );
    } finally {
      history.replace(original);
    }
  });

  it('keeps updates silent while using the number listening tool', () => {
    const original = history.location.pathname;
    history.replace('/listen-numbers');
    try {
      const instance = buildInstance();
      instance.handleNewContentAvailable();
      expect(instance.props.showNotification).not.toHaveBeenCalled();
    } finally {
      history.replace(original);
    }
  });

  it('leaves refresh decisions to the version page in a channel build', () => {
    const original = process.env.REACT_APP_RELEASE_COMMIT;
    process.env.REACT_APP_RELEASE_COMMIT = 'a'.repeat(40);
    try {
      const instance = buildInstance();
      instance.handleNewContentAvailable();
      expect(instance.props.showNotification).not.toHaveBeenCalled();
    } finally {
      if (original === undefined) delete process.env.REACT_APP_RELEASE_COMMIT;
      else process.env.REACT_APP_RELEASE_COMMIT = original;
    }
  });

  it('announces when the application is cached for offline use', () => {
    const instance = buildInstance();

    instance.handleContentCached();

    expect(instance.props.showNotification).toHaveBeenCalledWith(
      'Content is cached for offline use.',
      'offlineReady'
    );
  });

  it('passes lifecycle readiness into the persistent App view', () => {
    const wrapper = shallow(
      <AppContainer
        dir="ltr"
        lang="zh-CN"
        intl={{ formatMessage: descriptor => descriptor.defaultMessage }}
        displaySettings={{}}
        getApiObjects={jest.fn()}
      />,
      { disableLifecycleMethods: true }
    );
    expect(wrapper.prop('offlineReadiness')).toEqual({ status: 'preparing' });
    wrapper.instance().handleOfflineReadinessChange({ status: 'ready' });
    expect(wrapper.prop('offlineReadiness')).toEqual({ status: 'ready' });
    wrapper.instance().handleOfflineReadinessChange({ status: 'error' });
    expect(wrapper.prop('offlineReadiness')).toEqual({ status: 'error' });
  });

  it('unsubscribes from worker lifecycle updates when the App unmounts', () => {
    const instance = buildInstance();
    instance.stopServiceWorkerUpdates = jest.fn();
    instance.componentWillUnmount();
    expect(instance.stopServiceWorkerUpdates).toHaveBeenCalledTimes(1);
  });
});
