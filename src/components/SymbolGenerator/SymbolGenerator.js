/**
 * SymbolGenerator Component
 * 根据符号选择生成自然语句
 */

import React, { useState, useCallback } from 'react';
import PropTypes from 'prop-types';
import Button from '@material-ui/core/Button';
import CircularProgress from '@material-ui/core/CircularProgress';
import Typography from '@material-ui/core/Typography';
import PlayArrowIcon from '@material-ui/icons/PlayArrow';
import AutorenewIcon from '@material-ui/icons/Autorenew';
import { makeStyles } from '@material-ui/core/styles';

import apiService from '../../api/mockAPI';

const useStyles = makeStyles((theme) => ({
    container: {
        display: 'flex',
        flexDirection: 'column',
        gap: theme.spacing(2),
        padding: theme.spacing(2),
        backgroundColor: theme.palette.background.paper,
        borderRadius: theme.shape.borderRadius,
    },
    sentenceBox: {
        padding: theme.spacing(2),
        backgroundColor: theme.palette.grey[50],
        borderRadius: theme.shape.borderRadius,
        minHeight: 60,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
    },
    sentence: {
        fontSize: '1.5rem',
        fontWeight: 500,
        textAlign: 'center',
    },
    buttonGroup: {
        display: 'flex',
        gap: theme.spacing(1),
        justifyContent: 'center',
    },
    generateButton: {
        flex: 1,
        maxWidth: 200,
    },
    speakButton: {
        flex: 1,
        maxWidth: 200,
    },
}));

const SymbolGenerator = ({ symbols, context, onSentenceGenerated }) => {
    const [sentence, setSentence] = useState('');
    const [isGenerating, setIsGenerating] = useState(false);
    const [isSpeaking, setIsSpeaking] = useState(false);
    const classes = useStyles();

    // 生成句子 (使用 mockAPI)
    const handleGenerate = useCallback(async () => {
        if (!symbols || symbols.length === 0) return;

        setIsGenerating(true);
        try {
            const data = await apiService.generateSentence(symbols, context);
            setSentence(data.sentence);
            onSentenceGenerated?.(data.sentence);
        } catch (error) {
            console.error('Generation failed:', error);
            setSentence('生成失败，请重试');
        } finally {
            setIsGenerating(false);
        }
    }, [symbols, context, onSentenceGenerated]);

    // 语音播放 (使用 mockAPI)
    const handleSpeak = useCallback(() => {
        if (!sentence || isSpeaking) return;

        setIsSpeaking(true);
        apiService.speak(sentence, { lang: 'zh-CN', rate: 0.9 });

        // 估算播放时间
        setTimeout(() => setIsSpeaking(false), sentence.length * 200 + 500);
    }, [sentence, isSpeaking]);

    return (
        <div className={classes.container}>
            <div className={classes.sentenceBox}>
                {isGenerating ? (
                    <CircularProgress size={24} />
                ) : (
                    <Typography className={classes.sentence}>
                        {sentence || '选择符号后点击生成'}
                    </Typography>
                )}
            </div>

            <div className={classes.buttonGroup}>
                <Button
                    className={classes.generateButton}
                    variant="contained"
                    color="primary"
                    onClick={handleGenerate}
                    disabled={!symbols?.length || isGenerating}
                    startIcon={<AutorenewIcon />}
                >
                    生成句子
                </Button>

                <Button
                    className={classes.speakButton}
                    variant="contained"
                    color="secondary"
                    onClick={handleSpeak}
                    disabled={!sentence || isSpeaking}
                    startIcon={<PlayArrowIcon />}
                >
                    {isSpeaking ? '播放中...' : '语音播放'}
                </Button>
            </div>
        </div>
    );
};

SymbolGenerator.propTypes = {
    symbols: PropTypes.arrayOf(PropTypes.shape({
        id: PropTypes.string,
        label: PropTypes.string,
    })),
    context: PropTypes.string,
    onSentenceGenerated: PropTypes.func,
};

SymbolGenerator.defaultProps = {
    symbols: [],
    context: '',
    onSentenceGenerated: () => { },
};

export default SymbolGenerator;
