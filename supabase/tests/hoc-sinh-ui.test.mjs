// Trang chủ, góc học tập và khóa Vào 10 theo từng loại tài khoản: chỉ thấy phần được cấp, đổi tài khoản, thu hồi quyền, mất mạng, Làm thử.
// Cần chạy trước: node supabase/tests/web.mjs   (run-ui.sh chạy cả tệp này)
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { rpc, sql } from './gateway.mjs';
import { user } from './seed.mjs';
const { chromium } = createRequire(process.env.PLAYWRIGHT_FROM || import.meta.url)('playwright');
const W = JSON.parse(readFileSync(process.env.WORLD || '/tmp/lms-world.json', 'utf8')), S = W.site;
const b = await chromium.launch(); test.after(() => b.close());
const A = async (fn, x) => { const r = await rpc(W.admin.token, fn, x); assert.ok(r.status < 300, fn + JSON.stringify(r.data)); return r.data; };
/** Học sinh riêng cho tệp này, lớp riêng với đúng các quyền đưa vào. */
const run = Date.now().toString(36); let k = 0;
async function pupil(name, rules, classId) {
  const n = ++k, email = `hsui-${run}-${n}@test.invalid`, u = await user(name, email); u.email = email;
  u.classId = classId || await A('save_class', { p: { name: `LỚP ${run}-${n}` } }); if (rules) await A('save_access', { p_class: u.classId, p_student: null, p_rules: rules });
  u.studentId = await A('save_student', { p: { full_name: name } }); const { code } = await A('create_code', { p_student: u.studentId, p_grants: [{ class_id: u.classId }] }); const r = await rpc(u.token, 'activate_code', { p_code: code }); assert.ok(r.data.ok, JSON.stringify(r.data)); return u;
}
const open = (id, type = 'course') => ({ scope_type: type, scope_id: id, mode: 'open' });
async function browser(vp = [1366, 768], scale = 1) {
  const c = await b.newContext({ viewport: { width: vp[0], height: vp[1] }, deviceScaleFactor: scale, hasTouch: vp[0] < 600, timezoneId: 'Asia/Ho_Chi_Minh' }); c.setDefaultTimeout(12000); c.errs = [];
  await c.route((u) => !/^(http:\/\/127\.0\.0\.1|blob:|data:)/.test(u.href), (r) => r.abort()); c.on('page', (p) => p.on('pageerror', (e) => c.errs.push(e.message))); return c;
}
const fill = async (p, email) => { await p.fill('#t-email', email); await p.fill('#t-pass', W.pass); await p.click('text=Đăng nhập thử'); await p.waitForURL(/hoc-tap|quan-ly/); await p.waitForSelector('h1'); };
const login = async (email, vp) => { const c = await browser(vp), p = await c.newPage(); await p.goto(S + 'dang-nhap.html'); await fill(p, email); return p; };
const go = async (p, u) => { await p.goto('about:blank'); await p.goto(S + u); };
const clean = (p) => assert.deepEqual(p.context().errs, []);
const wide = (p) => p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
/** Nút chính của sáu thẻ ở trang chủ, chờ tới khi quyền tải xong. */
const actions = async (p) => { await p.waitForFunction(() => document.querySelectorAll('.cc-go').length === 6 && !document.querySelector('.cc-wait')); return Object.fromEntries(await p.locator('.cc').evaluateAll((l) => l.map((n) => [n.dataset.id, [n.querySelector('.cc-go').textContent, n.querySelector('.cc-go').getAttribute('href')]]))); };
const cta = (p) => p.locator('.site-header .tn-cta, [data-hero-cta] > :first-child').allInnerTexts();
const courses = (p) => p.locator('.hs-course > summary h2').allInnerTexts();

test.describe('Học sinh và trang chủ', { concurrency: 4 }, () => {
  test('Khách: nút đúng quy trình, bấm Đăng nhập để học rồi quay lại đúng khóa', async () => {
    const c = await browser(), p = await c.newPage(); await p.goto(S); const a = await actions(p); assert.deepEqual([...new Set(Object.values(a).map((x) => x[0]))], ['Đăng nhập để học']); assert.deepEqual(await cta(p), ['Xem khóa học', 'Xem khóa học']); assert.equal(await p.locator('[data-hero-cta] > :nth-child(2)').innerText(), 'Đăng ký tư vấn');
    assert.doesNotMatch(await p.locator('body').innerText(), /Không cần tạo tài khoản|chọn lớp/); await p.click('#khoa-vao10 .cc-go'); await p.waitForURL(/dang-nhap/); await p.fill('#t-email', 'vao10-4@test.invalid'); await p.fill('#t-pass', W.pass); await p.click('text=Đăng nhập thử'); await p.waitForURL(/vao10\.html/); await p.waitForSelector('.v-card'); clean(p);
  });
  test('Chỉ có Vào 10: trang chủ, Học tập và Khóa học không lẫn khóa khác', async () => {
    const p = await login('vao10-4@test.invalid'); await p.waitForSelector('.hs-now'); assert.deepEqual(await p.locator('.hs-now .hs-go a').evaluateAll((l) => l.map((a) => [a.textContent, a.getAttribute('href')])), [['Luyện theo chuyên đề', 'vao10.html#chuyen-de'], ['Luyện đề', 'vao10.html#de']]);
    assert.deepEqual(await p.locator('.site-header .tn-nav a').allInnerTexts(), ['Học tập', 'Bài tập', 'Khóa học', 'Kết quả']); await p.click('.tn-nav a[href$="#khoa-hoc"]'); await p.waitForSelector('.hs-course'); assert.equal((await courses(p)).length, 1); assert.doesNotMatch(await p.content(), /TOEIC Part|Chưa mở|🔒|toeic-part\.html|grammar\.html/);
    await p.click('.site-header .logo'); await p.waitForURL(/index\.html/); const a = await actions(p); assert.deepEqual(a.vao10, ['Vào học', 'vao10.html']); for (const x of ['toeic', 'ielts', 'grammar', 'tenses', 'nghe']) assert.equal(a[x][0], 'Nhận tư vấn', x); assert.deepEqual(await cta(p), ['Vào học', 'Vào học']);
    await p.click('#khoa-toeic .cc-more'); assert.equal(await p.locator('#noi-dung-toeic a').count(), 0); await go(p, 'vao10.html'); await p.waitForSelector('.v-card'); assert.equal(await p.locator('.site-header a[href*="toeic"], .tn-burger').count(), 0); clean(p);
  });
  test('Hai khóa: khóa vừa mở lên đầu, chỉ một khóa mở sẵn', async () => {
    const u = await pupil('Hai Khóa', [open('grammar'), open('toeic')]), p = await login(u.email); await go(p, 'toeic.html'); await p.waitForSelector('.tn-bell'); await go(p, 'hoc-tap.html#khoa-hoc'); await p.waitForSelector('.hs-course'); assert.match((await courses(p))[0], /TOEIC/); assert.equal((await courses(p)).length, 2); assert.equal(await p.locator('.hs-course[open]').count(), 1);
    await go(p, 'grammar.html'); await p.waitForSelector('.tn-bell'); await go(p, 'hoc-tap.html'); assert.match(await p.locator('.hs-now h2').innerText(), /ngữ pháp/i); clean(p);
  });
  test('Chỉ có TOEIC Part 1: mọi lối vào dẫn đúng Part 1, không có Part khác', async () => {
    const u = await pupil('Một Phần', [open('toeic-p1', 'module')]), p = await login(u.email); assert.deepEqual(await p.locator('.hs-go a').evaluateAll((l) => l.map((a) => [a.textContent, a.getAttribute('href')])), [['Listening Part 1', 'toeic-part.html?part=1']]);
    await p.click('.tn-nav a[href$="#khoa-hoc"]'); await p.waitForSelector('.hs-course'); assert.equal(await p.locator('details.mod').count(), 1); assert.doesNotMatch(await p.locator('main').innerHTML(), /part=[2-7]/);
    await go(p, 'index.html'); assert.deepEqual((await actions(p)).toeic, ['Vào học', 'toeic-part.html?part=1']); await p.click('#khoa-toeic .cc-more'); assert.deepEqual(await p.locator('#noi-dung-toeic li a').evaluateAll((l) => l.map((a) => a.getAttribute('href'))), ['toeic-part.html?part=1']); clean(p);
  });
  test('Hết hạn: báo chưa được cấp khóa, không có danh mục', async () => { const p = await login('hs7@test.invalid'); await p.waitForSelector('text=Em chưa được cấp khóa học. Hãy liên hệ thầy để được hỗ trợ.'); await p.click('.tn-nav a[href$="#khoa-hoc"]'); await p.waitForSelector('h1:text-is("Khóa học")'); assert.equal(await p.locator('.hs-course').count(), 0); await go(p, 'index.html'); assert.ok(Object.values(await actions(p)).every((x) => x[0] === 'Nhận tư vấn')); clean(p); });
  test('Chưa kích hoạt: nút Nhập mã học sinh ở trang chủ', async () => { await user('Chưa Nhập Mã', `hsui-${run}-moi@test.invalid`); const p = await login(`hsui-${run}-moi@test.invalid`); await go(p, 'index.html'); await p.waitForFunction(() => document.querySelector('.site-header .tn-cta').textContent === 'Nhập mã học sinh'); assert.equal((await actions(p)).vao10[0], 'Nhập mã học sinh'); await p.click('.site-header .tn-cta'); await p.waitForSelector('#code'); clean(p); });
  test('Luồng trọn vẹn: trang chủ, Vào học, chuyên đề, làm dở, làm tiếp, chấm, quay lại', async () => {
    const u = await pupil('Trọn Vẹn', null, W.vao10), p = await login(u.email, [390, 844]); await p.locator('.site-header .logo').click(); await p.waitForURL(/index\.html/); await actions(p); await p.locator('[data-hero-cta] a:text-is("Vào học")').click(); await p.waitForSelector('.hs-now');
    const y = await p.locator('.hs-go a').evaluateAll((l) => l.map((n) => n.getBoundingClientRect().bottom)); assert.ok(y.length === 2 && Math.max(...y) < 784, 'nút luyện thấy trước khi cuộn ' + y);
    await p.click('text=Luyện theo chuyên đề'); await p.waitForSelector('.v-card'); await p.click('a.v-card:has-text("Phát âm")'); await p.waitForURL(/#chuyen-de\/pronunciation/); await p.locator('.v-lots .btn').first().click(); await p.waitForSelector('.v-opt'); const lam = p.url(); await p.locator('.v-opt').first().click(); await p.waitForSelector('.v-saved:text-is("Đã lưu")');
    await go(p, 'hoc-tap.html'); await p.waitForSelector('.hs-resume'); assert.match(await p.locator('.hs-resume').innerText(), /^Làm tiếp · Phát âm$/); assert.equal(await p.locator('.hs-stats a').nth(1).innerText().then((t) => t.replace(/\s+/g, ' ')), '1 Đang làm'); await p.click('.hs-stats a:nth-child(2)'); await p.waitForSelector('a:text-is("Làm tiếp")'); await p.click('a:text-is("Làm tiếp")'); await p.waitForSelector('.v-opt'); assert.equal(p.url(), lam); assert.match(await p.locator('.v-left').innerText(), /^1\//);
    await p.click('.v-send'); await p.locator('.v-dialog .btn').first().click(); await p.waitForSelector('.v-score'); assert.match(p.url(), /#ket-qua\//); await p.goBack(); await p.waitForTimeout(500); assert.ok(!await p.locator('.v-clock').count()); await go(p, 'hoc-tap.html'); await p.waitForSelector('.hs-now'); assert.equal(await p.locator('.hs-resume').count(), 0); clean(p);
  });
  test('Điểm đề Vào 10 ghi theo điểm máy chủ; bài thi đang mở có nút Làm tiếp, đồng hồ không đặt lại', async () => {
    const u = await pupil('Thi Đề', null, W.vao10), call = async (f, a) => { const r = await rpc(u.token, 'hp10_' + f, a); assert.ok(r.status < 300, JSON.stringify(r.data)); return r.data; };
    const v = await call('start', { p_exercise: 'HP10_001' }), q = v.sections.flatMap((s) => s.questions).slice(0, 4); await call('submit', { p_id: v.id, p_answers: Object.fromEntries(q.map((x) => [x.id, 'A'])) }); const r = await call('result', { p_id: v.id }), t = await call('start', { p_exercise: 'HP10_003' });
    const p = await login(u.email); await p.waitForSelector('.hs-resume'); assert.match(await p.locator('.hs-resume').innerText(), /^Làm tiếp · Đề 03/); const n = (x) => String(+Number(x).toFixed(2)).replace('.', ','); assert.ok((await p.locator('main').innerText()).includes(`${r.correct}/40 · ${n(r.score / 10)}/10`)); assert.equal(await p.locator('.hs-stats a').nth(2).innerText().then((x) => x.replace(/\s+/g, ' ')), '1 Đã hoàn thành');
    await p.click('.hs-resume'); await p.waitForSelector('.v-clock'); assert.match(p.url(), new RegExp('#lam/' + t.id)); assert.equal(sql(`select deadline from private.hp10_sessions where id = '${t.id}'`), sql(`select started_at + interval '60 minutes' from private.hp10_sessions where id = '${t.id}'`)); clean(p);
  });
  test('Đổi tài khoản ở tab khác: danh mục đổi theo, không giữ quyền của người trước', async () => {
    const p = await login('vao10-4@test.invalid'), q = await p.context().newPage(); await q.goto(S); assert.equal((await actions(q)).vao10[0], 'Vào học'); await p.click('.ta-btn'); await p.click('.ta-out'); await p.waitForURL(/dang-nhap/); await q.waitForFunction(() => document.querySelector('#khoa-vao10 .cc-go').textContent === 'Đăng nhập để học');
    await fill(p, 'hs3@test.invalid'); await q.waitForFunction(() => document.querySelector('#khoa-toeic .cc-go').textContent === 'Vào học'); const a = await actions(q); assert.equal(a.vao10[0], 'Nhận tư vấn'); assert.equal(a.toeic[0], 'Vào học'); clean(p);
  });
  test('Câu trả lời đến muộn của tài khoản trước bị bỏ', async () => {
    const p = await login('vao10-4@test.invalid'), c = p.context(); let hold = true; const late = []; await c.route(/rpc\/my_exercises$/, async (r) => { if (hold) { late.push(r); return; } await r.continue(); }); const q = await c.newPage(); await q.goto(S); await q.waitForSelector('.cc-wait'); while (!late.length) await q.waitForTimeout(50);
    hold = false; await p.click('.ta-btn'); await p.click('.ta-out'); await p.waitForURL(/dang-nhap/); await fill(p, 'hs3@test.invalid'); await q.waitForFunction(() => document.querySelector('#khoa-toeic .cc-go').textContent === 'Vào học'); await Promise.all(late.map((r) => r.continue().catch(() => {}))); await q.waitForTimeout(600); assert.equal((await actions(q)).vao10[0], 'Nhận tư vấn');
  });
  test('Không tải được quyền: báo lỗi, có Thử lại, vẫn đăng nhập', async () => {
    const p = await login('hs3@test.invalid'), c = p.context(); await c.route(/rpc\/my_exercises$/, (r) => r.abort()); await go(p, 'index.html'); await p.waitForSelector('.cc button.cc-go:text-is("Thử lại")'); assert.equal(await p.locator('.ta-login').count(), 0); await go(p, 'hoc-tap.html'); await p.waitForSelector('button:text-is("Thử lại")'); assert.match(p.url(), /hoc-tap/);
    await c.unroute(/rpc\/my_exercises$/); await p.click('button:text-is("Thử lại")'); await p.waitForSelector('.hs-now'); await go(p, 'index.html'); assert.equal((await actions(p)).toeic[0], 'Vào học');
  });
  test('Thu hồi quyền khi đang mở trang: quay lại là mất khóa, đường dẫn cũ bị chặn, lịch sử còn', async () => {
    const u = await pupil('Thu Hồi', [open('grammar')]), p = await login(u.email); await p.waitForSelector('.hs-go a'); await A('save_access', { p_class: u.classId, p_student: null, p_rules: [] });
    await p.evaluate(() => { const real = Date.now; Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); document.dispatchEvent(new Event('visibilitychange')); Date.now = () => real() + 60000; Object.defineProperty(document, 'hidden', { configurable: true, get: () => false }); document.dispatchEvent(new Event('visibilitychange')); });
    await p.waitForSelector('text=Em chưa được cấp khóa học'); assert.equal(await p.locator('.hs-go a').count(), 0); const r = await rpc(u.token, 'get_content', { p_path: 'data/KHOA_NGU_PHAP_25_BUOI/Buoi_01_HTD_HTTD_QKD_QKTD/de_bai.json' }); assert.ok(r.status >= 400, 'máy chủ phải chặn đề'); clean(p);
  });
  test('Đường dẫn cũ của góc học tập và mục lọc', async () => {
    const p = await login('hs1@test.invalid'); for (const [h, t] of [['bai-tap', 'Bài tập'], ['ket-qua', 'Kết quả'], ['thong-bao', 'Thông báo'], ['tai-khoan', 'Tài khoản'], ['tien-do', 'Khóa học'], ['bai-tap/can-lam', 'Bài tập'], ['ket-qua/cho-chua', 'Kết quả'], ['la-hoac', 'Chào Học Sinh An!']]) { await go(p, 'hoc-tap.html#' + h); await p.waitForSelector(`h1:text-is("${t}")`); }
    await go(p, 'hoc-tap.html'); await p.waitForSelector('.hs-stats'); assert.equal(await p.locator('.hs-stats a').count(), 3); const wait = +sql(`select count(*) from public.submissions where student_id = '${W.students.s1.studentId}' and status in ('PENDING_REVIEW','AI_DRAFT_READY')`); if (wait) { await p.click('.hs-flags a[href="#ket-qua/cho-chua"]'); await p.waitForSelector('td'); assert.equal(await p.locator('tbody tr').count(), wait); } clean(p);
  });
});

test.describe('Làm thử', { concurrency: 3 }, () => {
  const state = () => sql(`select (select count(*) from public.submissions where user_id = '${W.admin.id}') || ',' || (select count(*) from private.hp10_sessions where user_id = '${W.admin.id}') || ',' || (select count(*) from public.attempts where user_id = '${W.admin.id}') || ',' || (select count(*) from public.students where auth_user_id = '${W.admin.id}')`);
  test('Admin làm thử một lượt: tải lại vẫn còn, chấm có lời giải, không ghi gì', async () => {
    const p = await login('admin@test.invalid'), net = []; p.on('request', (r) => { const m = /rpc\/(hp10_\w+)/.exec(r.url()); if (m) net.push(m[1]); }); await go(p, 'vao10.html'); await p.waitForSelector('.v-role'); assert.equal(await p.locator('.alert-warn').count(), 0); await p.click('a.v-card:has-text("Đọc hiểu")'); await p.locator('.v-lots a:text-is("Làm thử")').first().click(); await p.waitForSelector('.v-opt'); await p.locator('.v-opt').first().click(); await p.reload(); await p.waitForSelector('.v-opt'); assert.match(await p.locator('.v-left').innerText(), /^1\/6/);
    await p.click('.v-send'); await p.locator('.v-dialog .btn').first().click(); await p.waitForSelector('.v-score'); assert.match(await p.locator('h1').innerText(), /Kết quả làm thử/); assert.match(await p.locator('.v-why').first().innerText(), /Giải thích giả/); await p.reload(); await p.waitForSelector('.v-score'); await p.click('text=Làm thử lại'); await p.waitForSelector('.v-opt'); assert.match(await p.locator('.v-left').innerText(), /^0\/6/); await p.click('text=Thoát'); await p.waitForSelector('.v-lots');
    assert.ok(!net.some((f) => /start|practice|save|submit/.test(f)), net.join()); assert.equal(state(), '0,0,0,0'); clean(p);
  });
  test('Admin làm thử một đề: có đồng hồ, điểm thang 10, đề đang rà soát thì không', async () => {
    const p = await login('admin@test.invalid', [390, 844]); await go(p, 'vao10.html#de'); await p.click('a.v-exam:has-text("Đề 01")'); await p.click('text=Bắt đầu làm thử'); await p.waitForSelector('.v-clock'); assert.match(await p.locator('.v-clock').innerText(), /^(60:00|59:5)/); assert.ok(await wide(p) <= 0); await p.click('.v-send'); await p.locator('.v-dialog .btn').first().click(); await p.waitForSelector('.v-table'); assert.match(await p.locator('.v-score .is-main').innerText(), /0\/10/);
    await go(p, 'vao10.html#thu/de/HP10B_004'); await p.waitForSelector('text=đang rà soát nên chưa làm thử được'); assert.equal(state(), '0,0,0,0'); clean(p);
  });
  test('Giáo viên không phụ trách lớp vẫn làm thử được; máy chủ chưa có hàm mới thì không có nút, trang vẫn dùng được', async () => {
    const g = await login('gv2@test.invalid'); await go(g, 'vao10.html'); await g.waitForSelector('.v-card'); assert.ok(await g.locator('text=Làm thử').count() > 0); await go(g, 'vao10.html#de/HP10_001'); await g.click('text=Bắt đầu làm thử'); await g.waitForSelector('.v-opt'); await g.click('.v-send'); await g.locator('.v-dialog .btn').first().click(); await g.waitForSelector('.v-score'); assert.match(await g.locator('.v-why').first().innerText(), /Giải thích giả/); clean(g);
    const p = await login('admin@test.invalid'); await p.context().route(/rpc\/hp10_try_open$/, (r) => r.fulfill({ status: 404, contentType: 'application/json', body: '{"code":"PGRST202","message":"Could not find the function"}' })); await go(p, 'vao10.html#de'); await p.waitForSelector('.v-exam'); assert.equal(await p.locator('text=Làm thử').count(), 0); clean(p);
  });
});

test.describe('Bố cục', { concurrency: 4 }, () => {
  for (const [w, h, z] of [[320, 640], [375, 812], [390, 844], [768, 1024], [1024, 768], [1280, 720], [1366, 768], [1440, 900], [1920, 1080], [1093, 614, 1.25]]) test(`${w}px${z ? ' (1366 phóng 125%)' : ''}: header, thanh dưới, không tràn`, async () => {
    const c = await browser([w, h], z || 1), g = await c.newPage(); await g.goto(S);
    const look = (p) => p.evaluate(() => {
      const vis = (n) => n && n.getClientRects().length && getComputedStyle(n).visibility !== 'hidden', H = document.querySelector('.site-header .inner'), kids = [...H.children].filter(vis).map((n) => n.getBoundingClientRect()), top = [...document.querySelectorAll('.tn-nav > a, .tn-nav > .tn-drop > .tn-top')].filter(vis), cs = top[0] && getComputedStyle(top[0]);
      return { over: document.documentElement.scrollWidth - innerWidth, h: H.getBoundingClientRect().height, logo: document.querySelector('.site-header .logo img').getBoundingClientRect().width, menu: cs && [cs.fontSize, cs.fontWeight], rows: new Set(top.map((n) => Math.round(n.getBoundingClientRect().top))).size, touch: kids.some((r, i) => i && r.left < kids[i - 1].right - 0.5), burger: !!vis(document.querySelector('.tn-burger')), bottom: [...document.querySelectorAll('.tn-bottom')].filter(vis).length };
    });
    const check = (x, who) => { assert.ok(x.over <= 0 && !x.touch && x.rows <= 1, who + JSON.stringify(x)); assert.equal(Math.round(x.h), w < 1024 ? 64 : w < 1280 ? 72 : w < 1440 ? 80 : 88, who + JSON.stringify(x)); };
    let x = await look(g); check(x, 'khách '); if (w >= 1280) { assert.deepEqual(x.menu, ['18px', '700']); } assert.ok(x.burger || w >= 1024); if (w < 1024) assert.equal(x.bottom, 0); assert.ok(Math.abs(x.logo - (w >= 1440 ? 220 : w >= 1280 ? 200 : w > 640 ? 176 : w > 352 ? Math.min(164, Math.max(145, w * .41)) : 128)) < 1, JSON.stringify(x));
    await g.goto(S + 'dang-nhap.html'); await fill(g, 'vao10-4@test.invalid');
    for (const u of ['hoc-tap.html', 'hoc-tap.html#khoa-hoc', 'hoc-tap.html#ket-qua', 'vao10.html', 'vao10.html#de', 'vao10.html#chuyen-de/cloze', 'index.html']) { await go(g, u); await g.waitForSelector('.ta-btn'); await g.waitForSelector('.hs-now, .hs-course, .hs-filters, .v-card, .v-exam, .v-lots, .cc'); await g.waitForTimeout(120); x = await look(g); check(x, u + ' '); if (u !== 'index.html') { assert.equal(x.bottom, w < 1024 ? 1 : 0, u); assert.ok(!x.burger); if (w >= 1280) assert.deepEqual(x.menu, ['18px', '700']); } }
    if (w === 390) { await go(g, 'vao10.html'); await g.waitForSelector('.v-card'); assert.equal(await g.locator('.v-cards').evaluate((n) => getComputedStyle(n).gridTemplateColumns.split(' ').length), 1); }
    if (w >= 1366) { await go(g, 'vao10.html'); await g.waitForSelector('.v-card'); assert.equal(await g.locator('.v-cards').evaluate((n) => getComputedStyle(n).gridTemplateColumns.split(' ').length), 4); }
    assert.deepEqual(c.errs, []); await c.close();
  });
  test('Bàn phím ở trang chủ: Enter và Space mở menu, Escape trả focus, có viền focus', async () => {
    const c = await browser(), p = await c.newPage(); await p.goto(S); const m = p.locator('[aria-controls="tn-menu-khoa-hoc"]'); await m.focus(); assert.notEqual(await m.evaluate((n) => getComputedStyle(n).outlineStyle), 'none'); for (const key of ['Enter', 'Space']) { await p.keyboard.press(key); assert.equal(await m.getAttribute('aria-expanded'), 'true'); await p.keyboard.press('Escape'); assert.equal(await m.getAttribute('aria-expanded'), 'false'); assert.ok(await m.evaluate((n) => n === document.activeElement)); }
    const q = await (await browser([390, 844])).newPage(); await q.goto(S); await q.locator('.tn-burger').focus(); await q.keyboard.press('Enter'); await q.waitForSelector('.tn-drawer[open]'); await q.keyboard.press('Escape'); assert.ok(await q.locator('.tn-burger').evaluate((n) => n === document.activeElement)); clean(p);
  });
});
