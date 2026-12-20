// Tiny Café Cashier — Service Worker (กึ่งออนไลน์ / รองรับเปิดเว็บตอนเน็ตหลุด)
const CACHE_NAME = 'tinycafe-v2';

// ไฟล์หลักที่จะเก็บลงเครื่องทันทีตั้งแต่เปิดครั้งแรก
const CORE_ASSETS = [
  './',
  './index.html',
  './assets/logo.webp',
  './assets/bg-play.webp'
];

// โดเมนไลบรารีภายนอกที่อนุญาตให้แคช (ฟอนต์, Tailwind, Firebase SDK, กราฟ, QR, Excel)
const CACHE_HOSTS = [
  'cdn.tailwindcss.com',
  'cdn.jsdelivr.net',
  'cdnjs.cloudflare.com',
  'fonts.googleapis.com',
  'fonts.gstatic.com',
  'www.gstatic.com'
];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(cache =>
      Promise.all(CORE_ASSETS.map(url => cache.add(url).catch(() => {})))
    )
  );
  self.skipWaiting();
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys().then(keys =>
      Promise.all(keys.filter(k => k !== CACHE_NAME).map(k => caches.delete(k)))
    )
  );
  self.clients.claim();
});

// สำหรับหน้า HTML: พยายามดึงเวอร์ชันล่าสุดก่อน (ถ้าเน็ตอืดเกิน 4 วิ หรือออฟไลน์ ให้ดึงจากเครื่องทันที)
async function networkFirst(req, ms = 4000) {
  const cache = await caches.open(CACHE_NAME);
  const net = fetch(req).then(res => {
    if (res && res.status === 200) cache.put(req, res.clone());
    return res;
  }).catch(() => null);

  const raced = await Promise.race([
    net,
    new Promise(resolve => setTimeout(() => resolve(null), ms))
  ]);
  if (raced) return raced;

  return (await cache.match(req))
    || (await cache.match('./index.html'))
    || (await cache.match('./'))
    || (await net)
    || new Response('Offline', { status: 503, statusText: 'Offline' });
}

// สำหรับรูปภาพ ฟอนต์ และไฟล์ไลบรารี: เปิดจากเครื่องทันทีแล้วแอบอัปเดตเบื้องหลัง
function staleWhileRevalidate(req, event) {
  return caches.open(CACHE_NAME).then(async cache => {
    const cached = await cache.match(req);
    const net = fetch(req).then(res => {
      if (res && (res.status === 200 || res.type === 'opaque')) {
        cache.put(req, res.clone());
      }
      return res;
    }).catch(() => null);

    if (cached) {
      event.waitUntil(net);
      return cached;
    }
    return (await net) || new Response('', { status: 503 });
  });
}

// สำหรับไฟล์เสียง .mp3: แคชแบบไฟล์เต็ม (200 OK) แล้วหั่นส่ง (206) เพื่อเล่นออฟไลน์ได้ทุกเครื่อง
async function serveAudioOffline(req) {
  const cache = await caches.open(CACHE_NAME);
  let res = await cache.match(req.url);
  if (!res) {
    try {
      const fullRes = await fetch(req.url);
      if (fullRes.status === 200) {
        await cache.put(req.url, fullRes.clone());
      }
      res = fullRes;
    } catch {
      return Response.error();
    }
  }

  const range = req.headers.get('range');
  if (!range) return res;

  const buf = await res.arrayBuffer();
  const total = buf.byteLength;
  const m = /bytes=(\d+)-(\d*)/.exec(range);
  const start = m ? Number(m[1]) : 0;
  const end = m && m[2] ? Math.min(Number(m[2]), total - 1) : total - 1;
  if (start >= total || start > end) {
    return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${total}` } });
  }

  return new Response(buf.slice(start, end + 1), {
    status: 206,
    statusText: 'Partial Content',
    headers: {
      'Content-Type': res.headers.get('Content-Type') || 'audio/mpeg',
      'Content-Range': `bytes ${start}-${end}/${total}`,
      'Accept-Ranges': 'bytes',
      'Content-Length': String(end - start + 1)
    }
  });
}

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);

  // ไม่ยุ่งกับการเชื่อมต่อฐานข้อมูลสด / ล็อกอิน / เสียง Agora / Apps Script
  const sameOrigin = url.origin === self.location.origin;
  const allowExternal = CACHE_HOSTS.includes(url.hostname);
  if (!sameOrigin && !allowExternal) return;

  // แคชและหั่นส่งไฟล์เสียง .mp3 สำหรับโหมดออฟไลน์
  if (sameOrigin && url.pathname.endsWith('.mp3')) {
    event.respondWith(serveAudioOffline(req));
    return;
  }

  if (req.mode === 'navigate' || (sameOrigin && (url.pathname === '/' || url.pathname.endsWith('/index.html')))) {
    event.respondWith(networkFirst(req, 4000));
    return;
  }

  event.respondWith(staleWhileRevalidate(req, event));
});
