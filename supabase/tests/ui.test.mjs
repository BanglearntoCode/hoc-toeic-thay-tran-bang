// Kiểm thử trên trình duyệt thật (Chromium) với toàn bộ hệ thống chạy cục bộ và dữ liệu giả.
// Cần chạy trước: node supabase/tests/web.mjs   rồi: node --test supabase/tests/ui.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { rpc, sql } from './gateway.mjs';
import { user } from './seed.mjs';
const { chromium } = createRequire(process.env.PLAYWRIGHT_FROM || import.meta.url)('playwright');
const W = JSON.parse(readFileSync(process.env.WORLD || '/tmp/lms-world.json', 'utf8')), S = W.site, SHOTS = process.env.SHOTS;
const b = await chromium.launch(); test.after(() => b.close());
export async function login(email, vp = [1366, 768], { fresh } = {}) {
  const c = await b.newContext({ viewport: { width: vp[0], height: vp[1] }, acceptDownloads: true, timezoneId: 'Asia/Ho_Chi_Minh' }); c.setDefaultTimeout(12000);
  await c.route((u) => !/^(http:\/\/127\.0\.0\.1|blob:|data:)/.test(u.href), (r) => r.abort());
  const p = await c.newPage(); p.errs = []; p.on('pageerror', (e) => p.errs.push(e.message)); p.on('console', (m) => { if (m.type() === 'error' && !/ERR_|Failed to load resource/.test(m.text())) p.errs.push(m.text()); });
  if (!email) return p; await p.goto(S + 'dang-nhap.html'); await p.fill('#t-email', email); await p.fill('#t-pass', W.pass); await p.click('text=Đăng nhập thử'); await p.waitForURL(/hoc-tap|quan-ly/); if (!fresh) await p.waitForSelector('h1'); return p;
}
const go = async (p, u) => { await p.goto('about:blank'); await p.goto(S + u); };
const shot = (p, n) => SHOTS && p.screenshot({ path: `${SHOTS}/${n}.png`, fullPage: true });
const subs = (st, ex) => JSON.parse(sql(`select coalesce(json_agg(s), '[]') from public.submissions s where student_id = '${W.students[st].studentId}' and exercise_id = '${ex}'`));
const clean = (p) => assert.deepEqual(p.errs, []);
test.describe('Trình duyệt', { concurrency: 5 }, () => {
  test('Chưa đăng nhập: không thấy đề, chuyển tới đăng nhập rồi quay lại đúng bài', async () => {
    const p = await login(null); await p.goto(S + 'toeic-part.html?part=5#test-01'); await p.waitForURL(/dang-nhap/); await p.fill('#t-email', 'hs3@test.invalid'); await p.fill('#t-pass', W.pass); await p.click('text=Đăng nhập thử'); await p.waitForURL(/toeic-part\.html\?part=5#test-01/); await p.waitForSelector('text=Học Sinh Chi'); clean(p);
  });
  test('Đường dẫn quay lại từ website khác bị bỏ qua', async () => {
    const p = await login(null); await p.goto(S + 'dang-nhap.html'); await p.evaluate(() => sessionStorage.setItem('lms-next', 'https://example.com/x')); await p.fill('#t-email', 'hs3@test.invalid'); await p.fill('#t-pass', W.pass); await p.click('text=Đăng nhập thử'); await p.waitForURL(/hoc-tap/);
  });
  test('Chưa kích hoạt: chỉ thấy ô nhập mã, mã sai có báo lỗi', async () => {
    const p = await login('moi1@test.invalid'); await p.waitForSelector('text=Kích hoạt khóa học'); await p.fill('#code', 'TB-AAAA-AAAA-AAAA-AAAA'); await p.click('button:text-is("Kích hoạt")'); await p.waitForSelector('text=không hợp lệ'); await shot(p, 'kich-hoat'); await go(p, 'bai-tap.html?course=grammar#B01'); await p.waitForURL(/hoc-tap/); clean(p);
  });
  test('Nhập mã đúng: vào thẳng danh sách khóa học', async () => {
    const A = async (fn, x) => { const r = await rpc(W.admin.token, fn, x); assert.ok(r.status < 300, JSON.stringify(r.data)); return r.data; };
    const id = await A('save_student', { p: { full_name: 'Học Sinh Mới' } }), { code } = await A('create_code', { p_student: id, p_grants: [{ class_id: W.c1 }] });
    await user('Mới Ba', 'moi3@test.invalid'); const p = await login('moi3@test.invalid'); await p.waitForSelector('text=Kích hoạt khóa học'); await p.fill('#code', code); await p.click('button:text-is("Kích hoạt")');
    await p.waitForURL(/hoc-tap\.html#khoa-hoc$/); await p.waitForSelector('.tabs a[href="#khoa-hoc"][aria-current="page"]'); await p.waitForSelector('text=Luyện đề TOEIC'); await shot(p, 'sau-kich-hoat');
    await p.locator('details.mod summary').first().click(); await p.locator('details.mod[open] a:has-text("Làm bài")').first().click(); await p.waitForURL(/bai-tap\.html/); clean(p);
  });
  test('Đăng xuất: quay lại phải đăng nhập, tải lại trang thì phiên vẫn còn', async () => {
    const p = await login('hs3@test.invalid'); await p.reload(); await p.waitForSelector('text=Xin chào'); await p.click('text=Đăng xuất'); await p.waitForURL(/dang-nhap|index|\/$/); await go(p, 'hoc-tap.html'); await p.waitForURL(/dang-nhap/); clean(p);
  });
  test('Tài khoản bị khóa', async () => { const p = await login('hs8@test.invalid'); await p.waitForSelector('text=Tài khoản đang bị khóa'); });
  test('Ngữ pháp: làm, nộp, xem đáp án, câu dịch chờ chấm', async () => {
    const p = await login('hs1@test.invalid'); await go(p, 'bai-tap.html?course=grammar#B01'); await p.waitForSelector('.format-card'); await p.locator('.format-card').last().click(); await p.waitForSelector('.quiz-top'); await p.locator('.q .choice').first().click();
    const types = p.locator('.lx-tabs button'); for (let i = 0; i < await types.count(); i++) { await types.nth(i).click(); const t = p.locator('#lx-panel textarea, #lx-panel input.input'); if (await t.count()) await t.first().fill('I am a student.'); }
    await p.locator('.quiz-top .btn').click(); await p.locator('.modal .btn:has-text("Nộp bài")').click(); await p.waitForSelector('.score-grid'); const [s] = subs('s1', 'gr:B01'); assert.equal(s.status, 'PENDING_REVIEW'); assert.ok(s.translation_count > 0); await shot(p, 'ngu-phap'); clean(p);
  });
  for (const n of [1, 2, 3, 4, 5, 6, 7]) test(`TOEIC Part ${n}: nộp và xem kết quả`, async () => {
    const id = `P${n}_T01`, p = await login('hs2@test.invalid'); await go(p, `toeic-part.html?part=${n}#test-01`); const st = p.locator('button:has-text("Bắt đầu làm bài")'); await p.waitForSelector('.p1-submit, button:has-text("Bắt đầu làm bài")'); if (await st.count()) await st.first().click();
    await p.waitForSelector('.p1-submit'); await p.locator(n === 3 || n === 4 ? '.p3-q input[type=radio]' : 'input[type=radio]').first().evaluate((x) => x.click()); await p.waitForTimeout(150); await p.locator('.p1-submit').first().click(); await p.locator('.modal .btn:not(.btn-ghost)').last().click(); await p.waitForSelector('.p1-score'); await p.waitForTimeout(300);
    const s = subs('s2', id); assert.equal(s.length, 1); assert.equal(s[0].blank_count, s[0].total - 1); await shot(p, 'toeic-p' + n); clean(p);
  });
  test('IELTS Listening Section: nộp và xem kết quả', async () => {
    const p = await login('hs4@test.invalid'); await go(p, 'ielts/listening/practice.html?s=section-1&t=CAM15-T01-S01'); await p.waitForSelector('text=Nộp bài'); await p.locator('input[type=text], input:not([type])').first().fill('test'); await p.locator('button:has-text("Nộp bài")').first().click(); await p.locator('dialog [data-value="ok"]').click(); await p.waitForURL(/result\.html/); await p.waitForTimeout(800); assert.equal(subs('s4', 'CAM15-T01-S01').length, 1); await shot(p, 'ielts-listening'); clean(p);
  });
  test('IELTS Listening Full Test: nộp, có band', async () => {
    const p = await login('hs5@test.invalid'); await go(p, 'ielts/listening/full-test-exam.html?id=CAM15-T01'); await p.locator('.lf-mode-card button, .lf-mode button, button:has-text("PRACTICE")').first().click().catch(() => {}); await p.waitForTimeout(1200); await p.locator('button:has-text("Nộp bài")').first().click(); await p.locator('dialog [data-value="ok"]').click(); await p.waitForURL(/full-test-result/); await p.waitForTimeout(800); const [s] = subs('s5', 'LF:CAM15-T01'); assert.equal(s.total, 40); assert.equal(s.scale, 'band'); clean(p);
  });
  test('IELTS Reading Passage: nộp và xem đáp án', async () => {
    const p = await login('hs4@test.invalid'); await go(p, 'ielts/lesson.html?p=passage-1&l=ielts-r-p1-c15-t1'); await p.locator('text=Bắt đầu làm bài').click(); await p.waitForSelector('.ie-submit'); await p.locator('.ie-submit').click(); await p.locator('dialog [data-value="submit"]').click(); await p.waitForSelector('.ie-rtabs'); await p.locator('[data-rtab="review"]').click(); await p.waitForSelector('.ie-rv-head'); assert.equal(subs('s4', 'ielts-r-p1-c15-t1').length, 1); await shot(p, 'ielts-reading'); clean(p);
  });
  test('IELTS Reading Full Test: nộp và xem đáp án', async () => {
    const p = await login('hs5@test.invalid'); await go(p, 'ielts/reading-full/exam.html?id=CAM15-T01'); await p.locator('button:has-text("Bắt đầu làm bài ngay")').first().click(); await p.waitForSelector('.rf-submit'); await p.locator('.rf-submit').click(); await p.locator('dialog [data-value="ok"]').click(); await p.waitForSelector('.lf-res-actions'); assert.equal(subs('s5', 'RF:CAM15-T01')[0].total, 40); clean(p);
  });
  test('IELTS Writing: nộp vào hàng chờ chữa', async () => {
    const p = await login('hs4@test.invalid'); await go(p, 'ielts/writing/index.html#wt2-01'); await p.waitForSelector('#iw-essay'); await p.fill('#iw-essay', 'Nowadays, many people thinks that education is important. I agree with this idea because it help us.'); await p.locator('.iw-submit').click(); await p.locator('dialog .btn').first().click(); await p.waitForSelector('#iw-tab-history'); await p.waitForTimeout(1500); const [s] = subs('s4', 'wt2-01'); assert.equal(s.status, 'PENDING_REVIEW'); await shot(p, 'ielts-writing'); clean(p);
  });
  test('Luyện nghe A1: nộp và xem kết quả', async () => {
    const p = await login('hs6@test.invalid'); await go(p, 'luyen-nghe/index.html#/a1/bai/a1-u01-l01'); await p.waitForSelector('.ln-form'); await p.locator('.ln-form input').first().fill('1').catch(() => {}); await p.locator('.ln-wtop button[type="submit"]').click(); await p.locator('dialog [data-value="ok"]').click(); await p.waitForSelector('.ln-scorecard'); assert.equal(subs('s6', 'a1-u01-l01').length, 1); await shot(p, 'luyen-nghe'); clean(p);
  });
  test('Chuyển máy: bài làm dở xuất hiện ở thiết bị thứ hai', async () => {
    const p = await login('hs3@test.invalid'); await go(p, 'toeic-part.html?part=5#test-02'); await p.locator('button:has-text("Bắt đầu làm bài")').click(); await p.locator('input[type=radio]').nth(1).evaluate((x) => x.click()); await p.waitForTimeout(4500);
    const q = await login('hs3@test.invalid'); await go(q, 'toeic-part.html?part=5#test-02'); await q.waitForSelector('.p5-q'); assert.ok(await q.locator('input[type=radio]').nth(1).isChecked()); clean(p); clean(q);
  });
  test('Audio: chỉ phát được qua đường dẫn ký, tua được', async () => {
    const p = await login('hs3@test.invalid'); await go(p, 'toeic-part.html?part=2#test-03'); await p.waitForTimeout(1500); const r = await p.evaluate(async () => { const a = [...document.querySelectorAll('audio')][0], u = a ? a.currentSrc || a.src : 'data/KHOA_LUYEN_DE_TOEIC/part_2/test_03/x.mp3'; const x = await fetch(u, { headers: { Range: 'bytes=0-99' } }); return [x.status, x.url, a && a.duration]; }); assert.equal(r[0], 206, JSON.stringify(r)); assert.match(r[1], /storage\/v1\/object\/sign/); clean(p);
  });
});
const PAGES = ['tong-quan', 'truc-tiep', 'thong-bao', 'lop', 'giao-vien', 'hoc-sinh', 'ma-kich-hoat', 'phan-quyen', 'giao-bai', 'bai-nop', 'cham-dich', 'chua-writing', 'cho-duyet', 'kho-dap-an', 'bang-diem', 'bao-cao', 'ca-nhan', 'thong-ke', 'tai-lieu', 'tro-ly-ai', 'google-sheets', 'tu-dong-hoa', 'nhat-ky', 'cai-dat', 'trang-thai', 'tai-khoan', 'nhap-danh-sach', 'nhap-diem-cu', 'tai-khoan-dang-nhap'];
const open = async (p, id) => { await p.evaluate((x) => { location.hash = x; }, id); await p.waitForTimeout(250); await p.waitForFunction(() => { const v = document.getElementById('view'); return v && !v.hasAttribute('aria-busy') && v.textContent; }); await p.waitForTimeout(150); };
test.describe('Trang quản lý', { concurrency: 4 }, () => {
  for (const vp of [[1366, 768], [390, 844]]) test(`Admin: mở được mọi mục, không tràn ngang ở ${vp[0]}px`, async () => {
    const p = await login('admin@test.invalid', vp); const bad = []; for (const id of PAGES) { await open(p, id); if (await p.locator('text=Chưa tải được trang').count()) bad.push(id); const w = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth); if (w > 1) bad.push(`${id} tràn ${w}px`); await shot(p, `ql-${vp[0]}-${id}`); } assert.deepEqual(bad, []); clean(p);
  });
  test('Giáo viên: chỉ thấy lớp mình, không có mục hệ thống', async () => {
    const p = await login('gv1@test.invalid'); await open(p, 'hoc-sinh'); const t = await p.innerText('#view'); assert.match(t, /Học Sinh An/); assert.doesNotMatch(t, /Học Sinh Dũng/); assert.equal(await p.locator('.side a[href="#cai-dat"]').count(), 0); await open(p, 'cai-dat'); assert.equal(await p.innerText('#title'), 'Dashboard'); await open(p, 'lop/' + W.c2); assert.match(await p.innerText('#view'), /không phụ trách/); clean(p);
  });
});
test.describe('Quy trình của thầy', { concurrency: 4 }, () => {
  test('Tạo lớp, học sinh, mã; học sinh kích hoạt và vào học', async () => {
    const p = await login('admin@test.invalid'); await p.context().grantPermissions(['clipboard-read', 'clipboard-write']); await open(p, 'lop'); await p.click('text=Tạo lớp'); await p.fill('#f-name', 'TOEIC GEN 9'); await p.click('dialog button[type=submit]'); await p.waitForURL(/#lop\/.+\/khoa-hoc/); await p.waitForSelector('.matrix'); await p.locator('.matrix tr:has-text("Luyện đề TOEIC") select').first().selectOption('open'); await p.click('text=Lưu thay đổi'); await p.waitForSelector('text=Đã lưu quyền học.');
    await open(p, 'hoc-sinh'); await p.click('button:text-is("Thêm học sinh")'); await p.fill('#f-full_name', 'Trần Thị Thử'); await p.selectOption('#f-class_id', { label: 'TOEIC GEN 9' }); await p.click('dialog button[type=submit]'); await p.waitForSelector('#new-code'); const code = await p.innerText('#new-code'); assert.match(code, /^TB(-[A-Z2-9]{4}){4}$/); await shot(p, 'tao-ma'); await p.click('text=Sao chép tin nhắn'); const m = await p.evaluate(() => navigator.clipboard.readText()); assert.ok(m.includes(code) && m.includes('TOEIC GEN 9')); clean(p);
    const h = await login('moi2@test.invalid'); await h.fill('#code', code.toLowerCase()); await h.click('button:text-is("Kích hoạt")'); await h.waitForSelector('text=Xin chào, Trần Thị Thử!'); await go(h, 'toeic-part.html?part=5#test-04'); await h.waitForSelector('button:has-text("Bắt đầu làm bài")'); await go(h, 'bai-tap.html?course=grammar#B01'); await h.waitForSelector('text=chưa được mở');
  });
  test('Giao bài có khóa đáp án: nộp xong chưa thấy đáp án, thầy mở rồi mới thấy', async () => {
    const p = await login('gv1@test.invalid'); await open(p, 'giao-bai'); await p.click('text=Giao bài mới'); await p.fill('#f-title', 'Kiểm tra Part 5'); await p.selectOption('#f-answers_release', 'manual'); await p.locator('dialog label:has-text("TOEIC GEN 1") input').check(); await p.locator('dialog summary:has-text("Part 5")').click(); await p.locator('dialog details:has-text("Part 5") label:has-text("05") input').first().check(); await p.click('dialog button[type=submit]'); await p.waitForSelector('text=Đã giao cho 1 lớp.');
    const h = await login('hs1@test.invalid'); await h.click('.tabs a[href="#bai-tap"]'); await h.waitForSelector('article:has-text("Kiểm tra Part 5")'); await shot(h, 'hs-bai-tap'); await h.locator('article:has-text("Kiểm tra Part 5") a.btn').click(); await h.locator('button:has-text("Bắt đầu làm bài")').click(); await h.waitForSelector('.p1-submit'); await h.locator('input[type=radio]').first().evaluate((x) => x.click()); await h.locator('.p1-submit').first().click(); await h.locator('.modal .btn:not(.btn-ghost)').last().click(); await h.waitForSelector('dialog.lms-notice:has-text("Đã nộp bài")'); await shot(h, 'chua-mo-dap-an');
    const path = sql(`select path from private.exercise_docs where exercise_id = 'P5_T05' and role like '%key%' limit 1`) || sql(`select path from private.exercise_docs where exercise_id = 'P5_T05' order by ord desc limit 1`), get = () => rpc(W.students.s1.token, 'get_content', { p_path: path }), before = await get(); assert.ok(before.status >= 400 || before.data.locked, JSON.stringify(before).slice(0, 200));
    await open(p, 'giao-bai'); await p.click('a:text-is("Kiểm tra Part 5")'); await p.click('text=Mở đáp án ngay'); await p.waitForSelector('text=thầy đã mở'); await shot(p, 'nhiem-vu'); const after = await get(); assert.equal(after.status, 200); assert.equal(after.data.locked, false); clean(p); clean(h);
  });
  test('Chấm câu dịch theo cả lớp, thêm kho đáp án, trả bài, học sinh xem', async () => {
    const p = await login('gv1@test.invalid'); await open(p, 'cham-dich'); await shot(p, 'cham-dich'); await p.locator('tr:has-text("Buổi 2") >> text=Chấm theo câu').click(); await p.waitForSelector('article'); await shot(p, 'cham-theo-cau');
    assert.equal(await p.locator('article').count(), 2); for (let i = 0; i < 4; i++) { const a = p.locator('article'); for (let k = 0; k < await a.count(); k++) { const bad = /everyday/.test(await a.nth(k).innerText()); await a.nth(k).locator('.scores label').nth(bad ? 1 : 0).click(); if (bad) await a.nth(k).getByLabel('Nhận xét').fill('Chủ ngữ số ít nên dùng goes.'); else await a.nth(k).locator('.check input').check(); } await p.locator('button:has-text("Duyệt tất cả và sang câu sau")').click(); await p.waitForTimeout(900); }
    await open(p, 'bai-nop'); await p.click('text=Trả hết bài đã duyệt'); await p.click('dialog button:text-is("Trả bài")'); await p.waitForSelector('text=Đã trả bài.'); assert.equal(sql(`select count(*) from public.submissions where exercise_id='gr:B02' and status='RETURNED'`), '3'); assert.ok(+sql(`select count(*) from public.accepted_translations`) >= 1); await open(p, 'bao-cao'); await shot(p, 'bao-cao'); await open(p, 'bang-diem'); await shot(p, 'bang-diem');
    const h = await login('hs2@test.invalid'); await h.click('.tabs a[href="#ket-qua"]'); await h.locator('tr:has-text("Buổi 2") >> text=Chi tiết').first().click(); await h.waitForSelector('dialog >> text=nên dùng goes'); await shot(h, 'hs-chi-tiet'); clean(p); clean(h);
  });
  test('Chữa Writing: sửa, duyệt, tải Word, trả bài, học sinh tải được', async () => {
    const p = await login('gv2@test.invalid'); await open(p, 'chua-writing'); await p.locator('tr:has-text("Bài 2") >> text=Chữa bài, tr:has-text("Học Sinh Dũng") >> text=Chữa bài').first().click().catch(() => p.locator('tr:has-text("Học Sinh Dũng") a.main').last().click()); await p.waitForSelector('.split'); await p.evaluate(() => { const n = document.querySelector('.essay').firstChild, r = document.createRange(); r.setStart(n, 10); r.setEnd(n, 28); getSelection().removeAllRanges(); getSelection().addRange(r); }); await p.click('text=Thêm mục chữa từ đoạn bôi đen');
    assert.equal(await p.getByLabel('Câu gốc').inputValue(), 'many people thinks'); await p.getByLabel('Câu mẫu thay thế').fill('many people **think**'); await p.getByLabel('Giải thích').fill('People là số nhiều.'); await p.getByLabel('Band tổng của bài').selectOption('5.5'); await p.waitForTimeout(800); await p.reload(); await p.waitForSelector('text=Đã khôi phục phần đang sửa'); await shot(p, 'chua-writing'); await p.click('button:text-is("Duyệt bài")'); await p.waitForSelector('text=Đã duyệt.'); await p.waitForTimeout(600);
    const [d] = await Promise.all([p.waitForEvent('download'), p.click('button:text-is("Xuất Word")')]); assert.match(d.suggestedFilename(), /^IELTS_K1_HS\d+_Hoc_Sinh_Dung_Task2_Bai\d\d_Lan01\.docx$/); if (SHOTS) await d.saveAs(SHOTS + '/w.docx'); await p.waitForTimeout(400); await p.click('button:has-text("Duyệt và trả bài")'); await p.waitForSelector('text=Đã trả bài');
    await open(p, 'chua-writing'); await p.getByLabel('Trạng thái').selectOption(''); const [z] = await Promise.all([p.waitForEvent('download'), p.click('text=Tải ZIP các file Word')]); const { unzip } = await import('../../assets/js/lms/lib/zip.mjs'), { readFileSync: rd } = await import('node:fs'), names = [...(await unzip(rd(await z.path()))).keys()]; assert.equal(names.length, 1); assert.match(names[0], /^IELTS.K1\/IELTS_K1_.*\.docx$/i); clean(p);
    const h = await login('hs4@test.invalid'); await h.click('.tabs a[href="#ket-qua"]'); await h.locator('tr:has-text("Đã trả bài") >> text=Chi tiết').first().click(); await h.waitForSelector('dialog >> text=People là số nhiều'); const [e] = await Promise.all([h.waitForEvent('download'), h.click('text=Tải file Word')]); assert.match(e.suggestedFilename(), /\.docx$/); clean(h);
  });
  test('Nhập danh sách từ CSV: báo dòng lỗi, tạo dòng hợp lệ', async () => {
    const p = await login('admin@test.invalid'); await open(p, 'nhap-danh-sach'); await p.setInputFiles('#view input[type=file]', { name: 'a.csv', mimeType: 'text/csv', buffer: Buffer.from('STT,Họ và tên,Lớp,Email,Ngày kết thúc\n1,Lê Nhập Một,LỚP PHỤ,,31/12/2027\n2,Lê Nhập Hai,LỚP KHÔNG CÓ,,\n3,"=HYPERLINK(""x"")",LỚP PHỤ,,\n') }); await p.click('text=Kiểm tra dữ liệu'); await p.waitForSelector('text=1 dòng có lỗi'); await shot(p, 'nhap-ds'); await p.click('text=Tạo 2 học sinh và mã'); await p.waitForSelector('dialog >> text=Đã tạo 2 mã'); clean(p);
  });
  test('Nhập đáp án từ tệp CSV ở trang trạng thái', async () => {
    const p = await login('admin@test.invalid'); await open(p, 'trang-thai'); await p.click('text=Nhập đáp án hai khóa ngữ pháp'); const id = sql(`select question_id from private.lesson_keys where exercise_id = 'gr:B06' limit 1`), head = 'Mã chuyên đề,Mã câu,Đáp án,Cách chấm,Đáp án (nội dung),Giải thích,Ghi chú\n', up = (x) => p.setInputFiles('dialog input[type=file]', process.env.KEYS_CSV && !x ? process.env.KEYS_CSV : { name: 'DAP_AN_KHOA_NGU_PHAP_25_BUOI.csv', mimeType: 'text/csv', buffer: Buffer.from('\uFEFF' + (x || head + `B06,${id},goes | does,auto,,"Vì, sao",\n`)) });
    await up('Mã câu,Đáp án\n1,A\n'); await p.click('dialog button:text-is("Nhập")'); await p.waitForSelector('text=Tệp thiếu cột'); p.errs.length = 0; await up(); await p.click('dialog button:text-is("Nhập")'); await p.waitForSelector('text=Đã nhập đáp án.'); if (!process.env.KEYS_CSV) assert.equal(sql(`select accepted from private.lesson_keys where exercise_id = 'gr:B06' and question_id = '${id}'`), '["goes", "does"]'); await shot(p, 'nhap-dap-an'); clean(p);
  });
  test('Xác thực hai lớp cho Admin: bật, bắt buộc, đăng nhập lại phải nhập mã', async () => {
    const { createHmac } = await import('node:crypto'), totp = (s, off = 0) => { let bits = ''; for (const c of s) bits += 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'.indexOf(c).toString(2).padStart(5, '0'); const k = Buffer.from(bits.match(/.{8}/g).map((x) => parseInt(x, 2))), t = Buffer.alloc(8); t.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30000) + off)); const m = createHmac('sha1', k).update(t).digest(), o = m[19] & 15; return String((m.readUInt32BE(o) & 0x7fffffff) % 1e6).padStart(6, '0'); };
    const p = await login('admin@test.invalid'); await open(p, 'cai-dat'); await p.click('text=Bật xác thực hai lớp'); const s = await p.innerText('dialog code'); await p.getByLabel('Mã 6 số').fill(totp(s)); await p.click('dialog button:text-is("Xác nhận")'); await p.waitForSelector('text=Mã 6 số từ ứng dụng xác thực'); await p.locator('.row.between:has-text("Bắt buộc mã 6 số") > button').click(); await p.waitForSelector('text=Đã lưu.');
    try { const q = await login('admin@test.invalid'); await q.waitForSelector('text=Xác nhận hai lớp'); await q.getByLabel('Mã 6 số').fill(totp(s, 1)); await q.click('text=Tiếp tục'); await q.waitForSelector('text=Dashboard'); } finally { sql(`update public.settings set value='false' where key='require_admin_mfa'`); }
  });
});
