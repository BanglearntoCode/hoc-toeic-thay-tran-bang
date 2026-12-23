/*
 * Chỉ dùng khi LMS bật. Audio và hình của bài học nằm trong kho riêng tư: khi trang xin một tệp được bảo vệ,
 * hỏi trang đó lấy đường dẫn ký ngắn hạn (kèm quyền của người đang đăng nhập) rồi chuyển hướng. Không giữ phiên đăng nhập ở đây.
 */
const MEDIA = /\.(mp3|m4a|webp|pdf|png|jpe?g|svg)$/i;
const ROOT = new URL('./', self.location).pathname;
const GUARD = [/^data\/KHOA_LUYEN_DE_TOEIC\/.+\/test_\d+\//, /^data\/listening-a1-b2\/a1\//, /^ielts\/data\/ielts-listening\/section-\d\/cam\d+\//, /^ielts\/(data|reading-p\d\/data)\/reading\/passage-\d\//];
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (u.origin !== self.location.origin || e.request.method !== 'GET' || !u.pathname.startsWith(ROOT)) return;
  const path = decodeURIComponent(u.pathname.slice(ROOT.length));
  if (MEDIA.test(path) && GUARD.some((r) => r.test(path))) e.respondWith(redirect(e.clientId, path));
});
async function redirect(clientId, path) {
  const c = clientId && await self.clients.get(clientId);
  const url = c && await new Promise((ok) => {
    const ch = new MessageChannel(), t = setTimeout(() => ok(null), 15000);
    ch.port1.onmessage = (m) => { clearTimeout(t); ok(m.data); };
    c.postMessage({ lms: 'sign', path }, [ch.port2]);
  });
  return url ? Response.redirect(url, 302) : new Response('Chưa có quyền mở tệp này.', { status: 403 });
}
