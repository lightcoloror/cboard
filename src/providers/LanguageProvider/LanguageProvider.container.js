import React, { Component } from 'react';
import PropTypes from 'prop-types';
import { connect } from 'react-redux';
import { IntlProvider } from 'react-intl';

import { DEFAULT_LANG } from '../../components/App/App.constants';
import { changeLang, setLangs } from './LanguageProvider.actions';
import { showNotification } from '../../components/Notifications/Notifications.actions';
import fallbackMessages from '../../translations/en-US.json';
import { importTranslation } from '../../i18n';

export class LanguageProvider extends Component {
  static propTypes = {
    /**
     * Active language
     */
    lang: PropTypes.string.isRequired,
    /**
     * Platform supported languages
     */
    platformLangs: PropTypes.array,
    children: PropTypes.node.isRequired
  };

  static defaultProps = {
    platformLangs: []
  };

  state = {
    messages: null,
    messagesLang: null,
    fallback: false
  };

  translationRequest = 0;

  componentDidMount() {
    const { lang } = this.props;

    if (lang) {
      this.fetchMessages(lang);
    } else {
      this.fetchMessages(DEFAULT_LANG);
    }
  }

  componentDidUpdate(prevProps) {
    if (prevProps.lang !== this.props.lang) {
      this.fetchMessages(this.props.lang);
    }
  }

  componentWillUnmount() {
    this.translationRequest += 1;
  }

  fetchMessages(lang) {
    const requestedLang = lang || DEFAULT_LANG;
    const request = ++this.translationRequest;
    const isCurrent = () =>
      request === this.translationRequest &&
      requestedLang === (this.props.lang || DEFAULT_LANG);
    const {
      platformLangs,
      changeLang,
      setLangs,
      showNotification
    } = this.props;

    //reset state. This is necessary due that messages is a file import
    this.setState({ messages: null, messagesLang: null });

    importTranslation(requestedLang)
      .then(messages => {
        if (isCurrent()) {
          this.setState({ messages, messagesLang: requestedLang, fallback: false });
        }
      })
      .catch(() => {
        if (!isCurrent()) return;
        this.setState({ fallback: true });
        if (!platformLangs.includes(DEFAULT_LANG)) {
          setLangs([...platformLangs, DEFAULT_LANG]);
        }
        if (requestedLang !== DEFAULT_LANG) changeLang(DEFAULT_LANG);
        showNotification(`A ${requestedLang} translation was not found!.
          Go to Settings if you want to change language.`);
      });
  }

  render() {
    const { lang, children } = this.props;

    const activeLang = lang || DEFAULT_LANG;
    const loaded = this.state.messagesLang === activeLang;
    if (!loaded && !this.state.fallback) return null;
    const locale = (loaded ? activeLang : DEFAULT_LANG).slice(0, 2);
    const messages = loaded ? this.state.messages : fallbackMessages;

    return (
      <IntlProvider locale={locale} key={locale} messages={messages}>
        {React.Children.only(children)}
      </IntlProvider>
    );
  }
}

const mapStateToProps = state => ({
  lang: state.language.lang,
  platformLangs: state.speech.langs
});

const mapDispatchToProps = {
  changeLang,
  setLangs,
  showNotification
};

export default connect(
  mapStateToProps,
  mapDispatchToProps
)(LanguageProvider);
