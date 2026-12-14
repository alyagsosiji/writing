// ==========================================
// 🌊 수평선 너머의 서재 (Marizon) — 순수 유틸리티 모듈 (브라우저 & Node 공용)
// ==========================================
(function (root, factory) {
    if (typeof module === 'object' && module.exports) {
        module.exports = factory();
    } else {
        root.MarizonUtils = factory();
    }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
    'use strict';

    function clampVolume(value, fallback) {
        const parsed = typeof value === 'number' ? value : parseFloat(value);
        if (!Number.isFinite(parsed)) return fallback;
        if (parsed < 0) return 0;
        if (parsed > 1) return 1;
        return parsed;
    }

    function safeParseJsonArray(raw) {
        if (!raw) return [];
        try {
            const parsed = JSON.parse(raw);
            return Array.isArray(parsed) ? parsed : [];
        } catch {
            return [];
        }
    }

    function escapeHtml(text) {
        return String(text ?? '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#039;');
    }

    function escapeRegExp(str) {
        return String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    }

    /**
     * 원문 기준으로 검색어를 매칭한 뒤 조각별로 HTML 이스케이프하여
     * &amp; / &quot; 같은 엔티티 내부가 검색어('amp', 'a' 등)로 깨지는 버그를 원천 차단합니다.
     */
    function highlightSearchKeyword(text, keyword) {
        const rawText = String(text ?? '');
        const cleanKeyword = String(keyword ?? '').trim();
        if (!cleanKeyword) return escapeHtml(rawText);

        const regex = new RegExp(escapeRegExp(cleanKeyword), 'gi');
        let result = '';
        let lastIndex = 0;
        let match;

        while ((match = regex.exec(rawText)) !== null) {
            if (match.index > lastIndex) {
                result += escapeHtml(rawText.slice(lastIndex, match.index));
            }
            result += `<mark class="search-highlight">${escapeHtml(match[0])}</mark>`;
            lastIndex = match.index + match[0].length;
            if (match[0].length === 0) break;
        }

        if (lastIndex < rawText.length) {
            result += escapeHtml(rawText.slice(lastIndex));
        }
        return result;
    }

    function formatTo24Hour(dateStr) {
        if (!dateStr) return '';
        let str = String(dateStr).trim().replace(/\b24(?=:\d{2})/g, '00');
        if (str.includes('오전') || str.includes('오후')) {
            const isPm = str.includes('오후');
            str = str.replace(/오전\s*|오후\s*/g, '');
            str = str.replace(/(\d{1,2})(?=:\d{2})/, function (match) {
                let h = parseInt(match, 10);
                if (isPm) {
                    if (h !== 12) h += 12;
                } else {
                    if (h === 12) h = 0;
                }
                return String(h).padStart(2, '0');
            });
        }
        return str;
    }

    /**
     * 오전/오후 레거시 날짜 포맷까지 24시간제로 선행 정규화한 뒤 타임스탬프로 변환합니다.
     */
    function parseCustomDate(dateStr) {
        if (!dateStr) return 0;
        const normalized = formatTo24Hour(dateStr);
        const cleaned = normalized.replace(/\s+/g, '');
        const parts = cleaned.split('.');
        if (parts.length >= 4) {
            const year = parseInt(parts[0], 10);
            const month = parseInt(parts[1], 10) - 1;
            const day = parseInt(parts[2], 10);
            const timeParts = parts[3].split(':');
            const ts = new Date(
                year,
                month,
                day,
                parseInt(timeParts[0], 10) || 0,
                parseInt(timeParts[1], 10) || 0,
                parseInt(timeParts[2], 10) || 0
            ).getTime();
            if (Number.isFinite(ts)) return ts;
        }
        const fallback = Date.parse(normalized);
        return Number.isFinite(fallback) ? fallback : 0;
    }

    function formatDateNow(dateObj) {
        const now = dateObj instanceof Date ? dateObj : new Date();
        return `${now.getFullYear()}. ${now.getMonth() + 1}. ${now.getDate()}. ${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}:${String(now.getSeconds()).padStart(2, '0')}`;
    }

    function countTextStats(text) {
        const str = String(text ?? '');
        const withSpaces = str.length;
        const noSpaces = str.replace(/\s+/g, '').length;
        const readingMinutes = Math.max(1, Math.ceil(noSpaces / 450));
        return { withSpaces, noSpaces, readingMinutes };
    }

    function filterArchiveItems(items, options) {
        const {
            view = 'posts',
            author = 'all',
            onlyBookmarked = false,
            bookmarkedIds = new Set(),
            keyword = ''
        } = options || {};

        let result = Array.isArray(items) ? items.slice() : [];

        if ((view === 'posts' || view === 'horizons') && author !== 'all') {
            result = result.filter(item => {
                const itemAuthor = String(item.author || '기록자');
                return author === '하은' ? itemAuthor.includes('하은') : !itemAuthor.includes('하은');
            });
        }

        if ((view === 'posts' || view === 'horizons') && onlyBookmarked) {
            result = result.filter(item => bookmarkedIds.has(item.id));
        }

        const cleanKw = String(keyword || '').trim().toLowerCase();
        if (cleanKw) {
            result = result.filter(item =>
                String(item.title || '').toLowerCase().includes(cleanKw) ||
                String(item.content || '').toLowerCase().includes(cleanKw)
            );
        }

        return result;
    }

    function mapWeatherCode(code) {
        const c = Number(code);
        if (c === 0) return { icon: '☀️', type: 'clear', label: '맑음' };
        if (c > 0 && c <= 3) return { icon: '⛅', type: 'clear', label: '구름 조금' };
        if (c === 45 || c === 48) return { icon: '🌫️', type: 'clear', label: '안개' };
        if ((c >= 51 && c <= 67) || (c >= 80 && c <= 82)) return { icon: '🌧️', type: 'rain', label: '비' };
        if ((c >= 71 && c <= 77) || c === 85 || c === 86) return { icon: '❄️', type: 'snow', label: '눈' };
        if (c >= 95 && c <= 99) return { icon: '⛈️', type: 'rain', label: '뇌우' };
        return { icon: '☁️', type: 'clear', label: '흐림' };
    }

    function resolveTimeThemeMode(overrideMode, hour) {
        if (overrideMode && overrideMode !== 'auto') return overrideMode;
        const h = Number(hour);
        if (h >= 6 && h < 12) return 'morning';
        if (h >= 12 && h < 18) return 'day';
        if (h >= 18 && h < 20) return 'evening';
        return 'night';
    }

    function sha256Hex(str) {
        let bytes;
        if (typeof TextEncoder !== 'undefined') {
            bytes = new TextEncoder().encode(String(str ?? ''));
        } else {
            const utf8 = unescape(encodeURIComponent(String(str ?? '')));
            bytes = new Uint8Array(utf8.length);
            for (let i = 0; i < utf8.length; i++) bytes[i] = utf8.charCodeAt(i);
        }

        const K = [
            0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
            0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
            0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
            0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
            0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
            0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
            0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
            0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
        ];
        const H = [
            0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
            0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19
        ];

        const len = bytes.length;
        const bitLen = len * 8;
        const totalLen = Math.ceil((len + 9) / 64) * 64;
        const padded = new Uint8Array(totalLen);
        padded.set(bytes);
        padded[len] = 0x80;
        const highBits = Math.floor(bitLen / 0x100000000);
        const lowBits = bitLen >>> 0;
        const dv = new DataView(padded.buffer);
        dv.setUint32(totalLen - 8, highBits, false);
        dv.setUint32(totalLen - 4, lowBits, false);

        const w = new Uint32Array(64);
        const rotr = (n, x) => (x >>> n) | (x << (32 - n));

        for (let offset = 0; offset < totalLen; offset += 64) {
            for (let i = 0; i < 16; i++) {
                w[i] = dv.getUint32(offset + i * 4, false);
            }
            for (let i = 16; i < 64; i++) {
                const s0 = rotr(7, w[i - 15]) ^ rotr(18, w[i - 15]) ^ (w[i - 15] >>> 3);
                const s1 = rotr(17, w[i - 2]) ^ rotr(19, w[i - 2]) ^ (w[i - 2] >>> 10);
                w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
            }

            let [a, b, c, d, e, f, g, h] = H;
            for (let i = 0; i < 64; i++) {
                const S1 = rotr(6, e) ^ rotr(11, e) ^ rotr(25, e);
                const ch = (e & f) ^ (~e & g);
                const temp1 = (h + S1 + ch + K[i] + w[i]) >>> 0;
                const S0 = rotr(2, a) ^ rotr(13, a) ^ rotr(22, a);
                const maj = (a & b) ^ (a & c) ^ (b & c);
                const temp2 = (S0 + maj) >>> 0;

                h = g;
                g = f;
                f = e;
                e = (d + temp1) >>> 0;
                d = c;
                c = b;
                b = a;
                a = (temp1 + temp2) >>> 0;
            }
            H[0] = (H[0] + a) >>> 0;
            H[1] = (H[1] + b) >>> 0;
            H[2] = (H[2] + c) >>> 0;
            H[3] = (H[3] + d) >>> 0;
            H[4] = (H[4] + e) >>> 0;
            H[5] = (H[5] + f) >>> 0;
            H[6] = (H[6] + g) >>> 0;
            H[7] = (H[7] + h) >>> 0;
        }

        return H.map(val => val.toString(16).padStart(8, '0')).join('');
    }

    return {
        clampVolume,
        safeParseJsonArray,
        escapeHtml,
        highlightSearchKeyword,
        formatTo24Hour,
        parseCustomDate,
        formatDateNow,
        countTextStats,
        filterArchiveItems,
        mapWeatherCode,
        resolveTimeThemeMode,
        sha256Hex
    };
});
