import React from 'react';
import PropTypes from 'prop-types';
import { FormattedMessage } from 'react-intl';
import Paper from '@material-ui/core/Paper';
import List from '@material-ui/core/List';
import ListItem from '@material-ui/core/ListItem';
import ListItemText from '@material-ui/core/ListItemText';
import ListItemSecondaryAction from '@material-ui/core/ListItemSecondaryAction';
import Button from '@material-ui/core/Button';
import FullScreenDialog from '../../UI/FullScreenDialog';
import messages from './Symbols.messages';
import './Symbols.css';

const propTypes = {
  onClose: PropTypes.func.isRequired,
  onCompleted: PropTypes.func.isRequired,
  handleOpenDialogs: PropTypes.func.isRequired,
  arasaacProcess: PropTypes.string,
  symbolsSettings: PropTypes.object.isRequired
};

class Symbols extends React.Component {
  archiveInput = React.createRef();

  importArchive = event => {
    const file = event.target.files[0];
    if (file) this.props.onCompleted(file);
    event.target.value = '';
  };

  deleteArasaacSymbols = () => {
    this.props.handleOpenDialogs({
      openDeleteArasaacDialog: true
    });
  };

  render() {
    const {
      onClose,
      arasaacProcess,
      symbolsSettings
    } = this.props;

    return (
      <div className="Symbols">
        <FullScreenDialog
          open
          title={<FormattedMessage {...messages.symbols} />}
          onClose={onClose}
        >
          <Paper>
            <List>
              <ListItem style={{ paddingRight: 0 }}>
                <ListItemText
                  className="Symbols__ListItemText"
                  primary="ARASAAC 离线图库"
                  secondary="从本机选择 ARASAAC ZIP 图库"
                />
                <ListItemSecondaryAction>
                  {symbolsSettings.arasaacActive ? (
                    <Button
                      onClick={this.deleteArasaacSymbols}
                      variant="contained"
                      color="primary"
                    >
                      <FormattedMessage {...messages.delete} />
                    </Button>
                  ) : (
                    <>
                      <Button
                        onClick={() => this.archiveInput.current?.click()}
                        disabled={arasaacProcess === 'doing'}
                        variant="contained"
                        color="primary"
                      >
                        导入图库
                      </Button>
                      <input
                        ref={this.archiveInput}
                        hidden
                        type="file"
                        accept=".zip,application/zip"
                        onChange={this.importArchive}
                      />
                    </>
                  )}
                </ListItemSecondaryAction>
              </ListItem>
            </List>
            {arasaacProcess === 'doing' && <p role="status">正在导入图库…</p>}
            {arasaacProcess === 'error' && <p role="alert">无法导入，请检查 ZIP 文件后重试。</p>}
            <div className="Symbols__HelpText">
              <div>
                <FormattedMessage {...messages.symbolsArasaacHelp} />
              </div>
            </div>
          </Paper>
        </FullScreenDialog>
      </div>
    );
  }
}

Symbols.propTypes = propTypes;

export default Symbols;
