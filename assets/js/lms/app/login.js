import { LMS, sb, h, btn, session, ROOT, copy } from './ui.js?v=20261225b';
const C = window.LMS_CONFIG, box = document.getElementById('login');
/** Chỉ quay lại trang thuộc chính website này. */
function next() { let n = null; try { n = sessionStorage.getItem('lms-next'); sessionStorage.removeItem('lms-next'); if (n) n = new URL(n).href; } catch { n = null; } return n && n.startsWith(ROOT) && !/\/dang-nhap\.html/.test(n) ? n : null; }
let gone = false;
function go(me) {
  if (gone) return;
  if (me.status === 'locked') return show('Tài khoản này đang bị khóa. Em liên hệ thầy để được hỗ trợ.');
  gone = true; if (me.needs_mfa) return location.replace(ROOT + 'quan-ly.html');
  const to = next(); location.replace(me.admin || me.teacher ? to || ROOT + 'quan-ly.html' : me.student?.active ? to || ROOT + 'hoc-tap.html' : ROOT + 'hoc-tap.html');
}
async function oauth(provider) {
  show('Đang chuyển tới trang đăng nhập…', true);
  const { error } = await sb.auth.signInWithOAuth({ provider, options: { redirectTo: ROOT + 'dang-nhap.html', scopes: provider === 'google' ? 'openid email profile' : 'public_profile email', queryParams: provider === 'google' ? { prompt: 'select_account' } : {} } });
  if (error) show('Chưa mở được trang đăng nhập: ' + error.message);
}
const msg = h('p', { role: 'status', class: 'pre' });
function show(t, wait) { msg.textContent = t; msg.className = wait ? 'muted' : 'err'; }
const G = 'http://www.w3.org/2000/svg', svg = document.createElementNS(G, 'svg'); svg.setAttribute('viewBox', '0 0 48 48'); svg.setAttribute('width', '20'); svg.setAttribute('height', '20'); svg.setAttribute('aria-hidden', 'true');
[['#EA4335', 'M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.5 5.4 2.6 13.2l7.9 6.2C12.4 13.7 17.7 9.5 24 9.5z'], ['#4285F4', 'M47 24.6c0-1.6-.1-3.1-.4-4.6H24v9h12.9c-.6 3-2.3 5.5-4.8 7.2l7.7 6C44.4 38 47 31.8 47 24.6z'], ['#FBBC05', 'M10.5 28.6a14.500 14.500 0 0 1 0-9.200l-7.900-6.200a24 24 0 0 0 0 21.600l7.900-6.200z'], ['#34A853', 'M24 48c6.500 0 11.900-2.100 15.900-5.800l-7.700-6c-2.200 1.400-4.900 2.300-8.200 2.300-6.300 0-11.600-4.200-13.500-9.900l-7.900 6.200C6.500 42.600 14.600 48 24 48z']].forEach(([c, d]) => { const p = document.createElementNS(G, 'path'); p.setAttribute('fill', c); p.setAttribute('d', d); svg.append(p); });

const kids = [h('a', { class: 'brand', href: './' }, h('img', { src: ROOT + 'assets/branding/logo-full-640.webp', alt: 'Tiếng Anh cùng thầy Trần Bằng', width: 640, height: 204 })), h('h1', {}, 'Chào mừng bạn đến với lớp học!')];
if (!C.ENABLED) kids.push(h('p', {}, 'Hệ thống tài khoản chưa mở. Bạn vẫn vào học bình thường từ trang chủ.'), h('a', { class: 'btn main', href: './' }, 'Về trang chủ'));
else {
  // Google chặn đăng nhập trong trình duyệt nhúng của Zalo, Facebook, Messenger.
  if (/FBAN|FBAV|Instagram|Zalo|Line\//i.test(navigator.userAgent)) kids.push(h('div', { class: 'note', style: 'text-align:left' }, h('p', {}, 'Em đang mở trong ứng dụng khác. Google không cho đăng nhập ở đây, em chép đường dẫn rồi mở bằng Chrome hoặc Safari nhé.'), btn('Chép đường dẫn', () => copy(ROOT), 'sm')));
  kids.push(h('button', { type: 'button', class: 'btn', onclick: () => oauth('google') }, svg, 'Tiếp tục với Google'), C.FACEBOOK ? h('button', { type: 'button', class: 'btn', onclick: () => oauth('facebook') }, 'Tiếp tục với Facebook') : null, msg);
  if (C.TEST_PASSWORD_LOGIN && /^(127\.0\.0\.1|localhost)$/.test(location.hostname)) {   // chỉ dùng cho kiểm thử trên máy cục bộ
    const e = h('input', { type: 'email', id: 't-email', 'aria-label': 'Email thử' }), p = h('input', { type: 'password', id: 't-pass', 'aria-label': 'Mật khẩu thử' });
    kids.push(h('form', { onsubmit: async (x) => { x.preventDefault(); const r = await sb.auth.signInWithPassword({ email: e.value, password: p.value }); if (r.error) return show(r.error.message); const me = await session(null); if (me) go(me); } }, e, p, h('button', { class: 'btn main' }, 'Đăng nhập thử')));
  }
  kids.push(h('p', { class: 'muted small' }, 'Chưa có mã kích hoạt? Liên hệ giáo viên.'));
}
box.replaceChildren(...kids.filter(Boolean));
if (C.ENABLED) {
  const q = new URLSearchParams(location.search), e = q.get('error_description') || q.get('error');
  if (e) { show(/denied/i.test(e) ? 'Bạn đã hủy đăng nhập. Bấm nút để thử lại.' : 'Đăng nhập chưa thành công. Hãy thử lại sau ít phút.'); history.replaceState(null, '', location.pathname); }
  else { if (q.get('code')) show('Đang đăng nhập…', true); try { const me = await session(null); if (me) go(me); else if (q.get('code')) { show('Phiên đăng nhập đã hết hạn. Hãy bấm đăng nhập lại.'); history.replaceState(null, '', location.pathname); } } catch (x) { show(x.message); } }
}
if (C.ENABLED) {
  // Đăng nhập xong ở tab khác, hoặc bấm Back về trang này khi đã đăng nhập: đi tiếp luôn, không bắt đăng nhập lần nữa.
  const enter = () => session(null).then((me) => me && go(me)).catch((x) => show(x.message));
  LMS.onAuth((ev, user) => { if (user && !gone && ev !== 'INITIAL_SESSION') enter(); });
  addEventListener('pageshow', (e) => { if (e.persisted) { gone = false; msg.textContent = ''; } });
}
