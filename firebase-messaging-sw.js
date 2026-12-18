importScripts('https://www.gstatic.com/firebasejs/10.12.0/firebase-app-compat.js');
importScripts('https://www.gstatic.com/firebasejs/10.12.0/firebase-messaging-compat.js');

firebase.initializeApp({
  apiKey: "AIzaSyDw1ovHdCcr3ttVwZdljoZXOpDglovF7M4",
  authDomain: "minsok-d0af1.firebaseapp.com",
  databaseURL: "https://minsok-d0af1-default-rtdb.firebaseio.com",
  projectId: "minsok-d0af1",
  storageBucket: "minsok-d0af1.firebasestorage.app",
  messagingSenderId: "55087479382",
  appId: "1:55087479382:web:ef402a104ca7b6c9f1a137",
  measurementId: "G-XE0KHJRQSN"
});

const LATEST_PUSH_TAG = 'minsok-latest';

// 새 서비스워커 배포 시 스마트폰/PC에 즉시 반영
self.addEventListener('install', () => {
  self.skipWaiting();
});
self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

// 푸시 알림 클릭 시 해당 내용의 페이지(탭·서브탭·항목)로 바로 이동
// (Firebase 기본 클릭 핸들러보다 먼저 실행해 중복 탭 생성을 방지)
self.addEventListener('notificationclick', (event) => {
  event.stopImmediatePropagation();
  event.notification.close();

  const rawData = event.notification.data || {};
  const fcmData = (rawData.FCM_MSG && rawData.FCM_MSG.data) ? rawData.FCM_MSG.data : {};
  const nav = {
    pushTab: rawData.pushTab || fcmData.pushTab || '',
    pushSubTab: rawData.pushSubTab || fcmData.pushSubTab || '',
    pushDate: rawData.pushDate || fcmData.pushDate || '',
    pushId: rawData.pushId || fcmData.pushId || ''
  };

  let targetUrl = rawData.url || fcmData.url || (rawData.FCM_MSG && rawData.FCM_MSG.fcmOptions && rawData.FCM_MSG.fcmOptions.link) || '/';
  if (!targetUrl || targetUrl === '/') {
    const qs = new URLSearchParams();
    if (nav.pushTab) qs.set('pushTab', nav.pushTab);
    if (nav.pushSubTab) qs.set('pushSubTab', nav.pushSubTab);
    if (nav.pushDate) qs.set('pushDate', nav.pushDate);
    if (nav.pushId) qs.set('pushId', nav.pushId);
    const q = qs.toString();
    targetUrl = q ? `/?${q}` : '/';
  }

  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if ((client.url.includes(self.location.origin) || client.url.includes('minsok.vercel.app')) && 'focus' in client) {
          try {
            client.postMessage({
              type: 'MINSOK_PUSH_NAVIGATE',
              pushTab: nav.pushTab,
              pushSubTab: nav.pushSubTab,
              pushDate: nav.pushDate,
              pushId: nav.pushId,
              url: targetUrl
            });
          } catch (e) {}
          return client.focus();
        }
      }
      if (clients.openWindow) {
        return clients.openWindow(targetUrl);
      }
    })
  );
});

const messaging = firebase.messaging();

// 중복 알림 방지: Firebase가 자동 표시하는 notification 메시지는 다시 띄우지 않음
messaging.onBackgroundMessage((payload) => {
  if (payload.notification) return;
  const d = payload.data || {};
  const title = d.title || '민속 알림';
  const isStack = d.displayMode === 'stack';
  const pushTag = isStack
    ? `minsok-stack-${d.ts || Date.now()}-${Math.random().toString(36).slice(2, 6)}`
    : LATEST_PUSH_TAG;
  const options = {
    body: d.body || '새로운 알림이 도착했습니다.',
    icon: '/logo.png',
    badge: '/badge.png',
    tag: pushTag,
    renotify: !isStack,
    vibrate: [220, 100, 220, 100, 280],
    requireInteraction: isStack,
    data: {
      url: d.url || '/',
      pushTab: d.pushTab || '',
      pushSubTab: d.pushSubTab || '',
      pushDate: d.pushDate || '',
      pushId: d.pushId || ''
    }
  };
  self.registration.showNotification(title, options).then(() => {
    if (isStack) return;
    setTimeout(() => {
      self.registration.getNotifications({ tag: LATEST_PUSH_TAG }).then((list) => {
        list.forEach((n) => n.close());
      });
    }, 5000);
  });
});
