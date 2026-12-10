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
import { initializeAppInsights } from './appInsights';
import { isDemoMode, setDemoModeOverride } from './demoMode';
import { legacyServicesEnabled } from './legacyServices';
import { configureCareLocalAccount } from './common/communicationSupport/localData';
import { getAuthenticatedCommunicationAccountId } from './common/communicationSupport/scopedCommunicationStorage';

const demoMode = isDemoMode();
setDemoModeOverride(demoMode ? true : null);
if (legacyServicesEnabled && !demoMode) {
  initializeAppInsights();
}
const { persistor } = configureStore({}, { demoMode });
const store = getStore();
configureCareLocalAccount(() =>
  getAuthenticatedCommunicationAccountId(store.getState().app?.userData)
);
const dndOptions = {
  enableTouchEvents: true,
  enableMouseEvents: true,
  enableKeyboardEvents: true
};

const renderApp = () => {
  if (isCordova()) {
    initCordovaPlugins();
  }
  ReactDOM.render(
    <Provider store={store}>
      <PersistGate persistor={persistor}>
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
      </PersistGate>
    </Provider>,
    document.getElementById('root')
  );
};

isCordova() ? onCordovaReady(renderApp) : renderApp();
