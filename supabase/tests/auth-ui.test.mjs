// Trạng thái đăng nhập trên toàn website: menu tài khoản, nhiều tab, Back, hết phiên, mất mạng, đổi tài khoản.
// Cần chạy trước: node supabase/tests/web.mjs   (run-ui.sh chạy cả tệp này)
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { sql } from './gateway.mjs';
import { user } from './seed.mjs';
const { chromium } = createRequire(process.env.PLAYWRIGHT_FROM || import.meta.url)('playwright');
const W = JSON.parse(readFileSync(process.env.WORLD || '/tmp/lms-world.json', 'utf8')), S = W.site, SHOTS = process.env.SHOTS;
const b = await chromium.launch({ ignoreDefaultArgs: ['--disable-back-forward-cache'] }); test.after(() => b.close());
const PIC = 'https://lh3.googleusercontent.com/a/thu', SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96"><rect width="96" height="96" fill="#2563EB"/><circle cx="48" cy="38" r="18" fill="#fff"/><path d="M14 96a34 34 0 0 1 68 0z" fill="#fff"/></svg>';
sql(`delete from public.client_state`);   // chạy lại nhiều lần vẫn bắt đầu từ trang trắng
await user('Chưa Kích Hoạt Bốn', 'moi4@test.invalid').catch(() => {});
sql(`update auth.users set raw_user_meta_data = raw_user_meta_data || '{"avatar_url":"${PIC}"}' where email = 'hs2@test.invalid'`);

async function browser(vp = [1366, 768]) {
  const c = await b.newContext({ viewport: { width: vp[0], height: vp[1] }, deviceScaleFactor: SHOTS ? 2 : 1, hasTouch: vp[0] < 600 }); c.setDefaultTimeout(12000);
  await c.route((u) => !/^(http:\/\/127\.0\.0\.1|blob:|data:)/.test(u.href), (r) => r.request().url() === PIC ? r.fulfill({ contentType: 'image/svg+xml', body: SVG }) : r.abort());
  c.errs = []; c.on('page', (p) => p.on('pageerror', (e) => c.errs.push(e.message))); return c;
}
const fill = async (p, email) => { await p.fill('#t-email', email); await p.fill('#t-pass', W.pass); await p.click('text=Đăng nhập thử'); await p.waitForURL(/hoc-tap|quan-ly/); await p.waitForSelector('h1'); };
const login = async (email, vp) => { const c = await browser(vp), p = await c.newPage(); await p.goto(S + 'dang-nhap.html'); await fill(p, email); return p; };
const inAs = (p, name) => p.waitForFunction((n) => { const x = document.querySelector('.ta[data-state="in"] .ta-btn'); return x && x.title === n; }, name);
const out = (p) => p.waitForSelector('.ta[data-state="out"] .ta-login');
const items = async (p) => { if (await p.locator('.ta-panel').isHidden()) await p.click('.ta-btn'); await p.waitForFunction(() => !/Đang tải thông tin/.test(document.querySelector('.ta-panel').textContent)); return p.locator('.ta-panel .ta-item').allInnerTexts(); };
const quit = async (p) => { await items(p); await p.click('.ta-out'); };
const session = (p, fn, arg) => p.evaluate(([f, a]) => { const s = JSON.parse(localStorage.getItem('lms-auth')); new Function('s', 'a', f)(s, a); localStorage.setItem('lms-auth', JSON.stringify(s)); }, [fn, arg]);
const shot = (p, n) => SHOTS && p.screenshot({ path: `${SHOTS}/${n}.png` });
const wide = (p) => p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
const clean = (p) => assert.deepEqual(p.context().errs, []);
const ACCOUNT = ['Thông tin tài khoản', 'Khóa học của tôi', 'Lịch sử học tập', 'Tiến độ học tập', 'Đăng xuất'];
const course = 'toeic-part.html?part=5#test-06';
const startTest = async (p, u = course) => { await p.goto(S + u); await p.locator('button:has-text("Bắt đầu làm bài")').click(); await p.waitForSelector('.p1-submit'); await p.locator('input[type=radio]').nth(1).evaluate((x) => x.click()); await p.waitForTimeout(300); };

test.describe('Trạng thái đăng nhập', { concurrency: 5 }, () => {
  test('Khách: trang chủ mở công khai, có nút Đăng nhập, không tải thư viện Supabase', async () => {
    const c = await browser(), p = await c.newPage(), net = []; p.on('request', (r) => net.push(r.url())); await p.goto(S); await out(p); assert.equal(await p.locator('.ta-btn').count(), 0); assert.equal(await p.locator('a:visible:text-is("Đăng nhập")').count(), 1);
    assert.ok(!net.some((u) => /supabase-js|54321/.test(u))); await shot(p, 'chua-dang-nhap-desktop'); await p.click('.ta-login'); await p.waitForURL(/dang-nhap/); clean(p);
  });
  test('Đăng nhập rồi về trang chủ bằng logo, tải lại, mở tab mới: vẫn là tài khoản đó, nút Đăng nhập không lóe lên', async () => {
    const p = await login('hs2@test.invalid'), c = p.context(); await inAs(p, 'Học Sinh Bình');
    await c.addInitScript(() => { window.__seen = 0; new MutationObserver(() => { if (document.querySelector('.ta-login')) window.__seen++; }).observe(document, { childList: true, subtree: true }); });
    await p.click('.brand'); await inAs(p, 'Học Sinh Bình'); assert.ok(await p.locator('.ta-btn img').evaluate((i) => i.complete && i.naturalWidth > 0)); await p.reload(); await inAs(p, 'Học Sinh Bình');
    const q = await c.newPage(); await q.goto(S); await inAs(q, 'Học Sinh Bình'); assert.deepEqual([await p.evaluate(() => __seen), await q.evaluate(() => __seen)], [0, 0]); assert.equal(await p.locator('a:text-is("Đăng nhập")').count(), 0);
    await shot(p, 'da-dang-nhap-desktop'); assert.deepEqual(await items(p), ACCOUNT); await shot(p, 'menu-hoc-sinh-desktop'); clean(p);
  });
  test('Mọi khóa học đều hiện tài khoản, logo đưa về trang chủ vẫn đăng nhập', async () => {
    const p = await login('hs2@test.invalid');
    for (const u of ['grammar.html', 'tenses.html', 'toeic.html', 'toeic-part.html?part=5', 'ielts/index.html', 'ielts/reading.html', 'ielts/listening/index.html', 'ielts/reading-full/index.html', 'ielts/writing/index.html', 'luyen-nghe/index.html', 'vao10.html', 'viec-hoc.html', 'so-tay.html', 'hoc-tap.html']) { await p.goto(S + u); await inAs(p, 'Học Sinh Bình'); assert.equal(await p.locator('.ta').count(), 1, u); assert.equal(await p.locator('.lms-chip').count(), 0); assert.ok(await wide(p) <= 1, u); }
    await p.goto(S + 'toeic.html'); await p.waitForSelector('.ta-btn'); await shot(p, 'trang-khoa-hoc-desktop'); await p.click('.site-header .logo'); await p.waitForURL(/index\.html/); await inAs(p, 'Học Sinh Bình'); clean(p);
  });
  test('Bốn mục của học sinh mở đúng chỗ', async () => {
    const p = await login('hs2@test.invalid'); for (const [t, sel] of [['Thông tin tài khoản', 'text=Mã học sinh'], ['Khóa học của tôi', 'details.mod'], ['Lịch sử học tập', '.tabs a[href="#ket-qua"][aria-current]'], ['Tiến độ học tập', '#tien-do']]) { await p.goto(S); await inAs(p, 'Học Sinh Bình'); await items(p); await p.click(`.ta-item:text-is("${t}")`); await p.waitForURL(/hoc-tap/); await p.waitForSelector(sel); } clean(p);
  });
  test('Admin và giáo viên: đúng mục theo vai trò, liên kết mở được', async () => {
    const p = await login('admin@test.invalid'); await p.goto(S); await p.waitForSelector('.ta-btn'); assert.deepEqual(await items(p), ['Trang quản trị', 'Quản lý lớp học', 'Quản lý học sinh', 'Quản lý kết quả học tập', 'Thông tin tài khoản', 'Đăng xuất']); await shot(p, 'menu-admin-desktop');
    for (const [t, title] of [['Quản lý lớp học', 'Lớp học'], ['Quản lý học sinh', 'Học sinh'], ['Quản lý kết quả học tập', 'Bài đã nộp'], ['Thông tin tài khoản', 'Tài khoản']]) { await p.goto(S); await p.waitForSelector('.ta-btn'); await items(p); await p.click(`.ta-item:text-is("${t}")`); await p.waitForFunction((x) => document.getElementById('title')?.textContent === x, title); }
    const g = await login('gv1@test.invalid'); await inAs(g, 'Cô Giáo Một'); await g.goto(S); await inAs(g, 'Cô Giáo Một'); assert.deepEqual(await items(g), ['Quản lý lớp học được phân công', 'Thông tin tài khoản', 'Đăng xuất']); clean(p); clean(g);
  });
  test('Admin chưa qua xác thực hai lớp: chỉ có lối nhập mã, chưa hiện mục quản trị', async () => {
    const p = await login('admin@test.invalid'); await p.context().route(/rpc\/me$/, async (r) => { const x = await r.fetch(), me = await x.json(); await r.fulfill({ response: x, json: { ...me, admin: false, needs_mfa: true } }); }); await p.goto(S); await p.waitForSelector('.ta-btn'); assert.deepEqual(await items(p), ['Nhập mã xác thực để vào quản trị', 'Đăng xuất']); await p.click('.ta-item.is-main'); await p.waitForSelector('text=Xác nhận hai lớp');
  });
  test('Vai trò không lấy từ dữ liệu trong trình duyệt', async () => {
    const p = await login('hs2@test.invalid'); await session(p, 's.user.role = "admin"; s.user.app_metadata = { role: "admin" }; s.user.user_metadata.role = "admin"; s.user.user_metadata.admin = true;'); await p.goto(S); await inAs(p, 'Học Sinh Bình'); assert.deepEqual(await items(p), ACCOUNT);
  });
  test('Chưa kích hoạt: vẫn là đã đăng nhập, có ô nhập mã, không bắt đăng nhập lại, không lặp chuyển trang', async () => {
    const p = await login('moi4@test.invalid'); await p.goto(S); await inAs(p, 'Chưa Kích Hoạt Bốn'); assert.deepEqual(await items(p), ['Nhập mã kích hoạt', 'Đăng xuất']); await shot(p, 'menu-chua-kich-hoat-desktop'); await p.click('.ta-item.is-main'); await p.waitForSelector('#code');
    const nav = []; p.on('framenavigated', (f) => nav.push(f.url())); await p.goto(S + 'toeic.html'); await p.waitForURL(/hoc-tap/); await p.waitForSelector('#code'); await p.waitForTimeout(800); assert.ok(nav.length <= 3, nav.join()); clean(p);
  });
  test('Tài khoản bị khóa: báo rõ, vẫn đăng xuất được', async () => { const p = await login('hs8@test.invalid'); await p.goto(S); await p.waitForSelector('.ta-btn'); assert.deepEqual(await items(p), ['Đăng xuất']); assert.match(await p.innerText('.ta-note'), /bị khóa/); });
  test('Đăng xuất ở trang chủ: ở lại trang chủ, mở bài học thì phải đăng nhập', async () => { const p = await login('hs2@test.invalid'); await p.goto(S); await inAs(p, 'Học Sinh Bình'); await quit(p); await out(p); assert.equal(p.url(), S); await p.goto(S + 'hoc-tap.html'); await p.waitForURL(/dang-nhap/); clean(p); });
  test('Đăng nhập và đăng xuất ở tab khác: trang chủ tự đổi theo', async () => {
    const c = await browser(), home = await c.newPage(), p = await c.newPage(); await home.goto(S); await out(home); await p.goto(S + 'dang-nhap.html'); await fill(p, 'hs3@test.invalid'); await inAs(home, 'Học Sinh Chi'); await quit(p); await out(home); clean(p);
  });
  test('Hai tab cùng ở trang đăng nhập: đăng nhập một tab thì tab kia đi tiếp', async () => { const c = await browser(), a = await c.newPage(), p = await c.newPage(); await a.goto(S + 'dang-nhap.html'); await a.waitForSelector('#t-email'); await p.goto(S + 'dang-nhap.html'); await fill(p, 'hs3@test.invalid'); await a.waitForURL(/hoc-tap/); });
  test('Back và Forward: trạng thái đúng cả khi trình duyệt khôi phục trang cũ', async () => {
    const c = await browser(), p = await c.newPage(); await p.goto(S); await out(p); await p.click('.ta-login'); await p.waitForSelector('#t-email'); await fill(p, 'hs3@test.invalid'); await p.goBack(); await p.waitForURL(S); await inAs(p, 'Học Sinh Chi'); await p.goForward(); await p.waitForURL(/hoc-tap/); await inAs(p, 'Học Sinh Chi');
    await p.goto(S + 'toeic.html'); await inAs(p, 'Học Sinh Chi'); await p.goto(S); await inAs(p, 'Học Sinh Chi'); await p.goBack(); await p.waitForURL(/toeic/); await inAs(p, 'Học Sinh Chi');
    await quit(p); await p.waitForURL(/dang-nhap/); await p.goBack(); await p.waitForURL(/dang-nhap/); await p.waitForSelector('#t-email'); clean(p);
  });
  test('Token hết hạn được gia hạn ngầm, không bắt đăng nhập lại', async () => {
    const p = await login('hs3@test.invalid'), old = await p.evaluate(() => JSON.parse(localStorage.getItem('lms-auth')).access_token); await p.waitForTimeout(1100); await p.goto('about:blank'); await p.goto(S + 'assets/js/config.js'); await session(p, 's.expires_at = 1; s.expires_in = 0;'); await p.goto(S); await inAs(p, 'Học Sinh Chi'); assert.deepEqual(await items(p), ACCOUNT); assert.notEqual(await p.evaluate(() => JSON.parse(localStorage.getItem('lms-auth')).access_token), old);
    await p.goto(S + 'toeic.html'); await inAs(p, 'Học Sinh Chi'); clean(p);
  });
  test('Phiên không gia hạn được nữa: trang chủ về nút Đăng nhập, trang học sang đăng nhập đúng một lần', async () => {
    const p = await login('hs3@test.invalid'), die = async () => { await p.goto(S + 'assets/js/config.js'); await session(p, 's.expires_at = 1; s.refresh_token = "khong-con";'); }, keep = await p.evaluate(() => localStorage.getItem('lms-auth')); await die(); await p.goto(S); await out(p);
    await p.goto(S + 'assets/js/config.js'); await p.evaluate((x) => localStorage.setItem('lms-auth', x), keep); await die(); await p.goto(S + 'toeic.html'); await p.waitForURL(/dang-nhap/); await p.waitForSelector('#t-email'); await p.waitForTimeout(600); assert.match(p.url(), /dang-nhap/);
  });
  test('Mất mạng tạm thời: vẫn đăng nhập, có mạng lại thì tải tiếp quyền', async () => {
    const p = await login('hs3@test.invalid'), c = p.context(); await c.route(/:54321/, (r) => r.abort()); await p.evaluate(() => sessionStorage.clear()); await p.goto(S); await p.waitForSelector('.ta-btn'); await p.click('.ta-btn'); await p.waitForSelector('.ta-note:has-text("mất kết nối")'); assert.equal(await p.locator('.ta-login').count(), 0); await c.unroute(/:54321/); await p.click('text=Thử lại'); await p.waitForSelector('.ta-item:text-is("Khóa học của tôi")');
    await p.goto(S + 'assets/js/config.js'); await session(p, 's.expires_at = 1;'); await c.route(/:54321/, (r) => r.abort()); await p.goto(S); await p.waitForSelector('.ta[data-state="in"]'); assert.ok(await p.evaluate(() => !!localStorage.getItem('lms-auth')));
  });
  test('Mất mạng khi phiên cần gia hạn: trang học báo mất kết nối, không đẩy sang đăng nhập', async () => {
    const p = await login('hs3@test.invalid'), c = p.context(); await p.goto(S + 'assets/js/config.js'); await session(p, 's.expires_at = 1;'); await c.route(/:54321/, (r) => r.abort()); await p.goto(S + 'toeic.html'); await p.waitForSelector('text=Thử lại', { timeout: 45000 }); assert.match(p.url(), /toeic\.html/); await c.unroute(/:54321/); await p.click('text=Thử lại'); await inAs(p, 'Học Sinh Chi');
  });
  test('Đăng xuất khi mất mạng vẫn đăng xuất', async () => { const p = await login('hs3@test.invalid'), c = p.context(); await p.goto(S); await inAs(p, 'Học Sinh Chi'); await c.route(/:54321/, (r) => r.abort()); await items(p); await p.click('.ta-out'); await out(p); assert.equal(await p.evaluate(() => localStorage.getItem('lms-auth')), null); });
  test('Đang làm bài mà tab khác đăng xuất: bài còn nguyên, đăng nhập lại thì làm tiếp', async () => {
    const p = await login('hs1@test.invalid'), q = await p.context().newPage(); await startTest(p); await q.goto(S); await quit(q); await out(q); await p.waitForSelector('dialog.lms-notice:has-text("Phiên đăng nhập đã kết thúc")'); await shot(p, 'phien-ket-thuc-khi-lam-bai'); assert.match(p.url(), /test-06/); await p.click('dialog button:text-is("Ở lại trang")'); await p.locator('input[type=radio]').nth(5).evaluate((x) => x.click()); await p.waitForTimeout(300);
    await q.goto(S + 'dang-nhap.html'); await fill(q, 'hs1@test.invalid'); await q.goto(S + course); await q.waitForSelector('.p5-q'); for (const i of [1, 5]) assert.ok(await q.locator('input[type=radio]').nth(i).isChecked()); clean(p);
  });
  test('Hộp báo hết phiên tự đóng khi cùng tài khoản đăng nhập lại', async () => { const p = await login('hs1@test.invalid'), q = await p.context().newPage(); await p.goto(S + 'toeic.html'); await inAs(p, 'Học Sinh An'); await q.goto(S); await quit(q); await out(q); await p.waitForSelector('dialog.lms-notice'); await q.goto(S + 'dang-nhap.html'); await fill(q, 'hs1@test.invalid'); await p.waitForSelector('dialog.lms-notice', { state: 'detached' }); await inAs(p, 'Học Sinh An'); });
  test('Tab khác đổi sang tài khoản khác: không lẫn bài, không nộp nhầm', async () => {
    const p = await login('hs1@test.invalid'), q = await p.context().newPage(), u = 'toeic-part.html?part=5#test-07'; await startTest(p, u); await p.waitForTimeout(3500); await q.goto(S); await quit(q); await out(q); await q.goto(S + 'dang-nhap.html'); await fill(q, 'hs3@test.invalid');
    await p.waitForSelector('dialog.lms-notice:has-text("Đã đổi tài khoản")'); const err = await p.evaluate(() => LMS.submit('P5_T07', { clientId: 'nham-0001', answers: {} }).then(() => '', (e) => e.message)); assert.match(err, /tài khoản khác/);
    await p.locator('input[type=radio]').nth(5).evaluate((x) => x.click()); await p.waitForTimeout(3600); const has = (e) => +sql(`select count(*) from public.client_state s join auth.users a on a.id = s.user_id where a.email = '${e}' and s.key like '%draft%' and s.key like '%7%' and s.value is not null`); assert.equal(has('hs3@test.invalid'), 0);
    await q.goto(S + u); await q.waitForSelector('button:has-text("Bắt đầu làm bài")'); await p.click('dialog button:text-is("Tải lại trang")'); await p.waitForSelector('button:has-text("Bắt đầu làm bài")'); await inAs(p, 'Học Sinh Chi'); await quit(p); await p.waitForURL(/dang-nhap/); await q.goto(S + 'dang-nhap.html'); await q.waitForSelector('#t-email'); await fill(q, 'hs1@test.invalid'); await q.goto(S + u); await q.waitForSelector('.p5-q'); for (const i of [1, 5]) assert.ok(await q.locator('input[type=radio]').nth(i).isChecked());
  });
  test('Trang làm bài tập trung không có thêm thanh nào', async () => { const p = await login('hs5@test.invalid'); await p.goto(S + 'ielts/listening/full-test-exam.html?id=CAM15-T01'); await p.waitForSelector('#il-root > *'); assert.equal(await p.locator('.ta').count(), 0); });
  test('Bàn phím: mũi tên, Escape, bấm ra ngoài', async () => {
    const p = await login('hs2@test.invalid'); await p.goto(S); await inAs(p, 'Học Sinh Bình'); await items(p); await p.keyboard.press('Escape'); assert.ok(await p.locator('.ta-panel').isHidden()); assert.ok(await p.evaluate(() => document.activeElement.matches('.ta-btn'))); await p.keyboard.press('ArrowDown'); assert.equal(await p.evaluate(() => document.activeElement.textContent), ACCOUNT[0]); await p.keyboard.press('ArrowDown'); assert.equal(await p.evaluate(() => document.activeElement.textContent), ACCOUNT[1]); await p.mouse.click(300, 600); assert.ok(await p.locator('.ta-panel').isHidden());
  });
  for (const [w, h] of [[390, 844], [320, 640], [820, 1180], [1000, 700], [1240, 800]]) test(`Bố cục ${w}px: không đè logo, menu không tràn`, async () => {
    const p = await login('hs2@test.invalid', [w, h]), box = (s) => p.locator(s).first().boundingBox();
    for (const u of ['', 'toeic.html', 'hoc-tap.html', 'vao10.html']) {
      await p.goto(S + u); await inAs(p, 'Học Sinh Bình'); assert.ok(await wide(p) <= 1, u); const l = await box('.site-header .logo img, .top .brand'), a = await box('.ta-btn'); assert.ok(l.x + l.width <= a.x || l.y + l.height <= a.y, 'đè logo ' + u); if (w < 1240) assert.ok(await p.locator('.ta-name').isHidden());
      const tops = await p.locator('.site-header .tn-nav > *:visible').evaluateAll((l) => l.map((n) => n.getBoundingClientRect().right)); if (tops.length) assert.ok(Math.max(...tops) <= a.x + 1, 'đè menu ' + u);
      await items(p); const m = await box('.ta-panel'); assert.ok(m.x >= 0 && m.x + m.width <= w && m.y + m.height <= h, JSON.stringify([u, m])); if (w === 390) await shot(p, 'mobile-' + (u.split('.')[0] || 'trang-chu')); await p.touchscreen?.tap(5, h - 80).catch(() => p.mouse.click(5, h - 80)); 
    } clean(p);
    const c = await browser([w, h]), g = await c.newPage(); await g.goto(S); await out(g); assert.ok(await wide(g) <= 1); if (w === 390) await shot(g, 'chua-dang-nhap-mobile');
  });
  test('Trang quản lý trên điện thoại', async () => { const p = await login('admin@test.invalid', [390, 844]); await p.waitForSelector('.bar-top .ta-btn'); assert.ok(await wide(p) <= 1); await items(p); const m = await p.locator('.ta-panel').boundingBox(); assert.ok(m.x >= 0 && m.x + m.width <= 390); });
});
