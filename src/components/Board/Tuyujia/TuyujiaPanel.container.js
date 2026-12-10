import { getAuthenticatedCommunicationAccountId } from '../../../common/communicationSupport/scopedCommunicationStorage';
import { connect } from 'react-redux';
import { injectIntl } from 'react-intl';
import { changeOutput, switchBoard } from '../Board.actions';
import {
  cancelSpeech,
  speak
} from '../../../providers/SpeechProvider/SpeechProvider.actions';
import TuyujiaPanel from './TuyujiaPanel.component';

export const mapStateToProps = ({ board, app }, ownProps) => ({
  boards: board.boards || [],
  output: board.output || [],
  activeBoardId: board.activeBoardId,
  intl: ownProps.intl,
  isLogged: Boolean(app?.userData?.authToken),
  accountId: getAuthenticatedCommunicationAccountId(app?.userData)
});

const mapDispatchToProps = dispatch => ({
  onApplyOutput: nextOutput => dispatch(changeOutput(nextOutput)),
  onJumpBoard: boardId => dispatch(switchBoard(boardId)),
  onSpeak: (text, onend, options) => dispatch(speak(text, onend, options)),
  onCancelSpeech: () => dispatch(cancelSpeech())
});

export default connect(
  mapStateToProps,
  mapDispatchToProps
)(injectIntl(TuyujiaPanel));
