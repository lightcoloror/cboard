import React from 'react';
import PropTypes from 'prop-types';
import { connect } from 'react-redux';
import { intlShape, injectIntl } from 'react-intl';
import PrintBoardButton from './PrintBoardButton.component';
import PrintBoardDialog from './PrintBoardDialog.component';
import messages from './PrintBoardButton.messages';
import { showNotification } from '../../Notifications/Notifications.actions';
import { MEDIUM_FONT_SIZE } from '../../Settings/Export/Export.constants';

export class PrintBoardButtonContainer extends React.Component {
  constructor(props) {
    super(props);

    this.state = {
      openDialog: false,
      loading: false
    };
  }

  getExportHelpers() {
    if (!this.exportHelpers) {
      this.exportHelpers = import('../../Settings/Export/Export.helpers');
    }
    return this.exportHelpers;
  }

  openPrintBoardDialog(event) {
    if (event && typeof event.stopPropagation === 'function') {
      event.stopPropagation();
    }
    this.setState({ openDialog: true });
  }

  closePrintBoardDialog() {
    if (typeof this.props.open !== 'boolean') this.setState({ openDialog: false });
    if (typeof this.props.onClose === 'function') {
      this.props.onClose();
    }
  }

  async onPrintEmergency() {
    const { intl, showNotification } = this.props;
    this.setState({ loading: true });
    try {
      const { printEmergencySheet } = await import('../../Settings/Export/emergencyPrint');
      await printEmergencySheet(intl);
    } catch (error) {
      showNotification('无法准备应急单页，请检查浏览器打印权限及可用图卡后重试');
    } finally {
      this.setState({ loading: false });
    }
  }

  async onPrintCurrentBoard() {
    this.setState({ loading: true });
    const { board, boardData, intl, showNotification } = this.props;
    const currentBoard =
      board ||
      (boardData &&
        Array.isArray(boardData.boards) &&
        boardData.boards.find(item => item.id === boardData.activeBoardId));

    if (!currentBoard) {
      showNotification('找不到当前图板，无法打印');
      this.setState({ loading: false });
      return;
    }

    try {
      const { pdfExportAdapter } = await this.getExportHelpers();
      await pdfExportAdapter([currentBoard], MEDIUM_FONT_SIZE, intl);
      this.setState({ loading: false });
      showNotification('已请求打印，可在打印窗口选择另存为 PDF');
    } catch (err) {
      showNotification('无法打开打印窗口，请检查浏览器打印权限后重试');
      this.setState({ loading: false });
    }
  }

  render() {
    const { intl, hideTrigger, open, onClose, board, boardData, showNotification, ...buttonProps } = this.props;
    const label = intl.formatMessage(messages.printBoard);
    const isDialogOpen = typeof open === 'boolean' ? open : this.state.openDialog;
    return (
      <div>
        {!hideTrigger && (
          <PrintBoardButton
            label={label}
            onClick={this.openPrintBoardDialog.bind(this)}
            {...buttonProps}
          />
        )}

        <PrintBoardDialog
          title={label}
          loading={this.state.loading}
          open={isDialogOpen}
          onClose={this.closePrintBoardDialog.bind(this)}
          onPrintEmergency={this.onPrintEmergency.bind(this)}
          onPrintCurrentBoard={this.onPrintCurrentBoard.bind(this)}
        />
      </div>
    );
  }
}

PrintBoardButtonContainer.propTypes = {
  intl: intlShape.isRequired,
  board: PropTypes.object,
  boardData: PropTypes.object,
  disabled: PropTypes.bool,
  hideTrigger: PropTypes.bool,
  open: PropTypes.bool,
  onClose: PropTypes.func
};

const mapStateToProps = state => ({
  boardData: state.board
});

const mapDispatchToProps = {
  showNotification
};

export default connect(
  mapStateToProps,
  mapDispatchToProps
)(injectIntl(PrintBoardButtonContainer));
