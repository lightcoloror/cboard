import React from 'react';
import Button from '@material-ui/core/Button';

export default function InlineSettings({children, onSubmit}) {
  return <div className="Settings__inline">{children}
    {onSubmit && <Button variant="outlined" color="primary" onClick={onSubmit}>应用更改</Button>}
  </div>;
}
