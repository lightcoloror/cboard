/**
 * Mock API Service
 * 离线模式下的模拟 API，无需真实后端
 */

// 模拟符号库
const MOCK_SYMBOLS = [
    { id: 'want', label: '想要', image: '/symbols/want.png', category: 'action' },
    { id: 'eat', label: '吃', image: '/symbols/eat.png', category: 'action' },
    { id: 'drink', label: '喝', image: '/symbols/drink.png', category: 'action' },
    { id: 'go', label: '去', image: '/symbols/go.png', category: 'action' },
    { id: 'play', label: '玩', image: '/symbols/play.png', category: 'action' },
    { id: 'sleep', label: '睡觉', image: '/symbols/sleep.png', category: 'action' },
    { id: 'help', label: '帮助', image: '/symbols/help.png', category: 'action' },
    { id: 'bread', label: '面包', image: '/symbols/bread.png', category: 'food' },
    { id: 'water', label: '水', image: '/symbols/water.png', category: 'food' },
    { id: 'milk', label: '牛奶', image: '/symbols/milk.png', category: 'food' },
    { id: 'apple', label: '苹果', image: '/symbols/apple.png', category: 'food' },
    { id: 'mom', label: '妈妈', image: '/symbols/mom.png', category: 'person' },
    { id: 'dad', label: '爸爸', image: '/symbols/dad.png', category: 'person' },
    { id: 'happy', label: '开心', image: '/symbols/happy.png', category: 'emotion' },
    { id: 'sad', label: '难过', image: '/symbols/sad.png', category: 'emotion' },
    { id: 'home', label: '家', image: '/symbols/home.png', category: 'place' },
    { id: 'school', label: '学校', image: '/symbols/school.png', category: 'place' },
    { id: 'yes', label: '是', image: '/symbols/yes.png', category: 'response' },
    { id: 'no', label: '不', image: '/symbols/no.png', category: 'response' },
    { id: 'i', label: '我', image: '/symbols/i.png', category: 'pronoun' },
    { id: 'you', label: '你', image: '/symbols/you.png', category: 'pronoun' },
];

// 模拟句子模板
const SENTENCE_TEMPLATES = {
    '我_想要_吃': '我想吃东西',
    '我_想要_喝': '我想喝水',
    '我_想要_玩': '我想玩一会儿',
    '我_想要_睡觉': '我想睡觉了',
    '我_开心': '我很开心',
    '我_难过': '我有点难过',
    '妈妈_爱_我': '妈妈爱我',
    '去_学校': '我要去学校',
    '去_家': '我要回家',
    '想要_面包': '我想要面包',
    '想要_牛奶': '我想要牛奶',
};

/**
 * 简单字符串相似度计算
 */
function similarity(s1, s2) {
    const longer = s1.length > s2.length ? s1 : s2;
    const shorter = s1.length > s2.length ? s2 : s1;

    if (longer.length === 0) return 1.0;

    let matches = 0;
    for (const char of shorter) {
        if (longer.includes(char)) matches++;
    }

    return matches / longer.length;
}

/**
 * 模拟符号匹配 API
 */
export async function mockMatchSymbols(text) {
    // 模拟网络延迟
    await new Promise(resolve => setTimeout(resolve, 300));

    const words = text.split(/\s+|，|。|,|\./);
    const matches = [];

    for (const word of words) {
        if (!word.trim()) continue;

        // 查找最相似的符号
        let bestMatch = null;
        let bestScore = 0;

        for (const symbol of MOCK_SYMBOLS) {
            const score = similarity(word, symbol.label);
            if (score > bestScore && score > 0.3) {
                bestScore = score;
                bestMatch = { ...symbol, similarity: score };
            }
        }

        if (bestMatch) {
            matches.push(bestMatch);
        }
    }

    return { matches };
}

/**
 * 模拟句子生成 API
 */
export async function mockGenerateSentence(symbols, context) {
    // 模拟网络延迟
    await new Promise(resolve => setTimeout(resolve, 500));

    const labels = symbols.map(s => s.label || s);
    const key = labels.join('_');

    // 尝试匹配模板
    for (const [pattern, sentence] of Object.entries(SENTENCE_TEMPLATES)) {
        const patternParts = pattern.split('_');
        if (patternParts.every(p => labels.includes(p))) {
            return { sentence };
        }
    }

    // 默认：简单拼接
    const sentence = labels.join('') + (labels.length > 1 ? '' : '');
    return { sentence: sentence || '请选择更多符号' };
}

/**
 * 模拟 TTS (使用 Web Speech API)
 */
export function mockSpeak(text, options = {}) {
    if ('speechSynthesis' in window) {
        const utterance = new SpeechSynthesisUtterance(text);
        utterance.lang = options.lang || 'zh-CN';
        utterance.rate = options.rate || 0.9;
        utterance.pitch = options.pitch || 1;

        speechSynthesis.speak(utterance);
        return true;
    }
    return false;
}

/**
 * API 服务封装
 */
class MockAPIService {
    constructor() {
        this.useRealAPI = true; // 默认启用真实 API
        this.apiBaseUrl = 'http://localhost:3001/api';
    }

    async matchSymbols(text) {
        if (this.useRealAPI) {
            try {
                const response = await fetch(`${this.apiBaseUrl}/match`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ text })
                });
                const data = await response.json();

                // 逻辑：如果有词没匹配到，记录下来
                const inputWords = text.split(/\s+|，|。|,|\./).filter(w => w.trim().length > 0);
                const matchedLabels = data.matches.map(m => m.label);

                for (const word of inputWords) {
                    if (!matchedLabels.includes(word)) {
                        this.logMissingSymbol(word);
                    }
                }

                return data;
            } catch (error) {
                console.warn('Real API failed, falling back to mock:', error);
            }
        }
        return mockMatchSymbols(text);
    }

    async logMissingSymbol(word) {
        try {
            await fetch(`${this.apiBaseUrl}/missing-symbols`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ word })
            });
        } catch (e) {
            console.error('Failed to log missing symbol:', e);
        }
    }

    async searchAACImages(query) {
        try {
            const response = await fetch(`${this.apiBaseUrl}/search-aac-images?q=${encodeURIComponent(query)}`);
            return await response.json();
        } catch (e) {
            console.error('Failed to search AAC images:', e);
            return { results: [] };
        }
    }

    async addSymbol(symbol) {
        if (this.useRealAPI) {
            try {
                const response = await fetch(`${this.apiBaseUrl}/add-symbol`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ symbol })
                });
                return await response.json();
            } catch (error) {
                console.error('Failed to add symbol:', error);
                throw error;
            }
        }
        return { status: 'success', symbol_id: symbol.id };
    }

    async generateSentence(symbols, context) {
        if (this.useRealAPI) {
            try {
                const response = await fetch(`${this.apiBaseUrl}/generate`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ symbols, context })
                });
                return await response.json();
            } catch (error) {
                console.warn('Real API failed, falling back to mock:', error);
            }
        }
        return mockGenerateSentence(symbols, context);
    }

    speak(text, options) {
        return mockSpeak(text, options);
    }

    setUseRealAPI(value) {
        this.useRealAPI = value;
    }
}

// 单例导出
const apiService = new MockAPIService();
export default apiService;
