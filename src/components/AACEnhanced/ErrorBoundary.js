/**
 * 错误边界组件
 * 捕获子组件错误，显示友好提示
 */

import React, { Component } from 'react';
import PropTypes from 'prop-types';
import { makeStyles } from '@material-ui/core/styles';
import Paper from '@material-ui/core/Paper';
import Typography from '@material-ui/core/Typography';
import Button from '@material-ui/core/Button';
import ErrorOutlineIcon from '@material-ui/icons/ErrorOutline';
import RefreshIcon from '@material-ui/icons/Refresh';

const useStyles = makeStyles((theme) => ({
    root: {
        padding: theme.spacing(3),
        textAlign: 'center',
        backgroundColor: theme.palette.error.light,
        color: theme.palette.error.contrastText,
    },
    icon: {
        fontSize: 48,
        marginBottom: theme.spacing(2),
    },
    retryButton: {
        marginTop: theme.spacing(2),
    },
}));

// 函数组件用于样式
const ErrorDisplay = ({ error, onRetry }) => {
    const classes = useStyles();

    return (
        <Paper className={classes.root}>
            <ErrorOutlineIcon className={classes.icon} />
            <Typography variant="h6" gutterBottom>
                出现了一些问题
            </Typography>
            <Typography variant="body2" gutterBottom>
                {error?.message || '未知错误'}
            </Typography>
            <Button
                className={classes.retryButton}
                variant="contained"
                startIcon={<RefreshIcon />}
                onClick={onRetry}
            >
                重试
            </Button>
        </Paper>
    );
};

class ErrorBoundary extends Component {
    static propTypes = {
        children: PropTypes.node.isRequired,
        fallback: PropTypes.node,
        onError: PropTypes.func,
    };

    static defaultProps = {
        fallback: null,
        onError: () => { },
    };

    constructor(props) {
        super(props);
        this.state = { hasError: false, error: null };
    }

    static getDerivedStateFromError(error) {
        return { hasError: true, error };
    }

    componentDidCatch(error, errorInfo) {
        console.error('AAC Error Boundary caught error:', error, errorInfo);
        this.props.onError(error, errorInfo);
    }

    handleRetry = () => {
        this.setState({ hasError: false, error: null });
    };

    render() {
        if (this.state.hasError) {
            if (this.props.fallback) {
                return this.props.fallback;
            }
            return (
                <ErrorDisplay
                    error={this.state.error}
                    onRetry={this.handleRetry}
                />
            );
        }

        return this.props.children;
    }
}

export default ErrorBoundary;
