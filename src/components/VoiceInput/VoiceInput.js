/**
 * VoiceInput Component
 * 使用 vosk-browser 实现离线语音识别
 */

import React, { useState, useEffect, useRef, useCallback } from 'react';
import PropTypes from 'prop-types';
import IconButton from '@material-ui/core/IconButton';
import MicIcon from '@material-ui/icons/Mic';
import MicOffIcon from '@material-ui/icons/MicOff';
import CircularProgress from '@material-ui/core/CircularProgress';
import Typography from '@material-ui/core/Typography';
import { makeStyles } from '@material-ui/core/styles';
import apiService from '../../api/mockAPI';
import speechCorrectionService from '../../api/speechCorrection';
import smartSymbolMatcher from '../../api/smartSymbolMatcher';

const useStyles = makeStyles((theme) => ({
    container: {
        display: 'flex',
        alignItems: 'center',
        gap: theme.spacing(2),
        padding: theme.spacing(2),
        backgroundColor: theme.palette.background.paper,
        borderRadius: theme.shape.borderRadius,
    },
    micButton: {
        width: 64,
        height: 64,
        backgroundColor: (props) => props.isListening
            ? theme.palette.error.main
            : theme.palette.primary.main,
        color: theme.palette.common.white,
        '&:hover': {
            backgroundColor: (props) => props.isListening
                ? theme.palette.error.dark
                : theme.palette.primary.dark,
        },
    },
    transcript: {
        flex: 1,
        minHeight: 48,
        padding: theme.spacing(1),
        backgroundColor: theme.palette.grey[100],
        borderRadius: theme.shape.borderRadius,
    },
    status: {
        fontSize: '0.75rem',
        color: theme.palette.text.secondary,
    },
}));

const VoiceInput = ({ onTranscript, onSymbolsMatched, disabled }) => {
    const [isListening, setIsListening] = useState(false);
    const [isLoading, setIsLoading] = useState(true);
    const [transcript, setTranscript] = useState('');
    const [partialResult, setPartialResult] = useState('');
    const [error, setError] = useState(null);

    const recognizerRef = useRef(null);
    const audioContextRef = useRef(null);
    const transcriptRef = useRef('');
    const classes = useStyles({ isListening });

    // 初始化 Vosk 模型
    useEffect(() => {
        let mounted = true;

        const initVosk = async () => {
            try {
                // 动态导入 vosk-browser
                const Vosk = await import('vosk-browser');

                // 加载语音模型 (需要提前下载模型文件)
                const model = await Vosk.createModel('/models/vosk-model-small-cn-0.22.tar.gz');

                const recognizer = new model.KaldiRecognizer(16000);

                recognizer.on('result', (message) => {
                    if (mounted && message.result?.text) {
                        const newText = message.result.text;
                        setTranscript(newText);
                        transcriptRef.current = newText;
                        setPartialResult('');

                        // 使用 LLM 进行智能纠错
                        speechCorrectionService.correctText(newText).then(correctedText => {
                            if (correctedText !== newText) {
                                console.log('Speech corrected:', newText, '->', correctedText);
                                setTranscript(correctedText);
                                transcriptRef.current = correctedText;
                            }
                            onTranscript?.(correctedText);
                        });
                    }
                });

                recognizer.on('partialresult', (message) => {
                    if (mounted && message.result?.partial) {
                        setPartialResult(message.result.partial);
                    }
                });

                recognizerRef.current = recognizer;
                if (mounted) setIsLoading(false);

            } catch (err) {
                console.error('Vosk initialization failed:', err);
                if (mounted) {
                    setError('语音模型加载失败，使用 Web Speech API 备选');
                    setIsLoading(false);
                }
            }
        };

        initVosk();

        return () => {
            mounted = false;
            recognizerRef.current?.remove();
        };
    }, [onTranscript]);

    // 开始/停止录音
    const toggleListening = useCallback(async () => {
        if (isListening) {
            // 停止录音
            if (audioContextRef.current) {
                audioContextRef.current.close();
                audioContextRef.current = null;
            }
            setIsListening(false);

            // 触发符号匹配（使用智能匹配器）
            const finalTranscript = transcriptRef.current;
            if (finalTranscript) {
                try {
                    console.log('Voice stop, matching:', finalTranscript);
                    const response = await smartSymbolMatcher.matchSymbols(finalTranscript);
                    if (response && response.matches) {
                        console.log('Matched symbols:', response.matches);
                        onSymbolsMatched?.(response.matches);
                    }
                } catch (err) {
                    console.error('Symbol matching failed:', err);
                }
            }
        } else {
            // 开始录音
            try {
                const mediaStream = await navigator.mediaDevices.getUserMedia({
                    audio: {
                        echoCancellation: true,
                        noiseSuppression: true,
                        channelCount: 1,
                        sampleRate: 16000
                    }
                });

                const audioContext = new AudioContext({ sampleRate: 16000 });
                audioContextRef.current = audioContext;

                const source = audioContext.createMediaStreamSource(mediaStream);
                const processor = audioContext.createScriptProcessor(4096, 1, 1);

                processor.onaudioprocess = (event) => {
                    if (recognizerRef.current) {
                        recognizerRef.current.acceptWaveform(event.inputBuffer);
                    }
                };

                source.connect(processor);
                processor.connect(audioContext.destination);

                setIsListening(true);
                setTranscript('');
                transcriptRef.current = '';
                setPartialResult('');

            } catch (err) {
                console.error('Microphone access failed:', err);
                setError('无法访问麦克风');
            }
        }
    }, [isListening, transcript, onSymbolsMatched]);

    if (isLoading) {
        return (
            <div className={classes.container}>
                <CircularProgress size={32} />
                <Typography variant="body2">加载语音模型中...</Typography>
            </div>
        );
    }

    return (
        <div className={classes.container}>
            <IconButton
                className={classes.micButton}
                onClick={toggleListening}
                disabled={disabled}
                aria-label={isListening ? '停止录音' : '开始录音'}
            >
                {isListening ? <MicOffIcon /> : <MicIcon />}
            </IconButton>

            <div className={classes.transcript}>
                <Typography variant="body1">
                    {partialResult || transcript || '点击麦克风开始说话...'}
                </Typography>
                {error && (
                    <Typography className={classes.status} color="error">
                        {error}
                    </Typography>
                )}
            </div>
        </div>
    );
};

VoiceInput.propTypes = {
    onTranscript: PropTypes.func,
    onSymbolsMatched: PropTypes.func,
    disabled: PropTypes.bool,
};

VoiceInput.defaultProps = {
    onTranscript: () => { },
    onSymbolsMatched: () => { },
    disabled: false,
};

export default VoiceInput;
