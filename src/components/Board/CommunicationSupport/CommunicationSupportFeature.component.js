import React from 'react';
import PropTypes from 'prop-types';
import CommunicationSupportPanel from './CommunicationSupportPanel.container';
import {
  COMMUNICATION_SUPPORT_VARIANTS,
  TUYUJIA_COMMUNICATION_SUPPORT_COPY
} from '../../../common/communicationSupport/legacy';

export default function CommunicationSupportFeature({
  variant,
  demoMode,
  outputBarVisible,
  boardWorkspace,
  suggestionDock,
  onOverlayChange,
  pictogramOrdering,
  predictionConversationContext,
  onPictogramUsed,
  onRefreshPictogramOrdering,
  navigationMenu,
  onModeChange,
  onOpenGuide,
  receiverActive,
  managementRequested,
  managementInitialTab,
  onCloseManagement,
  onManagedPhraseAction,
  clarificationRequest,
  onOpenEmergency,
  emergencyActive
}) {
  if (variant === COMMUNICATION_SUPPORT_VARIANTS.tuyujia) {
    return (
      <CommunicationSupportPanel
        demoMode={demoMode}
        copyOverrides={TUYUJIA_COMMUNICATION_SUPPORT_COPY}
        initialMode="receive"
        simplified
        navigationMenu={navigationMenu}
        onModeChange={onModeChange}
        onOpenGuide={onOpenGuide}
        receiverActive={receiverActive}
        managementRequested={managementRequested}
        managementInitialTab={managementInitialTab}
        onCloseManagement={onCloseManagement}
        onManagedPhraseAction={onManagedPhraseAction}
        clarificationRequest={clarificationRequest}
        onOpenEmergency={onOpenEmergency}
        emergencyActive={emergencyActive}
        autoExpandOnOutput
        outputBarVisible={outputBarVisible}
        boardWorkspace={boardWorkspace}
        suggestionDock={suggestionDock}
        onOverlayChange={onOverlayChange}
        pictogramOrdering={pictogramOrdering}
        predictionConversationContext={predictionConversationContext}
        onPictogramUsed={onPictogramUsed}
        onRefreshPictogramOrdering={onRefreshPictogramOrdering}
      />
    );
  }

  return (
    <CommunicationSupportPanel
      demoMode={demoMode}
      pictogramOrdering={pictogramOrdering}
      onPictogramUsed={onPictogramUsed}
      onRefreshPictogramOrdering={onRefreshPictogramOrdering}
    />
  );
}

CommunicationSupportFeature.propTypes = {
  variant: PropTypes.oneOf(Object.values(COMMUNICATION_SUPPORT_VARIANTS)),
  demoMode: PropTypes.bool,
  outputBarVisible: PropTypes.bool,
  boardWorkspace: PropTypes.bool,
  suggestionDock: PropTypes.object,
  onOverlayChange: PropTypes.func,
  receiverActive: PropTypes.bool,
  managementRequested: PropTypes.bool,
  managementInitialTab: PropTypes.string,
  onCloseManagement: PropTypes.func,
  onManagedPhraseAction: PropTypes.func,
  clarificationRequest: PropTypes.object,
  onOpenEmergency: PropTypes.func,
  emergencyActive: PropTypes.bool,
  pictogramOrdering: PropTypes.object,
  predictionConversationContext: PropTypes.object,
  onPictogramUsed: PropTypes.func,
  onRefreshPictogramOrdering: PropTypes.func
};

CommunicationSupportFeature.defaultProps = {
  variant: COMMUNICATION_SUPPORT_VARIANTS.default,
  demoMode: false,
  outputBarVisible: false,
  pictogramOrdering: {},
  onPictogramUsed: () => {},
  onRefreshPictogramOrdering: () => {}
};
