import React, { Fragment } from 'react';
import { Route, Switch, Redirect } from 'react-router-dom';
import { legacyServicesEnabled } from '../../legacyServices';

import Settings from './Settings.container';
import People from './People';
import Subscribe from './Subscribe';
import Speech from './Speech';
import Export from './Export';
import Import from './Import';
import Display from './Display';
import About from './About';
import Scanning from './Scanning';
import Navigation from './Navigation';
import Help from './Help';
import CommunicationSupport from './CommunicationSupport';
import Tuyujia from './Tuyujia';
import ReleaseChannelSettings from './Tuyujia/ReleaseChannel.component';
import { RELEASE_SETTINGS_PATH } from './Tuyujia/releaseChannel';
import { COMMUNICATION_SUPPORT_ROUTE_SEGMENTS } from '../../common/communicationSupport/legacy';

const SettingsWrapper = ({ match }) => (
  <Fragment>
    <Route exact component={Settings} />
    <Switch>
      <Route path={`${match.url}/people`} component={People} />
      <Route
        path={`${match.url}/subscribe`}
        render={props =>
          legacyServicesEnabled ? (
            <Subscribe {...props} />
          ) : (
            <Redirect to="/care" />
          )
        }
      />
      <Route
        path={`${match.url}/language`}
        render={() => <Redirect to="/settings" />}
      />
      <Route path={`${match.url}/speech`} component={Speech} />
      <Route path={`${match.url}/export`} component={Export} />
      <Route path={`${match.url}/import`} component={Import} />
      <Route path={`${match.url}/display`} component={Display} />
      <Route path={`${match.url}/about`} component={About} />
      <Route path={`${match.url}/help`} component={Help} />
      <Route path={`${match.url}/scanning`} component={Scanning} />
      <Route path={`${match.url}/navigation`} component={Navigation} />
      <Route
        path={`${match.url}/symbols`}
        render={() => <Redirect to="/settings" />}
      />
      <Route exact path={RELEASE_SETTINGS_PATH} component={ReleaseChannelSettings} />
      <Route
        path={`${match.url}/${COMMUNICATION_SUPPORT_ROUTE_SEGMENTS.default}`}
        render={props =>
          legacyServicesEnabled ? (
            <CommunicationSupport {...props} />
          ) : (
            <Redirect to="/care" />
          )
        }
      />
      <Route
        path={`${match.url}/${COMMUNICATION_SUPPORT_ROUTE_SEGMENTS.tuyujia}`}
        render={props =>
          legacyServicesEnabled ? (
            <Tuyujia {...props} />
          ) : (
            <Redirect to="/care" />
          )
        }
      />
    </Switch>
  </Fragment>
);

export default SettingsWrapper;
