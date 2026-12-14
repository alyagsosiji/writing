/* firebase-messaging-sw.js - PWA 렌더링 최적화 및 백그라운드 푸시 통합 */
const CACHE_NAME = 'writing-final-v6.12c';
const ASSETS_TO_CACHE = [
    './',
    'index.html',
    'style.css',
    'utils.js',
    'script.js',
    'manifest.json',
    'icons/favicon-32.png',
    'icons/icon-192.png',
    'icons/badge-96.png'
];

self.addEventListener('install', (event) => {
    event.waitUntil(
        caches.open(CACHE_NAME).then((cache) =>
            Promise.all(ASSETS_TO_CACHE.map((url) =>
                fetch(new Request(url, { cache: 'reload' })).then((res) => {
                    if (!res.ok) throw new Error('Precache HTTP ' + res.status + ' for ' + url);
                    return cache.put(url, res);
                })
            ))
        )
    );
});

self.addEventListener('activate', (event) => {
    event.waitUntil(
        caches.keys().then((keys) => Promise.all(keys.map((key) => key !== CACHE_NAME ? caches.delete(key) : null))).then(() => self.clients.claim())
    );
});

self.addEventListener('fetch', (event) => {
    const url = new URL(event.request.url);
    if (event.request.method !== 'GET' || !url.protocol.startsWith('http')) return;
    if (event.request.destination === 'audio' || url.pathname.endsWith('.mp3') || url.pathname.endsWith('.wav')) return;
    if (url.hostname.includes('cdnjs.cloudflare.com') || url.hostname.includes('fonts.googleapis.com') || url.hostname.includes('fonts.gstatic.com')) {
        event.respondWith(
            fetch(event.request).then((response) => {
                if (response && (response.status === 200 || response.type === 'opaque')) {
                    const clone = response.clone();
                    caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
                }
                return response;
            }).catch(() => caches.match(event.request).then((res) => res || new Response('', { status: 504 })))
        );
        return;
    }
    if (url.origin !== self.location.origin) return;

    const isCoreFile =
        event.request.mode === 'navigate' ||
        url.pathname.endsWith('index.html') ||
        url.pathname.endsWith('utils.js') ||
        url.pathname.endsWith('script.js') ||
        url.pathname.endsWith('style.css') ||
        url.pathname === '/';

    if (isCoreFile) {
        const cacheKey = event.request.mode === 'navigate' ? 'index.html' : event.request;
        event.respondWith(
            fetch(event.request).then((response) => {
                if (response && response.status === 200) {
                    const clone = response.clone();
                    caches.open(CACHE_NAME).then((cache) => cache.put(cacheKey, clone));
                }
                return response;
            }).catch(() => caches.match(cacheKey).then((res) => res || caches.match('index.html')))
        );
    } else {
        event.respondWith(
            caches.match(event.request).then((cachedResponse) => {
                return cachedResponse || fetch(event.request).then((networkResponse) => {
                    if (event.request.destination === 'image' && networkResponse && networkResponse.status === 200) {
                        const clone = networkResponse.clone();
                        caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
                    }
                    return networkResponse;
                }).catch(() => cachedResponse || new Response('', { status: 504 }));
            })
        );
    }
});

importScripts('https://www.gstatic.com/firebasejs/8.10.1/firebase-app.js');
importScripts('https://www.gstatic.com/firebasejs/8.10.1/firebase-messaging.js');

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

firebase.initializeApp(secureConfig);
const messaging = firebase.messaging();

messaging.onBackgroundMessage((payload) => {
    const notif = payload.notification || {};
    const data = payload.data || {};
    const notificationTitle = notif.title || data.title || "수평선 너머의 서재";
    const notificationOptions = {
        body: notif.body || data.body || "",
        icon: "icons/icon-192.png",
        badge: "icons/badge-96.png",
        vibrate: [200, 100, 200],
        tag: "library-push"
    };
    return self.registration.showNotification(notificationTitle, notificationOptions);
});

self.addEventListener('message', (event) => {
    if (event.data && event.data.action === 'skipWaiting') {
        self.skipWaiting();
    }
});

self.addEventListener('notificationclick', (event) => {
    event.notification.close();
    event.waitUntil(
        clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
            for (const client of clientList) {
                if (client.url.includes(self.registration.scope) && 'focus' in client) {
                    return client.focus();
                }
            }
            if (clients.openWindow) {
                return clients.openWindow('./');
            }
        })
    );
});
