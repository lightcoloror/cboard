/**
 * SymbolMaintenance Component
 * 维护缺失符号图片库
 */

import React, { useState, useEffect, useCallback } from 'react';
import { makeStyles } from '@material-ui/core/styles';
import Typography from '@material-ui/core/Typography';
import Button from '@material-ui/core/Button';
import TextField from '@material-ui/core/TextField';
import Grid from '@material-ui/core/Grid';
import Card from '@material-ui/core/Card';
import CardMedia from '@material-ui/core/CardMedia';
import CardActionArea from '@material-ui/core/CardActionArea';
import CircularProgress from '@material-ui/core/CircularProgress';
import SearchIcon from '@material-ui/icons/Search';
import AddIcon from '@material-ui/icons/Add';
import shortid from 'shortid';

import apiService from '../../api/mockAPI';

const useStyles = makeStyles((theme) => ({
    container: {
        display: 'flex',
        flexDirection: 'column',
        gap: theme.spacing(2),
        padding: theme.spacing(1),
    },
    header: {
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
    },
    searchBox: {
        display: 'flex',
        gap: theme.spacing(1),
    },
    resultsContainer: {
        maxHeight: 400,
        overflowY: 'auto',
        padding: theme.spacing(1),
    },
    card: {
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        border: (props) => props.selected ? `2px solid ${theme.palette.primary.main}` : 'none',
    },
    media: {
        height: 100,
        backgroundSize: 'contain',
    },
    cardLabel: {
        padding: theme.spacing(1),
        textAlign: 'center',
        fontSize: '0.75rem',
    }
}));

const SymbolMaintenance = ({ onCreateTile, boardId }) => {
    const classes = useStyles();
    const [query, setQuery] = useState('');
    const [results, setResults] = useState([]);
    const [isLoading, setIsLoading] = useState(false);
    const [enQuery, setEnQuery] = useState('');

    const handleSearch = useCallback(async () => {
        if (!query) return;
        setIsLoading(true);
        try {
            const data = await apiService.searchAACImages(query);
            setResults(data.results || []);
            setEnQuery(data.en_query || '');
        } catch (error) {
            console.error('Search failed:', error);
        } finally {
            setIsLoading(false);
        }
    }, [query]);

    const handleAddSymbol = async (result) => {
        setIsLoading(true);
        try {
            // 1. 持久化到向量数据库 (用于后续语音匹配)
            await apiService.addSymbol(result);

            // 2. 创建并添加到当前文件夹 (用于板面直接显示)
            if (onCreateTile && boardId) {
                const newTile = {
                    id: shortid.generate(),
                    label: result.label,
                    image: result.image,
                    backgroundColor: 'rgb(255, 255, 255)', // 默认背景
                    load_board: null,
                    hidden: false
                };
                onCreateTile(newTile, boardId);
            }

            alert(`已成功将符号 "${result.label}" 添加到当前文件夹！`);
        } catch (error) {
            console.error('Add failed:', error);
            alert('添加失败，请重试');
        } finally {
            setIsLoading(false);
        }
    };

    return (
        <div className={classes.container}>
            <div className={classes.header}>
                <Typography variant="subtitle1">图片库维护 (AAC 相关搜索)</Typography>
            </div>

            <div className={classes.searchBox}>
                <TextField
                    fullWidth
                    size="small"
                    variant="outlined"
                    placeholder="搜素符号 (如: 面包, 跑步...)"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    onKeyPress={(e) => e.key === 'Enter' && handleSearch()}
                />
                <Button
                    variant="contained"
                    color="primary"
                    onClick={handleSearch}
                    disabled={isLoading}
                >
                    {isLoading ? <CircularProgress size={24} /> : <SearchIcon />}
                </Button>
            </div>

            {enQuery && enQuery !== query && (
                <Typography variant="caption" color="textSecondary">
                    翻译搜索词: {enQuery}
                </Typography>
            )}

            <div className={classes.resultsContainer}>
                <Grid container spacing={2}>
                    {results.map((res) => (
                        <Grid item xs={4} sm={3} key={res.id}>
                            <Card className={classes.card}>
                                <CardActionArea onClick={() => handleAddSymbol(res)}>
                                    <CardMedia
                                        className={classes.media}
                                        image={res.image}
                                        title={res.label}
                                    />
                                    <Typography className={classes.cardLabel}>
                                        {res.source}
                                    </Typography>
                                </CardActionArea>
                            </Card>
                        </Grid>
                    ))}
                </Grid>
                {results.length === 0 && !isLoading && query && (
                    <Typography align="center" style={{ marginTop: 20, color: '#999' }}>
                        未找到相关图片，请尝试其他词汇。
                    </Typography>
                )}
            </div>
        </div>
    );
};

export default SymbolMaintenance;
