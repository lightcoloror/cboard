import React, { PureComponent, Fragment } from 'react';
import PropTypes from 'prop-types';
import { FormattedMessage } from 'react-intl';
import { Link } from 'react-router-dom';
import List from '@material-ui/core/List';
import ListItem from '@material-ui/core/ListItem';
import ListItemIcon from '@material-ui/core/ListItemIcon';
import ListItemText from '@material-ui/core/ListItemText';
import ListItemSecondaryAction from '@material-ui/core/ListItemSecondaryAction';
import Divider from '@material-ui/core/Divider';
import { isAndroid, isIOS } from '../../cordova-util';

import './Settings.css';

export class SettingsSection extends PureComponent {
  static propTypes = {
    settings: PropTypes.array,
    children: PropTypes.node,
    sectionId: PropTypes.string,
    testId: PropTypes.string
  };

  static defaultProps = {
    settings: [],
    children: null,
    sectionId: undefined,
    testId: undefined
  };

  render() {
    const { subheader, settings, children, sectionId, testId } = this.props;
    const renderList = items => items.length > 0 && (
        <List>
          {items
            .filter(item =>
              (isAndroid() || isIOS()) && item.text.defaultMessage === 'Donate'
                ? false
                : true
            )
            .map((item, index, newSettings) => {
              const listItemProps = {
                button: true,
                onClick: item.onClick
              };

              if (item.testId) {
                listItemProps['data-testid'] = item.testId;
              }

              if (item.url) {
                listItemProps.component = Link;
                listItemProps.to = item.url;
              }

              return (
                <Fragment key={index}>
                  <ListItem {...listItemProps}>
                    <div
                      className="Settings__Item__Container"
                      id={item.text.defaultMessage}
                    >
                      <ListItemIcon>{item.icon}</ListItemIcon>
                      <ListItemText
                        primary={<FormattedMessage {...item.text} />}
                        secondary={item.secondary}
                      />
                    </div>
                    {item.rightContent && (
                      <ListItemSecondaryAction className="Settings__section--secondaryAction">
                        {item.rightContent}
                      </ListItemSecondaryAction>
                    )}
                  </ListItem>

                  {index !== newSettings.length - 1 && (
                    <Divider variant="inset" />
                  )}
                </Fragment>
              );
            })}
        </List>
    );
    const boards = sectionId === 'settings-section-boards';
    const display = sectionId === 'settings-section-display';
    return (
      <section id={sectionId} tabIndex={-1} data-testid={testId} className="Settings__section">
        <header className="Settings__heading">
          <h2><FormattedMessage {...subheader} /></h2>
          {this.props.previews}
        </header>
        <div className="Settings__cards">
          {boards ? <>
            {renderList(settings.filter(item => !item.url))}
            {renderList(settings.filter(item => item.url))}
          </> : !display && renderList(settings)}
          {children}
          {display && renderList(settings)}
        </div>
      </section>
    );
  }
}

export default SettingsSection;
