/**
 * Polyfill for crypto.randomUUID
 * Cboard AI Engine 需要这个 API，但 webpack 的 crypto polyfill 不包含它
 */

if (typeof crypto !== 'undefined' && !crypto.randomUUID) {
    crypto.randomUUID = function randomUUID() {
        // 使用 crypto.randomBytes 实现 UUID v4
        const bytes = crypto.randomBytes(16);

        // 设置版本号 (4) 和变体位
        bytes[6] = (bytes[6] & 0x0f) | 0x40;
        bytes[8] = (bytes[8] & 0x3f) | 0x80;

        // 转换为 UUID 格式
        const hex = bytes.toString('hex');
        return [
            hex.substring(0, 8),
            hex.substring(8, 12),
            hex.substring(12, 16),
            hex.substring(16, 20),
            hex.substring(20, 32)
        ].join('-');
    };
}

export { };
