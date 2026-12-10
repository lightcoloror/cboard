import React from 'react';

import { PayPalScriptProvider } from '@paypal/react-paypal-js';
import { PAYPAL_CLIENT_ID } from '../../../constants';
import PropTypes from 'prop-types';
import { FormattedMessage } from 'react-intl';

import FullScreenDialog from '../../UI/FullScreenDialog';
import messages from './Subscribe.messages';
import './Subscribe.css';

import SubscriptionInfo from './SubscriptionInfo';
import SubscriptionPlans from './SubscriptionPlans';
import { CircularProgress } from '@material-ui/core';

const paypalOptions = {
  'client-id': PAYPAL_CLIENT_ID,
  currency: 'USD',
  vault: true,
  intent: 'subscription'
};

const propTypes = {
  /**
   * Callback fired when clicking the back button
   */
  onClose: PropTypes.func,
  /**
   * Callback fired when clicking the subscribe button
   */
  onSubscribe: PropTypes.func.isRequired,
  /**
   * flag for user
   */
  isLogged: PropTypes.bool.isRequired,
  /**
   * Handle refresh subscription
   */
  onRefreshSubscription: PropTypes.func,
  onSubscribeCancel: PropTypes.func.isRequired,
  onCancelSubscription: PropTypes.func.isRequired,
  cancelSubscriptionStatus: PropTypes.string.isRequired,
  updatingStatus: PropTypes.bool.isRequired,
  userId: PropTypes.string.isRequired
};

const defaultProps = {
  location: { country: null, countryCode: null }
};

const Subscribe = ({
  onClose,
  isLogged,
  onSubscribe,
  location: { country, countryCode },
  subscription,
  onRefreshSubscription,
  onSubscribeCancel,
  onPaypalApprove,
  onCancelSubscription,
  cancelSubscriptionStatus,
  updatingStatus,
  userId
}) => {
  return (
    <div className="Subscribe">
      <FullScreenDialog
        open
        title={<FormattedMessage {...messages.subscribe} />}
        onClose={onClose}
        // fullWidth
      >
        {updatingStatus ? (
          <div className="Subscribe__Loading__Container">
            <CircularProgress />
          </div>
        ) : !subscription.isSubscribed ? (
          <PayPalScriptProvider options={paypalOptions} deferLoading>
            <SubscriptionPlans
              subscription={subscription}
              onRefreshSubscription={onRefreshSubscription}
              isLogged={isLogged}
              onSubscribe={onSubscribe}
              onSubscribeCancel={onSubscribeCancel}
              onPaypalApprove={onPaypalApprove}
              userId={userId}
            />
          </PayPalScriptProvider>
        ) : (
          <SubscriptionInfo
            onRefreshSubscription={onRefreshSubscription}
            onCancelSubscription={onCancelSubscription}
            cancelSubscriptionStatus={cancelSubscriptionStatus}
          />
        )}
      </FullScreenDialog>
    </div>
  );
};

Subscribe.propTypes = propTypes;
Subscribe.defaultProps = defaultProps;

export default Subscribe;
