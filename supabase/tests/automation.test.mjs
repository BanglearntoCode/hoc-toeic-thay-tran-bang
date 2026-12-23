// Kiểm thử chấm nháp và báo cáo: database thật chạy cục bộ; Claude API, Google Drive và Gmail là giả lập.
//   bash supabase/tests/stack.sh && node --test supabase/tests/automation.test.mjs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import vm from 'node:vm';
import { execFile, execFileSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ROOT } from '../../tools/lms/catalog.mjs';
import { start, http_, rpc, sql, URL_, ANON } from './gateway.mjs';
import { seedContent, seedPeople } from './seed.mjs';
import { validate, overallBand } from '../../automation/scripts/validate.mjs';

let stop, world, gradeToken, reportToken;
const jobsDir = mkdtempSync(join(tmpdir(), 'lms-jobs-'));
const ok = (r) => { assert.ok(r.status < 300, r.status + ' ' + JSON.stringify(r.data)); return r.data; };
const submit = (s, exercise_id, answers) => http_('/functions/v1/submit', { token: s.token, body: { action: 'submit', exercise_id, client_id: crypto.randomUUID(), answers, duration: 60 } }).then(ok);
const essay = 'Nowadays, many people thinks that education is very important. I agree with this idea.\n\nFirst of all, students can learn many new thing at school.';
const questions = JSON.parse(readFileSync(join(ROOT, 'data/KHOA_NGU_PHAP_25_BUOI/Buoi_02_On_HTD_HTTD_QKD_HTHT/de_bai.json'), 'utf8')).questions;
const dich = () => ({ format: 'de30', items: ['multiple_choice', 'fill_blank', 'translation'].flatMap((type) => questions.filter((q) => q.type === type).slice(0, 10).map((q, i) => ({ id: q.id, answer: type === 'translation' && i < 3 ? 'She go to school everyday.' : '' }))) });
const grade = (args, extra = {}) => new Promise((done) => execFile('node', ['automation/scripts/grade.mjs', ...args], { cwd: ROOT, env: { ...process.env, LMS_URL: URL_, LMS_KEY: ANON, LMS_TOKEN: gradeToken, LMS_JOBS_DIR: jobsDir, NO_PROXY: '*', ...extra } }, (e, out, err) => done({ code: e ? e.code : 0, out, err })));
const jobFiles = () => readdirSync(jobsDir).filter((f) => f.endsWith('.json')).map((f) => join(jobsDir, f));
const status = (id) => sql(`select status from public.grading_jobs where submission_id = '${id}' order by created_at desc limit 1`);

before(async () => {
  stop = await start(); await seedContent(); world = await seedPeople();
  const token = (name, scope) => rpc(world.admin.token, 'create_service_token', { p_name: name, p_scopes: [scope], p_days: 30 }).then(ok);
  gradeToken = await token('chấm', 'grade'); reportToken = await token('báo cáo', 'report');
}, { timeout: 90000 });
after(() => stop());

test('tiêu chí mặc định có sẵn cho cả ba loại bài', () => assert.equal(sql('select count(*) from public.rubrics where active'), '3'));

test('kiểm tra kết quả: thiếu câu, điểm lạ, trích dẫn bịa, overall sai đều bị chặn', () => {
  const job = { type: 'translation', translations: [{ response_id: 'a' }, { response_id: 'b' }] };
  const item = (response_id, score = 1) => ({ response_id, score, corrected: '', feedback: 'Tốt', errors: [], needs_review: false, review_reason: '' });
  assert.deepEqual(validate(job, { items: [item('a'), item('b')] }), []);
  assert.match(validate(job, { items: [item('a')] }).join(), /chưa chấm/);
  assert.match(validate(job, { items: [item('a'), item('b', 0.9)] }).join(), /không cho phép/);
  assert.match(validate(job, { items: [item('a'), item('a')] }).join(), /trùng/);
  assert.match(validate(job, { items: 'x' }).join(), /cần array/);
  assert.equal(overallBand({ task: 6, coherence: 6, lexical: 6, grammar: 5 }), 6);
  assert.equal(overallBand({ task: 5.5, coherence: 5.5, lexical: 5, grammar: 5 }), 5.5);
  assert.equal(overallBand({ task: 5.5, coherence: 5, lexical: 5, grammar: 5 }), 5);
});

test('tắt AI thì lịch chạy không nhận được bài', async () => {
  const r = await grade(['claim', 'translation']); assert.equal(r.code, 1); assert.match(r.err, /đang tắt/);
  ok(await rpc(world.admin.token, 'save_setting', { p_key: 'ai_enabled', p_value: true }));
});

test('luồng của lịch chạy: nhận bài, từ chối kết quả sai, gửi nháp, không lộ danh tính', async () => {
  const { submission } = await submit(world.students.s1, 'gr:B02', dich());
  const r = await grade(['claim', 'translation']); assert.equal(r.code, 0, r.err); assert.match(r.out, /01-translation-grading/);
  const [file] = jobFiles(), raw = readFileSync(file, 'utf8'), job = JSON.parse(raw);
  assert.ok(!/Học Sinh|@test|HS0000|TOEIC GEN/.test(raw)); assert.ok(Array.isArray(job.translations[0].accepted)); assert.equal(job.translations.length, 3);
  const out = file.replace('.json', '.out.json'), item = (t) => ({ response_id: t.response_id, score: 0.5, corrected: 'She goes to school every day.', feedback: 'Em thêm es cho động từ.', errors: ['Subject-verb agreement'], needs_review: false, review_reason: '' });
  writeFileSync(out, JSON.stringify({ items: [item(job.translations[0])] }));
  const bad = await grade(['submit', file]); assert.equal(bad.code, 1); assert.match(bad.err, /chưa chấm/);
  writeFileSync(out, JSON.stringify({ items: job.translations.map(item) }));
  const good = await grade(['submit', file]); assert.equal(good.code, 0, good.err);
  assert.equal(status(submission.id), 'draft_ready'); assert.equal(jobFiles().length, 0);
  assert.equal(sql(`select count(*) from public.translation_responses where submission_id = '${submission.id}' and status = 'ai_draft' and teacher_score is null`), '3');
});

test('trả bài về hàng chờ không tính là lần lỗi; báo lỗi thì được thử lại', async () => {
  const { submission } = await submit(world.students.s2, 'gr:B02', dich());
  for (let i = 0; i < 4; i++) {
    assert.equal((await grade(['claim', 'translation'])).code, 0); assert.equal(jobFiles().length, 1, 'lần ' + i);
    assert.match((await grade(['release'])).out, /Đã trả 1 bài/); assert.equal(status(submission.id), 'pending');
    sql('update public.grading_jobs set run_after = now()');
  }
  await grade(['claim', 'translation']); await grade(['fail', jobFiles()[0], '--reason', 'thử']);
  assert.equal(status(submission.id), 'retry_scheduled');
  sql(`update public.grading_jobs set status = 'approved' where submission_id = '${submission.id}'`);
});

test('provider mock: Writing có bản nháp ghi rõ là dữ liệu giả', async () => {
  const { submission } = await submit(world.students.s4, 'wt2-02', { essay });
  const r = await grade(['run', 'writing_task2', '--provider', 'mock']); assert.match(r.out, /1 bản nháp, 0 lỗi/, r.err);
  assert.equal(sql(`select provider from public.grading_jobs where submission_id = '${submission.id}'`), 'mock');
  assert.match(sql(`select content->>'overall_vi' from public.writing_reviews where submission_id = '${submission.id}'`), /Dữ liệu giả/);
});

test('provider claude-api với máy chủ giả: đúng định dạng gọi, hết hạn mức thì giữ hàng chờ, kết quả hỏng thì báo lỗi', async (t) => {
  if (!existsSync(join(ROOT, 'automation/node_modules/@anthropic-ai/sdk'))) return t.skip('Chưa cài automation/node_modules');
  let mode = 'quota'; const seen = [];
  const good = { scores: { task: 5.5, coherence: 5.5, lexical: 5, grammar: 5, overall: 5.5 }, criteria: Object.fromEntries(['task', 'coherence', 'lexical', 'grammar'].map((k) => [k, { strength: 'a', weakness: 'b', next: 'c' }])), corrections: [{ original: 'many people thinks', corrected: '**many people think**', category: 'Hòa hợp chủ vị', reason_vi: 'People là số nhiều.' }], overall_vi: 'Ổn', strengths: [], improvements: [], error_repair: [], structures: [], upgraded_essay: 'Many people think.', vocabulary: [], next_task: '' };
  const api = http.createServer(async (req, res) => {
    let body = ''; for await (const c of req) body += c; seen.push({ url: req.url, headers: req.headers, body: JSON.parse(body) });
    if (mode === 'quota') { res.writeHead(429, { 'content-type': 'application/json', 'x-should-retry': 'false' }); return res.end('{"type":"error","error":{"type":"rate_limit_error","message":"limit"}}'); }
    const text = mode === 'bad' ? JSON.stringify({ ...good, corrections: [{ ...good.corrections[0], original: 'câu bịa' }] }) : JSON.stringify(good), ev = (type, x) => res.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...x })}\n\n`);
    res.writeHead(200, { 'content-type': 'text/event-stream' });
    ev('message_start', { message: { id: 'm', type: 'message', role: 'assistant', model: 'claude-opus-5-6', content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 10, output_tokens: 0 } } });
    ev('content_block_start', { index: 0, content_block: { type: 'text', text: '' } }); ev('content_block_delta', { index: 0, delta: { type: 'text_delta', text } }); ev('content_block_stop', { index: 0 });
    ev('message_delta', { delta: { stop_reason: 'end_turn', stop_sequence: null }, usage: { output_tokens: 20 } }); ev('message_stop', {}); res.end();
  });
  await new Promise((r) => api.listen(8399, '127.0.0.1', r)); t.after(() => { api.closeAllConnections(); api.close(); });
  const env = { ANTHROPIC_API_KEY: 'test-key', ANTHROPIC_BASE_URL: 'http://127.0.0.1:8399' }, run = () => grade(['run', 'writing_task2', '--provider', 'claude-api'], env);
  const a = (await submit(world.students.s5, 'wt2-02', { essay })).submission.id;
  assert.match((await run()).out, /1 trả về hàng chờ/); assert.equal(status(a), 'pending');
  mode = 'bad'; sql('update public.grading_jobs set run_after = now()'); assert.match((await run()).out, /1 lỗi/); assert.equal(status(a), 'retry_scheduled');
  mode = 'good'; sql('update public.grading_jobs set run_after = now()'); const r = await run(); assert.match(r.out, /1 bản nháp/, r.err); assert.equal(status(a), 'draft_ready');
  const { body } = seen.at(-1); assert.equal(body.model, 'claude-opus-5-6'); assert.equal(body.output_config.format.type, 'json_schema'); assert.ok(!JSON.stringify(body.messages).includes('lock_id')); assert.ok(!/Học Sinh|IELTS K1/.test(JSON.stringify(body.messages)));
});

// ===== Apps Script báo cáo, chạy trong Node với các dịch vụ Google giả lập
function appsScript() {
  const props = new Map([['LMS_URL', URL_], ['LMS_KEY', ANON], ['LMS_TOKEN', reportToken], ['LMS_SITE', 'https://example.invalid/']]), mails = [], calls = [];
  let nextId = 0; const id = () => 'fake_drive_id_' + String(++nextId).padStart(4, '0');
  const blob = (data, type, name) => ({ data, type, name, getName: () => name, setName(n) { name = this.name = n; return this; }, setContentType(t) { this.type = t; return this; }, getAs(t) { return blob(data, t, name); }, getBytes: () => Buffer.from(String(data)) });
  const it = (a) => ({ i: 0, hasNext() { return this.i < a.length; }, next() { return a[this.i++]; } });
  const folder = (name) => { const f = { name, id: id(), folders: [], files: [] }; return Object.assign(f, { getId: () => f.id, isTrashed: () => false, getUrl: () => 'https://drive.invalid/' + f.id, getFoldersByName: (n) => it(f.folders.filter((x) => x.name === n)), createFolder: (n) => { const c = folder(n); f.folders.push(c); return c; }, getFilesByName: (n) => it(f.files.filter((x) => x.blob.name === n && !x.trashed)), createFile: (b) => { const x = { id: id(), blob: b, trashed: false, getId: () => x.id, getUrl: () => 'https://drive.invalid/' + x.id, setTrashed: (v) => { x.trashed = v; } }; f.files.push(x); return x; } }); };
  const drive = folder('gốc'), byId = (n, f = drive) => f.id === n ? f : f.folders.map((x) => byId(n, x)).find(Boolean);
  const g = {
    console, Logger: { log() {} }, Date, JSON, Math, String, Object, Uint8Array, Intl,
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => props.get(k) ?? null, setProperty: (k, v) => props.set(k, v) }) }, LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock() {} }) },
    DriveApp: { getRootFolder: () => drive, createFolder: (n) => drive.createFolder(n), getFolderById: (n) => { const f = byId(n); if (!f) throw new Error('không có'); return f; } },
    MailApp: { sendEmail: (m) => { if (g.mailDown) throw new Error('Gmail lỗi'); mails.push(m); } }, Utilities: { newBlob: blob, zip: (parts, name) => blob(parts, 'application/zip', name) },
    // Apps Script gọi mạng đồng bộ. Cổng giả chạy cùng tiến trình nên gọi thẳng PostgREST qua curl.
    UrlFetchApp: { fetch: (url, o = {}) => { calls.push(url); url = url.replace(URL_ + '/rest/v1', 'http://127.0.0.1:3999'); const out = execFileSync('curl', ['-s', '--noproxy', '*', '-w', '\n%{http_code}', '-X', 'POST', url, '-H', 'Content-Type: application/json', ...Object.entries(o.headers || {}).flatMap(([k, v]) => ['-H', `${k}: ${v}`]), '-d', o.payload || ''], { encoding: 'utf8' }); const i = out.lastIndexOf('\n'); return { getContentText: () => out.slice(0, i), getResponseCode: () => +out.slice(i + 1) }; } },
  };
  vm.createContext(g); for (const f of ['LmsDocx.gs', 'LmsReports.gs']) vm.runInContext(readFileSync(join(ROOT, 'automation/lms-reports', f), 'utf8'), g, { filename: f });
  return { g, mails, drive, calls };
}
const allFiles = (f) => [...f.files, ...f.folders.flatMap(allFiles)].filter((x) => !x.trashed);

test('khoảng thời gian báo cáo: 6 giờ hôm trước đến 6 giờ hôm nay, giờ Việt Nam', () => {
  const { g } = appsScript(), p = (kind, at) => { const x = g.lrPeriod_(kind, new Date(at)); return [x.key, x.from.toISOString(), x.to.toISOString()]; };
  assert.deepEqual(p('daily', '2026-03-10T23:15:00Z'), ['2026-03-11', '2026-03-09T23:00:00.000Z', '2026-03-10T23:00:00.000Z']);
  assert.deepEqual(p('daily', '2026-03-10T22:59:00Z')[0], '2026-03-10', 'trước 6 giờ vẫn thuộc kỳ hôm trước');
  assert.deepEqual(p('weekly', '2026-03-15T01:15:00Z'), ['2026-03-15', '2026-03-07T23:00:00.000Z', '2026-03-14T23:00:00.000Z']);
  assert.equal(g.lrFileName_('TOEIC GEN 1', { key: '2026-03-11', kind: 'daily' }), '2026-03-11_TOEIC_GEN1.pdf');
});

test('báo cáo ngày: mỗi lớp một PDF, đủ người chưa nộp, không có Writing, mặc định không gửi email', async () => {
  const c = world.c1; await rpc(world.t1.token, 'save_assignment', { p: { class_id: c, title: 'Bài <b>về nhà</b>', exercise_ids: ['P5_T03'], due_at: new Date(Date.now() - 60000).toISOString(), opens_at: new Date(Date.now() - 864e5).toISOString() } }).then(ok);
  // Đưa bài nộp và nhiệm vụ của kiểm thử vào kỳ báo cáo vừa kết thúc.
  const a = appsScript(), p = a.g.lrPeriod_('daily', new Date()), inside = new Date(p.to.getTime() - 3600e3).toISOString();
  sql(`update public.submissions set submitted_at = '${inside}'`); sql(`update public.assignments set opens_at = '${p.from.toISOString()}', due_at = '${inside}'`);
  a.g.baoCaoNgay(); assert.equal(a.mails.length, 0);
  const pdfs = allFiles(a.drive).filter((f) => f.blob.type === 'application/pdf'); assert.equal(pdfs.length, 3);
  const html = pdfs.find((f) => /TOEIC_GEN1/.test(f.blob.name)).blob.data; if (process.env.KEEP_HTML) writeFileSync(process.env.KEEP_HTML, html);
  for (const n of ['Học Sinh An', 'Học Sinh Chi', 'Chưa nộp']) assert.ok(html.includes(n), n); assert.ok(html.includes('Chờ chấm') || html.includes('chờ chấm')); assert.ok(html.includes('&lt;b&gt;') && !html.includes('<b>về nhà'));
  const ielts = pdfs.find((f) => /IELTS_K1/.test(f.blob.name)).blob.data; assert.ok(!/practical skills/.test(ielts)); assert.match(ielts, /mỗi bài có file Word riêng/);
  a.g.baoCaoNgay(); assert.equal(allFiles(a.drive).length, 3, 'chạy lại không tạo thêm'); assert.equal(sql(`select status from public.report_runs where kind = 'daily'`), 'done');
  assert.equal(sql(`select count(*) from public.documents where kind = 'class_pdf' and drive_id is not null`), '3');
});

test('email: chỉ gửi khi Admin bật, đúng một lần, lỗi Gmail thì kỳ đó được chạy lại', async () => {
  ok(await rpc(world.admin.token, 'save_setting', { p_key: 'report_email', p_value: 'bao-cao@test.invalid' })); ok(await rpc(world.admin.token, 'save_setting', { p_key: 'email_enabled', p_value: true })); sql('delete from public.report_runs');
  const a = appsScript(); a.g.mailDown = true; assert.throws(() => a.g.baoCaoNgay(), /Gmail lỗi/); assert.equal(sql('select status from public.report_runs'), 'failed');
  a.g.mailDown = false; a.g.baoCaoNgay(); a.g.baoCaoNgay(); assert.equal(a.mails.length, 1); const m = a.mails[0];
  assert.equal(m.to, 'bao-cao@test.invalid'); assert.match(m.subject, /^\[BÁO CÁO HỌC TẬP\] \d\d\/\d\d\/\d{4} – TOEIC & IELTS$/); assert.equal(m.attachments.length, 3); assert.match(m.htmlBody, /Học Sinh Chi/); assert.match(m.htmlBody, /drive\.invalid/);
  a.g.baoCaoTuan(); assert.equal(a.mails.length, 2); assert.match(a.mails[1].subject, /TUẦN/);
  assert.equal(allFiles(a.drive).filter((f) => !/TUAN/.test(f.blob.name)).length, 3, 'chạy lại thay tệp cũ');
});

test('Word: chỉ bài đã duyệt, mỗi phiên bản một tệp, chạy lại không trùng', async () => {
  const sid = sql(`select submission_id from public.writing_reviews where source = 'ai' order by created_at limit 1`), a = appsScript(), words = () => allFiles(a.drive).filter((f) => /docx$/.test(f.blob.name)).map((f) => f.blob.name);
  a.g.luuWordWriting(); assert.deepEqual(words(), [], 'bản nháp không được xuất');
  const content = JSON.parse(sql(`select content from public.writing_reviews where submission_id = '${sid}' limit 1`)), save = () => rpc(world.t2.token, 'save_writing_review', { p_submission: sid, p_content: content, p_approve: true }).then(ok);
  await save(); a.g.luuWordWriting(); a.g.luuWordWriting(); assert.equal(words().length, 1); assert.match(words()[0], /^IELTS_K1_HS\d+_Hoc_Sinh_Dung_Task2_Bai02_Lan01_v2\.docx$/);
  const parts = allFiles(a.drive).find((f) => /docx$/.test(f.blob.name)).blob.data; assert.ok(parts.some((x) => x.name === 'word/document.xml' && x.data.includes('PHIẾU CHỮA IELTS WRITING TASK 2')));
  await save(); a.g.luuWordWriting(); assert.equal(words().length, 2);
});

test('mẫu Word trong Apps Script khớp với mẫu trên website', () => execFileSync('node', ['tools/lms/build-apps-script.mjs', '--check'], { cwd: ROOT }));
