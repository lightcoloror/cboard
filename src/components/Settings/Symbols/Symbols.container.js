import React, { PureComponent } from 'react';

import PropTypes from 'prop-types';
import { connect } from 'react-redux';
import { injectIntl, intlShape } from 'react-intl';
import { readFile } from '../../../idb/arasaac/jszip';
import { getArasaacDB, clearArasaacDB } from '../../../idb/arasaac/arasaacdb';

import Symbols from './Symbols.component';
import DeleteArasaacDialog from './DeleteArasaacDialog';
import { updateSymbolsSettings } from '../../App/App.actions';

export class SymbolsContainer extends PureComponent {
  static propTypes = {
    intl: intlShape.isRequired
  };

  constructor(props) {
    super(props);
    this.state = {
      arasaacProcess: '',
      openDeleteArasaacDialog: false,
      isDeleting: false
    };
  }

  handleOpenDialogs = dialog => {
    if (dialog.openDeleteArasaacDialog) {
      this.setState({
        ...this.state,
        openDeleteArasaacDialog: true
      });
    }
  };

  handleCloseDialogs = () => {
    this.setState({
      ...this.state,
      openDeleteArasaacDialog: false
    });
  };

  handleDeleteDialogAcepted = async () => {
    this.setState({
      isDeleting: true
    });
    try {
      await clearArasaacDB();
    } catch (err) {
      console.error(err.message);
    }

    this.props.updateSymbolsSettings({
      ...this.props.symbolsSettings,
      arasaacActive: false
    });

    this.setState({
      openDeleteArasaacDialog: false,
      isDeleting: false
    });
  };

  handleCompleted = async file => {
    this.setState({
      ...this.state,
      arasaacProcess: 'doing'
    });
    try {
      const content = await readFile(file);
      if (!content.symbols.length) throw new Error('No symbols found in archive');
      const arasaacDB = await getArasaacDB();
      await arasaacDB.importContent(content);
      await arasaacDB.initTextStore(this.props.lang.slice(0, 2));
      this.props.updateSymbolsSettings({
        ...this.props.symbolsSettings,
        arasaacActive: true
      });
      this.setState({
        ...this.state,
        arasaacProcess: 'done'
      });
    } catch (err) {
      console.error(err.message);
      this.setState({
        ...this.state,
        arasaacProcess: 'error'
      });
    }
  };

  render() {
    const { history, symbolsSettings } = this.props;

    return (
      <>
        <Symbols
          onClose={history.goBack}
          handleOpenDialogs={this.handleOpenDialogs}
          symbolsSettings={symbolsSettings}
          onCompleted={this.handleCompleted}
          arasaacProcess={this.state.arasaacProcess}
        />
        <DeleteArasaacDialog
          onClose={this.handleCloseDialogs}
          onDialogAcepted={this.handleDeleteDialogAcepted}
          open={this.state.openDeleteArasaacDialog}
          isDeleting={this.state.isDeleting}
        />
      </>
    );
  }
}

SymbolsContainer.props = {
  history: PropTypes.object,
  updateSymbolsSettings: PropTypes.func.isRequired,
  symbolsSettings: PropTypes.object.isRequired
};

const mapStateToProps = ({ app, language: { lang } }) => ({
  symbolsSettings: app.symbolsSettings,
  lang
});

const mapDispatchToProps = {
  updateSymbolsSettings
};

export default connect(
  mapStateToProps,
  mapDispatchToProps
)(injectIntl(SymbolsContainer));
