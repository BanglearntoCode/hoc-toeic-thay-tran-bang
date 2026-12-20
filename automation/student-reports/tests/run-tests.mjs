#!/usr/bin/env node
/**
 * Chạy bộ test NGOÀI Google Apps Script (Node 18+), bằng dịch vụ Google GIẢ LẬP:
 *   node automation/student-reports/tests/run-tests.mjs [--files]
 *
 * - Nạp dist/StudentReports_AllInOne.gs (chạy tools/build.mjs trước) vào một sandbox có Utilities/PropertiesService/... giả.
 * - Chạy runAllTests() (40 tình huống) + các kiểm tra chỉ làm được khi giả lập dịch vụ (quota email, DRY_RUN, quét repo).
 * - --files: xuất HTML báo cáo mẫu, DOCX mẫu vào tests/output/ (bị .gitignore) để chuyển sang PDF/kiểm tra bằng công cụ khác.
 *
 * Giới hạn: bộ giả lập KHÔNG thay thế chạy thật trên GAS (chuyển HTML → PDF của Google, Drive, Gmail, trigger).
 */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import crypto from 'node:crypto';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'tests', 'output');
const WANT_FILES = process.argv.includes('--files');

/* ---------------- Giả lập dịch vụ Google ---------------- */

function tzParts(date, tz) {
  const f = new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', weekday: 'short' });
  const o = {};
  for (const p of f.formatToParts(date)) o[p.type] = p.value;
  return o;
}
function formatDate(date, tz, pattern) {
  if (Object.prototype.toString.call(date) !== '[object Date]' || isNaN(date.getTime())) throw new Error('formatDate: Date không hợp lệ');
  const p = tzParts(date, tz);
  const map = { yyyy: p.year, MM: p.month, M: String(Number(p.month)), dd: p.day, d: String(Number(p.day)), HH: p.hour, mm: p.minute, ss: p.second, EEE: p.weekday };
  return pattern.replace(/'([^']*)'|yyyy|MM|M|dd|d|HH|mm|ss|EEE/g, (m, lit) => (lit !== undefined ? lit : map[m]));
}
function parseDate(str, tz, pattern) {
  if (pattern !== 'yyyy-MM-dd HH:mm:ss') throw new Error('parseDate mock chỉ hỗ trợ yyyy-MM-dd HH:mm:ss');
  const m = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2}):(\d{2})$/.exec(str);
  if (!m) throw new Error('parseDate: sai định dạng ' + str);
  const asUtc = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]);
  let guess = asUtc;
  for (let i = 0; i < 3; i++) { // lặp để lấy đúng offset của múi giờ
    const p = tzParts(new Date(guess), tz);
    const shown = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second);
    guess += asUtc - shown;
  }
  return new Date(guess);
}
const crcTable = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function crc32(buf) { let c = 0xffffffff; for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
/** ZIP không nén (đủ để Word/LibreOffice mở được – GAS dùng Utilities.zip thật). */
function zipStore(files) {
  const locals = [], centrals = [];
  let offset = 0;
  for (const f of files) {
    const name = Buffer.from(f.name, 'utf8'), data = f.data, crc = crc32(data);
    const lh = Buffer.alloc(30); lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(0x0800, 6); lh.writeUInt16LE(0, 8);
    lh.writeUInt32LE(0, 10); lh.writeUInt32LE(crc, 14); lh.writeUInt32LE(data.length, 18); lh.writeUInt32LE(data.length, 22); lh.writeUInt16LE(name.length, 26); lh.writeUInt16LE(0, 28);
    locals.push(lh, name, data);
    const ch = Buffer.alloc(46); ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(20, 4); ch.writeUInt16LE(20, 6); ch.writeUInt16LE(0x0800, 8); ch.writeUInt16LE(0, 10);
    ch.writeUInt32LE(0, 12); ch.writeUInt32LE(crc, 16); ch.writeUInt32LE(data.length, 20); ch.writeUInt32LE(data.length, 24); ch.writeUInt16LE(name.length, 28);
    ch.writeUInt32LE(offset, 42);
    centrals.push(ch, name);
    offset += 30 + name.length + data.length;
  }
  const cd = Buffer.concat(centrals);
  const end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, cd, end]);
}
function makeBlob(data, mime, name) {
  let buf = Buffer.isBuffer(data) ? data : Array.isArray(data) ? Buffer.from(data.map((b) => b & 0xff)) : Buffer.from(String(data ?? ''), 'utf8');
  let blobName = name || null;
  return {
    _buf: () => buf,
    getBytes: () => Array.from(buf),
    getDataAsString: () => buf.toString('utf8'),
    getName: () => blobName, setName(n) { blobName = n; return this; }, setContentType(t) { mime = t; return this; },
    getContentType: () => mime || 'application/octet-stream',
    getAs(type) { if (type !== 'application/pdf') throw new Error('getAs mock'); const b = makeBlob(Buffer.from('%PDF-1.4\n' + buf.toString('utf8')), type, blobName); b._html = buf.toString('utf8'); return b; }
  };
}
function makeEnv() {
  const props = new Map(), cache = new Map(), logs = [], mails = [];
  let quota = 100;
  const env = {
    console: { log: (...a) => logs.push(a.join(' ')), error: (...a) => logs.push('ERR ' + a.join(' ')), warn: (...a) => logs.push(a.join(' ')) },
    Logger: { log: (m) => logs.push(String(m)) },
    Utilities: {
      formatDate, parseDate,
      DigestAlgorithm: { SHA_256: 'sha256', MD5: 'md5' }, Charset: { UTF_8: 'utf8' },
      computeDigest: (alg, s) => Array.from(crypto.createHash(alg).update(String(s), 'utf8').digest()).map((b) => (b > 127 ? b - 256 : b)),
      getUuid: () => crypto.randomUUID(),
      sleep: () => {},
      newBlob: makeBlob,
      zip: (blobs, name) => makeBlob(zipStore(blobs.map((b) => ({ name: b.getName(), data: b._buf() }))), 'application/zip', name)
    },
    Session: { getScriptTimeZone: () => 'Asia/Ho_Chi_Minh', getEffectiveUser: () => ({ getEmail: () => 'teacher@example.com' }) },
    PropertiesService: { getScriptProperties: () => ({
      getProperty: (k) => (props.has(k) ? props.get(k) : null), setProperty: (k, v) => { props.set(k, String(v)); },
      deleteProperty: (k) => { props.delete(k); }, getProperties: () => Object.fromEntries(props), getKeys: () => [...props.keys()]
    }) },
    CacheService: { getScriptCache: () => ({ get: (k) => cache.get(k) ?? null, put: (k, v) => { cache.set(k, v); }, remove: (k) => cache.delete(k) }) },
    SpreadsheetApp: { openById: () => { throw new Error('Mock: không có spreadsheet'); }, getActive: () => null, getUi: () => { throw new Error('no ui'); } },
    MailApp: { getRemainingDailyQuota: () => quota, sendEmail: (o) => { mails.push(o); quota--; } },
    LockService: { getScriptLock: () => ({ tryLock: () => true, waitLock: () => {}, releaseLock: () => {} }) },
    _props: props, _logs: logs, _mails: mails, _setQuota: (q) => { quota = q; }
  };
  return env;
}

/* ---------------- Nạp mã nguồn ---------------- */

const bundlePath = path.join(ROOT, 'dist', 'StudentReports_AllInOne.gs');
if (!fs.existsSync(bundlePath)) { console.error('Chưa có dist – chạy tools/build.mjs trước.'); process.exit(1); }
const code = fs.readFileSync(bundlePath, 'utf8');
function load() {
  const env = makeEnv();
  const ctx = vm.createContext(env);
  vm.runInContext(code, ctx, { filename: 'StudentReports_AllInOne.gs' });
  return ctx;
}

const summary = [];
function record(id, name, ok, note) { summary.push({ id, name, ok, note: note || '' }); }

/* ---------------- 1) 40 tình huống ---------------- */
const g = load();
const res = g.runAllTests();
for (const r of res.results) record(String(r.id), r.name, r.ok, r.note);

/* ---------------- 2) Kiểm tra cần giả lập dịch vụ ---------------- */
function extra(id, name, fn) {
  try { const note = fn(); record(id, name, true, note); } catch (e) { record(id, name, false, e.message); }
}
function assert(c, m) { if (!c) throw new Error('Sai: ' + m); }
function liveCtx(cfgOverride) {
  const c = load();
  const cfg = {};
  for (const r of c.SR_CONFIG_DEFAULTS) cfg[r[0]] = r[1];
  Object.assign(cfg, cfgOverride);
  vm.runInContext('SR_CONFIG_CACHE_ = ' + JSON.stringify(cfg) + '; srLogReport_ = function(){}; srLogError_ = function(w,e){ __errs.push(srErrCode_(e)); };', Object.assign(c, { __errs: [] }));
  return c;
}

extra('D1', 'Cấu hình mặc định: DRY_RUN=TRUE, EMAIL_ENABLED=FALSE, AI_ENABLED=FALSE', () => {
  const c = load();
  const d = Object.fromEntries(c.SR_CONFIG_DEFAULTS.map((r) => [r[0], r[1]]));
  assert(String(d.DRY_RUN).toUpperCase() === 'TRUE' && String(d.EMAIL_ENABLED).toUpperCase() === 'FALSE' && String(d.AI_ENABLED).toUpperCase() === 'FALSE', JSON.stringify([d.DRY_RUN, d.EMAIL_ENABLED, d.AI_ENABLED]));
  assert(c.srEmailLive_() === false, 'mặc định không gửi thật');
});
extra('D2', 'runAllTests không gửi email thật', () => { assert(g._mails.length === 0, 'đã gọi MailApp.sendEmail'); });
extra('21', 'Hết quota email (giả lập quota = 0): không gửi, giữ để gửi lần sau', () => {
  const c = liveCtx({ DRY_RUN: 'FALSE', EMAIL_ENABLED: 'TRUE', REPORT_EMAIL: 'teacher@example.com' });
  c._setQuota(0);
  const r = c.srSendReportEmail_('DAILY|2026-12-20', 'Test', '<p>x</p>', []);
  assert(r.state === 'QUOTA' && c._mails.length === 0, JSON.stringify(r));
  assert(c.__errs.includes('EMAIL_QUOTA'), 'phải ghi lỗi EMAIL_QUOTA');
});
extra('E1', 'Chống gửi trùng: gửi lần 2 cùng khóa bị bỏ qua; một người nhận, không CC/BCC', () => {
  const c = liveCtx({ DRY_RUN: 'FALSE', EMAIL_ENABLED: 'TRUE', REPORT_EMAIL: 'teacher@example.com' });
  c.DriveApp = { getFileById: (id) => ({ getBlob: () => c.Utilities.newBlob('x', 'application/pdf', id + '.pdf') }) };
  const files = [{ id: 'f1', name: 'a.pdf', size: 1000, url: 'https://drive.google.com/x' }];
  const a = c.srSendReportEmail_('DAILY|2026-12-20', 'Báo cáo', '<p>x</p>', files);
  const b = c.srSendReportEmail_('DAILY|2026-12-20', 'Báo cáo', '<p>x</p>', files);
  assert(a.sent === true && b.skipped === true && c._mails.length === 1, JSON.stringify([a, b, c._mails.length]));
  const m = c._mails[0];
  assert(m.to === 'teacher@example.com' && !m.cc && !m.bcc, 'người nhận');
});
extra('E2', 'Email bị gián đoạn lúc đang gửi (SENDING) → NEEDS_REVIEW, không tự gửi lại', () => {
  const c = liveCtx({ DRY_RUN: 'FALSE', EMAIL_ENABLED: 'TRUE', REPORT_EMAIL: 'teacher@example.com' });
  c.srSetEmailState_('WEEKLY|2026-12-20', 'SENDING');
  const r = c.srSendReportEmail_('WEEKLY|2026-12-20', 'x', 'x', []);
  assert(r.state === 'NEEDS_REVIEW' && c._mails.length === 0, JSON.stringify(r));
});
extra('E3', 'REPORT_EMAIL nhiều địa chỉ bị từ chối', () => {
  const c = liveCtx({ REPORT_EMAIL: 'a@example.com, b@example.com' });
  let threw = false;
  try { c.srRecipient_(); } catch (e) { threw = true; }
  assert(threw, 'phải từ chối');
});
extra('S1', 'Dữ liệu học sinh không chèn được HTML/công thức (escape PDF, chặn công thức khi ghi sheet)', () => {
  const c = load();
  assert(c.srEsc_('<img src=x onerror=alert(1)>') === '&lt;img src=x onerror=alert(1)&gt;', 'escape');
  assert(c.srSafeCell_('=IMPORTXML("http://x")') === "'=IMPORTXML(\"http://x\")", 'chặn công thức');
});
extra('S2', 'Yêu cầu chữa Writing gửi AI không chứa tên/lớp học sinh', () => {
  const c = load();
  const s = c.SR_TEST_WRITING_SAMPLES[0];
  const req = c.srTestWritingCase_(s).req;
  const txt = JSON.stringify(req);
  assert(!txt.includes(s.fake_student_name) && !txt.includes(s.fake_class), 'lộ tên/lớp');
  assert(/KHÔNG TIN CẬY|CHỈ LÀ DỮ LIỆU/.test(req.untrusted_notice), 'thiếu cảnh báo prompt injection');
});
extra('S3', 'Dữ liệu phân tích gửi AI chỉ có mã ẩn danh', () => {
  const c = load();
  const ds = c.srTestDataset_();
  const m = c.srTestModel_(ds, 'WEEKLY', '2026-12-20', 'TOEIC_GEN_2');
  const p = c.srBuildAnalysisPayload_(m, 'AN-1', c.srAnonToken_);
  const txt = JSON.stringify(p);
  for (const r of m.rows) assert(!txt.includes(r.student.full_name) && !txt.includes(r.student.student_id), 'lộ ' + r.student.full_name);
  assert(p.students.every((s) => /^S-[0-9A-F]{8}$/.test(s.token)), 'mã ẩn danh');
});
extra('X1', 'Đọc REPORT_QUEUE/CONFIG khi Sheets đã đổi kiểu ô (mô phỏng lần chạy thật lỗi "ymd.split")', () => {
  const c = load();
  const D = (s) => c.Utilities.parseDate(s, 'Asia/Ho_Chi_Minh', 'yyyy-MM-dd HH:mm:ss');
  const tables = {
    REPORT_QUEUE: [['job_key', 'report_type', 'period', 'class_id', 'student_id', 'status', 'retry_count', 'next_attempt_at', 'updated_at'],
      ['DAILY|2026-12-20|TOEIC_GEN_1', 'DAILY', D('2026-12-20 00:00:00'), 'TOEIC_GEN_1', '', 'FAILED', 1, D('2026-12-20 17:00:17'), D('2026-12-20 16:58:17')],
      ['MONTHLY|2026-11|K2|SUMMARY', 'MONTHLY', D('2026-11-01 00:00:00'), 'IELTS_K2', 'SUMMARY', 'PENDING', 0, '', '']],
    CONFIG: [['key', 'value', 'description'], ['DAILY_START_TIME', D('1899-12-30 18:00:00'), ''], ['DAILY_CUTOFF_TIME', 0.2361111111, ''],
      ['MANUAL_REPORT_DATE', D('2026-12-20 00:00:00'), ''], ['TIMEZONE', 'Asia/Ho_Chi_Minh', '']]
  };
  const display = { CONFIG: [['key', 'value', 'description'], ['DAILY_START_TIME', '18:00:00', ''], ['DAILY_CUTOFF_TIME', '5:40:00', ''], ['MANUAL_REPORT_DATE', '20/12/2026', ''], ['TIMEZONE', 'Asia/Ho_Chi_Minh', '']] };
  c.__fake = (name) => {
    const key = Object.keys(c.SR.SHEETS).find((k) => c.SR.SHEETS[k] === name);
    const v = tables[key], dv = display[key] || v;
    return { getLastRow: () => v.length, getLastColumn: () => v[0].length,
      getRange: (r, col, nr, nc) => ({ getValues: () => v.slice(r - 1, r - 1 + nr).map((x) => x.slice(col - 1, col - 1 + nc)),
        getDisplayValues: () => dv.slice(r - 1, r - 1 + nr).map((x) => x.slice(col - 1, col - 1 + nc).map(String)) }) };
  };
  vm.runInContext('srAdminSheet_ = function (n) { return __fake(n); };', c);
  const rows = c.srReadTable_(c.SR.SHEETS.REPORT_QUEUE);
  assert(rows[0].period === '2026-12-20' && rows[1].period === '2026-11', JSON.stringify(rows.map((r) => r.period)));
  const runnable = c.srRunnableJobs_(rows, D('2026-12-20 17:01:00').getTime(), 3);
  assert(runnable.length === 2, 'FAILED đến hạn thử lại + PENDING');
  const p = c.srDailyPeriod_(rows[0].period, c.srCfgStr_('DAILY_START_TIME'), c.srCfgStr_('DAILY_CUTOFF_TIME'), 'Asia/Ho_Chi_Minh');
  assert(c.srCfgStr_('DAILY_START_TIME') === '18:00' && c.srCfgStr_('DAILY_CUTOFF_TIME') === '05:40', 'CONFIG giờ: ' + c.srCfgStr_('DAILY_START_TIME') + ' / ' + c.srCfgStr_('DAILY_CUTOFF_TIME'));
  assert(c.srTodayYmd_() === '2026-12-20', 'MANUAL_REPORT_DATE: ' + c.srTodayYmd_());
  assert(c.srFmt_(p.to, 'yyyy-MM-dd HH:mm', 'Asia/Ho_Chi_Minh') === '2026-12-20 05:40', 'kỳ báo cáo');
});
extra('X2', 'WRITING_QUEUE có 999 dòng checkbox FALSE: trạng thái hệ thống không đếm dòng trống', () => {
  const c = load();
  const v = [['submission_id', 'processing_status', 'regenerate']];
  for (let i = 0; i < 7; i++) v.push(['S' + i, 'PENDING', false]);
  for (let i = 0; i < 992; i++) v.push(['', '', false]);
  c.__fake = () => ({ getLastRow: () => v.length, getLastColumn: () => 3, getRange: (r, col, nr, nc) => ({ getValues: () => v.slice(r - 1, r - 1 + nr).map((x) => x.slice(col - 1, col - 1 + nc)) }) });
  vm.runInContext('srAdminSheet_ = function (n) { return __fake(n); };', c);
  const rows = c.srReadTable_('WRITING_QUEUE');
  assert(rows.length === 7, 'đọc được ' + rows.length + ' dòng');
  assert(c.srLastDataRow_(c.__fake()) === 8, 'dòng cuối có dữ liệu');
});
extra('40', 'Không có dữ liệu học sinh thật/bí mật trong thư mục automation/student-reports (quét repo)', () => {
  const files = execSync('git ls-files -co --exclude-standard automation/student-reports', { cwd: path.resolve(ROOT, '..', '..') }).toString().trim().split('\n').filter(Boolean);
  const bad = [];
  for (const f of files) {
    if (/\.(xlsx|xls|csv|ods)$/i.test(f)) bad.push(f + ': file bảng tính');
    if (f.includes('tests/output/')) bad.push(f + ': file đầu ra test bị đưa vào git');
    if (/\.(png|pdf|docx|zip)$/i.test(f)) continue;
    const t = fs.readFileSync(path.resolve(ROOT, '..', '..', f), 'utf8');
    if (/sk-ant-[A-Za-z0-9_-]{10,}/.test(t)) bad.push(f + ': API key');
    if (/\b1[A-Za-z0-9_-]{43}\b/.test(t)) bad.push(f + ': chuỗi giống ID Google Sheets/Drive');
    const emails = (t.match(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g) || []).filter((e) => !/@(example\.com|anthropic\.com)$/.test(e));
    if (emails.length) bad.push(f + ': email ' + [...new Set(emails)].join(', '));
    if (/(?:\b0|\+84)\d{9}\b/.test(t)) bad.push(f + ': số điện thoại');
  }
  assert(!bad.length, bad.join(' | '));
  return files.length + ' file đã quét.';
});

/* ---------------- 3) Xuất file mẫu ---------------- */
if (WANT_FILES) {
  fs.mkdirSync(OUT, { recursive: true });
  const c = load();
  const ds = c.srTestDataset_();
  const write = (name, s) => fs.writeFileSync(path.join(OUT, name), s);
  write('TEST_DAILY_TOEIC_GEN_2_2026-12-20.html', c.srDailyHtml_(c.srTestModel_(ds, 'DAILY', '2026-12-20', 'TOEIC_GEN_2'), '2026-12-20'));
  write('TEST_DAILY_TOEIC_GEN_1_2026-12-20.html', c.srDailyHtml_(c.srTestModel_(ds, 'DAILY', '2026-12-20', 'TOEIC_GEN_1'), '2026-12-20'));
  write('TEST_WEEKLY_TOEIC_GEN_2_2026-12-20.html', c.srWeeklyHtml_(c.srTestModel_(ds, 'WEEKLY', '2026-12-20', 'TOEIC_GEN_2'), '2026-12-20'));
  const mm = c.srTestModel_(ds, 'MONTHLY', '2026-11', 'TOEIC_GEN_2');
  write('TEST_MONTHLY_TOEIC_GEN_2_2026-11_SUMMARY.html', c.srMonthlySummaryHtml_(mm, '2026-11', c.srClassWeekly_(mm, '2026-11', 'FIRST', ds.tz)));
  const row = c.srTestRow_(mm, 'Nguyễn Minh Anh');
  write('TEST_MONTHLY_TOEIC_GEN_2_G2-001_2026-11.html', c.srStudentMonthlyHtml_(mm, row, '2026-11', c.srWeeklyBuckets_(row.records, '2026-11', 'FIRST', ds.tz)));
  for (const s of c.SR_TEST_WRITING_SAMPLES) {
    const p = c.srTestWritingPipeline_(s);
    const blob = c.srZipDocx_(p.parts, 'TEST_' + s.sample_id + '.docx');
    fs.writeFileSync(path.join(OUT, 'TEST_' + s.sample_id + '.docx'), blob._buf());
    write('TEST_' + s.sample_id + '.expected.json', JSON.stringify({ essay: s.essay, rows: p.v.rows.map((r) => [r.original_sentence, r.suggested_sentence]),
      revised: p.v.revised.map((x) => x.text), overall: p.v.overall_estimated }, null, 1));
  }
}

/* ---------------- Kết quả ---------------- */
const failed = summary.filter((r) => !r.ok);
for (const r of summary) console.log((r.ok ? 'ĐẠT ' : 'LỖI ') + r.id.padStart(3) + '. ' + r.name + (r.note ? ' – ' + r.note : ''));
console.log(`\nTổng: ${summary.length - failed.length}/${summary.length} đạt.`);
fs.mkdirSync(path.join(ROOT, 'tests', 'expected-results'), { recursive: true });
fs.writeFileSync(path.join(ROOT, 'tests', 'expected-results', 'last-node-run.json'), JSON.stringify({
  note: 'Kết quả chạy tests/run-tests.mjs (Node + dịch vụ Google giả lập). Không thay thế chạy thật trên Apps Script.',
  node: process.version, passed: summary.length - failed.length, total: summary.length, results: summary
}, null, 1) + '\n');
process.exit(failed.length ? 1 : 0);
