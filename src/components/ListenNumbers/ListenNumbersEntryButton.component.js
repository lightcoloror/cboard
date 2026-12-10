import React from 'react';
import Button from '@material-ui/core/Button';
import HearingIcon from '@material-ui/icons/Hearing';
import { useListenNumbers } from './ListenNumbersContext';
import { rememberBoardOutput } from './boardReturnSnapshot';

export function ListenNumbersEntryButton({ scopeKey, output }) {
  const listenContext = useListenNumbers();
  if (!listenContext) return null;

  return (
    <Button
      variant="outlined"
      color="primary"
      size="small"
      startIcon={<HearingIcon />}
      onClick={() => {
        rememberBoardOutput(scopeKey, output);
        listenContext.startAndNavigate();
      }}
      className="ListenNumbersEntryButton"
    >
      听数字
    </Button>
  );
}

export default ListenNumbersEntryButton;
