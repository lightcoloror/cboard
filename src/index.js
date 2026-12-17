import React from 'react';
import ReactDOM from 'react-dom';
import 'fontsource-roboto';
import { Provider } from 'react-redux';
import { Route } from 'react-router-dom';
import PlatformRouter from './PlatformRouter';
import { TouchBackend } from 'react-dnd-touch-backend';
import { DndProvider } from 'react-dnd';
import { PersistGate } from 'redux-persist/es/integration/react';
import { PayPalScriptProvider } from '@paypal/react-paypal-js';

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
import { initializeAppInsights } from './appInsights';
import { isDemoMode, setDemoModeOverride } from './demoMode';
import { legacyServicesEnabled } from './legacyServices';
import { installBrowserAudioOutbox } from './common/communicationSupport/browserAudioOutbox';
import { clearReleaseRefreshParam } from './components/Settings/Tuyujia/releaseChannel';

clearReleaseRefreshParam();

const demoMode = isDemoMode();
setDemoModeOverride(demoMode ? true : null);
if (!demoMode) {
  initializeAppInsights();
}
const { persistor } = configureStore({}, { demoMode });
const store = getStore();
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

const renderApp = () => {
  if (isCordova()) {
    initCordovaPlugins();
  }
  ReactDOM.render(
    <Provider store={store}>
      <PersistGate persistor={persistor}>
        <PayPalScriptProvider
          options={paypalOptions}
          deferLoading={!legacyServicesEnabled}
        >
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
        </PayPalScriptProvider>
      </PersistGate>
    </Provider>,
    document.getElementById('root')
  );
};

isCordova() ? onCordovaReady(renderApp) : renderApp();
