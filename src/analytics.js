import { createMiddleware } from 'redux-beacon';
import GoogleAnalyticsGtag from '@redux-beacon/google-analytics-gtag';
import offlineWeb from '@redux-beacon/offline-web';
import { legacyServicesEnabled } from './legacyServices';
// import logger from '@redux-beacon/logger';

import boardEventsMap from './components/Board/Board.analytics';
import speechEventsMap from './providers/SpeechProvider/SpeechProvider.analytics';

const isConnected = state => state.app.isConnected;
const trackingId = process.env.REACT_APP_GA_TRACKING_ID || '';
const analyticsEnabled = legacyServicesEnabled && Boolean(trackingId);
const offlineStorage = analyticsEnabled ? offlineWeb(isConnected) : null;

const eventsMap = {
  ...boardEventsMap,
  ...speechEventsMap
};

const ga = analyticsEnabled ? GoogleAnalyticsGtag(trackingId) : null;

const gaMiddleware = analyticsEnabled
  ? createMiddleware(eventsMap, ga, {
      offlineStorage
    })
  : () => next => action => next(action);

export default gaMiddleware;
