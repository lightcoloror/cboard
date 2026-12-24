import React, { PureComponent } from 'react';
import PropTypes from 'prop-types';
import classNames from 'classnames';
import { withStyles } from '@material-ui/core/styles';
import { Scannable } from 'react-scannable';

import './Scroll.css';

export class Scroll extends PureComponent {
  static propTypes = {
    /**
     * @ignore
     */
    theme: PropTypes.object,
    className: PropTypes.string
  };

  render() {
    const {
      children,
      className,
      style,
      theme: { direction },
      scrollContainerReference,
      ...other
    } = this.props;

    return (
      <Scannable>
        <div
          className={classNames('Scroll__container', className)}
          style={{ ...style, direction }}
          ref={scrollContainerReference}
          {...other}
        >
          {children}
        </div>
      </Scannable>
    );
  }
}

export default withStyles(null, { withTheme: true })(Scroll);
