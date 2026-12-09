/**
 * Speech Correction Service
 * 使用 LLM 对语音识别结果进行智能纠错
 */

import apiService from './mockAPI';

class SpeechCorrectionService {
    constructor() {
        this.enabled = true;
        this.cache = new Map(); // 缓存纠错结果
    }

    /**
     * 纠正语音识别文本
     * @param {string} rawText - 原始识别文本
     * @returns {Promise<string>} - 纠正后的文本
     */
    async correctText(rawText) {
        if (!this.enabled || !rawText || rawText.length < 2) {
            return rawText;
        }

        // 检查缓存
        if (this.cache.has(rawText)) {
            return this.cache.get(rawText);
        }

        try {
            const response = await fetch('http://localhost:3001/api/correct-speech', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ text: rawText })
            });

            if (!response.ok) {
                console.warn('Speech correction failed, using raw text');
                return rawText;
            }

            const data = await response.json();
            const correctedText = data.correctedText || rawText;

            // 缓存结果
            this.cache.set(rawText, correctedText);

            // 限制缓存大小
            if (this.cache.size > 100) {
                const firstKey = this.cache.keys().next().value;
                this.cache.delete(firstKey);
            }

            return correctedText;
        } catch (error) {
            console.error('Speech correction error:', error);
            return rawText;
        }
    }

    /**
     * 启用/禁用纠错功能
     */
    setEnabled(enabled) {
        this.enabled = enabled;
    }

    /**
     * 清空缓存
     */
    clearCache() {
        this.cache.clear();
    }
}

// 单例导出
const speechCorrectionService = new SpeechCorrectionService();
export default speechCorrectionService;
