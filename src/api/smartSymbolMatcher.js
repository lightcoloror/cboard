/**
 * Smart Symbol Matcher - 浏览器兼容版本
 * 直接调用 Global Symbols API 和 ARASAAC API，无需 Node.js 依赖
 */

import apiService from './mockAPI';

const GLOBAL_SYMBOLS_API = 'https://globalsymbols.com/api/v1';
const ARASAAC_API = 'https://api.arasaac.org/v1';

class SmartSymbolMatcher {
    constructor() {
        this.useSmartMatching = true;
        this.cache = new Map();
    }

    /**
     * 使用 LLM 分词，然后为每个词查找符号
     * @param {string} text - 输入文本
     * @returns {Promise<{matches: Array}>} - 匹配结果
     */
    async matchSymbols(text) {
        if (!this.useSmartMatching || !text) {
            return apiService.matchSymbols(text);
        }

        // 检查缓存
        if (this.cache.has(text)) {
            console.log('Smart match cache hit:', text);
            return this.cache.get(text);
        }

        try {
            console.log('Smart matching:', text);

            // Step 1: 使用后端 LLM 分词
            const words = await this.segmentText(text);
            console.log('Segmented words:', words);

            // Step 2: 为每个词查找符号
            const allMatches = [];
            const seenIds = new Set();

            for (const word of words) {
                const symbols = await this.searchSymbolsForWord(word);
                for (const symbol of symbols) {
                    if (!seenIds.has(symbol.id)) {
                        allMatches.push(symbol);
                        seenIds.add(symbol.id);
                    }
                }
            }

            const result = { matches: allMatches, segmented_words: words };

            // 缓存结果
            this.cache.set(text, result);
            if (this.cache.size > 50) {
                const firstKey = this.cache.keys().next().value;
                this.cache.delete(firstKey);
            }

            console.log('Smart match result:', allMatches.length, 'symbols');
            return result;

        } catch (error) {
            console.error('Smart matching failed, falling back:', error);
            return apiService.matchSymbols(text);
        }
    }

    /**
     * 使用后端 LLM 进行语义分词
     */
    async segmentText(text) {
        try {
            const response = await fetch('http://localhost:3001/api/segment', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ text })
            });

            if (!response.ok) {
                throw new Error('Segmentation failed');
            }

            const data = await response.json();
            return data.words || [text];
        } catch (error) {
            console.warn('Segmentation failed, using raw text:', error);
            return [text];
        }
    }

    /**
     * 为单个词查找符号
     */
    async searchSymbolsForWord(word) {
        const symbols = [];

        // 1. 先尝试后端向量搜索（更准确）
        try {
            const response = await fetch('http://localhost:3001/api/match', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ text: word })
            });

            if (response.ok) {
                const data = await response.json();
                if (data.matches && data.matches.length > 0) {
                    return data.matches.slice(0, 1); // 每个词只取最佳匹配
                }
            }
        } catch (error) {
            console.warn('Vector search failed for:', word);
        }

        // 2. 如果向量搜索没结果，尝试 ARASAAC API
        try {
            const enWord = await this.translateToEnglish(word);
            const arasaacResponse = await fetch(
                `${ARASAAC_API}/pictograms/en/search/${encodeURIComponent(enWord)}`,
                { headers: { 'Accept': 'application/json' } }
            );

            if (arasaacResponse.ok) {
                const pictograms = await arasaacResponse.json();
                if (pictograms && pictograms.length > 0) {
                    const pic = pictograms[0];
                    symbols.push({
                        id: `arasaac-${pic._id}`,
                        label: word,
                        image: `https://static.arasaac.org/pictograms/${pic._id}/${pic._id}_500.png`,
                        category: 'arasaac',
                        similarity: 0.9
                    });
                }
            }
        } catch (error) {
            console.warn('ARASAAC search failed for:', word);
        }

        return symbols;
    }

    /**
     * 简单的中英翻译（用于 ARASAAC 搜索）
     */
    async translateToEnglish(word) {
        // 常用词映射表
        const translations = {
            '我': 'I', '你': 'you', '他': 'he', '她': 'she',
            '想': 'want', '要': 'want', '喜欢': 'like', '爱': 'love',
            '吃': 'eat', '喝': 'drink', '玩': 'play', '睡': 'sleep',
            '去': 'go', '来': 'come', '看': 'see', '听': 'hear',
            '苹果': 'apple', '香蕉': 'banana', '水果': 'fruit',
            '水': 'water', '牛奶': 'milk', '果汁': 'juice',
            '爸爸': 'father', '妈妈': 'mother', '家': 'home',
            '学校': 'school', '医院': 'hospital', '商店': 'shop',
            '今天': 'today', '明天': 'tomorrow', '昨天': 'yesterday',
            '早上': 'morning', '晚上': 'evening', '今晚': 'tonight',
            '回家': 'go home', '吃饭': 'eat', '不': 'no'
        };

        if (translations[word]) {
            return translations[word];
        }

        // 如果没有本地翻译，尝试调用后端
        try {
            const response = await fetch('http://localhost:3001/api/translate', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ text: word, targetLang: 'en' })
            });
            if (response.ok) {
                const data = await response.json();
                return data.translation || word;
            }
        } catch (error) {
            // 忽略错误，使用原词
        }

        return word;
    }

    /**
     * 启用/禁用智能匹配
     */
    setEnabled(enabled) {
        this.useSmartMatching = enabled;
        console.log('Smart matching', enabled ? 'enabled' : 'disabled');
    }

    /**
     * 清空缓存
     */
    clearCache() {
        this.cache.clear();
    }
}

// 单例导出
const smartSymbolMatcher = new SmartSymbolMatcher();
export default smartSymbolMatcher;
