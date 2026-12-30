import React from 'react';
import PropTypes from 'prop-types';
import ChevronLeftIcon from '@material-ui/icons/ChevronLeft';
import FirstPageIcon from '@material-ui/icons/FirstPage';

import './NavigationButtons.css';

const NavigationButtons = ({
  active,
  navHistory,
  previousBoard,
  toRootBoard,
  isSaving,
  isNavigationButtonsOnTheSide
}) => {
  if (!active) {
    return null;
  }
  const classPreviousBoardButton = isNavigationButtonsOnTheSide
    ? `SideNavigationButton SideButtonPreviousBoard ${
        !isSaving && navHistory.length > 1 ? '' : 'disable'
      }`
    : `NavigationButton right`;

  const classToRootBoardButton = isNavigationButtonsOnTheSide
    ? `SideNavigationButton SideButtonToRootBoard ${
        !isSaving && navHistory.length > 2 ? '' : 'disable'
      }`
    : 'NavigationButton left';

  return (
    <React.Fragment>
      <div
        className={
          isNavigationButtonsOnTheSide ? `SideNavigationButtonsContainer` : ''
        }
      >
        {(navHistory.length > 2 || isNavigationButtonsOnTheSide) && (
          <div className={classToRootBoardButton}>
            <button
              type="button"
              aria-label="回到首页图板"
              onClick={toRootBoard}
            >
              <FirstPageIcon aria-hidden="true" />
              <span className="NavigationButton__label">首页</span>
            </button>
          </div>
        )}
        {(navHistory.length > 1 || isNavigationButtonsOnTheSide) && (
          <div className={classPreviousBoardButton}>
            <button
              type="button"
              aria-label="返回上一级"
              onClick={previousBoard}
            >
              <ChevronLeftIcon aria-hidden="true" />
              <span className="NavigationButton__label">上一级</span>
            </button>
          </div>
        )}
      </div>
    </React.Fragment>
  );
};

NavigationButtons.propTypes = {
  active: PropTypes.bool,
  navHistory: PropTypes.arrayOf(PropTypes.string),
  previousBoard: PropTypes.func,
  toRootBoard: PropTypes.func,
  isSaving: PropTypes.bool,
  isNavigationButtonsOnTheSide: PropTypes.bool
};

export default NavigationButtons;
