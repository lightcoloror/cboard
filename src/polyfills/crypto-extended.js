/**
 * Crypto polyfill with randomUUID support
 * This module extends the crypto polyfill to include randomUUID
 */

const crypto = require('crypto-browserify');

// Add randomUUID if it doesn't exist
if (!crypto.randomUUID) {
    crypto.randomUUID = function randomUUID() {
        // Generate UUID v4 using randomBytes
        const bytes = crypto.randomBytes(16);
        bytes[6] = (bytes[6] & 0x0f) | 0x40;
        bytes[8] = (bytes[8] & 0x3f) | 0x80;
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

module.exports = crypto;
