const B64_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

/**
 * @param {string | number | boolean} str
 */
function toBase64(str) {
    const bytes = unescape(encodeURIComponent(str));
    let out = '';
    for (let i = 0; i < bytes.length; i += 3) {
        const b1 = bytes.charCodeAt(i);
        const b2 = i + 1 < bytes.length ? bytes.charCodeAt(i + 1) : 0;
        const b3 = i + 2 < bytes.length ? bytes.charCodeAt(i + 2) : 0;

        const trip = (b1 << 16) | (b2 << 8) | b3;
        out += B64_CHARS.charAt((trip >> 18) & 0x3f);
        out += B64_CHARS.charAt((trip >> 12) & 0x3f);
        out += i + 1 < bytes.length ? B64_CHARS.charAt((trip >> 6) & 0x3f) : '=';
        out += i + 2 < bytes.length ? B64_CHARS.charAt(trip & 0x3f) : '=';
    }
    return out;
}
module.exports = toBase64