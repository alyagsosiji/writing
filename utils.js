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
        resolveTimeThemeMode
    };
});
