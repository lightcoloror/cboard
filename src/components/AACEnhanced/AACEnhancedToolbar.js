/**
 * AAC Enhanced Toolbar
 * 增强型 AAC 工具栏 - 语音输入和句子生成
 */

import React, { useState, useCallback } from 'react';
import PropTypes from 'prop-types';
import { makeStyles } from '@material-ui/core/styles';
import Paper from '@material-ui/core/Paper';
import IconButton from '@material-ui/core/IconButton';
import Tooltip from '@material-ui/core/Tooltip';
import Collapse from '@material-ui/core/Collapse';
import Divider from '@material-ui/core/Divider';

import MicIcon from '@material-ui/icons/Mic';
import TextFieldsIcon from '@material-ui/icons/TextFields';
import ExpandMoreIcon from '@material-ui/icons/ExpandMore';
import ExpandLessIcon from '@material-ui/icons/ExpandLess';
import SettingsIcon from '@material-ui/icons/Settings';

import VoiceInput from '../VoiceInput';
import SymbolGenerator from '../SymbolGenerator';
import SymbolMaintenance from './SymbolMaintenance';

const useStyles = makeStyles((theme) => ({
    root: {
        width: '100%',
        marginBottom: theme.spacing(1),
        backgroundColor: theme.palette.background.paper,
        borderRadius: theme.shape.borderRadius,
        boxShadow: theme.shadows[2],
    },
    toolbar: {
        display: 'flex',
        alignItems: 'center',
        padding: theme.spacing(1),
        gap: theme.spacing(1),
    },
    title: {
        marginRight: 'auto',
        fontWeight: 500,
        fontSize: '0.875rem',
        color: theme.palette.text.secondary,
    },
    activeButton: {
        backgroundColor: theme.palette.primary.main,
        color: theme.palette.common.white,
        '&:hover': {
            backgroundColor: theme.palette.primary.dark,
        },
    },
    expandedContent: {
        padding: theme.spacing(2),
    },
}));

const AACEnhancedToolbar = ({
    selectedSymbols,
    onSymbolsMatched,
    onSentenceGenerated,
    onCreateTile,
    boardId,
    context
}) => {
    const classes = useStyles();
    const [expanded, setExpanded] = useState(false);
    const [activeMode, setActiveMode] = useState(null); // 'voice' | 'generate' | null

    const handleToggleExpand = useCallback(() => {
        setExpanded(prev => !prev);
    }, []);

    const handleVoiceClick = useCallback(() => {
        setActiveMode(prev => prev === 'voice' ? null : 'voice');
        setExpanded(true);
    }, []);

    const handleGenerateClick = useCallback(() => {
        setActiveMode(prev => prev === 'generate' ? null : 'generate');
        setExpanded(true);
    }, []);

    const handleMaintenanceClick = useCallback(() => {
        setActiveMode(prev => prev === 'maintenance' ? null : 'maintenance');
        setExpanded(true);
    }, []);

    const handleTranscript = useCallback((text) => {
        console.log('Transcript:', text);
        // 可以在这里触发符号匹配
    }, []);

    return (
        <Paper className={classes.root}>
            <div className={classes.toolbar}>
                <span className={classes.title}>AAC 增强功能</span>

                <Tooltip title="语音输入">
                    <IconButton
                        onClick={handleVoiceClick}
                        className={activeMode === 'voice' ? classes.activeButton : ''}
                        size="small"
                    >
                        <MicIcon />
                    </IconButton>
                </Tooltip>

                <Tooltip title="生成句子">
                    <IconButton
                        onClick={handleGenerateClick}
                        className={activeMode === 'generate' ? classes.activeButton : ''}
                        size="small"
                        disabled={!selectedSymbols || selectedSymbols.length === 0}
                    >
                        <TextFieldsIcon />
                    </IconButton>
                </Tooltip>

                <Tooltip title="库维护">
                    <IconButton
                        onClick={handleMaintenanceClick}
                        className={activeMode === 'maintenance' ? classes.activeButton : ''}
                        size="small"
                    >
                        <SettingsIcon />
                    </IconButton>
                </Tooltip>

                <Divider orientation="vertical" flexItem />

                <IconButton onClick={handleToggleExpand} size="small">
                    {expanded ? <ExpandLessIcon /> : <ExpandMoreIcon />}
                </IconButton>
            </div>

            <Collapse in={expanded}>
                <Divider />
                <div className={classes.expandedContent}>
                    {activeMode === 'voice' && (
                        <VoiceInput
                            onTranscript={handleTranscript}
                            onSymbolsMatched={onSymbolsMatched}
                        />
                    )}

                    {activeMode === 'generate' && (
                        <SymbolGenerator
                            symbols={selectedSymbols}
                            context={context}
                            onSentenceGenerated={onSentenceGenerated}
                        />
                    )}

                    {activeMode === 'maintenance' && (
                        <SymbolMaintenance
                            onCreateTile={onCreateTile}
                            boardId={boardId}
                        />
                    )}

                    {!activeMode && (
                        <div style={{ textAlign: 'center', color: '#888', padding: 16 }}>
                            点击上方按钮启用语音输入或句子生成
                        </div>
                    )}
                </div>
            </Collapse>
        </Paper>
    );
};

AACEnhancedToolbar.propTypes = {
    selectedSymbols: PropTypes.array,
    onSymbolsMatched: PropTypes.func,
    onSentenceGenerated: PropTypes.func,
    onCreateTile: PropTypes.func,
    boardId: PropTypes.string,
    context: PropTypes.string,
};

AACEnhancedToolbar.defaultProps = {
    selectedSymbols: [],
    onSymbolsMatched: () => { },
    onSentenceGenerated: () => { },
    context: '',
};

export default AACEnhancedToolbar;
