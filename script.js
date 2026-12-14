// ==========================================
// 🌊 수평선 너머의 서재 (Marizon) — 통합 스크립트 (v6.12a 오류 전면 해결 + 이용자 경험 개선)
// ==========================================
const MUtils = window.MarizonUtils || {};

function safeStorageGet(key, fallback = null) {
    try {
        const val = localStorage.getItem(key);
        return val === null ? fallback : val;
    } catch {
        return fallback;
    }
}
function safeStorageSet(key, value) {
    try { localStorage.setItem(key, String(value)); } catch {}
}
function safeStorageRemove(key) {
    try { localStorage.removeItem(key); } catch {}
}
function safeSessionGet(key, fallback = null) {
    try {
        const val = sessionStorage.getItem(key);
        return val === null ? fallback : val;
    } catch {
        return fallback;
    }
}
function safeSessionSet(key, value) {
    try { sessionStorage.setItem(key, String(value)); } catch {}
}
function safeSessionRemove(key) {
    try { sessionStorage.removeItem(key); } catch {}
}

const NOTIFICATION_CONFIG = {
    postTitle: "수평선 너머의 서재",
    postBody: "새로운 기록이 수평선 너머, 바다에 새겨졌습니다.",
    letterTitle: "수평선 너머의 서재",
    letterBody: "새로운 편지가 수평선 너머, 바다 위로 띄워졌습니다.",
    icon: "icons/icon-192.png",
    badge: "icons/badge-96.png",
    vibrate: [200, 100, 200]
};

const MY_MUSIC_LIST = [
    { title: "Ethereal Horizon - KUSE.", src: "Ethereal Horizon.mp3" }
];

let currentTrackIndex = 0;
let isTrackPlaying = false;
let audioEngine = new Audio();
audioEngine.preload = 'none';
let asmrEngine = new Audio();
asmrEngine.preload = 'none';
asmrEngine.src = encodeURI("waves.mp3");
asmrEngine.loop = true;
let isAsmrPlaying = false;

let bgmVolume = MUtils.clampVolume ? MUtils.clampVolume(safeStorageGet('marizon_bgm_volume', '0.65'), 0.65) : 0.65;
let asmrVolume = MUtils.clampVolume ? MUtils.clampVolume(safeStorageGet('marizon_asmr_volume', '0.55'), 0.55) : 0.55;
audioEngine.volume = bgmVolume;
audioEngine.muted = (bgmVolume === 0);
asmrEngine.volume = asmrVolume;
asmrEngine.muted = (asmrVolume === 0);

window.manualTimeOverride = safeStorageGet('env_time_override', 'auto');
window.manualWeatherOverride = safeStorageGet('env_weather_override', 'auto');

let currentDisplayMode = safeStorageGet('env_display_mode', 'list');
let readerFontSize = safeStorageGet('marizon_reader_font_size', 'md');
if (!['sm', 'md', 'lg'].includes(readerFontSize)) readerFontSize = 'md';
let bookmarkedIds = new Set(MUtils.safeParseJsonArray ? MUtils.safeParseJsonArray(safeStorageGet('marizon_bookmarks', '[]')) : []);
let onlyBookmarkedFilter = false;
let currentDetailKey = null;
let currentDetailView = null;

let isRestMode = false;
let isAdmin = false;
let loggedInUser = '';
let currentView = 'posts';
let currentPage = 1;
const postsPerPage = 6;
let allPosts = [];
let allHorizons = [];
let allLetters = [];
const DEFAULT_PAGE_TITLE = '수평선 너머의 서재';
let editTargetKey = null;
let isEditDirty = false;
let searchKeyword = '';
let searchAuthor = 'all';
let isSubmitting = false;
let searchDebounceTimer = null;

function safeDecodeURIComponent(str) {
    try {
        return decodeURIComponent(String(str || ''));
    } catch {
        return '';
    }
}

// ✍️ 실시간 글자 수 카운터 및 임시저장 상태 표시 엔진
function updateCharCounter(type) {
    if (type === 'post') {
        const content = document.getElementById('post-content')?.value || '';
        const title = document.getElementById('post-title')?.value || '';
        const counter = document.getElementById('post-char-counter');
        const clearBtn = document.getElementById('clear-post-draft-btn');
        if (counter) {
            const stats = MUtils.countTextStats ? MUtils.countTextStats(content) : { withSpaces: content.length, noSpaces: content.replace(/\s+/g, '').length };
            counter.innerText = `공백 포함 ${stats.withSpaces.toLocaleString()}자 · 공백 제외 ${stats.noSpaces.toLocaleString()}자`;
        }
        if (clearBtn) {
            clearBtn.style.display = (!editTargetKey && (title || content)) ? 'inline-block' : 'none';
        }
    } else if (type === 'letter') {
        const title = document.getElementById('letter-title')?.value || '';
        const content = document.getElementById('letter-content')?.value || '';
        const counter = document.getElementById('letter-char-counter');
        const clearBtn = document.getElementById('clear-letter-draft-btn');
        if (counter) {
            const stats = MUtils.countTextStats ? MUtils.countTextStats(content) : { withSpaces: content.length, noSpaces: content.replace(/\s+/g, '').length };
            const titleOver = title.length > 100;
            const contentOver = stats.withSpaces > 5000;
            counter.innerText = `제목 ${title.length}/100자 · 본문 ${stats.withSpaces.toLocaleString()} / 5,000자 (공백 제외 ${stats.noSpaces.toLocaleString()}자)`;
            counter.classList.toggle('char-over', titleOver || contentOver);
        }
        if (clearBtn) {
            clearBtn.style.display = (title || content) ? 'inline-block' : 'none';
        }
    }
}

function initDraftAutoSaveEngine() {
    const targetFields = ['post-title', 'post-content', 'letter-title', 'letter-content'];
    targetFields.forEach(id => {
        const field = document.getElementById(id);
        if (!field) return;
        const savedDraft = safeStorageGet('draft_' + id, '');
        if (savedDraft) field.value = savedDraft;
        field.addEventListener('input', () => {
            const isPostField = id.startsWith('post-');
            if (isPostField && editTargetKey) {
                isEditDirty = true;
                updateCharCounter('post');
                return;
            }
            safeStorageSet('draft_' + id, field.value);
            const now = new Date();
            const timeStr = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}:${String(now.getSeconds()).padStart(2, '0')}`;
            const statusElem = document.getElementById(isPostField ? 'post-draft-status' : 'letter-draft-status');
            if (statusElem) statusElem.innerText = field.value ? `✓ 임시저장됨 (${timeStr})` : '';
            updateCharCounter(isPostField ? 'post' : 'letter');
        });
    });
    updateCharCounter('post');
    updateCharCounter('letter');
}

function clearDraftCacheStorage(type) {
    if (type === 'post') {
        safeStorageRemove('draft_post-title');
        safeStorageRemove('draft_post-content');
        const st = document.getElementById('post-draft-status');
        if (st) st.innerText = '';
        updateCharCounter('post');
    } else if (type === 'letter') {
        safeStorageRemove('draft_letter-title');
        safeStorageRemove('draft_letter-content');
        const st = document.getElementById('letter-draft-status');
        if (st) st.innerText = '';
        updateCharCounter('letter');
    }
}

window.clearDraftManual = function(type) {
    if (type !== 'post' && type !== 'letter') return;
    showSystemConfirm('작성 중인 초안을 모두 비우시겠습니까?', () => {
        if (type === 'post') {
            const titleEl = document.getElementById('post-title');
            const contentEl = document.getElementById('post-content');
            if (titleEl) titleEl.value = '';
            if (contentEl) contentEl.value = '';
            clearDraftCacheStorage('post');
        } else {
            const titleEl = document.getElementById('letter-title');
            const contentEl = document.getElementById('letter-content');
            if (titleEl) titleEl.value = '';
            if (contentEl) contentEl.value = '';
            clearDraftCacheStorage('letter');
        }
    });
};

// 🔒 모달 오픈 시 바깥 배경 스크롤 완전 잠금/복원 엔진 (모바일 터치 & PC 휠 스크롤 체이닝 원천 차단)
let lockedScrollY = 0;
let isBodyScrollLocked = false;
let lastFocusedBeforeModal = null;
let lastPointerDownTarget = null;
window.handleModalBackdropClick = function(event, closeFn) {
    if (event && event.target === event.currentTarget && lastPointerDownTarget === event.currentTarget && typeof closeFn === 'function') {
        closeFn();
    }
};
const ALL_MODAL_IDS = [
    'detail-modal',
    'library-modal',
    'backup-modal',
    'login-modal',
    'donation-modal',
    'pin-modal',
    'sound-modal',
    'env-modal',
    'system-modal'
];
const FOCUS_MODAL_ORDER = [
    'system-modal',
    'pin-modal',
    'env-modal',
    'sound-modal',
    'library-modal',
    'backup-modal',
    'donation-modal',
    'login-modal',
    'detail-modal'
];

function isAnyModalOpen() {
    return ALL_MODAL_IDS.some(id => {
        const el = document.getElementById(id);
        return el && (el.style.display === 'flex' || el.style.display === 'block');
    });
}

function getTopOpenModal() {
    for (const id of FOCUS_MODAL_ORDER) {
        const el = document.getElementById(id);
        if (el && (el.style.display === 'flex' || el.style.display === 'block')) return el;
    }
    return null;
}

function getModalFocusableElements(modalEl) {
    if (!modalEl) return [];
    const selector = 'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
    return Array.from(modalEl.querySelectorAll(selector)).filter(el =>
        el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden'
    );
}

function syncModalScrollLock() {
    if (isAnyModalOpen()) {
        if (!isBodyScrollLocked) {
            lastFocusedBeforeModal = document.activeElement instanceof HTMLElement ? document.activeElement : null;
            lockedScrollY = window.scrollY || document.documentElement.scrollTop || 0;
            document.documentElement.classList.add('no-scroll');
            document.body.classList.add('no-scroll');
            document.body.style.top = `-${lockedScrollY}px`;
            isBodyScrollLocked = true;
        }
    } else {
        if (isBodyScrollLocked) {
            document.documentElement.classList.remove('no-scroll');
            document.body.classList.remove('no-scroll');
            document.body.style.top = '';
            isBodyScrollLocked = false;
            window.scrollTo({ top: lockedScrollY, behavior: 'instant' });
            try {
                if (lastFocusedBeforeModal && document.contains(lastFocusedBeforeModal) && typeof lastFocusedBeforeModal.focus === 'function') {
                    lastFocusedBeforeModal.focus({ preventScroll: true });
                }
            } catch {}
            lastFocusedBeforeModal = null;
        }
    }
}
window.syncModalScrollLock = syncModalScrollLock;

// 🎵 소리 설정 모달 (개별 볼륨 슬라이더 + 트랙 정보 및 재생 상태 실시간 동기화)
function syncAudioTriggerVisual() {
    const playerTrigger = document.getElementById('mini-audio-trigger');
    if (playerTrigger) {
        playerTrigger.classList.toggle('playing', isTrackPlaying);
        playerTrigger.classList.toggle('asmr-active', isAsmrPlaying);
        const statusDesc = (isTrackPlaying && isAsmrPlaying)
            ? 'BGM 및 파도 소리 재생 중 — 소리 설정 열기'
            : (isTrackPlaying ? 'BGM 재생 중 — 소리 설정 열기' : (isAsmrPlaying ? '파도 소리 재생 중 — 소리 설정 열기' : '음악 재생 / 소리 설정'));
        playerTrigger.setAttribute('aria-label', statusDesc);
        playerTrigger.title = statusDesc;
    }
    const mBtn = document.getElementById('btn-music-toggle');
    if (mBtn) mBtn.innerText = isTrackPlaying ? '일시정지' : '음악 재생';
    const aBtn = document.getElementById('btn-asmr-toggle');
    if (aBtn) aBtn.innerText = isAsmrPlaying ? '파도 끄기' : '파도 켜기';
}

function formatAudioTime(sec) {
    if (!Number.isFinite(sec) || sec < 0) return '0:00';
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    return `${m}:${String(s).padStart(2, '0')}`;
}

function updateBgmProgressUI() {
    const seek = document.getElementById('bgm-seek-slider');
    const timeLbl = document.getElementById('bgm-time-label');
    if (!seek || !timeLbl) return;
    const dur = audioEngine.duration;
    const cur = audioEngine.currentTime || 0;
    if (Number.isFinite(dur) && dur > 0) {
        seek.disabled = false;
        seek.max = String(Math.floor(dur));
        seek.value = String(Math.floor(cur));
        timeLbl.innerText = `${formatAudioTime(cur)} / ${formatAudioTime(dur)}`;
    } else {
        seek.disabled = true;
        seek.value = '0';
        timeLbl.innerText = `${formatAudioTime(cur)} / --:--`;
    }
}

function syncMediaSession(isPlaying) {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
    try {
        if (typeof MediaMetadata !== 'undefined') {
            navigator.mediaSession.metadata = new MediaMetadata({
                title: 'Ethereal Horizon',
                artist: 'KUSE',
                album: '수평선 너머의 서재',
                artwork: [
                    { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
                    { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' }
                ]
            });
        }
        navigator.mediaSession.playbackState = isPlaying ? 'playing' : 'paused';
        navigator.mediaSession.setActionHandler('play', () => { if (!isTrackPlaying) togglePlayPause(); });
        navigator.mediaSession.setActionHandler('pause', () => { if (isTrackPlaying) togglePlayPause(); });
    } catch {}
}

function openSoundModal() {
    let modal = document.getElementById('sound-modal');
    const trackTitle = MY_MUSIC_LIST[currentTrackIndex]?.title || 'Ethereal Horizon - KUSE.';
    if (!modal) {
        modal = document.createElement('div');
        modal.id = 'sound-modal';
        modal.className = 'modal';
        modal.setAttribute('role', 'dialog');
        modal.setAttribute('aria-modal', 'true');
        modal.setAttribute('aria-label', '서재의 소리 설정');
        modal.onclick = (e) => window.handleModalBackdropClick(e, () => {
            modal.style.display = 'none';
            syncModalScrollLock();
        });
        modal.innerHTML = `
            <div class="modal-content" onclick="event.stopPropagation()" style="max-width:360px;">
                <h3 style="color:#fff; margin-bottom:18px; font-size:1.15rem;">🎵 서재의 소리 설정</h3>
                <div style="margin-bottom:14px; background:rgba(255,255,255,0.04); padding:16px; border-radius:12px; text-align:left; border:1px solid rgba(255,255,255,0.08);">
                    <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:6px; gap:8px;">
                        <span style="color:#bae6fd; font-size:0.85rem; font-weight:bold;">🎵 배경 음악 (BGM)</span>
                        <button type="button" id="btn-music-toggle" class="sound-toggle-btn music" onclick="window.togglePlayPause()">${isTrackPlaying ? '일시정지' : '음악 재생'}</button>
                    </div>
                    <div id="bgm-track-name" style="font-size:0.75rem; color:#94a3b8; margin-bottom:10px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${escapeHtml(trackTitle)}</div>
                    <div style="display:flex; align-items:center; gap:8px; margin-bottom:10px;">
                        <input type="range" id="bgm-seek-slider" aria-label="배경 음악 재생 위치" min="0" max="100" step="1" value="0" disabled oninput="window.seekBgm(this.value)" style="flex:1; accent-color:#90e0ef; cursor:pointer;">
                        <span id="bgm-time-label" style="font-size:0.72rem; color:#94a3b8; min-width:66px; text-align:right; font-variant-numeric:tabular-nums;">0:00 / --:--</span>
                    </div>
                    <div style="display:flex; align-items:center; gap:10px;">
                        <span style="font-size:0.74rem; color:#94a3b8;">볼륨</span>
                        <input type="range" id="bgm-vol-slider" aria-label="배경 음악 볼륨" min="0" max="1" step="0.01" value="${bgmVolume}" oninput="window.setBgmVolume(this.value)" style="flex:1; accent-color:#38bdf8; cursor:pointer;">
                        <span id="bgm-vol-label" style="font-size:0.78rem; color:#cbd5e1; width:38px; text-align:right; font-variant-numeric:tabular-nums;">${Math.round(bgmVolume * 100)}%</span>
                    </div>
                </div>
                <div style="margin-bottom:20px; background:rgba(255,255,255,0.04); padding:16px; border-radius:12px; text-align:left; border:1px solid rgba(255,255,255,0.08);">
                    <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:12px; gap:8px;">
                        <span style="color:#a7f3d0; font-size:0.85rem; font-weight:bold;">🌊 파도 소리 (ASMR)</span>
                        <button type="button" id="btn-asmr-toggle" class="sound-toggle-btn asmr" onclick="window.toggleAsmr()">${isAsmrPlaying ? '파도 끄기' : '파도 켜기'}</button>
                    </div>
                    <div style="display:flex; align-items:center; gap:10px;">
                        <span style="font-size:0.74rem; color:#94a3b8;">볼륨</span>
                        <input type="range" id="asmr-vol-slider" aria-label="파도 소리 볼륨" min="0" max="1" step="0.01" value="${asmrVolume}" oninput="window.setAsmrVolume(this.value)" style="flex:1; accent-color:#34d399; cursor:pointer;">
                        <span id="asmr-vol-label" style="font-size:0.78rem; color:#cbd5e1; width:38px; text-align:right; font-variant-numeric:tabular-nums;">${Math.round(asmrVolume * 100)}%</span>
                    </div>
                </div>
                <button type="button" onclick="document.getElementById('sound-modal').style.display='none'; window.syncModalScrollLock();" class="cancel-btn" style="width:100%; border-radius:10px;">닫기</button>
            </div>
        `;
        document.body.appendChild(modal);
    }
    syncAudioTriggerVisual();
    updateBgmProgressUI();
    modal.style.display = 'flex';
    syncModalScrollLock();
}
window.openSoundModal = openSoundModal;

window.seekBgm = function(val) {
    const sec = parseFloat(val);
    if (Number.isFinite(sec) && Number.isFinite(audioEngine.duration)) {
        audioEngine.currentTime = Math.max(0, Math.min(sec, audioEngine.duration));
        updateBgmProgressUI();
    }
};

window.setBgmVolume = function(val) {
    bgmVolume = MUtils.clampVolume ? MUtils.clampVolume(val, 0.65) : parseFloat(val);
    audioEngine.volume = bgmVolume;
    audioEngine.muted = (bgmVolume === 0);
    safeStorageSet('marizon_bgm_volume', bgmVolume);
    const lbl = document.getElementById('bgm-vol-label');
    if (lbl) lbl.innerText = Math.round(bgmVolume * 100) + '%';
};

window.setAsmrVolume = function(val) {
    asmrVolume = MUtils.clampVolume ? MUtils.clampVolume(val, 0.55) : parseFloat(val);
    asmrEngine.volume = asmrVolume;
    asmrEngine.muted = (asmrVolume === 0);
    safeStorageSet('marizon_asmr_volume', asmrVolume);
    const lbl = document.getElementById('asmr-vol-label');
    if (lbl) lbl.innerText = Math.round(asmrVolume * 100) + '%';
};

let isAsmrPlayPending = false;
function toggleAsmr() {
    if (isAsmrPlaying || isAsmrPlayPending) {
        isAsmrPlayPending = false;
        asmrEngine.pause();
        isAsmrPlaying = false;
        syncAudioTriggerVisual();
    } else {
        asmrEngine.volume = asmrVolume;
        asmrEngine.muted = (asmrVolume === 0);
        isAsmrPlayPending = true;
        asmrEngine.play().then(() => {
            isAsmrPlayPending = false;
            isAsmrPlaying = true;
            syncAudioTriggerVisual();
        }).catch((err) => {
            isAsmrPlayPending = false;
            isAsmrPlaying = false;
            syncAudioTriggerVisual();
            if (err && err.name === 'AbortError') return;
            showSystemAlert('파도 소리를 재생할 수 없습니다. 브라우저 소리 설정을 확인해 주세요.');
        });
    }
}
window.toggleAsmr = toggleAsmr;

function initMusicPlayerEngine() {
    if (MY_MUSIC_LIST.length === 0) return;
    const playerTrigger = document.getElementById('mini-audio-trigger');
    audioEngine.src = encodeURI(MY_MUSIC_LIST[currentTrackIndex].src);
    if (playerTrigger) playerTrigger.addEventListener('click', openSoundModal);

    audioEngine.addEventListener('play', () => { isTrackPlaying = true; syncAudioTriggerVisual(); syncMediaSession(true); updateBgmProgressUI(); });
    audioEngine.addEventListener('pause', () => { isTrackPlaying = false; syncAudioTriggerVisual(); syncMediaSession(false); });
    audioEngine.addEventListener('timeupdate', updateBgmProgressUI);
    audioEngine.addEventListener('loadedmetadata', updateBgmProgressUI);
    audioEngine.addEventListener('durationchange', updateBgmProgressUI);
    audioEngine.addEventListener('canplay', updateBgmProgressUI);
    audioEngine.addEventListener('ended', () => {
        currentTrackIndex = (currentTrackIndex + 1) % MY_MUSIC_LIST.length;
        audioEngine.src = encodeURI(MY_MUSIC_LIST[currentTrackIndex].src);
        audioEngine.play().then(() => {
            isTrackPlaying = true;
            syncAudioTriggerVisual();
        }).catch(() => {
            isTrackPlaying = false;
            syncAudioTriggerVisual();
        });
    });

    asmrEngine.addEventListener('play', () => { isAsmrPlaying = true; syncAudioTriggerVisual(); });
    asmrEngine.addEventListener('pause', () => { isAsmrPlaying = false; syncAudioTriggerVisual(); });
}

let isBgmPlayPending = false;
function togglePlayPause() {
    if (isTrackPlaying || isBgmPlayPending) {
        isBgmPlayPending = false;
        audioEngine.pause();
        isTrackPlaying = false;
        syncAudioTriggerVisual();
    } else {
        audioEngine.volume = bgmVolume;
        audioEngine.muted = (bgmVolume === 0);
        isBgmPlayPending = true;
        audioEngine.play().then(() => {
            isBgmPlayPending = false;
            isTrackPlaying = true;
            syncAudioTriggerVisual();
        }).catch((err) => {
            isBgmPlayPending = false;
            isTrackPlaying = false;
            syncAudioTriggerVisual();
            if (err && err.name === 'AbortError') return;
            showSystemAlert('배경 음악을 재생할 수 없습니다. 브라우저 소리 설정을 확인해 주세요.');
        });
    }
}
window.togglePlayPause = togglePlayPause;

// 🔖 책갈피(북마크) 시스템
function saveBookmarksToStorage() {
    safeStorageSet('marizon_bookmarks', JSON.stringify(Array.from(bookmarkedIds)));
}

window.toggleBookmark = function(id, event) {
    if (event) event.stopPropagation();
    if (bookmarkedIds.has(id)) bookmarkedIds.delete(id);
    else bookmarkedIds.add(id);
    saveBookmarksToStorage();
    renderUI();
    updateDetailBookmarkUI();
    if (currentDetailKey) renderDetailNavBar();
};

window.toggleCurrentDetailBookmark = function() {
    if (!currentDetailKey) return;
    window.toggleBookmark(currentDetailKey);
};

window.toggleBookmarkFilter = function() {
    onlyBookmarkedFilter = !onlyBookmarkedFilter;
    currentPage = 1;
    const btn = document.getElementById('bookmark-filter-btn');
    if (btn) {
        btn.classList.toggle('active', onlyBookmarkedFilter);
        btn.setAttribute('aria-pressed', String(onlyBookmarkedFilter));
    }
    renderUI();
};

function updateDetailBookmarkUI() {
    const btn = document.getElementById('detail-bookmark-btn');
    if (!btn || !currentDetailKey) return;
    const isMarked = bookmarkedIds.has(currentDetailKey);
    btn.classList.toggle('active', isMarked);
    btn.setAttribute('aria-pressed', String(isMarked));
    btn.innerText = isMarked ? '🔖 책갈피됨' : '🔖 책갈피 안 됨';
    btn.title = isMarked ? '책갈피 해제 (클릭 시 해제)' : '책갈피 등록 (클릭 시 등록)';
}

// 독서 모달 글자 크기 조절
function syncReaderFontSizeButtons() {
    document.querySelectorAll('.font-size-btn').forEach(btn => {
        const isActive = btn.getAttribute('data-size') === readerFontSize;
        btn.classList.toggle('active', isActive);
        btn.setAttribute('aria-pressed', String(isActive));
    });
}

window.setReaderFontSize = function(size) {
    if (!['sm', 'md', 'lg'].includes(size)) return;
    readerFontSize = size;
    safeStorageSet('marizon_reader_font_size', size);
    const textElem = document.getElementById('detail-text');
    if (textElem) {
        textElem.className = 'reader-font-' + size;
        updateDetailScrollProgress();
        requestAnimationFrame(updateDetailScrollProgress);
    }
    syncReaderFontSizeButtons();
};

function injectRandomMemoryButton() {
    if (document.getElementById('random-memory-btn')) return;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.id = 'random-memory-btn';
    btn.innerHTML = '🐚';
    btn.title = "파도에 밀려온 과거의 조각 (현재 필터 기준으로 랜덤 글 뽑기)";
    btn.setAttribute('aria-label', '랜덤 기록 뽑기');
    btn.onclick = () => {
        const targetView = (currentView === 'letters') ? 'posts' : currentView;
        const targetPool = (currentView === 'letters') ? allPosts : getFilteredArray();
        if (targetPool.length === 0) {
            return showSystemAlert('현재 선택된 조건에 해당하는 기록이 바다에 존재하지 않습니다.');
        }
        const randomPost = targetPool[Math.floor(Math.random() * targetPool.length)];
        openDetailModal(randomPost.id, targetView);
    };
    document.body.appendChild(btn);
}

window.openLibraryModal = function() {
    const m = document.getElementById('library-modal');
    if (m) { m.style.display = 'flex'; syncModalScrollLock(); }
};
window.closeLibraryModal = function() {
    const m = document.getElementById('library-modal');
    if (m) { m.style.display = 'none'; syncModalScrollLock(); }
};

const secureConfig = {
    apiKey: "AIzaSyC7nqQqEJcFp_jdy4wVG33WYXIj5xWJuV0",
    authDomain: "star-bock.firebaseapp.com",
    databaseURL: "https://star-bock-default-rtdb.firebaseio.com",
    projectId: "star-bock",
    storageBucket: "star-bock.firebasestorage.app",
    messagingSenderId: "351507784717",
    appId: "1:351507784717:web:e22bb5718c0ebfbd3ca144",
    measurementId: "G-3EM79479JT"
};

let database = null;
try {
    if (typeof firebase !== 'undefined') {
        firebase.initializeApp(secureConfig);
        database = firebase.database();
        if (firebase.appCheck && window.location.hostname.includes('marizon.live')) {
            const appCheck = firebase.appCheck();
            appCheck.activate('6LeF0yctAAAAAD-CVI-X1HI3qIi9n_ySlFces9ag', true);
        }
    }
} catch (error) {
    console.error("Firebase 초기화 에러:", error);
}

function updateEnvNotiUI() {
    const statusEl = document.getElementById('env-noti-status');
    const btnEl = document.getElementById('env-noti-btn');
    if (!statusEl || !btnEl) return;
    if (!("Notification" in window)) {
        statusEl.innerText = '이 브라우저는 웹 푸시 알림을 지원하지 않습니다.';
        btnEl.innerText = '미지원';
        btnEl.disabled = true;
        return;
    }
    const perm = Notification.permission;
    if (perm === 'granted') {
        statusEl.innerText = '새 기록 알림이 켜져 있습니다.';
        btnEl.innerText = '토큰 갱신';
        btnEl.disabled = false;
    } else if (perm === 'denied') {
        statusEl.innerText = '브라우저 설정에서 알림이 차단되어 있습니다.';
        btnEl.innerText = '차단됨';
        btnEl.disabled = false;
    } else {
        statusEl.innerText = '새 기록이 올라올 때 브라우저 알림을 받을 수 있습니다.';
        btnEl.innerText = '알림 켜기';
        btnEl.disabled = false;
    }
}

function requestNotificationPermission(isUserInitiated = false) {
    if (!("Notification" in window)) {
        if (isUserInitiated) showSystemAlert('현재 브라우저에서는 웹 푸시 알림을 지원하지 않습니다.');
        updateEnvNotiUI();
        return;
    }
    if (Notification.permission === 'denied') {
        if (isUserInitiated) showSystemAlert('브라우저 설정에서 알림 권한이 차단되어 있습니다. 사이트 설정에서 알림을 허용해 주세요.');
        updateEnvNotiUI();
        return;
    }
    if (!database) {
        if (isUserInitiated) showSystemAlert('서버에 연결되지 않아 알림을 등록할 수 없습니다.');
        updateEnvNotiUI();
        return;
    }
    Notification.requestPermission().then((permission) => {
        updateEnvNotiUI();
        if (permission !== 'granted') {
            if (isUserInitiated) {
                if (permission === 'denied') {
                    showSystemAlert('알림 권한이 거부되었습니다. 브라우저 사이트 설정에서 알림을 허용할 수 있습니다.');
                } else {
                    showSystemAlert('알림 권한 요청이 취소되었습니다.');
                }
            }
            return;
        }
        if (typeof firebase !== 'undefined' && firebase.messaging && 'serviceWorker' in navigator) {
            bindForegroundFcmListener();
            const messaging = firebase.messaging();
            navigator.serviceWorker.ready.then((registration) => {
                return messaging.getToken({
                    vapidKey: 'BP8mVTuhszB5HkdHqMC3Lo-flElm8Jj06TGct_qEdzhn30bmgxfYKlG8z0n2DE0BD6L_upJVfliSX9Ua0vCg5Pg',
                    serviceWorkerRegistration: registration
                }).then((currentToken) => {
                    if (!currentToken) {
                        if (isUserInitiated) showSystemAlert('새 기록 알림이 활성화되었습니다.');
                        return;
                    }
                    const cleanToken = currentToken.replace(/[.#$\[\]]/g, '_');
                    let tokenPath = 'fcmTokens/visitors/' + cleanToken;
                    if (isAdmin && (loggedInUser === '아시' || loggedInUser === '하은')) {
                        tokenPath = 'fcmTokens/admins/' + loggedInUser + '/' + cleanToken;
                    }
                    const cacheKey = `last_token_path_${loggedInUser || 'visitor'}`;
                    if (safeStorageGet(cacheKey) === tokenPath) {
                        if (isUserInitiated) showSystemAlert('새 글 알림 수신 상태가 정상 확인되었습니다.');
                        return;
                    }
                    return database.ref(tokenPath).set(currentToken).then(() => {
                        safeStorageSet(cacheKey, tokenPath);
                        if (isUserInitiated) showSystemAlert('새 기록 푸시 알림이 활성화되었습니다.');
                    }).catch(() => {
                        if (isUserInitiated) showSystemAlert('브라우저 알림 권한은 허용되었으나 서버 토큰 등록에 실패했습니다.');
                    });
                });
            }).catch(() => {
                if (isUserInitiated) showSystemAlert('브라우저 알림은 허용되었으나 푸시 토큰 발급에 실패했습니다.');
            });
        } else if (isUserInitiated) {
            showSystemAlert('새 기록 알림 권한이 허용되었습니다.');
        }
    }).catch(() => {
        updateEnvNotiUI();
        if (isUserInitiated) showSystemAlert('알림 권한 확인 중 오류가 발생했습니다.');
    });
}

let fcmOnMessageBound = false;
function bindForegroundFcmListener() {
    if (fcmOnMessageBound) return;
    if (typeof firebase === 'undefined' || !firebase.messaging) return;
    try {
        const isSupported = typeof firebase.messaging.isSupported === 'function' ? firebase.messaging.isSupported() : true;
        if (!isSupported) return;
        const messaging = firebase.messaging();
        if (messaging && typeof messaging.onMessage === 'function') {
            messaging.onMessage((payload) => {
                const title = payload?.notification?.title || payload?.data?.title || NOTIFICATION_CONFIG.postTitle;
                const body = payload?.notification?.body || payload?.data?.body || NOTIFICATION_CONFIG.postBody;
                sendNotification(title, body);
            });
            fcmOnMessageBound = true;
        }
    } catch {}
}

window.enableVisitorNotifications = function() {
    requestNotificationPermission(true);
};

function sendNotification(title, body) {
    if (!("Notification" in window) || Notification.permission !== "granted") return;
    const now = Date.now();
    const lastNotiTime = Number(safeStorageGet('last_noti_time', '0')) || 0;
    const lastNotiBody = safeStorageGet('last_noti_body', '');
    if (now - lastNotiTime < 5000 && lastNotiBody === body) return;
    safeStorageSet('last_noti_time', now.toString());
    safeStorageSet('last_noti_body', body);
    const options = { body, icon: NOTIFICATION_CONFIG.icon, badge: NOTIFICATION_CONFIG.badge, vibrate: NOTIFICATION_CONFIG.vibrate, tag: 'library-notification' };
    if ('serviceWorker' in navigator) {
        navigator.serviceWorker.ready.then(reg => reg.showNotification(title, options)).catch(() => new Notification(title, options));
    } else {
        new Notification(title, options);
    }
}

function hideLoadingScreen() {
    const loader = document.getElementById('loading-screen');
    if (loader && !loader.classList.contains('fade-out')) {
        loader.classList.add('fade-out');
        setTimeout(() => {
            loader.style.display = 'none';
            loader.setAttribute('aria-hidden', 'true');
        }, 550);
        setTimeout(() => {
            const params = new URLSearchParams(window.location.search);
            const skipWelcome = params.get('autostart') === '1' || window.location.hash.startsWith('#post=');
            if (!skipWelcome && safeStorageGet('library_welcomed') !== 'true') {
                safeStorageSet('library_welcomed', 'true');
                window.openLibraryModal();
            }
        }, 300);
    }
}
if (document.readyState === 'complete') hideLoadingScreen();
else window.addEventListener('DOMContentLoaded', () => setTimeout(hideLoadingScreen, 120));

window.setDisplayMode = function(mode) {
    currentDisplayMode = mode;
    currentPage = 1;
    safeStorageSet('env_display_mode', mode);
    if (window.infiniteObserver) { window.infiniteObserver.disconnect(); window.infiniteObserver = null; }
    renderUI();
};

function closeAllCustomDropdowns() {
    document.querySelectorAll('.custom-dropdown.open').forEach(d => {
        d.classList.remove('open');
        const trig = d.querySelector('.custom-dropdown-trigger');
        if (trig) trig.setAttribute('aria-expanded', 'false');
    });
}
window.closeAllCustomDropdowns = closeAllCustomDropdowns;

window.toggleCustomDropdown = function(dropdownId, e) {
    if (e) e.stopPropagation();
    const target = document.getElementById(dropdownId);
    if (!target) return;
    const isOpen = target.classList.contains('open');
    closeAllCustomDropdowns();
    if (!isOpen) {
        target.classList.add('open');
        const trig = target.querySelector('.custom-dropdown-trigger');
        if (trig) trig.setAttribute('aria-expanded', 'true');
    }
};

window.selectDisplayModeOption = function(mode, e) {
    if (e) e.stopPropagation();
    closeAllCustomDropdowns();
    window.setDisplayMode(mode);
};

window.selectAuthorFilterOption = function(val, labelText, e) {
    if (e) e.stopPropagation();
    searchAuthor = val || 'all';
    const labelElem = document.getElementById('author-filter-label');
    if (labelElem) labelElem.innerText = labelText;
    const dropdown = document.getElementById('author-filter-dropdown');
    if (dropdown) {
        closeAllCustomDropdowns();
        dropdown.querySelectorAll('.custom-dropdown-item').forEach(item => {
            const sel = item.getAttribute('data-val') === val;
            item.classList.toggle('selected', sel);
            item.setAttribute('aria-selected', String(sel));
        });
    }
    window.handleSearch(true);
};

window.quickToggleAuthorFilter = function(authorName) {
    const nextVal = searchAuthor === authorName ? 'all' : authorName;
    const labelMap = { all: '전체 기록자 보기', '아시': '아시 님', '하은': '하은 님' };
    window.selectAuthorFilterOption(nextVal, labelMap[nextVal] || '전체 기록자 보기');
};

document.addEventListener('click', function() {
    closeAllCustomDropdowns();
});

function formatTo24Hour(dateStr) {
    return MUtils.formatTo24Hour ? MUtils.formatTo24Hour(dateStr) : String(dateStr || '');
}

function parseCustomDate(dateStr) {
    return MUtils.parseCustomDate ? MUtils.parseCustomDate(dateStr) : 0;
}

function escapeHtml(text) {
    return MUtils.escapeHtml ? MUtils.escapeHtml(text) : String(text || '');
}

function highlightSearchKeyword(text, keyword) {
    return MUtils.highlightSearchKeyword ? MUtils.highlightSearchKeyword(text, keyword) : escapeHtml(text);
}

let systemModalQueue = [];
let activeSystemModal = null;

function openNextSystemModal() {
    if (activeSystemModal) return;
    const modalElem = document.getElementById('system-modal');
    if (systemModalQueue.length === 0) {
        if (modalElem) modalElem.style.display = 'none';
        syncModalScrollLock();
        return;
    }
    const next = systemModalQueue.shift();
    activeSystemModal = next;
    if (document.getElementById('system-title')) document.getElementById('system-title').innerText = next.title;
    if (document.getElementById('system-message')) document.getElementById('system-message').innerText = next.message;
    const btns = document.getElementById('system-buttons');
    if (btns) {
        btns.innerHTML = '';
        if (next.type === 'alert') {
            const okBtn = document.createElement('button');
            okBtn.type = 'button';
            okBtn.innerText = '확인';
            okBtn.onclick = () => dismissActiveSystemModal(true);
            btns.appendChild(okBtn);
            setTimeout(() => okBtn.focus(), 30);
        } else {
            const confirmBtn = document.createElement('button');
            confirmBtn.type = 'button';
            confirmBtn.innerText = '확인';
            confirmBtn.onclick = () => dismissActiveSystemModal(true);
            const cancelBtn = document.createElement('button');
            cancelBtn.type = 'button';
            cancelBtn.innerText = '취소';
            cancelBtn.className = 'cancel-btn';
            cancelBtn.onclick = () => dismissActiveSystemModal(false);
            btns.appendChild(confirmBtn);
            btns.appendChild(cancelBtn);
            setTimeout(() => cancelBtn.focus(), 30);
        }
    }
    if (modalElem) {
        modalElem.style.display = 'flex';
        syncModalScrollLock();
    }
}

function dismissActiveSystemModal(isConfirm) {
    const prev = activeSystemModal;
    activeSystemModal = null;
    const modalElem = document.getElementById('system-modal');
    if (modalElem) modalElem.style.display = 'none';
    openNextSystemModal();
    if (prev) {
        const cb = isConfirm ? prev.onConfirm : prev.onCancel;
        if (typeof cb === 'function') cb();
    }
}

function showSystemAlert(message, callback) {
    systemModalQueue.push({
        type: 'alert',
        title: '안내',
        message: String(message ?? ''),
        onConfirm: callback || null,
        onCancel: callback || null
    });
    openNextSystemModal();
}

function showSystemConfirm(message, onConfirm, onCancel) {
    systemModalQueue.push({
        type: 'confirm',
        title: '확인',
        message: String(message ?? ''),
        onConfirm: onConfirm || null,
        onCancel: onCancel || null
    });
    openNextSystemModal();
}

function openModal() {
    const loginModal = document.getElementById('login-modal');
    if (loginModal) {
        loginModal.style.display = 'flex';
        syncModalScrollLock();
        const idInput = document.getElementById('admin-id');
        if (idInput) setTimeout(() => idInput.focus(), 40);
    }
}
function closeModal() { if (document.getElementById('login-modal')) { document.getElementById('login-modal').style.display = 'none'; syncModalScrollLock(); } }
function closeDetailModal() {
    currentDetailKey = null;
    currentDetailView = null;
    document.title = DEFAULT_PAGE_TITLE;
    if (window.location.hash.startsWith('#post=')) {
        try { history.replaceState(null, '', window.location.pathname + window.location.search); } catch {}
    }
    const detailModalEl = document.getElementById('detail-modal');
    if (detailModalEl) {
        delete detailModalEl.dataset.detailSig;
        detailModalEl.style.display = 'none';
        syncModalScrollLock();
    }
}
window.openModal = openModal; window.closeModal = closeModal; window.closeDetailModal = closeDetailModal;
window.openDonationModal = function() { if (document.getElementById('donation-modal')) { document.getElementById('donation-modal').style.display = 'flex'; syncModalScrollLock(); } };
window.closeDonationModal = function() { if (document.getElementById('donation-modal')) { document.getElementById('donation-modal').style.display = 'none'; syncModalScrollLock(); } };

// 🔐 2차 인증 및 로그인
let currentPin = '';
let pendingUser = null;
let isLoggingIn = false;
const ENCRYPTED_PIN_HASH = 'c1e2aa2709615856c1c69c742610049ffd1cca68e8f2ffb79e6cee7594499121';
const ADMIN_ACCOUNTS = [
    { name: '아시', codes: [97, 108, 121, 97, 103, 115, 111, 115, 105, 106, 105, 64, 103, 109, 97, 105, 108, 46, 99, 111, 109] },
    { name: '하은', codes: [104, 97, 101, 117, 110, 99, 104, 97, 110, 48, 49, 49, 52, 64, 110, 97, 118, 101, 114, 46, 99, 111, 109] }
];

function decodeAdminEmail(codes) {
    return String.fromCharCode(...codes);
}

function findAdminNameByEmail(email) {
    if (!email) return '기록자';
    const normalized = String(email).trim().toLowerCase();
    const found = ADMIN_ACCOUNTS.find(acc => decodeAdminEmail(acc.codes) === normalized);
    return found ? found.name : '기록자';
}

function resolveAdminLoginEmail(inputId) {
    const trimmed = String(inputId || '').trim();
    const found = ADMIN_ACCOUNTS.find(acc => acc.name === trimmed);
    return found ? decodeAdminEmail(found.codes) : trimmed;
}

if (typeof firebase !== 'undefined' && firebase.auth) {
    firebase.auth().onAuthStateChanged((user) => {
        if (user) {
            if (safeSessionGet('pinAuthenticated') === 'true') {
                finalizeLogin(user, true);
            } else {
                pendingUser = user;
                currentPin = '';
                if (document.getElementById('pin-display')) document.getElementById('pin-display').innerText = '';
                if (document.getElementById('pin-modal')) {
                    document.getElementById('pin-modal').style.display = 'flex';
                    syncModalScrollLock();
                }
            }
        } else {
            pendingUser = null;
            isAdmin = false; loggedInUser = '';
            safeStorageRemove('isAdminLoggedIn'); safeStorageRemove('loggedInUser');
            safeSessionRemove('pinAuthenticated');
            if (database) {
                database.ref('horizons').off();
                database.ref('letters').off();
            }
            rawHorizonsSnapshot = null; allHorizons = []; knownHorizonIds = new Set(); isInitialHorizonLoad = true;
            rawLettersSnapshot = null; allLetters = []; knownLetterIds = new Set(); isInitialLetterLoad = true;
            if (currentDetailView === 'horizons' || currentDetailView === 'letters') {
                closeDetailModal();
            }
            cancelEdit();
            if (typeof window.closeBackupModal === 'function') window.closeBackupModal();
            updateUI();
            renderUI();
        }
    });
}

function finalizeLogin(user, silent) {
    safeSessionSet('pinAuthenticated', 'true');
    isAdmin = true;
    loggedInUser = findAdminNameByEmail(user && user.email);
    safeStorageSet('isAdminLoggedIn', 'true');
    safeStorageSet('loggedInUser', loggedInUser);
    if (!silent) showSystemAlert(`환영합니다, 수평선 너머 바다의 기록자, ${loggedInUser}님.`);
    requestNotificationPermission(false);
    listenPosts(); listenHorizons(); listenLetters();
    updateUI();
}

window.inputPin = function(num) {
    if (currentPin.length < 6) currentPin += num;
    if (document.getElementById('pin-display')) document.getElementById('pin-display').innerText = '●'.repeat(currentPin.length);
};
window.clearPin = function() {
    currentPin = '';
    if (document.getElementById('pin-display')) document.getElementById('pin-display').innerText = '';
};
window.submitPin = function() {
    if (!currentPin) {
        showSystemAlert('2차 인증 번호를 입력해주세요.');
        return;
    }
    if (!pendingUser) {
        if (document.getElementById('pin-modal')) document.getElementById('pin-modal').style.display = 'none';
        syncModalScrollLock();
        return;
    }
    const hashed = MUtils.sha256Hex ? MUtils.sha256Hex('marizon-pin-v1:' + currentPin) : '';
    if (hashed === ENCRYPTED_PIN_HASH) {
        const verifiedUser = pendingUser;
        pendingUser = null;
        if (document.getElementById('pin-modal')) document.getElementById('pin-modal').style.display = 'none';
        window.clearPin();
        syncModalScrollLock();
        finalizeLogin(verifiedUser, false);
    } else {
        pendingUser = null;
        if (document.getElementById('pin-modal')) document.getElementById('pin-modal').style.display = 'none';
        syncModalScrollLock();
        showSystemAlert('올바른 접근이 아닙니다.');
        if (firebase.auth) firebase.auth().signOut().catch(() => {});
        window.clearPin();
    }
};

window.closePinModal = function() {
    pendingUser = null;
    const pinModal = document.getElementById('pin-modal');
    if (pinModal) pinModal.style.display = 'none';
    window.clearPin();
    if (firebase.auth) firebase.auth().signOut().catch(() => {});
    syncModalScrollLock();
};

window.login = function() {
    if (isLoggingIn) return;
    if (typeof firebase === 'undefined' || !firebase.auth) return showSystemAlert('인증 서버에 연결할 수 없습니다. 잠시 후 다시 시도해 주세요.');
    const idElem = document.getElementById('admin-id');
    const pwElem = document.getElementById('admin-pw');
    const submitBtn = document.getElementById('login-submit-btn');
    const inputId = idElem ? idElem.value.trim() : '';
    const inputPw = pwElem ? pwElem.value.trim() : '';
    if (!inputId || !inputPw) return showSystemAlert('서재의 열쇠를 모두 입력해주세요.');
    const targetEmail = resolveAdminLoginEmail(inputId);
    isLoggingIn = true;
    if (submitBtn) { submitBtn.disabled = true; submitBtn.innerText = '인증 중...'; }
    firebase.auth().signInWithEmailAndPassword(targetEmail, inputPw)
        .then(() => { closeModal(); if (idElem) idElem.value = ''; if (pwElem) pwElem.value = ''; })
        .catch(() => showSystemAlert('서재의 열쇠가 맞지 않습니다.'))
        .finally(() => {
            isLoggingIn = false;
            if (submitBtn) { submitBtn.disabled = false; submitBtn.innerText = '로그인'; }
        });
};

window.logout = function() {
    if (typeof firebase === 'undefined' || !firebase.auth) return showSystemAlert('인증 서버에 연결되어 있지 않습니다.');
    firebase.auth().signOut()
        .then(() => { cancelEdit(); showSystemAlert('로그아웃 되었습니다.'); })
        .catch(err => showSystemAlert('로그아웃 중 오류가 발생했습니다: ' + (err.message || err)));
};

function updateUI() {
    const writeSection = document.getElementById('write-section');
    const letterSection = document.getElementById('letter-section');
    const loginBtn = document.getElementById('login-btn');
    const adminMenu = document.getElementById('admin-menu');
    const tabContainer = document.getElementById('view-tab-container');
    const currentUserBtn = document.getElementById('current-user-btn');
    const backupTrigger = document.getElementById('mini-backup-trigger');
    const tabHorizons = document.getElementById('tab-horizons');

    let needsViewSwitch = false;
    if (isAdmin) {
        document.body.classList.add('admin-logged-in');
        if (writeSection) writeSection.style.display = currentView === 'letters' ? 'none' : 'block';
        if (letterSection) letterSection.style.display = 'none';
        if (loginBtn) loginBtn.style.display = 'none';
        if (adminMenu) adminMenu.style.display = 'flex';
        if (tabContainer) tabContainer.style.display = 'flex';
        if (tabHorizons) tabHorizons.style.display = 'inline-block';
        if (currentUserBtn) currentUserBtn.innerText = `기록자 ${loggedInUser}님`;
        if (backupTrigger) backupTrigger.style.display = 'flex';
    } else {
        document.body.classList.remove('admin-logged-in');
        if (writeSection) writeSection.style.display = 'none';
        if (letterSection) letterSection.style.display = 'block';
        if (loginBtn) loginBtn.style.display = 'inline-block';
        if (adminMenu) adminMenu.style.display = 'none';
        if (tabContainer) tabContainer.style.display = 'none';
        if (tabHorizons) tabHorizons.style.display = 'none';
        if (backupTrigger) backupTrigger.style.display = 'none';
        if (currentView !== 'posts') needsViewSwitch = true;
    }

    const letterSubmitBtn = document.getElementById('submit-letter-btn');
    const letterTitle = document.getElementById('letter-title');
    const letterContent = document.getElementById('letter-content');
    const agreeTerms = document.getElementById('agree-terms');
    if (isRestMode) {
        if (letterSubmitBtn) { letterSubmitBtn.disabled = true; letterSubmitBtn.innerText = '바다가 쉬어가는 중입니다'; letterSubmitBtn.style.opacity = '0.5'; }
        if (letterTitle) { letterTitle.disabled = true; letterTitle.placeholder = '현재 바다가 쉬어가는 중이라 편지 작성이 잠시 중단되었습니다.'; }
        if (letterContent) { letterContent.disabled = true; letterContent.placeholder = '현재 수평선 너머로 편지를 띄울 수 없습니다. 바다가 고요히 쉬고 있습니다.'; }
        if (agreeTerms) agreeTerms.disabled = true;
    } else {
        if (letterSubmitBtn && !isSubmitting) { letterSubmitBtn.disabled = false; letterSubmitBtn.innerText = '편지 띄우기'; letterSubmitBtn.style.opacity = '1'; }
        if (letterTitle) { letterTitle.disabled = false; letterTitle.placeholder = '편지 제목을 입력해주세요. (최대 100자)'; }
        if (letterContent) { letterContent.disabled = false; letterContent.placeholder = '기록자 분들에게 띄워 보낼 편지의 내용을 입력해주세요.'; }
        if (agreeTerms) agreeTerms.disabled = false;
    }

    if (needsViewSwitch) {
        switchView('posts');
    } else {
        renderUI();
    }
}

function switchView(view) {
    if (editTargetKey && currentView !== view) {
        cancelEdit();
    }
    if (!isAdmin && (view === 'letters' || view === 'horizons')) { currentView = 'posts'; return; }
    currentView = view; currentPage = 1;
    const tabPosts = document.getElementById('tab-posts');
    const tabHorizons = document.getElementById('tab-horizons');
    const tabLetters = document.getElementById('tab-letters');
    const mainTitle = document.getElementById('section-main-title');
    const writeTitle = document.getElementById('write-title');
    const submitPostBtn = document.getElementById('submit-post-btn');
    const writeSection = document.getElementById('write-section');

    [tabPosts, tabHorizons, tabLetters].forEach(t => {
        if (t) { t.classList.remove('active'); t.setAttribute('aria-selected', 'false'); }
    });

    if (view === 'posts') {
        if (tabPosts) { tabPosts.classList.add('active'); tabPosts.setAttribute('aria-selected', 'true'); }
        if (mainTitle) mainTitle.innerText = "기록된 바다";
        if (writeSection && isAdmin) writeSection.style.display = 'block';
        if (writeTitle && !editTargetKey) writeTitle.innerText = "새로운 기록 남기기";
        if (submitPostBtn && !editTargetKey) submitPostBtn.innerText = "기록하기";
    } else if (view === 'horizons') {
        if (tabHorizons) { tabHorizons.classList.add('active'); tabHorizons.setAttribute('aria-selected', 'true'); }
        if (mainTitle) mainTitle.innerText = "수평선 너머";
        if (writeSection && isAdmin) writeSection.style.display = 'block';
        if (writeTitle && !editTargetKey) writeTitle.innerText = "수평선 너머에 비밀 기록하기";
        if (submitPostBtn && !editTargetKey) submitPostBtn.innerText = "비밀 기록하기";
    } else {
        if (tabLetters) { tabLetters.classList.add('active'); tabLetters.setAttribute('aria-selected', 'true'); }
        if (mainTitle) mainTitle.innerText = "띄워진 편지";
        if (writeSection) writeSection.style.display = 'none';
    }
    renderUI();
}
window.switchView = switchView;

function syncSearchClearBtn() {
    const clearBtn = document.getElementById('search-clear-btn');
    const input = document.getElementById('search-input');
    if (clearBtn && input) {
        clearBtn.style.display = input.value.length > 0 ? 'flex' : 'none';
    }
}

window.clearSearchInput = function() {
    const input = document.getElementById('search-input');
    if (input) {
        input.value = '';
        input.focus();
    }
    syncSearchClearBtn();
    window.handleSearch(true);
};

window.resetAllFilters = function() {
    const input = document.getElementById('search-input');
    if (input) input.value = '';
    searchKeyword = '';
    searchAuthor = 'all';
    onlyBookmarkedFilter = false;
    currentPage = 1;
    syncSearchClearBtn();
    const labelElem = document.getElementById('author-filter-label');
    if (labelElem) labelElem.innerText = '전체 기록자 보기';
    const dropdown = document.getElementById('author-filter-dropdown');
    if (dropdown) {
        dropdown.querySelectorAll('.custom-dropdown-item').forEach(item => {
            const sel = item.getAttribute('data-val') === 'all';
            item.classList.toggle('selected', sel);
            item.setAttribute('aria-selected', String(sel));
        });
    }
    const bmBtn = document.getElementById('bookmark-filter-btn');
    if (bmBtn) { bmBtn.classList.remove('active'); bmBtn.setAttribute('aria-pressed', 'false'); }
    renderUI();
};

window.handleSearch = function(immediate = false) {
    syncSearchClearBtn();
    const runSearch = () => {
        searchKeyword = document.getElementById('search-input') ? document.getElementById('search-input').value.trim() : '';
        currentPage = 1;
        renderUI();
    };
    if (searchDebounceTimer) clearTimeout(searchDebounceTimer);
    if (immediate) runSearch();
    else searchDebounceTimer = setTimeout(runSearch, 120);
};

function getFilteredArray(overrideView) {
    const activeView = overrideView || currentView;
    const baseArray = activeView === 'posts' ? allPosts : (activeView === 'horizons' ? allHorizons : allLetters);
    if (MUtils.filterArchiveItems) {
        return MUtils.filterArchiveItems(baseArray, {
            view: activeView,
            author: searchAuthor,
            onlyBookmarked: onlyBookmarkedFilter,
            bookmarkedIds,
            keyword: searchKeyword
        });
    }
    return baseArray;
}

let rawPostsSnapshot = null, rawHorizonsSnapshot = null, rawLettersSnapshot = null;
let isInitialPostLoad = true, knownPostIds = new Set();
let isInitialHorizonLoad = true, knownHorizonIds = new Set();
let isInitialLetterLoad = true, knownLetterIds = new Set();
let postLoadError = false;
let initialHashHandled = false;

function tryOpenHashPost() {
    if (initialHashHandled) return;
    if (window.location.hash && window.location.hash.startsWith('#post=')) {
        const postId = safeDecodeURIComponent(window.location.hash.slice('#post='.length));
        const found = postId ? allPosts.find(p => p.id === postId) : null;
        if (found) {
            initialHashHandled = true;
            openDetailModal(found.id, 'posts');
        } else if (!postId || !isInitialPostLoad) {
            initialHashHandled = true;
            try { history.replaceState(null, '', window.location.pathname + window.location.search); } catch {}
            showSystemAlert('요청하신 기록을 찾을 수 없거나 삭제되었습니다.');
        }
    }
}

function listenPosts() {
    if (!database) {
        if (initialLoadTimeoutId) { clearTimeout(initialLoadTimeoutId); initialLoadTimeoutId = null; }
        isInitialPostLoad = false;
        postLoadError = true;
        renderUI();
        return;
    }
    database.ref('posts').off();
    postLoadError = false;
    database.ref('posts').on('value', (snapshot) => {
        if (initialLoadTimeoutId) { clearTimeout(initialLoadTimeoutId); initialLoadTimeoutId = null; }
        rawPostsSnapshot = snapshot.val(); allPosts = []; let currentIds = new Set();
        let hasNewPost = false, newPostAuthor = '';
        if (rawPostsSnapshot) {
            Object.keys(rawPostsSnapshot).forEach((key) => {
                allPosts.push({ id: key, ...rawPostsSnapshot[key] }); currentIds.add(key);
                if (!isInitialPostLoad && !knownPostIds.has(key)) { hasNewPost = true; newPostAuthor = rawPostsSnapshot[key].author || '기록자'; }
            });
            allPosts.sort((a, b) => (parseCustomDate(b.date) || 0) - (parseCustomDate(a.date) || 0) || b.id.localeCompare(a.id));
        }
        if (hasNewPost && (!isAdmin || newPostAuthor !== loggedInUser)) sendNotification(NOTIFICATION_CONFIG.postTitle, NOTIFICATION_CONFIG.postBody);
        knownPostIds = currentIds; isInitialPostLoad = false; postLoadError = false;
        if (currentView === 'posts') renderUI();
        tryOpenHashPost();
        syncOpenDetailModalIfNeeded('posts');
    }, () => {
        if (initialLoadTimeoutId) { clearTimeout(initialLoadTimeoutId); initialLoadTimeoutId = null; }
        isInitialPostLoad = false;
        postLoadError = true;
        if (currentView === 'posts') renderUI();
    });
}

function listenHorizons() {
    if (!isAdmin || !database) { isInitialHorizonLoad = false; return; }
    database.ref('horizons').off();
    database.ref('horizons').on('value', (snapshot) => {
        rawHorizonsSnapshot = snapshot.val(); allHorizons = []; let currentIds = new Set();
        let hasNewHorizon = false, newHorizonAuthor = '';
        if (rawHorizonsSnapshot) {
            Object.keys(rawHorizonsSnapshot).forEach((key) => {
                allHorizons.push({ id: key, ...rawHorizonsSnapshot[key] }); currentIds.add(key);
                if (!isInitialHorizonLoad && !knownHorizonIds.has(key)) { hasNewHorizon = true; newHorizonAuthor = rawHorizonsSnapshot[key].author || '기록자'; }
            });
            allHorizons.sort((a, b) => (parseCustomDate(b.date) || 0) - (parseCustomDate(a.date) || 0) || b.id.localeCompare(a.id));
        }
        if (hasNewHorizon && isAdmin && newHorizonAuthor !== loggedInUser) sendNotification("비밀 기록", "수평선 너머에 누군가 은밀한 기록을 남겼습니다.");
        knownHorizonIds = currentIds; isInitialHorizonLoad = false;
        if (currentView === 'horizons') renderUI();
        syncOpenDetailModalIfNeeded('horizons');
    }, () => {
        isInitialHorizonLoad = false;
        if (currentView === 'horizons') renderUI();
    });
}

function listenLetters() {
    if (!isAdmin || !database) { isInitialLetterLoad = false; return; }
    database.ref('letters').off();
    database.ref('letters').on('value', (snapshot) => {
        rawLettersSnapshot = snapshot.val(); allLetters = []; let currentIds = new Set();
        let hasNewLetter = false, newLetterAuthor = '';
        if (rawLettersSnapshot) {
            Object.keys(rawLettersSnapshot).forEach((key) => {
                allLetters.push({ id: key, ...rawLettersSnapshot[key] }); currentIds.add(key);
                if (!isInitialLetterLoad && !knownLetterIds.has(key)) { hasNewLetter = true; newLetterAuthor = rawLettersSnapshot[key].author || '방문자'; }
            });
            allLetters.sort((a, b) => (parseCustomDate(b.date) || 0) - (parseCustomDate(a.date) || 0) || b.id.localeCompare(a.id));
        }
        if (hasNewLetter && isAdmin && newLetterAuthor !== loggedInUser) sendNotification(NOTIFICATION_CONFIG.letterTitle, NOTIFICATION_CONFIG.letterBody);
        knownLetterIds = currentIds; isInitialLetterLoad = false;
        if (currentView === 'letters') renderUI();
        syncOpenDetailModalIfNeeded('letters');
    }, () => {
        isInitialLetterLoad = false;
        if (currentView === 'letters') renderUI();
    });
}

function syncOpenDetailModalIfNeeded(viewType) {
    if (!currentDetailKey || currentDetailView !== viewType) return;
    const modal = document.getElementById('detail-modal');
    if (!modal || (modal.style.display !== 'flex' && modal.style.display !== 'block')) return;
    const sourceList = viewType === 'posts' ? allPosts : (viewType === 'horizons' ? allHorizons : allLetters);
    const updated = sourceList.find(p => p.id === currentDetailKey);
    if (!updated) {
        closeDetailModal();
        showSystemAlert('열람 중이던 기록이 삭제되어 목록으로 돌아갑니다.');
        return;
    }
    const nextSig = `${String(updated.title || '제목 없음')}\u0000${String(updated.content || '')}\u0000${updated.editedDate || ''}`;
    if (modal.dataset.detailSig === nextSig) return;
    const textElem = document.getElementById('detail-text');
    const prevScrollTop = textElem ? textElem.scrollTop : 0;
    openDetailModal(currentDetailKey, viewType);
    if (textElem) {
        textElem.scrollTop = prevScrollTop;
        requestAnimationFrame(updateDetailScrollProgress);
    }
}

function scrollToPosts() {
    const postsSection = document.getElementById('posts-section');
    if (postsSection) {
        const yOffset = postsSection.getBoundingClientRect().top + window.scrollY - 40;
        window.scrollTo({ top: yOffset, behavior: 'smooth' });
    }
}

function isCurrentViewLoading() {
    if (currentView === 'posts') return isInitialPostLoad;
    if (currentView === 'horizons') return isInitialHorizonLoad;
    return isInitialLetterLoad;
}

function renderLoadingSkeletons(container) {
    const frag = document.createDocumentFragment();
    for (let i = 0; i < 4; i++) {
        const sk = document.createElement('div');
        sk.className = 'post-card post-skeleton';
        sk.setAttribute('aria-hidden', 'true');
        sk.innerHTML = `
            <div class="skeleton-line skeleton-title"></div>
            <div class="skeleton-line skeleton-body"></div>
            <div class="skeleton-line skeleton-body"></div>
            <div class="skeleton-line skeleton-body short"></div>
            <div class="skeleton-line skeleton-footer"></div>
        `;
        frag.appendChild(sk);
    }
    container.appendChild(frag);
}

function renderUI(isAppend = false) {
    const container = document.getElementById('posts-container');
    const paginationContainer = document.getElementById('pagination-container');
    const subtitleElem = document.querySelector('.section-subtitle');
    const authorStatsContainer = document.getElementById('author-stats');
    const authorFilterContainer = document.getElementById('author-filter-container');
    const bookmarkBtn = document.getElementById('bookmark-filter-btn');

    if (!container || !paginationContainer) return;

    const targetArray = getFilteredArray();
    const hasActiveFilter = Boolean(searchKeyword || onlyBookmarkedFilter || ((currentView === 'posts' || currentView === 'horizons') && searchAuthor !== 'all'));

    if (!isAppend) {
        container.innerHTML = '';
        paginationContainer.innerHTML = '';
        if (window.infiniteObserver) { window.infiniteObserver.disconnect(); window.infiniteObserver = null; }
        if (currentDisplayMode === 'grid' || currentDisplayMode === 'infinite') container.classList.add('posts-grid-view');
        else container.classList.remove('posts-grid-view');

        if (subtitleElem) {
            let subtitleText = '';
            const countSuffix = hasActiveFilter ? ` (검색 결과 : ${targetArray.length}개)` : '';
            if (currentView === 'posts') {
                subtitleText = `<span style="color: #e2e8f0; font-size: 1.05rem; font-weight: 500; letter-spacing: -0.01em;">아래 바다에 기록된 글들을 클릭하여 읽어주세요!</span><br><span style="color:#90e0ef; font-size:0.85rem; display:inline-block; margin-top:8px;">총 기록된 글 : ${allPosts.length}개${countSuffix}</span>`;
            } else if (currentView === 'horizons') {
                subtitleText = `<span style="color: #e9d5ff; font-size: 1.02rem; font-weight: 500; letter-spacing: -0.01em;">기록자만이 열람할 수 있는 비밀의 바다입니다.</span><br><span style="color:#c9a0ff; font-size:0.85rem; display:inline-block; margin-top:8px;">은밀한 기록 : ${allHorizons.length}개${countSuffix}</span>`;
            } else {
                subtitleText = `<span style="color: #fed7aa; font-size: 1.05rem; font-weight: 500; letter-spacing: -0.01em;">수평선 너머 바다 위에 띄워진 편지들</span><br><span style="color:#f7a37f; font-size:0.85rem; display:inline-block; margin-top:8px;">띄워진 편지 : ${allLetters.length}개${countSuffix}</span>`;
            }

            const modeLabels = {
                list: '📄 리스트 모드',
                grid: '🔲 갤러리 모드',
                infinite: '🌊 스크롤 모드'
            };
            const currentModeLabel = modeLabels[currentDisplayMode] || '📄 리스트 모드';

            let selectHtml = `
            <div style="margin-top: 18px; display: flex; flex-direction: column; align-items: center; width: 100%; gap: 15px;">
                <div style="display: flex; justify-content: center; width: 100%;">
                    <div class="custom-dropdown" id="display-mode-dropdown">
                        <button type="button" class="custom-dropdown-trigger" aria-haspopup="listbox" aria-expanded="false" aria-label="글 목록 표시 모드 선택" onclick="window.toggleCustomDropdown('display-mode-dropdown', event)">
                            <span class="custom-dropdown-arrow" aria-hidden="true">
                                <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"></polyline></svg>
                            </span>
                            <span class="custom-dropdown-label">${currentModeLabel}</span>
                            <span class="custom-dropdown-arrow" aria-hidden="true">
                                <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"></polyline></svg>
                            </span>
                        </button>
                        <div class="custom-dropdown-menu" role="listbox" aria-label="표시 모드">
                            <button type="button" role="option" aria-selected="${currentDisplayMode === 'list'}" class="custom-dropdown-item ${currentDisplayMode === 'list' ? 'selected' : ''}" onclick="window.selectDisplayModeOption('list', event)">📄 리스트 모드</button>
                            <button type="button" role="option" aria-selected="${currentDisplayMode === 'grid'}" class="custom-dropdown-item ${currentDisplayMode === 'grid' ? 'selected' : ''}" onclick="window.selectDisplayModeOption('grid', event)">🔲 갤러리 모드</button>
                            <button type="button" role="option" aria-selected="${currentDisplayMode === 'infinite'}" class="custom-dropdown-item ${currentDisplayMode === 'infinite' ? 'selected' : ''}" onclick="window.selectDisplayModeOption('infinite', event)">🌊 스크롤 모드</button>
                        </div>
                    </div>
                </div>
            `;
            if (currentView === 'letters' && isAdmin) {
                selectHtml += `
                <div id="letter-batch-controls" style="display:flex; align-items:center; justify-content:space-between; width:100%; max-width:450px; padding:0; margin-top:10px; background:transparent; border:none;">
                    <label for="letter-select-all" style="font-size:0.78rem; color:#90e0ef; font-weight:bold; display:inline-flex; align-items:center; justify-content:center; gap:6px; cursor:pointer; user-select:none; margin:0; padding:0 16px; height:32px; border-radius:20px; background:linear-gradient(135deg, rgba(144,224,239,0.12), rgba(0,180,216,0.03)); border:1px solid rgba(144,224,239,0.3); box-sizing:border-box;">
                        <input type="checkbox" id="letter-select-all" onclick="window.toggleAllLetters(this)" style="accent-color:#00b4d8; width:13px; height:13px; margin:0; cursor:pointer;">
                        <span style="line-height:1;">전체 선택</span>
                    </label>
                    <button type="button" id="batch-delete-btn-custom" onclick="window.deleteSelectedLetters()" class="danger-btn" style="margin:0; padding:0 16px; height:32px; font-size:0.78rem; font-weight:bold; border-radius:20px; display:inline-flex; align-items:center; justify-content:center;">선택 소멸</button>
                </div>`;
            }
            selectHtml += `</div>`;
            subtitleElem.innerHTML = subtitleText + selectHtml;
        }

        if (currentView === 'posts' || currentView === 'horizons') {
            if (authorStatsContainer) authorStatsContainer.style.display = 'flex';
            if (authorFilterContainer) authorFilterContainer.style.display = 'flex';
            let targetArrayCount = currentView === 'posts' ? allPosts : allHorizons;
            let ashiCount = 0, haeunCount = 0, bmCount = 0;
            targetArrayCount.forEach(item => {
                if ((item.author || "").includes("하은")) haeunCount++; else ashiCount++;
                if (bookmarkedIds.has(item.id)) bmCount++;
            });
            if (authorStatsContainer) {
                authorStatsContainer.innerHTML = `
                    <button type="button" class="stat-badge stat-badge-btn ${searchAuthor === '아시' ? 'active' : ''}" aria-pressed="${searchAuthor === '아시'}" onclick="window.quickToggleAuthorFilter('아시')" title="아시 님의 기록만 보기">아시 : ${ashiCount}개</button>
                    <button type="button" class="stat-badge stat-badge-btn ${searchAuthor === '하은' ? 'active' : ''}" aria-pressed="${searchAuthor === '하은'}" onclick="window.quickToggleAuthorFilter('하은')" title="하은 님의 기록만 보기">하은 : ${haeunCount}개</button>
                `;
            }
            if (bookmarkBtn) {
                bookmarkBtn.innerText = `🔖 책갈피 모아보기 (${bmCount})`;
                bookmarkBtn.classList.toggle('active', onlyBookmarkedFilter);
                bookmarkBtn.setAttribute('aria-pressed', String(onlyBookmarkedFilter));
            }
        } else {
            if (authorStatsContainer) authorStatsContainer.style.display = 'none';
            if (authorFilterContainer) authorFilterContainer.style.display = 'none';
        }
    }

    if (isCurrentViewLoading() && !isAppend) {
        renderLoadingSkeletons(container);
        return;
    }

    if (targetArray.length === 0) {
        if (!isAppend) {
            if (postLoadError && currentView === 'posts') {
                container.innerHTML = `
                    <div class="empty-state-box">
                        <p>수평선 너머의 바다와 잠시 연결이 닿지 않았습니다.</p>
                        <button type="button" class="empty-reset-btn" onclick="window.retryLoadArchive()">다시 불러오기</button>
                    </div>
                `;
            } else if (hasActiveFilter) {
                const emptyText = onlyBookmarkedFilter && !searchKeyword && searchAuthor === 'all'
                    ? '아직 책갈피해 둔 기록이 없습니다.'
                    : '선택하신 조건과 일치하는 기록을 찾지 못했습니다.';
                container.innerHTML = `
                    <div class="empty-state-box">
                        <p>${emptyText}</p>
                        <button type="button" class="empty-reset-btn" onclick="window.resetAllFilters()">검색 및 필터 초기화</button>
                    </div>
                `;
            } else {
                container.innerHTML = `<div class="empty-state-box"><p>아직 기록된 이야기가 없습니다.</p></div>`;
            }
        }
        return;
    }

    const totalPages = Math.max(1, Math.ceil(targetArray.length / postsPerPage));
    if (currentPage > totalPages) currentPage = totalPages;

    let currentItems = [];
    if (currentDisplayMode === 'infinite') {
        currentItems = isAppend ? targetArray.slice((currentPage - 1) * postsPerPage, currentPage * postsPerPage) : targetArray.slice(0, currentPage * postsPerPage);
    } else {
        currentItems = targetArray.slice((currentPage - 1) * postsPerPage, currentPage * postsPerPage);
    }

    const cardFragment = document.createDocumentFragment();
    currentItems.forEach((item) => {
        const card = document.createElement('article');
        card.className = 'post-card';
        card.tabIndex = 0;
        card.setAttribute('aria-label', `${item.title || '제목 없음'} 읽기`);
        card.onclick = () => openDetailModal(item.id);
        card.onkeydown = (ev) => {
            if ((ev.key === 'Enter' || ev.key === ' ') && ev.target === card) {
                ev.preventDefault();
                openDetailModal(item.id);
            }
        };

        const safeKeyAttr = escapeHtml(item.id);
        let mgmtButtonsHtml = '';
        if (isAdmin) {
            mgmtButtonsHtml = (currentView === 'posts' || currentView === 'horizons')
                ? `<div class="card-mgmt-btns"><button type="button" class="mgmt-btn js-edit-post" data-key="${safeKeyAttr}">수정</button><button type="button" class="mgmt-btn danger-btn js-delete-post" data-key="${safeKeyAttr}">소멸</button></div>`
                : `<div class="card-mgmt-btns"><button type="button" class="mgmt-btn danger-btn js-delete-letter" data-key="${safeKeyAttr}">소멸</button></div>`;
        }

        let readBadgeHtml = (currentView === 'letters' && item.read === true)
            ? `<span class="read-badge" style="font-size:0.7rem; background:rgba(247,163,127,0.15); color:#f7a37f; border:1px solid rgba(247,163,127,0.35); padding:2px 6px; border-radius:4px; margin-left:8px; font-weight:bold;">수거됨</span>`
            : '';

        const formattedFullDate = formatTo24Hour(item.date);
        const displayDate = (currentView === 'posts' || currentView === 'horizons') ? `${escapeHtml(item.author || "기록자")} ㅣ ${escapeHtml(formattedFullDate)}` : escapeHtml(formattedFullDate);
        const selectLetterCbHtml = (isAdmin && currentView === 'letters')
            ? `<input type="checkbox" class="letter-checkbox" value="${safeKeyAttr}" aria-label="${escapeHtml(item.title || '편지')} 선택" onclick="event.stopPropagation(); window.syncLetterSelectAll();" style="margin-right:10px; accent-color:#00b4d8; width:16px; height:16px; cursor:pointer; vertical-align:middle;">`
            : '';

        const isMarked = bookmarkedIds.has(item.id);
        const bookmarkIconHtml = (currentView !== 'letters')
            ? `<button type="button" class="card-bookmark-btn ${isMarked ? 'bookmarked' : 'unbookmarked'} js-toggle-bookmark" data-key="${safeKeyAttr}" aria-pressed="${isMarked}" aria-label="${escapeHtml(item.title || '기록')} ${isMarked ? '책갈피 해제' : '책갈피 등록'}" title="${isMarked ? '책갈피됨 (클릭 시 해제)' : '책갈피 안 됨 (클릭 시 등록)'}">${isMarked
                ? `<svg class="bookmark-svg" viewBox="0 0 24 24" width="17" height="17" fill="#fbbf24" stroke="#fbbf24" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"></path></svg>`
                : `<svg class="bookmark-svg" viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="#64748b" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"></path></svg>`
            }</button>`
            : '';

        let safeContentHtml = '';
        let footerHtml = '';
        if (currentDisplayMode === 'grid' || currentDisplayMode === 'infinite') {
            safeContentHtml = `<div class="post-content-area grid-text-clamp">${highlightSearchKeyword(item.content, searchKeyword)}</div>`;
            if (isAdmin) {
                const timeMatch = formattedFullDate.match(/(\d{2}:\d{2}:\d{2})$/);
                const timePart = timeMatch ? timeMatch[1] : '';
                const datePart = timePart ? formattedFullDate.replace(timePart, '').trim() : formattedFullDate;
                const authorPrefix = (currentView === 'posts' || currentView === 'horizons') ? `${escapeHtml(item.author || "기록자")} ㅣ ` : '';
                footerHtml = `
                    <div class="post-footer admin-grid-footer">
                        <span class="grid-date">${authorPrefix}${escapeHtml(datePart)}</span>
                        <span class="grid-more"><button type="button" class="js-open-detail" data-key="${safeKeyAttr}">더보기</button></span>
                        <span class="grid-time">${escapeHtml(timePart)}</span>
                        <span class="grid-actions">${mgmtButtonsHtml}</span>
                    </div>
                `;
            } else {
                footerHtml = `<div class="post-footer normal-grid-footer"><span class="date">${displayDate}</span></div>`;
            }
        } else {
            safeContentHtml = `<div class="post-content-area">${highlightSearchKeyword(item.content, searchKeyword)}</div>`;
            footerHtml = `<div class="post-footer"><span class="date">${displayDate}</span>${mgmtButtonsHtml}</div>`;
        }

        card.innerHTML = `<div class="card-title-row"><h3>${selectLetterCbHtml}${highlightSearchKeyword(item.title, searchKeyword)}${readBadgeHtml}</h3>${bookmarkIconHtml}</div>${safeContentHtml}${footerHtml}`;

        card.querySelector('.js-toggle-bookmark')?.addEventListener('click', (ev) => window.toggleBookmark(item.id, ev));
        card.querySelector('.js-edit-post')?.addEventListener('click', (ev) => { ev.stopPropagation(); window.prepareEdit(item.id); });
        card.querySelector('.js-delete-post')?.addEventListener('click', (ev) => { ev.stopPropagation(); window.deletePost(item.id); });
        card.querySelector('.js-delete-letter')?.addEventListener('click', (ev) => { ev.stopPropagation(); window.deleteLetter(item.id); });
        card.querySelector('.js-open-detail')?.addEventListener('click', (ev) => { ev.stopPropagation(); openDetailModal(item.id); });

        cardFragment.appendChild(card);
    });
    container.appendChild(cardFragment);

    if (currentDisplayMode === 'infinite') {
        paginationContainer.innerHTML = '';
        if (window.infiniteObserver) { window.infiniteObserver.disconnect(); window.infiniteObserver = null; }
        if (currentPage < totalPages) {
            const sentinel = document.createElement('div');
            sentinel.id = 'infinite-sentinel';
            sentinel.style.cssText = 'width: 100%; height: 24px; grid-column: 1/-1; margin-top: 20px;';
            paginationContainer.appendChild(sentinel);
            window.infiniteObserver = new IntersectionObserver((entries) => {
                if (entries[0] && entries[0].isIntersecting && currentPage < Math.ceil(getFilteredArray().length / postsPerPage)) {
                    currentPage++; renderUI(true);
                }
            }, { rootMargin: '150px' });
            window.infiniteObserver.observe(sentinel);
        }
    } else if (!isAppend && totalPages > 1) {
        const pageFragment = document.createDocumentFragment();
        const maxPageButtons = 5;
        const currentGroup = Math.ceil(currentPage / maxPageButtons);
        let startPage = (currentGroup - 1) * maxPageButtons + 1;
        let endPage = Math.min(currentGroup * maxPageButtons, totalPages);
        if (startPage > 1) {
            const prevBtn = document.createElement('button');
            prevBtn.type = 'button';
            prevBtn.className = 'page-btn';
            prevBtn.innerHTML = '&#139;';
            prevBtn.setAttribute('aria-label', '이전 페이지 목록');
            prevBtn.onclick = () => { currentPage = startPage - 1; renderUI(); scrollToPosts(); };
            pageFragment.appendChild(prevBtn);
        }
        for (let i = startPage; i <= endPage; i++) {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = `page-btn ${i === currentPage ? 'active' : ''}`;
            btn.innerText = String(i);
            btn.setAttribute('aria-label', `${i}페이지`);
            if (i === currentPage) btn.setAttribute('aria-current', 'page');
            btn.onclick = () => { currentPage = i; renderUI(); scrollToPosts(); };
            pageFragment.appendChild(btn);
        }
        if (endPage < totalPages) {
            const nextBtn = document.createElement('button');
            nextBtn.type = 'button';
            nextBtn.className = 'page-btn';
            nextBtn.innerHTML = '&#155;';
            nextBtn.setAttribute('aria-label', '다음 페이지 목록');
            nextBtn.onclick = () => { currentPage = endPage + 1; renderUI(); scrollToPosts(); };
            pageFragment.appendChild(nextBtn);
        }
        paginationContainer.appendChild(pageFragment);
    }
}

let initialLoadTimeoutId = null;
function scheduleInitialLoadTimeout() {
    if (initialLoadTimeoutId) clearTimeout(initialLoadTimeoutId);
    initialLoadTimeoutId = setTimeout(() => {
        initialLoadTimeoutId = null;
        if (isInitialPostLoad && !postLoadError) {
            isInitialPostLoad = false;
            postLoadError = true;
            if (currentView === 'posts') renderUI();
        }
    }, 12000);
}

window.retryLoadArchive = function() {
    isInitialPostLoad = true;
    postLoadError = false;
    renderUI();
    scheduleInitialLoadTimeout();
    listenPosts();
};

function updateDetailScrollProgress() {
    const textElem = document.getElementById('detail-text');
    const bar = document.getElementById('detail-reading-progress');
    if (!textElem || !bar) return;
    const maxScroll = textElem.scrollHeight - textElem.clientHeight;
    if (maxScroll <= 4) {
        bar.style.width = '100%';
    } else {
        const pct = Math.min(100, Math.max(0, (textElem.scrollTop / maxScroll) * 100));
        bar.style.width = pct.toFixed(1) + '%';
    }
}

// 📖 상세 독서 모달 (이전 글 / 다음 글 이동, 글자 크기 동기화, 책갈피, 읽기 진행률, 검색어 강조)
function openDetailModal(key, overrideView) {
    const activeView = overrideView || currentView;
    if (!isAdmin && (activeView === 'letters' || activeView === 'horizons')) return;
    const sourceList = activeView === 'posts' ? allPosts : (activeView === 'horizons' ? allHorizons : allLetters);
    const item = sourceList.find(p => p.id === key);
    if (!item) return;

    currentDetailKey = key;
    currentDetailView = activeView;
    if (activeView === 'posts') {
        try { history.replaceState(null, '', '#post=' + encodeURIComponent(key)); } catch {}
    }

    if (activeView === 'letters' && isAdmin && !item.read && database) {
        database.ref('letters/' + key).update({ read: true }).catch(() => {});
    }

    const safeTitle = String(item.title || '제목 없음');
    const safeContent = String(item.content || '');
    document.title = `${safeTitle} — ${DEFAULT_PAGE_TITLE}`;
    const detailModalEl = document.getElementById('detail-modal');
    if (detailModalEl) detailModalEl.dataset.detailSig = `${safeTitle}\u0000${safeContent}\u0000${item.editedDate || ''}`;
    const stats = MUtils.countTextStats ? MUtils.countTextStats(safeContent) : { withSpaces: safeContent.length, readingMinutes: 1 };

    if (document.getElementById('detail-title')) {
        document.getElementById('detail-title').innerHTML = highlightSearchKeyword(safeTitle, searchKeyword);
    }
    if (document.getElementById('detail-date')) {
        const charInfo = ` · ${stats.withSpaces.toLocaleString()}자 · 약 ${stats.readingMinutes}분`;
        const editedBadge = item.editedDate ? ' · 수정됨' : '';
        const displayInfo = (activeView === 'posts' || activeView === 'horizons')
            ? `${item.author || "기록자"} ㅣ ${formatTo24Hour(item.date)}${charInfo}${editedBadge}`
            : `${formatTo24Hour(item.date)}${charInfo}`;
        document.getElementById('detail-date').innerText = displayInfo;
    }

    const textElem = document.getElementById('detail-text');
    if (textElem) {
        textElem.innerHTML = highlightSearchKeyword(safeContent, searchKeyword);
        textElem.className = 'reader-font-' + readerFontSize;
        textElem.scrollTop = 0;
        syncReaderFontSizeButtons();
    }

    const shareBtn = document.getElementById('detail-share-btn');
    if (shareBtn) {
        shareBtn.style.display = activeView === 'posts' ? 'inline-flex' : 'none';
        shareBtn.innerText = '🔗 링크';
        shareBtn.classList.remove('copied');
    }
    const bmBtn = document.getElementById('detail-bookmark-btn');
    if (bmBtn) bmBtn.style.display = activeView === 'letters' ? 'none' : 'inline-block';
    updateDetailBookmarkUI();

    renderDetailNavBar();

    if (detailModalEl) {
        detailModalEl.style.display = 'flex';
        syncModalScrollLock();
        updateDetailScrollProgress();
        requestAnimationFrame(updateDetailScrollProgress);
    }
}
window.openDetailModal = openDetailModal;

function renderDetailNavBar() {
    const navBar = document.getElementById('detail-nav-bar');
    if (!navBar || !currentDetailKey) return;
    const activeView = currentDetailView || currentView;
    const overrideView = activeView !== currentView ? activeView : undefined;
    const filteredList = overrideView ? (activeView === 'posts' ? allPosts : getFilteredArray(activeView)) : getFilteredArray();
    const currentIndex = filteredList.findIndex(p => p.id === currentDetailKey);
    const prevItem = currentIndex > 0 ? filteredList[currentIndex - 1] : null;
    const nextItem = (currentIndex !== -1 && currentIndex < filteredList.length - 1) ? filteredList[currentIndex + 1] : null;
    if (!prevItem && !nextItem) {
        navBar.style.display = 'none';
        navBar.innerHTML = '';
        return;
    }
    navBar.style.display = 'grid';
    navBar.innerHTML = '';
    if (prevItem) {
        const prevBtn = document.createElement('button');
        prevBtn.type = 'button';
        prevBtn.className = 'detail-nav-btn prev';
        prevBtn.innerText = `← 이전: ${prevItem.title || '제목 없음'}`;
        prevBtn.onclick = () => openDetailModal(prevItem.id, overrideView);
        navBar.appendChild(prevBtn);
    } else {
        navBar.appendChild(document.createElement('div'));
    }
    if (nextItem) {
        const nextBtn = document.createElement('button');
        nextBtn.type = 'button';
        nextBtn.className = 'detail-nav-btn next';
        nextBtn.innerText = `다음: ${nextItem.title || '제목 없음'} →`;
        nextBtn.onclick = () => openDetailModal(nextItem.id, overrideView);
        navBar.appendChild(nextBtn);
    } else {
        navBar.appendChild(document.createElement('div'));
    }
}

function fallbackCopyToClipboard(text, onSuccess) {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0;';
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch {}
    document.body.removeChild(ta);
    if (ok) {
        if (onSuccess) onSuccess();
    } else {
        showSystemAlert('링크를 자동으로 복사하지 못했습니다. 주소창의 URL을 복사해 주세요.');
    }
}

window.copyCurrentDetailLink = function() {
    if (!currentDetailKey) return;
    const shareUrl = `${window.location.origin}${window.location.pathname}#post=${encodeURIComponent(currentDetailKey)}`;
    const shareBtn = document.getElementById('detail-share-btn');
    const markCopied = () => {
        if (!shareBtn) return;
        shareBtn.innerText = '✓ 복사됨';
        shareBtn.classList.add('copied');
        clearTimeout(shareBtn._copyTimer);
        shareBtn._copyTimer = setTimeout(() => {
            shareBtn.innerText = '🔗 링크';
            shareBtn.classList.remove('copied');
        }, 1800);
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(shareUrl).then(markCopied).catch(() => {
            fallbackCopyToClipboard(shareUrl, markCopied);
        });
    } else {
        fallbackCopyToClipboard(shareUrl, markCopied);
    }
};

// 글/편지 저장, 수정, 소멸, 백업 엔진
function savePost() {
    if (!isAdmin || !database || isSubmitting) return;
    const titleEl = document.getElementById('post-title');
    const contentEl = document.getElementById('post-content');
    const submitBtn = document.getElementById('submit-post-btn');
    const title = titleEl?.value.trim();
    const content = contentEl?.value.trim();
    if (!title || !content) return showSystemAlert('내용을 모두 입력해주세요.');
    if (!navigator.onLine) return showSystemAlert('인터넷이 끊겨 글을 기록할 수 없습니다.');

    const date = MUtils.formatDateNow ? MUtils.formatDateNow(new Date()) : new Date().toLocaleString();
    const targetNode = currentView === 'horizons' ? 'horizons' : 'posts';
    const prevBtnText = submitBtn ? submitBtn.innerText : '';
    isSubmitting = true;
    if (submitBtn) { submitBtn.disabled = true; submitBtn.innerText = editTargetKey ? '수정 중...' : '기록 중...'; }

    if (editTargetKey) {
        // 기존 작성일시(date)와 원래 작성자(author)를 보존하고 제목/내용/수정일시만 갱신
        database.ref(targetNode + '/' + editTargetKey).update({ title, content, editedDate: date }).then(() => {
            isEditDirty = false;
            showSystemAlert('기록이 수정되었습니다.');
            cancelEdit();
            window.executeCloudBackupEngine(true).catch(() => {});
        }).catch(err => {
            showSystemAlert('기록 수정 중 오류가 발생했습니다: ' + (err.message || err));
        }).finally(() => {
            isSubmitting = false;
            if (submitBtn) {
                submitBtn.disabled = false;
                if (!editTargetKey) submitBtn.innerText = currentView === 'horizons' ? '비밀 기록하기' : '기록하기';
                else submitBtn.innerText = prevBtnText || '수정하기';
            }
        });
    } else {
        const postData = { title, content, date, author: loggedInUser };
        database.ref(targetNode).push(postData).then(() => {
            if (titleEl) titleEl.value = '';
            if (contentEl) contentEl.value = '';
            clearDraftCacheStorage('post'); currentPage = 1;
            showSystemAlert(currentView === 'horizons' ? '수평선 너머에 은밀히 새겨졌습니다.' : '성공적으로 새겨졌습니다.');
            window.executeCloudBackupEngine(true).catch(() => {});
        }).catch(err => {
            showSystemAlert('기록 저장 중 오류가 발생했습니다: ' + (err.message || err));
        }).finally(() => {
            isSubmitting = false;
            if (submitBtn) { submitBtn.disabled = false; submitBtn.innerText = currentView === 'horizons' ? '비밀 기록하기' : '기록하기'; }
        });
    }
}
window.savePost = savePost;

function triggerBottleAnimation() {
    return new Promise((resolve) => {
        const prefersReduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        if (prefersReduced) { resolve(); return; }
        const bottle = document.createElement('div');
        bottle.innerHTML = '🍾';
        bottle.setAttribute('aria-hidden', 'true');
        bottle.style.cssText = 'position:fixed; bottom:15%; left:-100px; font-size:60px; z-index:99999; pointer-events:none; transition: all 1.9s ease-in-out;';
        document.body.appendChild(bottle);
        setTimeout(() => { bottle.style.left = '115%'; bottle.style.transform = 'rotate(720deg) translateY(-80px)'; }, 40);
        setTimeout(() => { bottle.remove(); resolve(); }, 1950);
    });
}

function saveLetter() {
    if (!database || isSubmitting || isRestMode) return;
    const nowTime = Date.now();
    const lastSubmitTime = parseInt(safeStorageGet('last_letter_submit_time', '0'), 10) || 0;
    if (!isAdmin && nowTime - lastSubmitTime < 30000) {
        const waitSec = Math.max(1, Math.ceil((30000 - (nowTime - lastSubmitTime)) / 1000));
        return showSystemAlert(`띄워진 편지가 수평선에 닿을 때까지 잠시 기다려주세요. (${waitSec}초 후 다시 띄울 수 있습니다.)`);
    }
    const titleEl = document.getElementById('letter-title');
    const contentEl = document.getElementById('letter-content');
    const agreeEl = document.getElementById('agree-terms');
    const submitBtn = document.getElementById('submit-letter-btn');
    const title = titleEl?.value.trim();
    const content = contentEl?.value.trim();
    if (!title || !content) return showSystemAlert('제목과 내용을 모두 채워주세요.');
    if (!navigator.onLine) return showSystemAlert('인터넷이 끊겨 편지를 띄울 수 없습니다.');
    if (agreeEl && !agreeEl.checked) return showSystemAlert('안내 및 약관에 동의해주세요.');
    if (title.length > 100 || content.length > 5000) return showSystemAlert('제목 100자 이하, 본문 5000자 이하여야 합니다.');

    const date = MUtils.formatDateNow ? MUtils.formatDateNow(new Date()) : new Date().toLocaleString();
    isSubmitting = true;
    if (submitBtn) { submitBtn.disabled = true; submitBtn.innerText = '편지를 띄우는 중...'; }
    const letterData = { title, content, date, author: isAdmin ? loggedInUser : '방문자', read: false };

    // 애니메이션을 기다리지 않고 즉시 DB 저장을 병렬 실행하여 유실 위험 제거
    const savePromise = database.ref('letters').push(letterData);
    const animPromise = triggerBottleAnimation();

    Promise.all([savePromise, animPromise]).then(() => {
        if (!isAdmin) safeStorageSet('last_letter_submit_time', Date.now());
        if (titleEl) titleEl.value = '';
        if (contentEl) contentEl.value = '';
        if (agreeEl) agreeEl.checked = false;
        clearDraftCacheStorage('letter');
        showSystemAlert('편지가 바다 위로 안전하게 띄워졌습니다.');
        currentPage = 1;
        renderUI();
        if (isAdmin) window.executeCloudBackupEngine(true).catch(() => {});
    }).catch(err => {
        showSystemAlert('편지를 띄우는 중 오류가 발생했습니다: ' + (err.message || err));
    }).finally(() => {
        isSubmitting = false;
        if (submitBtn && !isRestMode) {
            submitBtn.disabled = false;
            submitBtn.innerText = '편지 띄우기';
        }
    });
}
window.saveLetter = saveLetter;

function prepareEdit(key) {
    let targetArray = currentView === 'horizons' ? allHorizons : allPosts;
    const post = targetArray.find(p => p.id === key); if (!post) return;
    closeDetailModal();
    editTargetKey = key;
    isEditDirty = false;
    if (document.getElementById('write-title')) document.getElementById('write-title').innerText = currentView === 'horizons' ? "비밀 기록 수정하기" : "기록 수정하기";
    if (document.getElementById('post-title')) document.getElementById('post-title').value = post.title || '';
    if (document.getElementById('post-content')) document.getElementById('post-content').value = post.content || '';
    if (document.getElementById('submit-post-btn')) document.getElementById('submit-post-btn').innerText = "수정하기";
    if (document.getElementById('cancel-edit-btn')) document.getElementById('cancel-edit-btn').style.display = "inline-block";
    updateCharCounter('post');
    setTimeout(() => {
        const writeSection = document.getElementById('write-section');
        if (writeSection) window.scrollTo({ top: writeSection.getBoundingClientRect().top + window.scrollY - 60, behavior: 'smooth' });
    }, 50);
}
window.prepareEdit = prepareEdit;

function cancelEdit() {
    editTargetKey = null;
    isEditDirty = false;
    if (document.getElementById('write-title')) document.getElementById('write-title').innerText = currentView === 'horizons' ? "수평선 너머에 비밀 기록하기" : "새로운 기록 남기기";
    // 수정 취소 시 기존에 작성 중이던 임시저장 초안을 삭제하지 않고 복원
    const savedTitle = safeStorageGet('draft_post-title', '');
    const savedContent = safeStorageGet('draft_post-content', '');
    if (document.getElementById('post-title')) document.getElementById('post-title').value = savedTitle;
    if (document.getElementById('post-content')) document.getElementById('post-content').value = savedContent;
    if (document.getElementById('submit-post-btn')) document.getElementById('submit-post-btn').innerText = currentView === 'horizons' ? "비밀 기록하기" : "기록하기";
    if (document.getElementById('cancel-edit-btn')) document.getElementById('cancel-edit-btn').style.display = "none";
    updateCharCounter('post');
}
window.cancelEdit = cancelEdit;

window.deletePost = function(key) {
    if (!isAdmin || !database) return;
    showSystemConfirm(currentView === 'horizons' ? '이 비밀 기록을 완전히 소멸시키겠습니까?' : '이 기록을 완전히 소멸시키겠습니까?', function() {
        if (editTargetKey === key) cancelEdit();
        if (currentDetailKey === key) closeDetailModal();
        const targetNode = currentView === 'horizons' ? 'horizons' : 'posts';
        database.ref(targetNode + '/' + key).remove().then(() => {
            renderUI(); window.executeCloudBackupEngine(true).catch(() => {});
        }).catch(err => {
            showSystemAlert('기록 삭제 중 오류가 발생했습니다: ' + (err.message || err));
        });
    });
};

window.deleteLetter = function(key) {
    if (!isAdmin || !database) return;
    showSystemConfirm('이 편지를 바다에서 완전히 소멸시키겠습니까?', function() {
        if (currentDetailKey === key) closeDetailModal();
        database.ref('letters/' + key).remove().then(() => {
            renderUI(); window.executeCloudBackupEngine(true).catch(() => {});
        }).catch(err => {
            showSystemAlert('편지 삭제 중 오류가 발생했습니다: ' + (err.message || err));
        });
    });
};

window.toggleAllLetters = function(source) {
    document.querySelectorAll('.letter-checkbox').forEach(cb => cb.checked = source.checked);
};

window.syncLetterSelectAll = function() {
    const all = document.querySelectorAll('.letter-checkbox');
    const checked = document.querySelectorAll('.letter-checkbox:checked');
    const selectAll = document.getElementById('letter-select-all');
    if (selectAll) {
        selectAll.checked = all.length > 0 && all.length === checked.length;
    }
};

window.deleteSelectedLetters = function() {
    if (!isAdmin || !database) return;
    const keysToDelete = Array.from(document.querySelectorAll('.letter-checkbox:checked')).map(cb => cb.value);
    if (keysToDelete.length === 0) return showSystemAlert('소멸시키고자 하는 편지들을 먼저 선택해 주세요.');
    showSystemConfirm(`선택하신 ${keysToDelete.length}개의 편지를 바다에서 완전히 소멸시키겠습니까?`, function() {
        const batchUpdates = {};
        keysToDelete.forEach(key => { batchUpdates['letters/' + key] = null; });
        database.ref().update(batchUpdates).then(() => {
            showSystemAlert('선택하신 편지 조각들이 완벽히 소멸되었습니다.');
            if (document.getElementById('letter-select-all')) document.getElementById('letter-select-all').checked = false;
            window.executeCloudBackupEngine(true).catch(() => {});
        }).catch(err => {
            showSystemAlert('편지 일괄 삭제 중 오류가 발생했습니다: ' + (err.message || err));
        });
    });
};

window.clearDatabase = function() {
    if (!isAdmin || !database) return;
    showSystemConfirm('🚨 모든 기록과 편지들이 사라집니다. 초기화할까요?', function() {
        showSystemConfirm('정말 소멸시킬까요? (초기화 직전 안전 백업이 자동 생성됩니다)', function() {
            window.executeCloudBackupEngine(true)
                .then(() => database.ref().update({ posts: null, horizons: null, letters: null }))
                .then(() => {
                    cancelEdit();
                    closeDetailModal();
                    currentPage = 1;
                    bookmarkedIds.clear();
                    saveBookmarksToStorage();
                    renderUI();
                    showSystemAlert('모든 데이터가 초기화되었습니다. (초기화 직전 백업 생성 완료)');
                })
                .catch(err => {
                    showSystemAlert('사전 백업 또는 초기화에 실패하여 작업이 중단되었습니다: ' + (err.message || err));
                });
        });
    });
};

// 💾 클라우드 백업 및 복원 (30일 자동 만료 정리 + 들여쓰기 TXT + A4 표 양식 PDF 완비)
const CONTEXT_RETENTION_PERIOD = 30 * 24 * 60 * 60 * 1000;

window.openBackupModal = function() {
    if (!isAdmin) return;
    if (document.getElementById('backup-modal')) {
        document.getElementById('backup-modal').style.display = 'flex';
        syncModalScrollLock();
        window.switchAdminTab('backup');
    }
};
window.closeBackupModal = function() {
    if (document.getElementById('backup-modal')) {
        document.getElementById('backup-modal').style.display = 'none';
        syncModalScrollLock();
    }
};

window.switchAdminTab = function(tab) {
    const btnBackup = document.getElementById('admin-btn-backup');
    const btnSettings = document.getElementById('admin-btn-settings');
    const listContainer = document.getElementById('backup-list-container');
    const delControls = document.getElementById('backup-delete-controls');
    const settingsContainer = document.getElementById('admin-settings-container');
    const timelineWrapper = document.querySelector('.backup-timeline-wrapper');
    const subTitle = document.getElementById('backup-modal-subtitle');

    if (tab === 'backup') {
        if (btnBackup) { btnBackup.style.color = '#f7a37f'; btnBackup.style.borderBottom = '2px solid #f7a37f'; }
        if (btnSettings) { btnSettings.style.color = '#64748b'; btnSettings.style.borderBottom = '2px solid transparent'; }
        if (listContainer) listContainer.style.display = 'block';
        if (delControls) delControls.style.display = 'flex';
        if (settingsContainer) settingsContainer.style.display = 'none';
        if (timelineWrapper) timelineWrapper.style.display = 'block';
        if (subTitle) subTitle.innerText = '최근 30일 이내의 복구 지점만 보존됩니다.';
        cleanExpiredBackupsTimeline();
        loadBackupTimelineList();
    } else {
        if (btnSettings) { btnSettings.style.color = '#f7a37f'; btnSettings.style.borderBottom = '2px solid #f7a37f'; }
        if (btnBackup) { btnBackup.style.color = '#64748b'; btnBackup.style.borderBottom = '2px solid transparent'; }
        if (listContainer) listContainer.style.display = 'none';
        if (delControls) delControls.style.display = 'none';
        if (settingsContainer) settingsContainer.style.display = 'block';
        if (timelineWrapper) timelineWrapper.style.display = 'none';
        if (subTitle) subTitle.innerText = '서재의 환경과 보안 시스템을 제어합니다.';
        renderAdminSettings();
    }
};

function renderAdminSettings() {
    const container = document.getElementById('admin-settings-container');
    if (!container) return;
    container.innerHTML = `
        <div style="background:rgba(3,10,23,0.5); padding:20px; border-radius:10px; border:1px solid rgba(255,255,255,0.08); text-align:left; margin-bottom:15px; word-break:keep-all;">
            <h3 style="color:#fff; margin-bottom:14px; font-size:1rem; border-bottom:1px solid rgba(255,255,255,0.1); padding-bottom:10px;">관리자 전용 제어 시스템</h3>
            <div style="display:flex; justify-content:space-between; align-items:center; gap:12px;">
                <div>
                    <div style="color:#e2e8f0; font-weight:bold; margin-bottom:5px;">🌊 바다 휴식 모드 (수신 차단)</div>
                    <div style="color:#94a3b8; font-size:0.78rem; line-height:1.6;">활성화 시, 일반 방문객들의 편지 수신 작성이 제한되고 안내 문구가 표시됩니다.</div>
                </div>
                <button type="button" onclick="window.toggleRestMode()" class="rest-mode-toggle-btn ${isRestMode ? 'active' : 'inactive'}">
                    ${isRestMode ? '휴식 중 (해제하기)' : '휴식 모드 켜기'}
                </button>
            </div>
        </div>
        <div class="admin-danger-zone">
            <div class="admin-danger-title">⚠️ 위험 영역 (데이터 영구 초기화)</div>
            <div class="admin-danger-desc">초기화 직전 현재 데이터베이스의 안전 백업 스냅샷이 자동으로 생성되며, 백업이 실패하면 초기화가 실행되지 않습니다.</div>
            <button type="button" id="init-btn" class="danger-btn" onclick="window.clearDatabase()">전체 데이터 초기화</button>
        </div>
    `;
}

window.toggleRestMode = function() {
    if (!isAdmin || !database) return;
    const targetState = !isRestMode;
    database.ref('settings/restMode').set(targetState).then(() => {
        showSystemAlert(targetState ? '바다가 휴식에 들어갑니다. 편지 수신이 차단됩니다.' : '바다의 휴식이 끝났습니다. 편지 수신이 재개됩니다.');
        renderAdminSettings();
    }).catch(err => {
        showSystemAlert('휴식 모드 변경 중 오류가 발생했습니다: ' + (err.message || err));
    });
};

window.executeCloudBackupEngine = function(isAutomatic = true) {
    if (!database) return Promise.reject(new Error("Database connection lost"));
    const now = new Date();
    const timestamp = now.getTime();
    const dateString = MUtils.formatDateNow ? MUtils.formatDateNow(now) : now.toLocaleString();
    return Promise.all([
        database.ref('posts').once('value'),
        database.ref('horizons').once('value'),
        database.ref('letters').once('value')
    ]).then(([pSnap, hSnap, lSnap]) => {
        const postsVal = pSnap.val() || {};
        const horizonsVal = hSnap.val() || {};
        const lettersVal = lSnap.val() || {};
        const pCount = Object.keys(postsVal).length;
        const hCount = Object.keys(horizonsVal).length;
        const lCount = Object.keys(lettersVal).length;
        const backupMeta = { timestamp, date: dateString, type: isAutomatic ? "자동" : "수동", pCount, hCount, lCount };
        const backupPayload = { _createdAt: timestamp, posts: postsVal, horizons: horizonsVal, letters: lettersVal };
        const newBackupKey = database.ref('backupMeta').push().key;
        const updates = {};
        updates[`backupMeta/${newBackupKey}`] = backupMeta;
        updates[`backupData/${newBackupKey}`] = backupPayload;
        return database.ref().update(updates);
    }).then(() => {
        cleanExpiredBackupsTimeline();
        const modal = document.getElementById('backup-modal');
        if (modal && modal.style.display === 'flex') loadBackupTimelineList();
    });
};

let isManualBackupRunning = false;
window.triggerManualBackup = function() {
    if (!isAdmin || !database || isManualBackupRunning) return;
    isManualBackupRunning = true;
    const backupBtn = document.querySelector('[onclick*="triggerManualBackup"]');
    if (backupBtn) backupBtn.disabled = true;
    window.executeCloudBackupEngine(false)
        .then(() => showSystemAlert("현재 바다 상태 스냅샷 수동 저장이 완료되었습니다."))
        .catch(err => showSystemAlert("수동 백업 실패: " + (err.message || err)))
        .finally(() => {
            isManualBackupRunning = false;
            if (backupBtn) backupBtn.disabled = false;
        });
};

function cleanExpiredBackupsTimeline() {
    if (!database) return;
    const expirationThreshold = Date.now() - CONTEXT_RETENTION_PERIOD;
    database.ref('backupMeta').once('value').then((snapshot) => {
        const backups = snapshot.val();
        if (!backups) return;
        const updates = {};
        Object.keys(backups).forEach((key) => {
            if ((backups[key]?.timestamp || 0) < expirationThreshold) {
                updates[`backupMeta/${key}`] = null;
                updates[`backupData/${key}`] = null;
            }
        });
        if (Object.keys(updates).length > 0) {
            return database.ref().update(updates);
        }
    }).catch(() => {});
}

window.toggleAllBackups = function(source) {
    document.querySelectorAll('.backup-checkbox').forEach(cb => cb.checked = source.checked);
};
window.syncBackupSelectAll = function() {
    const all = document.querySelectorAll('.backup-checkbox');
    const checked = document.querySelectorAll('.backup-checkbox:checked');
    const selectAll = document.getElementById('backup-select-all');
    if (selectAll) {
        selectAll.checked = all.length > 0 && all.length === checked.length;
    }
};
window.selectBackupsByPeriod = function(days) {
    const checkboxes = document.querySelectorAll('.backup-checkbox');
    const selectAllCb = document.getElementById('backup-select-all');
    if (!days) {
        checkboxes.forEach(cb => cb.checked = false);
        if (selectAllCb) selectAllCb.checked = false;
        return;
    }
    const now = Date.now();
    const threshold = days === 'all' ? now + 999999999 : now - (parseInt(days, 10) * 24 * 60 * 60 * 1000);
    let selectedCount = 0;
    checkboxes.forEach(cb => {
        const ts = parseInt(cb.getAttribute('data-timestamp'), 10);
        if (days === 'all' || (Number.isFinite(ts) && ts > 0 && ts < threshold)) { cb.checked = true; selectedCount++; }
        else { cb.checked = false; }
    });
    if (selectAllCb) selectAllCb.checked = (selectedCount === checkboxes.length && checkboxes.length > 0);
};

window.deleteSelectedBackups = function() {
    if (!isAdmin || !database) return;
    const keysToDelete = Array.from(document.querySelectorAll('.backup-checkbox:checked')).map(cb => cb.value);
    if (keysToDelete.length === 0) return showSystemAlert('소멸시킬 백업 지점을 선택해주세요.');
    showSystemConfirm(`선택하신 ${keysToDelete.length}개의 백업 기록을 영구히 소멸시키겠습니까?`, function() {
        const updates = {};
        keysToDelete.forEach(k => {
            updates[`backupMeta/${k}`] = null;
            updates[`backupData/${k}`] = null;
        });
        database.ref().update(updates).then(() => {
            if (document.getElementById('backup-select-all')) document.getElementById('backup-select-all').checked = false;
            if (document.getElementById('backup-period-select')) document.getElementById('backup-period-select').value = "";
            showSystemAlert('선택한 백업이 완전 소멸되었습니다.');
            loadBackupTimelineList();
        }).catch(err => {
            showSystemAlert('백업 삭제 중 오류가 발생했습니다: ' + (err.message || err));
        });
    });
};

function loadBackupTimelineList() {
    const container = document.getElementById('backup-list-container');
    const loadingMsg = document.getElementById('backup-loading-msg');
    if (!container || !database) return;
    container.innerHTML = '';
    if (document.getElementById('backup-select-all')) document.getElementById('backup-select-all').checked = false;
    const periodSelect = document.getElementById('backup-period-select');
    if (periodSelect) periodSelect.value = '';
    if (loadingMsg) loadingMsg.style.display = 'block';
    const expirationThreshold = Date.now() - CONTEXT_RETENTION_PERIOD;
    database.ref('backupMeta').once('value').then((snapshot) => {
        if (loadingMsg) loadingMsg.style.display = 'none';
        const backups = snapshot.val();
        if (!backups) { container.innerHTML = `<p style="color:#94a3b8; font-size:0.85rem; padding:20px 0; text-align:center;">생성된 복구 지점이 없습니다.</p>`; return; }
        const keys = Object.keys(backups)
            .filter(k => (backups[k]?.timestamp || 0) >= expirationThreshold)
            .sort((a, b) => (backups[b]?.timestamp || 0) - (backups[a]?.timestamp || 0));
        if (keys.length === 0) { container.innerHTML = `<p style="color:#94a3b8; font-size:0.85rem; padding:20px 0; text-align:center;">최근 30일 이내의 복구 지점이 없습니다.</p>`; return; }
        keys.forEach((key) => {
            const item = backups[key] || {};
            const badgeClass = item.type === "자동" ? "auto" : "manual";
            const safeKeyAttr = escapeHtml(key);
            const el = document.createElement('div'); el.className = 'backup-item';
            el.innerHTML = `
                <div class="backup-item-row">
                    <div class="backup-item-left">
                        <input type="checkbox" class="backup-checkbox" value="${safeKeyAttr}" data-timestamp="${Number(item.timestamp) || 0}" aria-label="${escapeHtml(item.date || '')} 백업 선택" onchange="window.syncBackupSelectAll();" style="accent-color:#f7a37f; width:16px; height:16px; cursor:pointer; flex-shrink:0;">
                        <div class="backup-info">
                            <div class="backup-time-title">${escapeHtml(item.date || '')} <span class="backup-badge-type ${badgeClass}">${escapeHtml(item.type || '')}</span></div>
                            <div class="backup-counts">기록된 글 ${Number(item.pCount) || 0}개 ㅣ 비밀 기록 ${Number(item.hCount) || 0}개 ㅣ 띄워진 편지 ${Number(item.lCount) || 0}개</div>
                        </div>
                    </div>
                    <div class="backup-item-actions">
                        <button type="button" class="backup-txt-btn js-backup-txt" title="텍스트 문서로 저장">TXT</button>
                        <button type="button" class="backup-pdf-btn js-backup-pdf" title="PDF 문서로 인쇄 및 저장">PDF</button>
                        <button type="button" class="backup-restore-btn js-backup-restore" title="이 시점으로 데이터 복구">복구</button>
                    </div>
                </div>
            `;
            el.querySelector('.js-backup-txt')?.addEventListener('click', () => window.downloadBackupFile(key, 'txt'));
            el.querySelector('.js-backup-pdf')?.addEventListener('click', () => window.downloadBackupFile(key, 'pdf'));
            el.querySelector('.js-backup-restore')?.addEventListener('click', () => window.restoreFromTargetBackupPoint(key));
            container.appendChild(el);
        });
    }).catch(err => {
        if (loadingMsg) loadingMsg.style.display = 'none';
        container.innerHTML = `<p style="color:#fca5a5; font-size:0.85rem; padding:20px 0; text-align:center;">백업 목록을 불러오지 못했습니다: ${escapeHtml(err.message || err)}</p>`;
    });
}

window.downloadBackupFile = function(key, format) {
    if (!isAdmin || !database) return;
    Promise.all([
        database.ref(`backupMeta/${key}`).once('value'),
        database.ref(`backupData/${key}`).once('value')
    ]).then(([metaSnap, dataSnap]) => {
        const meta = metaSnap.val() || { date: "날짜 미상", type: "알수없음" };
        const data = dataSnap.val();
        if (!data) return showSystemAlert("백업 파일이 유실되었거나 존재하지 않습니다.");
        const posts = data.posts || {};
        const horizons = data.horizons || {};
        const letters = data.letters || {};
        const safeDateStr = (meta.date || key).replace(/[:.\s]/g, '_').replace(/__+/g, '_');

        const postsList = Object.values(posts).sort((a, b) => (parseCustomDate(a.date) || 0) - (parseCustomDate(b.date) || 0));
        const horizonsList = Object.values(horizons).sort((a, b) => (parseCustomDate(a.date) || 0) - (parseCustomDate(b.date) || 0));
        const lettersList = Object.values(letters).sort((a, b) => (parseCustomDate(a.date) || 0) - (parseCustomDate(b.date) || 0));

        if (format === 'txt') {
            let txt = `======================================================\n`;
            txt += `  🌊 수평선 너머의 서재 - 데이터베이스 백업 리포트\n`;
            txt += `======================================================\n`;
            txt += `• 백업 일시 : ${meta.date}\n`;
            txt += `• 백업 유형 : ${meta.type} 스냅샷\n`;
            txt += `• 통계 요약 : 기록 ${postsList.length}편 / 비밀 ${horizonsList.length}편 / 편지 ${lettersList.length}통\n`;
            txt += `======================================================\n\n\n`;

            txt += `◈ [1] 바다의 기록 (총 ${postsList.length}편)\n`;
            txt += `------------------------------------------------------\n`;
            if (postsList.length === 0) txt += `기록된 글이 없습니다.\n\n`;
            postsList.forEach((p, idx) => {
                const indentedContent = (p.content || '').split('\n').map(line => `    ${line}`).join('\n');
                txt += `\n[${idx + 1}] 제목 : ${p.title}\n`;
                txt += `    작성자 : ${p.author || '기록자'}  |  작성일시 : ${p.date}\n`;
                txt += `    --------------------------------------------------\n`;
                txt += `${indentedContent}\n\n`;
                txt += `======================================================\n`;
            });

            txt += `\n\n◈ [2] 수평선 너머 (비밀 공간 - 총 ${horizonsList.length}편)\n`;
            txt += `------------------------------------------------------\n`;
            if (horizonsList.length === 0) txt += `은밀한 기록이 없습니다.\n\n`;
            horizonsList.forEach((h, idx) => {
                const indentedContent = (h.content || '').split('\n').map(line => `    ${line}`).join('\n');
                txt += `\n[${idx + 1}] 제목 : ${h.title}\n`;
                txt += `    작성자 : ${h.author || '기록자'}  |  작성일시 : ${h.date}\n`;
                txt += `    --------------------------------------------------\n`;
                txt += `${indentedContent}\n\n`;
                txt += `======================================================\n`;
            });

            txt += `\n\n◈ [3] 띄워진 편지 (방문객 수신함 - 총 ${lettersList.length}통)\n`;
            txt += `------------------------------------------------------\n`;
            if (lettersList.length === 0) txt += `수신된 편지가 없습니다.\n\n`;
            lettersList.forEach((l, idx) => {
                const indentedContent = (l.content || '').split('\n').map(line => `    ${line}`).join('\n');
                txt += `\n[${idx + 1}] 제목 : ${l.title}\n`;
                txt += `    발신일시 : ${l.date}  |  상태 : ${l.read ? '수거됨(읽음)' : '미열람'}\n`;
                txt += `    --------------------------------------------------\n`;
                txt += `${indentedContent}\n\n`;
                txt += `======================================================\n`;
            });

            const blob = new Blob(['\uFEFF' + txt], { type: "text/plain;charset=utf-8" });
            const url = URL.createObjectURL(blob);
            const a = document.createElement("a");
            a.href = url;
            a.download = `수평선너머의서재_백업_${safeDateStr}.txt`;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            URL.revokeObjectURL(url);
        } else if (format === 'pdf') {
            const oldFrame = document.getElementById('pdf-print-frame');
            if (oldFrame) oldFrame.remove();

            const iframe = document.createElement('iframe');
            iframe.id = 'pdf-print-frame';
            iframe.style.cssText = 'position:fixed; right:0; bottom:0; width:0; height:0; border:0;';
            document.body.appendChild(iframe);

            let html = `
            <!DOCTYPE html>
            <html lang="ko">
            <head>
                <meta charset="UTF-8">
                <title>수평선 너머의 서재_백업_${escapeHtml(safeDateStr)}</title>
                <style>
                    @import url('https://fonts.googleapis.com/css2?family=Noto+Serif+KR:wght@400;600;700&display=swap');
                    @page { size: A4; margin: 0; }
                    html, body {
                        margin: 0 !important; padding: 0 !important;
                        background-color: #ffffff; color: #1e293b;
                        font-family: 'Noto Serif KR', 'Malgun Gothic', serif;
                        line-height: 1.75; font-size: 10.5pt;
                        -webkit-print-color-adjust: exact; print-color-adjust: exact;
                    }
                    .layout-table { width: 100%; border-collapse: collapse; border: none; }
                    .layout-table thead td { height: 22mm; padding: 0; border: none; }
                    .layout-table tfoot td { height: 22mm; padding: 0; border: none; }
                    .layout-table tbody td { padding: 0 20mm; border: none; vertical-align: top; }
                    .doc-header { text-align: center; border-bottom: 2px solid #0f172a; padding-bottom: 18px; margin-bottom: 30px; }
                    .doc-header h1 { margin: 0 0 8px 0; font-size: 20pt; color: #0f172a; letter-spacing: 1.5px; }
                    .doc-header p { margin: 0 0 12px 0; font-size: 10pt; color: #64748b; }
                    .meta-box { display: inline-block; background: #f8fafc; border: 1px solid #cbd5e1; padding: 8px 18px; border-radius: 6px; font-size: 9.5pt; color: #334155; font-family: sans-serif; }
                    .section-block { margin-bottom: 35px; }
                    .page-break { page-break-before: always; break-before: page; }
                    .section-title { font-size: 13.5pt; font-weight: 700; color: #0f172a; background: #f1f5f9; padding: 8px 14px; border-left: 4px solid #0284c7; margin-bottom: 18px; page-break-after: avoid; break-after: avoid; }
                    .section-title.secret { border-left-color: #9333ea; background: #faf5ff; }
                    .section-title.letter { border-left-color: #ea580c; background: #fff7ed; }
                    .item-card { border: 1px solid #cbd5e1; border-radius: 6px; padding: 16px 20px; margin-bottom: 16px; background: #ffffff; page-break-inside: avoid; break-inside: avoid; }
                    .item-header { border-bottom: 1px dashed #cbd5e1; padding-bottom: 8px; margin-bottom: 12px; display: flex; justify-content: space-between; align-items: baseline; page-break-after: avoid; break-after: avoid; }
                    .item-title { font-size: 12pt; font-weight: 700; color: #0f172a; margin: 0; }
                    .item-meta { font-size: 8.5pt; color: #64748b; font-family: sans-serif; white-space: nowrap; margin-left: 10px; }
                    .item-content { white-space: pre-wrap; word-break: break-all; color: #1e293b; text-align: left; font-size: 10pt; }
                    .empty-msg { color: #94a3b8; font-style: italic; padding: 10px 0; }
                </style>
            </head>
            <body>
                <table class="layout-table">
                    <thead><tr><td></td></tr></thead>
                    <tfoot><tr><td></td></tr></tfoot>
                    <tbody>
                        <tr>
                            <td>
                                <div class="doc-header">
                                    <h1>🌊 수평선 너머의 서재</h1>
                                    <p>마리존(Marizon) 아카이브 데이터베이스 백업 리포트</p>
                                    <div class="meta-box">
                                        <strong>백업 일시 :</strong> ${escapeHtml(meta.date)} &nbsp;|&nbsp;
                                        <strong>유형 :</strong> ${escapeHtml(meta.type)} 스냅샷 &nbsp;|&nbsp;
                                        <strong>보존 데이터 :</strong> 글 ${postsList.length}편 · 비밀 ${horizonsList.length}편 · 편지 ${lettersList.length}통
                                    </div>
                                </div>
                                <div class="section-block">
                                    <div class="section-title">1. 기록된 바다 (총 ${postsList.length}편)</div>
            `;
            if (postsList.length === 0) html += `<p class="empty-msg">기록된 글이 없습니다.</p>`;
            postsList.forEach((p, idx) => {
                html += `<div class="item-card"><div class="item-header"><span class="item-title">#${idx + 1}. ${escapeHtml(p.title)}</span><span class="item-meta">작성자: ${escapeHtml(p.author || '기록자')} | ${escapeHtml(p.date)}</span></div><div class="item-content">${escapeHtml(p.content)}</div></div>`;
            });
            html += `</div><div class="section-block page-break"><div class="section-title secret">2. 수평선 너머 - 비밀 기록 (총 ${horizonsList.length}편)</div>`;
            if (horizonsList.length === 0) html += `<p class="empty-msg">은밀한 기록이 없습니다.</p>`;
            horizonsList.forEach((h, idx) => {
                html += `<div class="item-card"><div class="item-header"><span class="item-title">#${idx + 1}. ${escapeHtml(h.title)}</span><span class="item-meta">작성자: ${escapeHtml(h.author || '기록자')} | ${escapeHtml(h.date)}</span></div><div class="item-content">${escapeHtml(h.content)}</div></div>`;
            });
            html += `</div><div class="section-block page-break"><div class="section-title letter">3. 띄워진 편지 - 방문객 수신함 (총 ${lettersList.length}통)</div>`;
            if (lettersList.length === 0) html += `<p class="empty-msg">수신된 편지가 없습니다.</p>`;
            lettersList.forEach((l, idx) => {
                html += `<div class="item-card"><div class="item-header"><span class="item-title">#${idx + 1}. ${escapeHtml(l.title)}</span><span class="item-meta">발신일: ${escapeHtml(l.date)} | ${l.read ? '수거됨' : '미열람'}</span></div><div class="item-content">${escapeHtml(l.content)}</div></div>`;
            });
            html += `</div></td></tr></tbody></table></body></html>`;

            const doc = iframe.contentWindow.document;
            doc.open(); doc.write(html); doc.close();

            let printTriggered = false;
            const runPrintOnce = () => {
                if (printTriggered) return;
                printTriggered = true;
                try {
                    iframe.contentWindow.focus();
                    iframe.contentWindow.print();
                } catch {}
            };
            const cleanupFrame = () => {
                if (iframe.parentNode) iframe.remove();
            };
            iframe.contentWindow.addEventListener('afterprint', cleanupFrame, { once: true });
            setTimeout(cleanupFrame, 60000);

            if (doc.fonts && doc.fonts.ready) {
                Promise.race([
                    doc.fonts.ready,
                    new Promise(resolve => setTimeout(resolve, 2000))
                ]).then(() => setTimeout(runPrintOnce, 100));
            } else {
                setTimeout(runPrintOnce, 600);
            }
        }
    }).catch(err => {
        showSystemAlert("백업 파일 내보내기 중 오류가 발생했습니다: " + (err.message || err));
    });
};

window.restoreFromTargetBackupPoint = function(key) {
    if (!isAdmin || !database) return;
    showSystemConfirm('선택하신 시점으로 바다 데이터를 덮어씌워 복구하시겠습니까? (복구 직전 안전 백업이 생성됩니다)', function() {
        database.ref(`backupData/${key}`).once('value').then((snapshot) => {
            const targetBackup = snapshot.val();
            if (!targetBackup) throw new Error("복구할 원본 데이터가 유실되었습니다.");
            return window.executeCloudBackupEngine(true).then(() => targetBackup);
        }).then((targetBackup) => {
            return database.ref().update({
                posts: targetBackup.posts || null,
                horizons: targetBackup.horizons || null,
                letters: targetBackup.letters || null
            });
        }).then(() => {
            cancelEdit();
            closeDetailModal();
            showSystemAlert('수평선 너머 바다가 완전 복원되었습니다.');
            window.closeBackupModal();
        }).catch(err => {
            showSystemAlert('백업 복구 중 오류가 발생했습니다: ' + (err.message || err));
        });
    });
};

// 🌅 시간대 배경 및 ⛅ 실시간 날씨 엔진 (15분 로컬 캐시 포함)
function applyTimeBasedThemeEngine() {
    const hour = new Date().getHours();
    const mode = MUtils.resolveTimeThemeMode ? MUtils.resolveTimeThemeMode(window.manualTimeOverride, hour) : (window.manualTimeOverride || 'night');
    let bgStyle = "", themeText = "", themeColorHex = "#061630";
    if (mode === 'morning') {
        bgStyle = "linear-gradient(135deg, #061121 0%, #153b50 50%, #00b4d8 100%)";
        themeText = "🌅 아침의 바다";
        themeColorHex = "#0a2538";
    } else if (mode === 'day') {
        bgStyle = "linear-gradient(135deg, #000428 0%, #004e92 60%, #90e0ef 100%)";
        themeText = "☀️ 낮의 바다";
        themeColorHex = "#002c5c";
    } else if (mode === 'evening') {
        bgStyle = "linear-gradient(135deg, #0b0f19 0%, #4a192c 50%, #f7a37f 100%)";
        themeText = "🌇 저녁의 바다";
        themeColorHex = "#291223";
    } else {
        bgStyle = "linear-gradient(135deg, #02050d 0%, #09132b 60%, #1e1b4b 100%)";
        themeText = "🌌 밤의 바다";
        themeColorHex = "#061630";
    }

    let oceanBg = document.getElementById('ocean-bg-layer');
    if (!oceanBg && document.body) {
        oceanBg = document.createElement('div');
        oceanBg.id = 'ocean-bg-layer';
        oceanBg.setAttribute('aria-hidden', 'true');
        oceanBg.style.cssText = "position:fixed; inset:0; z-index:0; pointer-events:none; transition:background 1.5s ease-in-out;";
        document.body.insertBefore(oceanBg, document.body.firstChild);
    }
    if (oceanBg) oceanBg.style.background = bgStyle;

    const themeMeta = document.querySelector('meta[name="theme-color"]');
    if (themeMeta) themeMeta.setAttribute('content', themeColorHex);

    let tElem = document.getElementById('theme-widget');
    if (!tElem && document.body) {
        tElem = document.createElement('button');
        tElem.type = 'button';
        tElem.id = 'theme-widget';
        tElem.title = '클릭하여 시간대 및 날씨 배경 설정 열기';
        tElem.setAttribute('aria-label', '시간대 배경 설정 열기');
        tElem.onclick = () => window.openEnvironmentSettingsModal();
        document.body.appendChild(tElem);
    }
    if (tElem) tElem.innerText = themeText;
}

function applyManualWeatherEffect(type) {
    let overlay = document.getElementById('weather-overlay-layer');
    if (!overlay && document.body) {
        overlay = document.createElement('div');
        overlay.id = 'weather-overlay-layer';
        overlay.setAttribute('aria-hidden', 'true');
        document.body.appendChild(overlay);
    }
    const wElem = document.getElementById('weather-widget');
    if (type === 'rain') {
        if (overlay) overlay.className = 'weather-overlay rain';
        if (window.manualWeatherOverride !== 'auto' && wElem) wElem.innerText = "🌧️ 비 내리는 바다";
    } else if (type === 'snow') {
        if (overlay) overlay.className = 'weather-overlay snow';
        if (window.manualWeatherOverride !== 'auto' && wElem) wElem.innerText = "❄️ 눈 내리는 바다";
    } else {
        if (overlay) overlay.className = 'weather-overlay';
        if (window.manualWeatherOverride !== 'auto' && wElem) wElem.innerText = "☀️ 평온한 바다";
    }
}

let isWeatherFetching = false;

function syncWeatherAndWidget(forceRefresh = false) {
    let wElem = document.getElementById('weather-widget');
    if (!wElem && document.body) {
        wElem = document.createElement('button');
        wElem.type = 'button';
        wElem.id = 'weather-widget';
        wElem.title = '클릭하여 시간대 및 날씨 배경 설정 열기';
        wElem.setAttribute('aria-label', '날씨 배경 설정 열기');
        wElem.onclick = () => window.openEnvironmentSettingsModal();
        document.body.appendChild(wElem);
    }
    if (window.manualWeatherOverride && window.manualWeatherOverride !== 'auto') { applyManualWeatherEffect(window.manualWeatherOverride); return; }

    const CACHE_KEY = 'weather_cache_payload_v5';
    const cachedRaw = !forceRefresh ? safeStorageGet(CACHE_KEY) : null;
    if (cachedRaw) {
        try {
            const cached = JSON.parse(cachedRaw);
            if (Date.now() - cached.timestamp < 15 * 60 * 1000 && cached.text) {
                if (wElem) wElem.innerText = cached.text;
                applyManualWeatherEffect(cached.type);
                return;
            }
        } catch { safeStorageRemove(CACHE_KEY); }
    }

    if (isWeatherFetching) return;
    isWeatherFetching = true;

    const defaultLat = 35.1796, defaultLon = 129.0756;
    function fetchWeatherData(lat, lon) {
        const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
        const abortTimer = controller ? setTimeout(() => controller.abort(), 8000) : null;
        fetch(
            `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current_weather=true&timezone=auto&_=${Date.now()}`,
            { cache: "no-store", signal: controller ? controller.signal : undefined }
        )
        .then(res => {
            if (!res.ok) throw new Error('Weather API error');
            return res.json();
        })
        .then(data => {
            if (window.manualWeatherOverride && window.manualWeatherOverride !== 'auto') return;
            if (!data || !data.current_weather) throw new Error('Missing current_weather');
            const mapped = MUtils.mapWeatherCode ? MUtils.mapWeatherCode(data.current_weather.weathercode) : { icon: '☁️', type: 'clear' };
            const temp = Math.round(data.current_weather.temperature);
            const textResult = `${mapped.icon} ${Number.isFinite(temp) ? temp + '°C' : ''}`.trim();
            if (wElem) wElem.innerText = textResult;
            applyManualWeatherEffect(mapped.type);
            safeStorageSet(CACHE_KEY, JSON.stringify({ timestamp: Date.now(), text: textResult, type: mapped.type }));
        }).catch(() => {
            if (window.manualWeatherOverride && window.manualWeatherOverride !== 'auto') return;
            if (wElem) wElem.innerText = "🌊 고요한 바다";
            applyManualWeatherEffect('clear');
        }).finally(() => {
            if (abortTimer) clearTimeout(abortTimer);
            isWeatherFetching = false;
        });
    }
    if (!navigator.geolocation) { fetchWeatherData(defaultLat, defaultLon); return; }

    let geoSettled = false;
    const geoFallbackTimer = setTimeout(() => {
        if (!geoSettled) {
            geoSettled = true;
            fetchWeatherData(defaultLat, defaultLon);
        }
    }, 7000);
    try {
        navigator.geolocation.getCurrentPosition(
            pos => {
                if (geoSettled) return;
                geoSettled = true;
                clearTimeout(geoFallbackTimer);
                fetchWeatherData(pos.coords.latitude, pos.coords.longitude);
            },
            () => {
                if (geoSettled) return;
                geoSettled = true;
                clearTimeout(geoFallbackTimer);
                fetchWeatherData(defaultLat, defaultLon);
            },
            { timeout: 6000 }
        );
    } catch {
        if (!geoSettled) {
            geoSettled = true;
            clearTimeout(geoFallbackTimer);
            fetchWeatherData(defaultLat, defaultLon);
        }
    }
}

window.injectTimeGearButton = function() {
    if (document.getElementById('time-gear-btn')) return;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.id = 'time-gear-btn';
    btn.innerHTML = '⚙️';
    btn.title = "환경 설정 (시간/날씨 수동 조작)";
    btn.setAttribute('aria-label', '서재 환경 설정 열기');
    btn.onclick = window.openEnvironmentSettingsModal;
    document.body.appendChild(btn);
};

let pendingEnvTime = window.manualTimeOverride || 'auto';
let pendingEnvWeather = window.manualWeatherOverride || 'auto';

const ENV_TIME_LABELS = {
    auto: '⏱️ 자동 (실시간 동기화)',
    morning: '🌅 아침 (물안개 청록)',
    day: '☀️ 낮 (스카이 블루)',
    evening: '🌇 저녁 (코랄빛 노을)',
    night: '🌌 밤 (오로라 심해)'
};
const ENV_WEATHER_LABELS = {
    auto: '📍 자동 (현재 위치 기반)',
    clear: '☀️ 맑음 (평온한 바다)',
    rain: '🌧️ 비 (비 내리는 바다)',
    snow: '❄️ 눈 (눈 내리는 바다)'
};

window.openEnvironmentSettingsModal = function() {
    let modal = document.getElementById('env-modal');
    if (!modal) {
        modal = document.createElement('div');
        modal.id = 'env-modal';
        modal.className = 'modal';
        modal.setAttribute('role', 'dialog');
        modal.setAttribute('aria-modal', 'true');
        modal.setAttribute('aria-label', '서재 환경 조작');
        modal.onclick = (e) => window.handleModalBackdropClick(e, () => {
            closeAllCustomDropdowns();
            modal.style.display = 'none';
            syncModalScrollLock();
        });
        modal.innerHTML = `
            <div class="modal-content" onclick="event.stopPropagation(); window.closeAllCustomDropdowns();" style="max-width:350px;">
                <h3 style="background:linear-gradient(135deg, #fff, #90e0ef); -webkit-background-clip:text; -webkit-text-fill-color:transparent; margin-bottom:20px; font-size:1.3rem;">⚙️ 서재 환경 조작</h3>
                <div class="env-panel-area" style="position:relative; z-index:20;">
                    <span class="env-label" style="color:#90e0ef;">🌅 시간대 배경</span>
                    <div class="custom-dropdown env-custom-dropdown" id="time-select-dropdown" style="width:100%;">
                        <button type="button" class="custom-dropdown-trigger env-dropdown-trigger time-theme-trigger" aria-haspopup="listbox" aria-expanded="false" onclick="window.toggleCustomDropdown('time-select-dropdown', event)">
                            <span class="custom-dropdown-arrow" aria-hidden="true">
                                <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"></polyline></svg>
                            </span>
                            <span class="custom-dropdown-label" id="time-select-label">⏱️ 자동 (실시간 동기화)</span>
                            <span class="custom-dropdown-arrow" aria-hidden="true">
                                <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"></polyline></svg>
                            </span>
                        </button>
                        <div class="custom-dropdown-menu" role="listbox">
                            <button type="button" role="option" class="custom-dropdown-item selected" data-val="auto" onclick="window.selectEnvOption('time-select', 'auto', '⏱️ 자동 (실시간 동기화)', event)">⏱️ 자동 (실시간 동기화)</button>
                            <button type="button" role="option" class="custom-dropdown-item" data-val="morning" onclick="window.selectEnvOption('time-select', 'morning', '🌅 아침 (물안개 청록)', event)">🌅 아침 (물안개 청록)</button>
                            <button type="button" role="option" class="custom-dropdown-item" data-val="day" onclick="window.selectEnvOption('time-select', 'day', '☀️ 낮 (스카이 블루)', event)">☀️ 낮 (스카이 블루)</button>
                            <button type="button" role="option" class="custom-dropdown-item" data-val="evening" onclick="window.selectEnvOption('time-select', 'evening', '🌇 저녁 (코랄빛 노을)', event)">🌇 저녁 (코랄빛 노을)</button>
                            <button type="button" role="option" class="custom-dropdown-item" data-val="night" onclick="window.selectEnvOption('time-select', 'night', '🌌 밤 (오로라 심해)', event)">🌌 밤 (오로라 심해)</button>
                        </div>
                    </div>
                </div>
                <div class="env-panel-area" style="position:relative; z-index:10;">
                    <span class="env-label" style="color:#f7a37f;">⛅ 날씨 효과</span>
                    <div class="custom-dropdown env-custom-dropdown" id="weather-select-dropdown" style="width:100%;">
                        <button type="button" class="custom-dropdown-trigger env-dropdown-trigger weather-theme-trigger" aria-haspopup="listbox" aria-expanded="false" onclick="window.toggleCustomDropdown('weather-select-dropdown', event)">
                            <span class="custom-dropdown-arrow" style="color:#f7a37f;" aria-hidden="true">
                                <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"></polyline></svg>
                            </span>
                            <span class="custom-dropdown-label" id="weather-select-label">📍 자동 (현재 위치 기반)</span>
                            <span class="custom-dropdown-arrow" style="color:#f7a37f;" aria-hidden="true">
                                <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"></polyline></svg>
                            </span>
                        </button>
                        <div class="custom-dropdown-menu" role="listbox">
                            <button type="button" role="option" class="custom-dropdown-item selected" data-val="auto" onclick="window.selectEnvOption('weather-select', 'auto', '📍 자동 (현재 위치 기반)', event)">📍 자동 (현재 위치 기반)</button>
                            <button type="button" role="option" class="custom-dropdown-item" data-val="clear" onclick="window.selectEnvOption('weather-select', 'clear', '☀️ 맑음 (평온한 바다)', event)">☀️ 맑음 (평온한 바다)</button>
                            <button type="button" role="option" class="custom-dropdown-item" data-val="rain" onclick="window.selectEnvOption('weather-select', 'rain', '🌧️ 비 (비 내리는 바다)', event)">🌧️ 비 (비 내리는 바다)</button>
                            <button type="button" role="option" class="custom-dropdown-item" data-val="snow" onclick="window.selectEnvOption('weather-select', 'snow', '❄️ 눈 (눈 내리는 바다)', event)">❄️ 눈 (눈 내리는 바다)</button>
                        </div>
                    </div>
                </div>
                <div class="env-panel-area" style="margin-bottom:22px;">
                    <span class="env-label" style="color:#a7f3d0;">🔔 새 글 푸시 알림</span>
                    <div class="env-noti-row">
                        <span id="env-noti-status" class="env-noti-status">알림 권한 확인 중...</span>
                        <button type="button" id="env-noti-btn" class="env-noti-btn" onclick="window.enableVisitorNotifications()">알림 켜기</button>
                    </div>
                </div>
                <div style="display:flex; gap:10px; justify-content:center;">
                    <button type="button" onclick="window.applyEnvironmentSettings()" class="env-apply-btn">설정 적용</button>
                    <button type="button" onclick="window.closeAllCustomDropdowns(); document.getElementById('env-modal').style.display='none'; window.syncModalScrollLock();" class="cancel-btn" style="flex:1;">닫기</button>
                </div>
            </div>
        `;
        document.body.appendChild(modal);
    }
    pendingEnvTime = ENV_TIME_LABELS[window.manualTimeOverride] ? window.manualTimeOverride : 'auto';
    pendingEnvWeather = ENV_WEATHER_LABELS[window.manualWeatherOverride] ? window.manualWeatherOverride : 'auto';

    if (document.getElementById('time-select-label')) {
        document.getElementById('time-select-label').innerText = ENV_TIME_LABELS[pendingEnvTime];
    }
    document.querySelectorAll('#time-select-dropdown .custom-dropdown-item').forEach(el => {
        const sel = el.getAttribute('data-val') === pendingEnvTime;
        el.classList.toggle('selected', sel);
        el.setAttribute('aria-selected', String(sel));
    });

    if (document.getElementById('weather-select-label')) {
        document.getElementById('weather-select-label').innerText = ENV_WEATHER_LABELS[pendingEnvWeather];
    }
    document.querySelectorAll('#weather-select-dropdown .custom-dropdown-item').forEach(el => {
        const sel = el.getAttribute('data-val') === pendingEnvWeather;
        el.classList.toggle('selected', sel);
        el.setAttribute('aria-selected', String(sel));
    });

    updateEnvNotiUI();
    modal.style.display = 'flex';
    syncModalScrollLock();
};

window.selectEnvOption = function(selectId, val, labelText, e) {
    if (e) e.stopPropagation();
    if (selectId === 'time-select') pendingEnvTime = val;
    else if (selectId === 'weather-select') pendingEnvWeather = val;
    const lbl = document.getElementById(selectId + '-label');
    if (lbl) lbl.innerText = labelText;
    const dd = document.getElementById(selectId + '-dropdown');
    if (dd) {
        closeAllCustomDropdowns();
        dd.querySelectorAll('.custom-dropdown-item').forEach(item => {
            const isSel = item.getAttribute('data-val') === val;
            item.classList.toggle('selected', isSel);
            item.setAttribute('aria-selected', String(isSel));
        });
    }
};

window.applyEnvironmentSettings = function() {
    window.manualTimeOverride = pendingEnvTime || 'auto';
    window.manualWeatherOverride = pendingEnvWeather || 'auto';
    safeStorageSet('env_time_override', window.manualTimeOverride);
    safeStorageSet('env_weather_override', window.manualWeatherOverride);
    applyTimeBasedThemeEngine();
    syncWeatherAndWidget(window.manualWeatherOverride === 'auto');
    closeAllCustomDropdowns();
    document.getElementById('env-modal').style.display = 'none';
    syncModalScrollLock();
};

// PWA 업데이트 토스트 및 서비스 워커 등록
function showUpdateToast(worker) {
    const toast = document.getElementById('update-toast');
    const reloadBtn = document.getElementById('update-reload-btn');
    const dismissBtn = document.getElementById('update-dismiss-btn');
    if (toast && reloadBtn && dismissBtn) {
        toast.classList.add('show');
        reloadBtn.onclick = () => {
            worker.postMessage({ action: 'skipWaiting' });
            toast.classList.remove('show');
        };
        dismissBtn.onclick = () => {
            toast.classList.remove('show');
        };
    }
}

if ('serviceWorker' in navigator) {
    const hadController = Boolean(navigator.serviceWorker.controller);
    let refreshing = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (!hadController || refreshing) return;
        refreshing = true;
        window.location.reload();
    });
    window.addEventListener('load', () => {
        navigator.serviceWorker.register('firebase-messaging-sw.js').then((reg) => {
            reg.update();
            if (reg.waiting) { showUpdateToast(reg.waiting); return; }
            reg.addEventListener('updatefound', () => {
                const newWorker = reg.installing;
                if (!newWorker) return;
                newWorker.addEventListener('statechange', () => {
                    if (newWorker.state === 'installed' && navigator.serviceWorker.controller) {
                        showUpdateToast(newWorker);
                    }
                });
            });
        }).catch(err => console.log('서비스 워커 등록 실패:', err));
    });
}

window.addEventListener('hashchange', () => {
    const hash = window.location.hash || '';
    if (hash.startsWith('#post=')) {
        const targetId = safeDecodeURIComponent(hash.slice('#post='.length));
        if (targetId && targetId !== currentDetailKey && allPosts.some(p => p.id === targetId)) {
            openDetailModal(targetId, 'posts');
        } else if (!targetId || (!isInitialPostLoad && !allPosts.some(p => p.id === targetId))) {
            try { history.replaceState(null, '', window.location.pathname + window.location.search); } catch {}
            showSystemAlert('요청하신 기록을 찾을 수 없거나 삭제되었습니다.');
        }
    } else if (currentDetailKey) {
        closeDetailModal();
    }
});

window.addEventListener('beforeunload', (e) => {
    if (editTargetKey && isEditDirty) {
        e.preventDefault();
        e.returnValue = '';
    }
});

window.addEventListener('offline', () => showSystemAlert('수평선 너머와의 연결이 끊어졌습니다. 네트워크를 확인해 주세요.'));
window.addEventListener('online', () => showSystemAlert('다시 수평선 너머로 연결되었습니다.'));

// 초기화 및 이벤트 바인딩
document.addEventListener('DOMContentLoaded', function() {
    applyTimeBasedThemeEngine();
    setInterval(applyTimeBasedThemeEngine, 60000);
    initDraftAutoSaveEngine();
    injectRandomMemoryButton();
    window.injectTimeGearButton();
    syncWeatherAndWidget();
    setInterval(() => {
        if (!document.hidden) syncWeatherAndWidget();
    }, 30 * 60000);
    document.addEventListener('visibilitychange', () => {
        if (!document.hidden) applyTimeBasedThemeEngine();
    });
    renderUI();
    listenPosts();
    bindForegroundFcmListener();
    initMusicPlayerEngine();
    syncReaderFontSizeButtons();
    syncSearchClearBtn();
    scheduleInitialLoadTimeout();

    // 독서 뷰어 스크롤 진행률 및 모바일 좌우 스와이프 이전/다음 글 이동
    const detailTextEl = document.getElementById('detail-text');
    if (detailTextEl) {
        detailTextEl.addEventListener('scroll', updateDetailScrollProgress, { passive: true });
    }
    const detailModalEl = document.getElementById('detail-modal');
    if (detailModalEl) {
        let swipeStartX = 0, swipeStartY = 0, swipeActive = false;
        detailModalEl.addEventListener('touchstart', (ev) => {
            if (ev.touches && ev.touches.length === 1) {
                swipeActive = true;
                swipeStartX = ev.touches[0].clientX;
                swipeStartY = ev.touches[0].clientY;
            } else {
                swipeActive = false;
            }
        }, { passive: true });
        detailModalEl.addEventListener('touchcancel', () => {
            swipeActive = false;
        }, { passive: true });
        detailModalEl.addEventListener('touchend', (ev) => {
            if (!swipeActive || !currentDetailKey || !ev.changedTouches || ev.changedTouches.length !== 1 || (ev.touches && ev.touches.length > 0)) {
                swipeActive = false;
                return;
            }
            swipeActive = false;
            const selectedText = window.getSelection ? window.getSelection().toString() : '';
            if (selectedText) return;
            const dx = ev.changedTouches[0].clientX - swipeStartX;
            const dy = ev.changedTouches[0].clientY - swipeStartY;
            if (Math.abs(dx) > 70 && Math.abs(dx) > Math.abs(dy) * 1.6) {
                const activeView = currentDetailView || currentView;
                const list = activeView === currentView ? getFilteredArray() : (activeView === 'posts' ? allPosts : getFilteredArray(activeView));
                const idx = list.findIndex(p => p.id === currentDetailKey);
                if (dx > 0 && idx > 0) openDetailModal(list[idx - 1].id, activeView === currentView ? undefined : activeView);
                else if (dx < 0 && idx !== -1 && idx < list.length - 1) openDetailModal(list[idx + 1].id, activeView === currentView ? undefined : activeView);
            }
        }, { passive: true });
    }

    if (database) {
        database.ref('settings').on('value', snap => {
            const settings = snap.val() || {};
            isRestMode = settings.restMode || false;
            updateUI();
            const adminSettingsEl = document.getElementById('admin-settings-container');
            if (isAdmin && adminSettingsEl && adminSettingsEl.style.display === 'block') {
                renderAdminSettings();
            }
        });
    }

    // 🌊 맨 위로 가기 버튼 생성 및 스크롤 감지
    const topBtn = document.createElement('button');
    topBtn.type = 'button';
    topBtn.id = 'ocean-top-btn';
    topBtn.innerHTML = '🌊';
    topBtn.title = '맨 위로 올라가기';
    topBtn.setAttribute('aria-label', '맨 위로 올라가기');
    topBtn.onclick = () => {
        window.scrollTo({ top: 0, behavior: 'smooth' });
        document.documentElement.scrollTo({ top: 0, behavior: 'smooth' });
        document.body.scrollTo({ top: 0, behavior: 'smooth' });
    };
    document.body.appendChild(topBtn);

    let lastScrollY = window.scrollY || document.documentElement.scrollTop || 0;
    const headerElem = document.querySelector('header');
    let isHeaderHovered = false;
    if (headerElem) {
        headerElem.addEventListener('mouseenter', () => { isHeaderHovered = true; }, { passive: true });
        headerElem.addEventListener('mouseleave', () => { isHeaderHovered = false; }, { passive: true });
    }
    let isScrollTicking = false;

    window.addEventListener('scroll', () => {
        if (isBodyScrollLocked) return;
        if (!isScrollTicking) {
            window.requestAnimationFrame(() => {
                const scrollPos = Math.max(0, window.scrollY || document.documentElement.scrollTop || document.body.scrollTop || 0);
                const deltaY = scrollPos - lastScrollY;

                // 맨 위로 가기 버튼: 120px 단일 경계선 깜빡임(Jitter) 방지를 위한 히스테리시스 적용 (160px 초과 시 표시, 90px 미만 시 숨김)
                if (scrollPos > 160) {
                    topBtn.classList.add('show');
                } else if (scrollPos < 90) {
                    topBtn.classList.remove('show');
                }

                const themeWidget = document.getElementById('theme-widget');
                const weatherWidget = document.getElementById('weather-widget');

                // 사용자가 상단 헤더 영역(로그인/탭 버튼 등)을 호버하고 있거나 드롭다운이 열려있는 동안에는 헤더 숨김 방지
                const isHovering = isHeaderHovered || (headerElem && headerElem.matches(':hover'));
                const isDropdownOpen = document.querySelector('.custom-dropdown.open') !== null;

                if (scrollPos <= 140 || isHovering || isDropdownOpen) {
                    if (headerElem) headerElem.classList.remove('header-hidden');
                    if (themeWidget) themeWidget.classList.remove('header-hidden');
                    if (weatherWidget) weatherWidget.classList.remove('header-hidden');
                    lastScrollY = scrollPos;
                    isScrollTicking = false;
                    return;
                }

                // 미세 스크롤 떨림에 의한 헤더 깜빡임 차단 (충분한 스크롤 변화량 감지)
                if (deltaY > 16) {
                    if (headerElem) headerElem.classList.add('header-hidden');
                    if (themeWidget) themeWidget.classList.add('header-hidden');
                    if (weatherWidget) weatherWidget.classList.add('header-hidden');
                    lastScrollY = scrollPos;
                } else if (deltaY < -12) {
                    if (headerElem) headerElem.classList.remove('header-hidden');
                    if (themeWidget) themeWidget.classList.remove('header-hidden');
                    if (weatherWidget) weatherWidget.classList.remove('header-hidden');
                    lastScrollY = scrollPos;
                }
                isScrollTicking = false;
            });
            isScrollTicking = true;
        }
    }, { passive: true });
});

// 모달 오픈 상태에서 바깥 배경으로 스크롤 이벤트가 전달(Scroll Chaining)되는 현상 완벽 차단
function findScrollableAncestor(target) {
    let el = target && target.nodeType === 1 ? target : target?.parentElement;
    while (el && el !== document.body && !el.classList.contains('modal') && !el.classList.contains('donation-modal-overlay') && !el.classList.contains('pin-modal-overlay')) {
        if (typeof el.matches === 'function' && el.matches('#detail-text, .guide-scroll-area, .backup-timeline-wrapper, .custom-dropdown-menu, .modal-content, .donation-modal-content, .pin-modal-content')) {
            if (el.scrollHeight > el.clientHeight + 1) return el;
        }
        el = el.parentElement;
    }
    return null;
}

let touchStartY = 0;
document.addEventListener('touchstart', function(e) {
    if (e.touches && e.touches.length === 1) {
        touchStartY = e.touches[0].clientY;
    }
}, { passive: true });

document.addEventListener('touchmove', function(e) {
    if (!isAnyModalOpen()) return;
    if (e.target && e.target.type === 'range') return;
    const scrollable = findScrollableAncestor(e.target);
    if (!scrollable) {
        if (isEditableInput(e.target)) return;
        e.preventDefault();
        return;
    }
    const currentY = e.touches[0].clientY;
    const deltaY = touchStartY - currentY;
    const isAtTop = scrollable.scrollTop <= 0;
    const isAtBottom = scrollable.scrollTop + scrollable.clientHeight >= scrollable.scrollHeight - 1;
    if ((isAtTop && deltaY < 0) || (isAtBottom && deltaY > 0)) {
        e.preventDefault();
    }
}, { passive: false });

document.addEventListener('wheel', function(e) {
    if (e.ctrlKey || !isAnyModalOpen()) return;
    const scrollable = findScrollableAncestor(e.target);
    if (!scrollable) {
        if (isEditableInput(e.target)) return;
        e.preventDefault();
        return;
    }
    const isAtTop = scrollable.scrollTop <= 0;
    const isAtBottom = scrollable.scrollTop + scrollable.clientHeight >= scrollable.scrollHeight - 1;
    if ((isAtTop && e.deltaY < 0) || (isAtBottom && e.deltaY > 0)) {
        e.preventDefault();
    }
}, { passive: false });

// 수면 파문 효과 (드래그/배경 클릭 판별용 타겟 추적은 reduced-motion 여부와 무관하게 항상 기록)
document.addEventListener('pointerdown', function(e) {
    lastPointerDownTarget = e.target;
    if (isAnyModalOpen()) return;
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    if (document.querySelectorAll('.water-ripple').length >= 5) return;
    const ripple = document.createElement('div');
    ripple.className = 'water-ripple';
    ripple.setAttribute('aria-hidden', 'true');
    ripple.style.left = e.clientX + 'px';
    ripple.style.top = e.clientY + 'px';
    document.body.appendChild(ripple);
    setTimeout(() => ripple.remove(), 800);
}, { passive: true });

// ==========================================
// 🛡️ 서재 기록 보안 시스템 (방문자 무단 복제 차단, 로그인된 기록자는 자유롭게 편집·복사 가능)
// ==========================================
function isEditableInput(target) {
    if (!target || !target.tagName) return false;
    const tag = target.tagName.toUpperCase();
    return tag === 'INPUT' || tag === 'TEXTAREA';
}

// 1. 마우스 우클릭(컨텍스트 메뉴) 차단
document.addEventListener('contextmenu', function(e) {
    if (isAdmin || isEditableInput(e.target)) return;
    e.preventDefault();
});

// 2. 마우스 드래그 및 텍스트 블록 선택 차단
document.addEventListener('dragstart', function(e) {
    if (isAdmin || isEditableInput(e.target)) return;
    e.preventDefault();
});

document.addEventListener('selectstart', function(e) {
    if (isAdmin || isEditableInput(e.target)) return;
    e.preventDefault();
});

// 3. 복사(Copy) 및 잘라내기(Cut) 이벤트 차단 + 클립보드 보호 문구 덮어쓰기
function blockClipboardCopy(e) {
    if (isAdmin || isEditableInput(e.target)) return;
    e.preventDefault();
    if (e.clipboardData) {
        e.clipboardData.setData('text/plain', '서재의 기록은 눈과 마음으로만 담아주세요.');
    }
    if (typeof showSystemAlert === 'function') {
        showSystemAlert('서재의 기록은 눈과 마음으로만 담아주세요.');
    }
}
document.addEventListener('copy', blockClipboardCopy);
document.addEventListener('cut', blockClipboardCopy);

// 4. 키보드 단축키 차단 (방문자 Ctrl+C/X/A, S/U/P, DevTools, 캡처 키) & 모달 네비게이션
document.addEventListener('keydown', function(e) {
    const key = (e.key || '').toLowerCase();
    const isCtrlOrCmd = e.ctrlKey || e.metaKey;
    const inInput = isEditableInput(e.target);

    // (A-1) 1순위: 시스템 알림/확인 모달 (#system-modal) 열려있을 때 ESC/Enter 처리
    const sysModal = document.getElementById('system-modal');
    if (sysModal && (sysModal.style.display === 'flex' || sysModal.style.display === 'block')) {
        if (e.key === 'Escape') {
            e.preventDefault();
            dismissActiveSystemModal(false);
            return;
        }
        if (e.key === 'Enter' && activeSystemModal && activeSystemModal.type === 'alert') {
            e.preventDefault();
            dismissActiveSystemModal(true);
            return;
        }
    }

    // (A-2) 2순위: 2차 인증 PIN 모달 (#pin-modal) 활성화 시 키보드 입력(0~9, Backspace, Enter, Escape) 지원
    const pinModal = document.getElementById('pin-modal');
    const isPinOpen = pinModal && (pinModal.style.display === 'flex' || pinModal.style.display === 'block');
    if (isPinOpen) {
        if (e.key >= '0' && e.key <= '9') {
            e.preventDefault();
            window.inputPin(e.key);
            return;
        } else if (e.key === 'Backspace') {
            e.preventDefault();
            currentPin = currentPin.slice(0, -1);
            if (document.getElementById('pin-display')) {
                document.getElementById('pin-display').innerText = '●'.repeat(currentPin.length);
            }
            return;
        } else if (e.key === 'Enter') {
            e.preventDefault();
            window.submitPin();
            return;
        } else if (e.key === 'Escape') {
            e.preventDefault();
            window.closePinModal();
            return;
        }
    }

    // (A-3) ESC 계층형 우선순위 순차 닫기: 드롭다운 -> 서브 모달 -> 독서 상세 모달 순차 닫기
    if (e.key === 'Escape') {
        if (document.querySelector('.custom-dropdown.open')) {
            e.preventDefault();
            closeAllCustomDropdowns();
            return;
        }
        const subModals = [
            { id: 'env-modal', close: () => { const m = document.getElementById('env-modal'); if (m) m.style.display = 'none'; syncModalScrollLock(); } },
            { id: 'sound-modal', close: () => { const m = document.getElementById('sound-modal'); if (m) m.style.display = 'none'; syncModalScrollLock(); } },
            { id: 'library-modal', close: window.closeLibraryModal },
            { id: 'backup-modal', close: window.closeBackupModal },
            { id: 'donation-modal', close: window.closeDonationModal },
            { id: 'login-modal', close: window.closeModal }
        ];
        for (const sm of subModals) {
            const el = document.getElementById(sm.id);
            if (el && (el.style.display === 'flex' || el.style.display === 'block')) {
                e.preventDefault();
                sm.close();
                return;
            }
        }

        const detailModal = document.getElementById('detail-modal');
        if (detailModal && (detailModal.style.display === 'flex' || detailModal.style.display === 'block')) {
            e.preventDefault();
            closeDetailModal();
            return;
        }
        return;
    }

    if (e.key === 'Tab' && isAnyModalOpen()) {
        const topModal = getTopOpenModal();
        const focusables = getModalFocusableElements(topModal);
        if (focusables.length === 0) {
            e.preventDefault();
            return;
        }
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (!topModal.contains(document.activeElement)) {
            e.preventDefault();
            (e.shiftKey ? last : first).focus();
        } else if (e.shiftKey && document.activeElement === first) {
            e.preventDefault();
            last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
            e.preventDefault();
            first.focus();
        }
        return;
    }
    if (!inInput && currentDetailKey && document.getElementById('detail-modal')?.style.display === 'flex') {
        const activeView = currentDetailView || currentView;
        const list = activeView === currentView ? getFilteredArray() : (activeView === 'posts' ? allPosts : getFilteredArray(activeView));
        const idx = list.findIndex(p => p.id === currentDetailKey);
        if (e.key === 'ArrowLeft' && idx > 0) { openDetailModal(list[idx - 1].id, activeView === currentView ? undefined : activeView); return; }
        if (e.key === 'ArrowRight' && idx !== -1 && idx < list.length - 1) { openDetailModal(list[idx + 1].id, activeView === currentView ? undefined : activeView); return; }
    }

    if (!isAdmin) {
        // (B) 복사(Ctrl+C), 잘라내기(Ctrl+X), 전체선택(Ctrl+A) 차단 (입력창 내부 제외)
        if (!inInput && isCtrlOrCmd && (key === 'c' || key === 'x' || key === 'a')) {
            e.preventDefault();
            e.stopPropagation();
            if (key !== 'a') {
                if (navigator.clipboard) {
                    navigator.clipboard.writeText('서재의 기록은 눈과 마음으로만 담아주세요.').catch(() => {});
                }
                showSystemAlert('서재의 기록은 눈과 마음으로만 담아주세요.');
            }
            return;
        }

        // (C) 페이지 저장(Ctrl+S), 소스 보기(Ctrl+U), 인쇄(Ctrl+P) 차단
        if (isCtrlOrCmd && (key === 's' || key === 'u' || key === 'p')) {
            e.preventDefault();
            e.stopPropagation();
            showSystemAlert('서재의 기록은 눈과 마음으로만 담아주세요.');
            return;
        }

        // (D) 개발자 도구 단축키(F12, Ctrl+Shift+I/J/C) 차단
        if (
            e.key === 'F12' ||
            (isCtrlOrCmd && e.shiftKey && (key === 'i' || key === 'j' || key === 'c'))
        ) {
            e.preventDefault();
            e.stopPropagation();
            return;
        }

        // (E) Mac 화면 캡처 단축키(Cmd+Shift+3/4/5/S) 차단 (PrintScreen은 keyup에서 단일 알림 처리)
        if (e.metaKey && e.shiftKey && (key === '3' || key === '4' || key === '5' || key === 's')) {
            e.preventDefault();
            if (navigator.clipboard) {
                navigator.clipboard.writeText('').catch(() => {});
            }
            showSystemAlert('서재의 기록은 눈과 마음으로만 담아주세요.');
        }
    }
});

document.addEventListener('keyup', function(e) {
    if (!isAdmin && e.key === 'PrintScreen') {
        if (navigator.clipboard) {
            navigator.clipboard.writeText('').catch(() => {});
        }
        showSystemAlert('서재의 기록은 눈과 마음으로만 담아주세요.');
    }
});

// 5. 개발자 도구 콘솔 안내 이스터에그
setTimeout(() => {
    console.log(
        "%c🌊 수평선 너머의 서재 그 뒷면에 닿으신 것을 환영합니다.\n\n%c굳게 닫힌 문을 열고 이곳(Console)까지 찾아오시다니, 바다를 탐험하는 항해사 같으시네요.\n이곳의 코드와 기록들은 눈과 마음으로만 봐주시고, 혹여나 코드를 원하신다면 [ https://github.com/alyagsosiji/writing ] 을 참고해주세요.\n\n- 서재의 기록자이자 마리존 사이트의 주인 아시 올림",
        "color: #90e0ef; font-size: 16px; font-weight: bold; font-family: sans-serif; text-shadow: 0 0 10px rgba(144,224,239,0.5);",
        "color: #cbd5e1; font-size: 13px; line-height: 1.8; font-family: sans-serif;"
    );
}, 1500);
