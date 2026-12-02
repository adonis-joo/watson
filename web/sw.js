// 왓슨 서비스 워커 — "내용 없는 웹 푸시"를 받으면 notice 함수에서 내용을 가져와 띄웁니다.
// 알림 내용은 애플 푸시 서버를 거치지 않습니다. 기기번호는 supabase-data.js 의 enablePush 가 저장해 둡니다.
// 아이폰은 푸시마다 알림을 꼭 띄워야 구독이 유지되므로, 내용을 못 가져와도 기본 문구로 띄웁니다.
const SW_CACHE = 'watson-sw';
const SW_KEY = './__watson_device';

async function device() {
  const r = await (await caches.open(SW_CACHE)).match(SW_KEY);
  return r ? r.json() : null;
}

self.addEventListener('push', (event) => {
  event.waitUntil((async () => {
    let title = '왓슨';
    let body = '새 알림이 있습니다. 눌러서 열어 보세요.';
    let tag = 'watson';
    try {
      const d = await device();
      if (d) {
        const r = await fetch(`${d.functionsUrl}/notice`, { headers: { 'x-watson-device': d.deviceId }, cache: 'no-store' });
        if (r.ok) {
          const n = (await r.json()).notices?.[0];
          if (n) { title = n.title; body = n.body || ''; tag = n.id; }
        }
      }
    } catch (e) { /* 기본 문구로 띄움 */ }
    await self.registration.showNotification(title, { body, tag, data: { url: './#today' } });
  })());
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(self.clients.openWindow(event.notification.data?.url || './'));
});
