import React, { Component } from 'react';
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
import PremiumRequiredModal from '../PremiumFeature/PremiumRequiredModal';
import OfflineNotificationModal from '../OfflineNotification';
import OfflineStatusBanner from '../OfflineNotification/OfflineStatusBanner.component';
import Notifications from '../Notifications';
import UndoSnackbar from '../Notifications/UndoSnackbar.component';
import ClientErrorTelemetryMount from './ClientErrorTelemetryMount';
import NotFound from '../NotFound';
import CareHome from '../Care/CareHome';
import './App.css';
import LoginRequiredModal from '../LoggedInFeature/LoginRequiredModal';

const Analytics = React.lazy(() => import(/* webpackChunkName: "analytics" */ '../Analytics'));
const Settings = React.lazy(() => import(/* webpackChunkName: "settings" */ '../Settings'));
const Care = React.lazy(() => import(/* webpackChunkName: "care" */ '../Care/Care'));
const AuthScreen = React.lazy(() => import(/* webpackChunkName: "auth" */ '../AuthScreen/AuthScreen.component'));
const Activate = React.lazy(() => import(/* webpackChunkName: "auth" */ '../Account/Activate'));
const ChangePassword = React.lazy(() => import(/* webpackChunkName: "auth" */ '../Account/ChangePassword'));
const ListenNumbersPage = React.lazy(() =>
  import(/* webpackChunkName: "listen-numbers" */ '../ListenNumbers/ListenNumbersPage.component')
);

const LazyAuthScreen = props => (
  <React.Suspense fallback={<p role="status">正在加载…</p>}>
    <AuthScreen {...props} />
  </React.Suspense>
);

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
    runtimeTier: PropTypes.number,
    offlineReadiness: PropTypes.shape({
      status: PropTypes.oneOf(['preparing', 'ready', 'error', 'unavailable'])
    })
  };

  render() {
    const {
      lang,
      dir,
      isLogged,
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
        data-runtime-tier={this.props.runtimeTier}
        className={classNames('App', {
          'is-dark': dark,
          'is-demo': demoMode,
          'has-filing': process.env.REACT_APP_CARE_COLLABORATION === 'true'
        })}
      >
        <Helmet>
          <html lang={lang} dir={dir} />
        </Helmet>

        <ClientErrorTelemetryMount />
        <Notifications />
        <UndoSnackbar />
        {demoMode && (
          <div className="App__demoBanner" role="status">
            <strong>演示模式</strong>
            <span>数据只保留在当前页面，刷新后会清空</span>
            <a href="/">了解完整版</a>
          </div>
        )}
        <OfflineStatusBanner demoMode={demoMode} />
        <div className="App__content">
          <ListenNumbersProvider>
            <Switch>
              <Route
                path="/demo"
                render={props => demoMode ? <BoardContainer {...props} demoMode /> : null}
              />
              {demoMode && <Route render={props => <BoardContainer {...props} demoMode />} />}

              <RedirectIfLogged
                component={LazyAuthScreen}
                isLogged={isLogged}
                path="/login-signup"
                to="/"
              />
              <Route
                path="/settings"
                render={props => (
                  <React.Suspense fallback={<p role="status">正在加载设置…</p>}>
                    <Settings {...props} />
                  </React.Suspense>
                )}
              />
              <Route
                path="/care"
                render={props => (
                  <React.Suspense fallback={<p role="status">正在加载照护协作…</p>}>
                    <Care {...props} />
                  </React.Suspense>
                )}
              />
              <Route
                exact
                path="/listen-numbers"
                render={props => (
                  <React.Suspense fallback={<p role="status">正在加载听数工具…</p>}>
                    <ListenNumbersPage {...props} />
                  </React.Suspense>
                )}
              />
              <Route path="/analytics" render={() => (
                <React.Suspense fallback={<p role="status">正在加载使用统计…</p>}>
                  <Analytics />
                </React.Suspense>
              )} />
              <Route
                path="/activate/:url"
                render={props => (
                  <React.Suspense fallback={<p role="status">正在加载…</p>}>
                    <Activate {...props} />
                  </React.Suspense>
                )}
              />
              <Route
                path="/reset/:userid/:url"
                render={props => (
                  <React.Suspense fallback={<p role="status">正在加载…</p>}>
                    <ChangePassword {...props} />
                  </React.Suspense>
                )}
              />

              <Redirect exact from="/board" to="/" />
              <Route
                exact
                path={['/native-board', '/native-board/:id']}
                render={routeProps => (
                  <BoardContainer
                    {...routeProps}
                    demoMode={demoMode}
                    careReturnPath={
                      (isLogged ||
                        localStorage.getItem('care-offline-selection-v1')) &&
                      process.env.REACT_APP_CARE_COLLABORATION === 'true'
                        ? '/'
                        : ''
                    }
                  />
                )}
              />
              <Route
                exact
                path={['/', '/board/:id']}
                render={routeProps => {
                  if (demoMode) {
                    return <BoardContainer {...routeProps} demoMode />;
                  }
                  if (
                    (isLogged ||
                      localStorage.getItem('care-offline-selection-v1')) &&
                    process.env.REACT_APP_CARE_COLLABORATION === 'true'
                  )
                    return <CareHome {...routeProps} />;
                  // Account access remains on /login-signup. A new guest can
                  // communicate immediately, including without reading a prompt.
                  return <BoardContainer {...routeProps} />;
                }}
              />
              <Route component={NotFound} />
            </Switch>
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
        {!demoMode && legacyServicesEnabled && <PremiumRequiredModal />}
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
