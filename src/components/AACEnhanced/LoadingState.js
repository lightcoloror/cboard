/**
 * 加载状态组件
 * 显示加载进度和状态信息
 */

import React from 'react';
import PropTypes from 'prop-types';
import { makeStyles } from '@material-ui/core/styles';
import CircularProgress from '@material-ui/core/CircularProgress';
import LinearProgress from '@material-ui/core/LinearProgress';
import Typography from '@material-ui/core/Typography';
import Box from '@material-ui/core/Box';

const useStyles = makeStyles((theme) => ({
    root: {
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        padding: theme.spacing(3),
        minHeight: 100,
    },
    progressContainer: {
        width: '100%',
        maxWidth: 300,
        marginTop: theme.spacing(2),
    },
    statusText: {
        marginTop: theme.spacing(1),
        color: theme.palette.text.secondary,
        fontSize: '0.875rem',
    },
}));

const LoadingState = ({
    message,
    progress,
    showProgress,
    variant
}) => {
    const classes = useStyles();

    return (
        <div className={classes.root} role="status" aria-live="polite">
            {variant === 'circular' ? (
                <CircularProgress
                    size={40}
                    aria-label="加载中"
                />
            ) : (
                <Box className={classes.progressContainer}>
                    <LinearProgress
                        variant={showProgress ? "determinate" : "indeterminate"}
                        value={progress}
                        aria-label={`加载进度 ${progress}%`}
                    />
                </Box>
            )}

            {message && (
                <Typography className={classes.statusText}>
                    {message}
                    {showProgress && ` (${Math.round(progress)}%)`}
                </Typography>
            )}
        </div>
    );
};

LoadingState.propTypes = {
    message: PropTypes.string,
    progress: PropTypes.number,
    showProgress: PropTypes.bool,
    variant: PropTypes.oneOf(['circular', 'linear']),
};

LoadingState.defaultProps = {
    message: '加载中...',
    progress: 0,
    showProgress: false,
    variant: 'circular',
};

export default LoadingState;
