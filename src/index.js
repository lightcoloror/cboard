import React from 'react';
import ReactDOM from 'react-dom';
import 'fontsource-roboto';
import { Provider } from 'react-redux';
import { Route } from 'react-router-dom';
import PlatformRouter from './PlatformRouter';
import { TouchBackend } from 'react-dnd-touch-backend';
import { DndProvider } from 'react-dnd';
import { PersistGate } from 'redux-persist/es/integration/react';

import App from './components/App';
import { isCordova, onCordovaReady, initCordovaPlugins } from './cordova-util';
import './index.css';
import './polyfills';
import './env';
import LanguageProvider from './providers/LanguageProvider';
import SpeechProvider from './providers/SpeechProvider';
import ThemeProvider from './providers/ThemeProvider';
import configureStore, { getStore } from './store';
import SubscriptionProvider from './providers/SubscriptionProvider';
import { API_URL, PAYPAL_CLIENT_ID } from './constants';
import history from './history';
import { crossesDemoBoundary, isDemoMode, setDemoModeOverride } from './demoMode';
import { legacyServicesEnabled } from './legacyServices';
import { readStorageStatus } from './common/communicationSupport/storagePersistence';
import { installBrowserAudioOutbox } from './common/communicationSupport/browserAudioOutbox';
import { clearReleaseRefreshParam } from './components/Settings/Tuyujia/releaseChannel';

import ErrorBoundary from './ErrorBoundary';
import StartupLoading from './StartupLoading';
import { installGlobalErrorListeners } from './common/communicationSupport/clientErrorTelemetry';

import { configureBrowserLocalWipe, isBrowserLocalWipePage } from './common/communicationSupport/browserLocalDeviceData';

function startApplication() {
  installGlobalErrorListeners();
  clearReleaseRefreshParam();

  const demoMode = isDemoMode();
  setDemoModeOverride(demoMode);
  history.listen(({ pathname }) => {
    if (crossesDemoBoundary(pathname, demoMode)) window.location.reload();
  });
  if (!demoMode) void readStorageStatus();
  const { persistor, isRootUnavailable } = configureStore({}, { demoMode });
  const store = getStore();
  configureBrowserLocalWipe(persistor);
  if (!isCordova())
    installBrowserAudioOutbox({
      window,
      document,
      store,
      persistor,
      apiUrl: API_URL
    });
  const dndOptions = {
    enableTouchEvents: true,
    enableMouseEvents: true,
    enableKeyboardEvents: true
  };

  // PayPal configuration
  const paypalOptions = {
    'client-id': PAYPAL_CLIENT_ID,
    currency: 'USD',
    vault: true,
    intent: 'subscription'
  };

  function LocalBoardWarning() {
    if (!isRootUnavailable()) return null;
    return (
      <div className="LocalBoardWarning" role="alert">
        原图板暂时读不出来，已暂停保存。可先用默认图板沟通，请保留输入后重新打开。
      </div>
    );
  }

  const OptionalPayPalProvider = ({ children }) => {
    if (!legacyServicesEnabled || !PAYPAL_CLIENT_ID) return children;
    const { PayPalScriptProvider } = require('@paypal/react-paypal-js');
    return (
      <PayPalScriptProvider options={paypalOptions}>
        {children}
      </PayPalScriptProvider>
    );
  };

  const renderApp = () => {
    if (isCordova()) {
      initCordovaPlugins();
    }
    ReactDOM.render(
      <ErrorBoundary>
        <Provider store={store}>
          <PersistGate loading={<StartupLoading />} persistor={persistor}>
            <LocalBoardWarning />
            <OptionalPayPalProvider>
              <SpeechProvider>
                <LanguageProvider>
                  <ThemeProvider>
                    <SubscriptionProvider>
                      <PlatformRouter>
                        <DndProvider backend={TouchBackend} options={dndOptions}>
                          <Route path="/" component={App} />
                        </DndProvider>
                      </PlatformRouter>
                    </SubscriptionProvider>
                  </ThemeProvider>
                </LanguageProvider>
              </SpeechProvider>
            </OptionalPayPalProvider>
          </PersistGate>
        </Provider>
      </ErrorBoundary>,
      document.getElementById('root')
    );
  };

  isCordova() ? onCordovaReady(renderApp) : renderApp();
}

if (!isCordova() && isBrowserLocalWipePage()) {
  import('./common/communicationSupport/browserLocalWipePage')
    .then(module => module.renderLocalWipePage())
    .catch(() => {
      document.getElementById('root').textContent = '暂时无法加载清除工具，请重新打开后重试。';
    });
} else {
  startApplication();
}
