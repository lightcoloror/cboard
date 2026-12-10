import React, { Component, Suspense } from 'react';
import { legacyServicesEnabled } from '../../legacyServices';
import PropTypes from 'prop-types';
import Helmet from 'react-helmet';
import { Route, Switch, Redirect } from 'react-router-dom';
import classNames from 'classnames';
import { FormattedMessage } from 'react-intl';
import messages from './App.messages';

import { RedirectIfLogged } from '../AuthScreen/Auth.helpers';
import BoardContainer from '../Board';
import { ListenNumbersProvider } from '../ListenNumbers/ListenNumbersContext';
import ListenNumbersPage from '../ListenNumbers/ListenNumbersPage.component';
import OfflineNotificationModal from '../OfflineNotification';
import Notifications from '../Notifications';
import NotFound from '../NotFound';
import './App.css';
import LoginRequiredModal from '../LoggedInFeature/LoginRequiredModal';

const Activate = React.lazy(() => import('../Account/Activate'));
const ChangePassword = React.lazy(() => import('../Account/ChangePassword'));
const OAuthLogin = React.lazy(() => import('../Account/OAuthLogin'));
const AuthScreen = React.lazy(() => import('../AuthScreen'));
const PremiumRequiredModal = React.lazy(() =>
  import('../PremiumFeature/PremiumRequiredModal')
);
const Settings = React.lazy(() => import('../Settings'));
const Care = React.lazy(() => import('../Care/Care'));
const CareHome = React.lazy(() => import('../Care/CareHome'));
const WelcomeScreen = React.lazy(() => import('../WelcomeScreen'));
const Analytics = React.lazy(() => import('../Analytics'));

export class App extends Component {
  static propTypes = {
    /**
     * App language direction
     */
    dir: PropTypes.string.isRequired,
    /**
     * If 'true', user first visit
     */
    isFirstVisit: PropTypes.bool,
    /**
     * If 'true', user is logged in
     */
    isLogged: PropTypes.bool,
    userId: PropTypes.string,
    /**
     * If 'true', user is downloading a new lang
     */
    isDownloadingLang: PropTypes.bool,
    /**
     * App language
     */
    lang: PropTypes.string.isRequired,
    /**
     * If 'true', dark mode is enabled
     */
    dark: PropTypes.bool,
    /**
     * If 'true', run the isolated no-login product demo
     */
    demoMode: PropTypes.bool,
    offlineReadiness: PropTypes.shape({
      status: PropTypes.oneOf(['preparing', 'ready', 'error', 'unavailable'])
    })
  };

  render() {
    const {
      lang,
      dir,
      isFirstVisit,
      isLogged,
      userId,
      dark,
      isDownloadingLang,
      demoMode,
      offlineReadiness
    } = this.props;
    const offlineStatus =
      (offlineReadiness && offlineReadiness.status) || 'preparing';
    const offlineMessage = {
      preparing: messages.offlinePreparing,
      ready: messages.offlineReady,
      error: messages.offlineError,
      unavailable: messages.offlineUnavailable
    }[offlineStatus];

    return (
      <div
        className={classNames('App', {
          'is-dark': dark,
          'is-demo': demoMode,
          'has-filing': process.env.REACT_APP_CARE_COLLABORATION === 'true'
        })}
      >
        <Helmet>
          <html lang={lang} dir={dir} />
        </Helmet>

        <Notifications />
        {demoMode && (
          <div className="App__demoBanner" role="status">
            <strong>演示模式</strong>
            <span>数据只保留在当前页面，刷新后会清空</span>
            <a href="/">了解完整版</a>
          </div>
        )}
        <div className="App__content">
          <ListenNumbersProvider
            accountId={isLogged && !demoMode ? userId : ''}
          >
            <Suspense fallback={null}>
              <Switch>
                <RedirectIfLogged
                  component={AuthScreen}
                  isLogged={isLogged}
                  path="/login-signup"
                  to="/"
                />
                <Route path="/settings" component={Settings} />
                <Route path="/care" component={Care} />
                <Route
                  exact
                  path="/listen-numbers"
                  component={ListenNumbersPage}
                />
                <Route path="/analytics" component={Analytics} />
                <Route path="/activate/:url" component={Activate} />
                <Route path="/reset/:userid/:url" component={ChangePassword} />
                <Route path="/login/:type/callback" component={OAuthLogin} />
                <Route
                  exact
                  path="/demo"
                  render={routeProps => (
                    <BoardContainer {...routeProps} demoMode />
                  )}
                />
                <Route
                  path="/board/:id"
                  render={props =>
                    isLogged &&
                    process.env.REACT_APP_CARE_COLLABORATION === 'true' ? (
                      <CareHome {...props} />
                    ) : (
                      <BoardContainer {...props} />
                    )
                  }
                />
                {isDownloadingLang && (
                  <Route exact path={'/'}>
                    <Redirect to={'/settings/language'} />
                  </Route>
                )}
                <Route
                  exact
                  path="/"
                  render={routeProps => {
                    if (demoMode) {
                      return <BoardContainer {...routeProps} demoMode />;
                    }
                    if (!legacyServicesEnabled) {
                      return <BoardContainer {...routeProps} />;
                    }
                    if (
                      (isLogged ||
                        localStorage.getItem('care-offline-selection-v1')) &&
                      process.env.REACT_APP_CARE_COLLABORATION === 'true'
                    )
                      return <CareHome {...routeProps} />;
                    const RootComponent =
                      legacyServicesEnabled && isFirstVisit && !isLogged
                        ? WelcomeScreen
                        : BoardContainer;
                    return <RootComponent {...routeProps} />;
                  }}
                />
                <Route component={NotFound} />
              </Switch>
            </Suspense>
          </ListenNumbersProvider>
        </div>
        {process.env.REACT_APP_CARE_COLLABORATION === 'true' && !demoMode && (
          <div
            className="App__offlineStatus"
            role="status"
            aria-live="polite"
            data-offline-status={offlineStatus}
          >
            <FormattedMessage {...offlineMessage} />
          </div>
        )}
        {process.env.REACT_APP_CARE_COLLABORATION === 'true' && (
          <footer className="App__filing" aria-label="网站备案信息">
            <a
              href="https://beian.miit.gov.cn/"
              target="_blank"
              rel="noopener noreferrer"
            >
              粤ICP备2026141465号-1
            </a>
            <a
              href="https://beian.mps.gov.cn/#/query/webSearch?code=44060602003657"
              target="_blank"
              rel="noopener noreferrer"
              className="App__policeFiling"
            >
              <img
                src="/police-filing.png"
                width="20"
                height="22"
                alt="公安备案图标"
              />
              <span>粤公网安备44060602003657号</span>
            </a>
          </footer>
        )}
        {!demoMode && legacyServicesEnabled && (
          <Suspense fallback={null}>
            <PremiumRequiredModal />
          </Suspense>
        )}
        {!demoMode && <LoginRequiredModal />}
        <OfflineNotificationModal />
      </div>
    );
  }
}

App.defaultProps = {
  demoMode: false
};

export default App;
