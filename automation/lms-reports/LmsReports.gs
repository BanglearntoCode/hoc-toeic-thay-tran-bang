/**
 * Báo cáo của hệ thống LMS: PDF từng lớp, file Word chữa Writing, lưu Google Drive và email cho Admin.
 * Đây là một dự án Apps Script RIÊNG, không dán vào dự án đang nhận điểm hay trợ lý báo cáo cũ.
 *
 * Cài đặt trong Project Settings > Script Properties:
 *   LMS_URL    địa chỉ Supabase, dạng https://<ref>.supabase.co
 *   LMS_KEY    publishable key của Supabase
 *   LMS_TOKEN  token "Báo cáo" tạo ở trang quản lý, mục Tự động hóa
 *   LMS_SITE   địa chỉ website, để gắn liên kết vào email (có thể bỏ trống)
 *
 * Thứ tự dùng: kiemTraKetNoi → chayThu → guiEmailThu → taoLich.
 * Email thật chỉ được gửi khi Admin đã bật ở trang quản lý. Mỗi kỳ chỉ gửi một lần.
 */

var LR_ROOT_NAME = 'HỌC TIẾNG ANH CÙNG THẦY TRẦN BẰNG';
var LR_FOLDERS = { REPORT: '01. BÁO CÁO LỚP', WRITING: '02. CHỮA WRITING', TRANSLATION: '03. CHẤM BÀI DỊCH', PERSONAL: '04. BÁO CÁO CÁ NHÂN', ROSTER: '05. DANH SÁCH LỚP', BACKUP: '06. SAO LƯU VÀ ĐỐI SOÁT' };
var LR_MAX_ATTACH = 15 * 1024 * 1024;

// ---------- Các lệnh thầy bấm chạy ----------

/** Bước 1. Kiểm tra token và số lớp đọc được. Không tạo tệp, không gửi email. */
function kiemTraKetNoi() {
  var p = lrPeriod_('daily', new Date());
  var d = lrFetch_(p);
  Logger.log('Kết nối tốt. Đọc được %s lớp. Email báo cáo đang %s.', d.classes.length, d.email_enabled === true ? 'BẬT' : 'TẮT');
}

/** Bước 2. Tạo PDF vào thư mục XEM THỬ, không gửi email, không ghi nhận là đã chạy. */
function chayThu() {
  var p = lrPeriod_('daily', new Date());
  var d = lrFetch_(p);
  var folder = lrFolder_([LR_FOLDERS.BACKUP, 'XEM THỬ']);
  var files = lrMakePdfs_(d, p, function () { return folder; });
  Logger.log('Đã tạo %s PDF tại %s', files.length, folder.getUrl());
  Logger.log('Nội dung email sẽ gửi:\n%s', lrEmailText_(d, p));
}

/** Bước 3. Gửi báo cáo thử tới chính tài khoản Google đang chạy lệnh này. */
function guiEmailThu() {
  var p = lrPeriod_('daily', new Date());
  var d = lrFetch_(p);
  var me = Session.getEffectiveUser().getEmail();
  MailApp.sendEmail({ to: me, subject: '[THỬ] ' + lrSubject_(p), body: lrEmailText_(d, p), htmlBody: lrEmailHtml_(d, p, []), name: 'Báo cáo học tập' });
  Logger.log('Đã gửi email thử.');
}

/** Bước 4. Đặt lịch: báo cáo ngày khoảng 6 giờ 15, báo cáo tuần 8 giờ Chủ nhật, file Word mỗi giờ. */
function taoLich() {
  xoaLich();
  ScriptApp.newTrigger('baoCaoNgay').timeBased().everyDays(1).atHour(6).nearMinute(15).create();
  ScriptApp.newTrigger('baoCaoTuan').timeBased().onWeekDay(ScriptApp.WeekDay.SUNDAY).atHour(8).nearMinute(15).create();
  ScriptApp.newTrigger('luuWordWriting').timeBased().everyHours(1).create();
  Logger.log('Đã đặt lịch. Email vẫn chỉ gửi khi mục Tự động hóa ở trang quản lý đang bật.');
}

function xoaLich() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (['baoCaoNgay', 'baoCaoTuan', 'luuWordWriting'].indexOf(t.getHandlerFunction()) >= 0) ScriptApp.deleteTrigger(t);
  });
}

function baoCaoNgay() { lrRun_('daily'); }
function baoCaoTuan() { lrRun_('weekly'); }

/** Lưu file Word cho từng bài Writing đã được duyệt. Mỗi phiên bản một tệp, chạy lại không tạo trùng. */
function luuWordWriting() {
  lrLocked_(function () {
    var list = lrCall_('automation_documents', { p_limit: 10 });
    list.forEach(function (d) {
      try {
        d.image = lrImage_(d.image_path);
        var name = docxName(d).replace(/\.docx$/, d.version > 1 ? '_v' + d.version + '.docx' : '.docx');
        var folder = lrFolder_([LR_FOLDERS.WRITING, d.class_name || 'CHƯA XẾP LỚP', d.task === 'task-1' ? 'TASK 1' : 'TASK 2']);
        var blobs = docxParts(d).map(function (x) {
          return typeof x[1] === 'string' ? Utilities.newBlob(x[1], 'application/xml', x[0]) : Utilities.newBlob(x[1], 'application/octet-stream', x[0]);
        });
        var file = lrSave_(folder, Utilities.zip(blobs, name).setContentType('application/vnd.openxmlformats-officedocument.wordprocessingml.document').setName(name));
        lrCall_('automation_document_saved', { p_kind: 'writing_docx', p_class: d.class_id, p_submission: d.submission_id, p_version: d.version, p_file_name: name, p_drive_id: file.getId() });
      } catch (e) {
        Logger.log('Chưa lưu được một bài Writing: %s', e.message);
      }
    });
    Logger.log('Đã xử lý %s bài Writing.', list.length);
  });
}

// ---------- Luồng báo cáo ----------

function lrRun_(kind) {
  lrLocked_(function () {
    var p = lrPeriod_(kind, new Date());
    var sent = false;
    // Máy chủ giữ sổ: kỳ nào đã chạy xong thì trả về false.
    if (!lrCall_('automation_report_run', { p_kind: kind, p_period: p.key, p_status: 'started', p_detail: {} })) return Logger.log('Kỳ %s đã chạy rồi.', p.key);
    try {
      var d = lrFetch_(p);
      var files = lrMakePdfs_(d, p, function (c) { return lrFolder_([LR_FOLDERS.REPORT, c.class_name]); });
      files.forEach(function (f) {
        lrCall_('automation_document_saved', { p_kind: 'class_pdf', p_class: f.class_id, p_submission: null, p_version: 1, p_file_name: f.name, p_drive_id: f.id });
      });
      if (d.email_enabled === true && d.report_email) {
        var size = files.reduce(function (n, f) { return n + f.blob.getBytes().length; }, 0);
        MailApp.sendEmail({
          to: d.report_email, subject: lrSubject_(p), body: lrEmailText_(d, p), htmlBody: lrEmailHtml_(d, p, files), name: 'Báo cáo học tập',
          attachments: size <= LR_MAX_ATTACH ? files.map(function (f) { return f.blob; }) : [],
        });
        sent = true;
      }
      lrCall_('automation_report_run', { p_kind: kind, p_period: p.key, p_status: 'done', p_detail: { classes: d.classes.length, files: files.length, emailed: sent } });
    } catch (e) {
      // Email đã đi thì không đánh dấu lỗi, để lần chạy sau không gửi lại.
      lrCall_('automation_report_run', { p_kind: kind, p_period: p.key, p_status: sent ? 'done' : 'failed', p_detail: { error: String(e.message).slice(0, 200), emailed: sent } });
      throw e;
    }
  });
}

function lrLocked_(work) {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(5000)) return Logger.log('Một lượt chạy khác đang làm việc.');
  try { work(); } finally { lock.releaseLock(); }
}

/** Ngày: 06:00 hôm trước đến trước 06:00 hôm nay. Tuần: 7 ngày kết thúc lúc 06:00 sáng chạy báo cáo. Giờ Việt Nam. */
function lrPeriod_(kind, now) {
  var vn = new Date(now.getTime() + 7 * 3600e3);
  if (vn.getUTCHours() < 6) vn = new Date(vn.getTime() - 864e5);
  var key = vn.toISOString().slice(0, 10);
  var to = new Date(key + 'T06:00:00+07:00');
  return { kind: kind, key: key, to: to, from: new Date(to.getTime() - (kind === 'weekly' ? 7 : 1) * 864e5) };
}

function lrFetch_(p) { return lrCall_('automation_report', { p_from: p.from.toISOString(), p_to: p.to.toISOString() }); }

function lrCall_(fn, args) {
  var props = PropertiesService.getScriptProperties();
  var url = props.getProperty('LMS_URL'), key = props.getProperty('LMS_KEY'), token = props.getProperty('LMS_TOKEN');
  if (!url || !key || !token) throw new Error('Thiếu LMS_URL, LMS_KEY hoặc LMS_TOKEN trong Script Properties.');
  var res = UrlFetchApp.fetch(url.replace(/\/$/, '') + '/rest/v1/rpc/' + fn, { method: 'post', contentType: 'application/json', headers: { apikey: key, 'x-lms-token': token }, payload: JSON.stringify(args), muteHttpExceptions: true });
  var text = res.getContentText();
  if (res.getResponseCode() >= 300) {
    var message = 'Máy chủ trả về mã ' + res.getResponseCode();
    try { message = JSON.parse(text).message || message; } catch (e) { /* không phải JSON */ }
    throw new Error(message);
  }
  return text ? JSON.parse(text) : null;
}

// ---------- Google Drive ----------

/** Tìm hoặc tạo cây thư mục. Thư mục luôn riêng tư theo tài khoản chạy script. */
function lrFolder_(parts) {
  var props = PropertiesService.getScriptProperties(), id = props.getProperty('LMS_DRIVE_ROOT'), root = null;
  if (id) { try { root = DriveApp.getFolderById(id); if (root.isTrashed()) root = null; } catch (e) { root = null; } }
  if (!root) {
    var found = DriveApp.getRootFolder().getFoldersByName(LR_ROOT_NAME);
    root = found.hasNext() ? found.next() : DriveApp.createFolder(LR_ROOT_NAME);
    props.setProperty('LMS_DRIVE_ROOT', root.getId());
    Object.keys(LR_FOLDERS).forEach(function (k) { lrChild_(root, LR_FOLDERS[k]); });
  }
  return parts.reduce(lrChild_, root);
}
function lrChild_(parent, name) { var f = parent.getFoldersByName(name); return f.hasNext() ? f.next() : parent.createFolder(name); }

/** Chạy lại cùng một kỳ thì thay tệp cũ cùng tên, tệp cũ vào Thùng rác của Drive. */
function lrSave_(folder, blob) {
  var old = folder.getFilesByName(blob.getName());
  var file = folder.createFile(blob);
  while (old.hasNext()) { var f = old.next(); if (f.getId() !== file.getId()) f.setTrashed(true); }
  return file;
}

function lrImage_(path) {
  var site = PropertiesService.getScriptProperties().getProperty('LMS_SITE');
  if (!path || !site) return null;
  var res = UrlFetchApp.fetch(site.replace(/\/?$/, '/') + encodeURI(path), { muteHttpExceptions: true });
  if (res.getResponseCode() !== 200) return null;
  var bytes = res.getContent(), size = lrPngSize_(bytes);
  return size ? { bytes: bytes, type: 'image/png', w: size.w, h: size.h } : null;
}
/** Kích thước đọc từ phần đầu tệp PNG. Loại ảnh khác thì bỏ hình, file Word vẫn có đề bài dạng chữ. */
function lrPngSize_(b) {
  var u = function (i) { return ((b[i] & 255) << 24 | (b[i + 1] & 255) << 16 | (b[i + 2] & 255) << 8 | (b[i + 3] & 255)) >>> 0; };
  return b.length > 24 && u(0) === 0x89504E47 ? { w: u(16), h: u(20) } : null;
}

function lrMakePdfs_(d, p, folderOf) {
  return d.classes.map(function (c) {
    var name = lrFileName_(c.class_name, p);
    var blob = Utilities.newBlob(lrClassHtml_(c, p), 'text/html', name + '.html').getAs('application/pdf').setName(name);
    var file = lrSave_(folderOf(c), blob);
    return { class_id: c.class_id, class_name: c.class_name, name: name, blob: blob, id: file.getId(), url: file.getUrl() };
  });
}

// ---------- Nội dung báo cáo: hàm thuần, kiểm thử bằng Node ----------

function lrEsc_(s) { return String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
function lrDate_(d, time) {
  var v = new Date(new Date(d).getTime() + 7 * 3600e3).toISOString();
  return (time ? v.slice(11, 16) + ' ' : '') + v.slice(8, 10) + '/' + v.slice(5, 7) + '/' + v.slice(0, 4);
}
function lrNum_(n) { return n === null || n === undefined ? '' : String(Math.round(n * 100) / 100).replace('.', ','); }
function lrFileName_(className, p) {
  var slug = String(className).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').replace(/([A-Za-z]) +(\d)/g, '$1$2').replace(/[^A-Za-z0-9]+/g, '_').replace(/^_|_$/g, '');
  return p.key + '_' + slug + (p.kind === 'weekly' ? '_TUAN' : '') + '.pdf';
}
function lrSubject_(p) { return p.kind === 'weekly' ? '[BÁO CÁO TUẦN] ' + lrDate_(p.to) + ' – TOEIC & IELTS' : '[BÁO CÁO HỌC TẬP] ' + lrDate_(p.to) + ' – TOEIC & IELTS'; }

/** Mỗi bài nộp một dòng, mỗi bài còn thiếu một dòng, học sinh không có hoạt động cũng có một dòng. */
function lrRows_(c, at) {
  var rows = c.submissions.map(function (s) {
    var wait = /PENDING|DRAFT/.test(s.status);
    return {
      kind: s.late ? 'late' : 'ok', code: s.student_code, name: s.student_name, exercise: s.exercise || 'Bài cũ',
      correct: wait ? 'Chờ chấm' : lrNum_(s.correct), total: lrNum_(s.total),
      score: wait ? 'Chờ chấm' : s.scale === 'band' ? (s.band === null ? 'Dưới 2,5' : 'Band ' + lrNum_(s.band)) : s.score === null ? '' : lrNum_(s.score) + '%',
      status: (wait ? 'Đã nộp, chờ chấm' : 'Đã nộp') + (s.late ? ', nộp muộn' : ''),
    };
  });
  c.missing.forEach(function (m) {
    var open = !m.due_at || new Date(m.due_at) > at;
    rows.push({ kind: open ? 'open' : 'miss', code: m.student_code, name: m.student_name, exercise: m.assignment + ': ' + m.exercise, correct: '', total: '', score: '', status: open ? 'Chưa nộp (còn hạn)' : 'Chưa nộp' });
  });
  var seen = {};
  rows.forEach(function (r) { seen[r.code] = true; });
  c.students.forEach(function (s) { if (!seen[s.code]) rows.push({ kind: 'none', code: s.code, name: s.name, exercise: 'Không có bài được giao', correct: '', total: '', score: '', status: 'Không có hoạt động' }); });
  return rows.sort(function (a, b) { return a.name.localeCompare(b.name, 'vi') || a.exercise.localeCompare(b.exercise, 'vi'); });
}

function lrSummary_(c, at) {
  var who = {}, late = 0, overdue = 0;
  c.submissions.forEach(function (s) { who[s.student_code] = 1; if (s.late) late++; });
  c.missing.forEach(function (m) { if (m.due_at && new Date(m.due_at) <= at) overdue++; });
  var got = c.submissions.length, all = got + c.missing.length;
  return { size: c.size, active: Object.keys(who).length, got: got, missing: c.missing.length, overdue: overdue, late: late, rate: all ? Math.round(got / all * 100) + '%' : 'Chưa có' };
}

function lrClassHtml_(c, p) {
  var s = lrSummary_(c, p.to), official = c.students.length > 0;
  var color = { ok: '#14733B', late: '#8A4207', miss: '#A5000F', open: '#5A6272', none: '#5A6272' };
  var pairs = [['Sĩ số', official ? s.size : 'Chưa có danh sách'], ['Học sinh có nộp bài', s.active], ['Lượt bài đã nộp', s.got], ['Lượt bài chưa nộp', s.missing], ['Trong đó quá hạn', s.overdue], ['Nộp muộn', s.late], ['Tỷ lệ hoàn thành', s.rate]];
  var titles = {};
  c.missing.forEach(function (m) { titles[m.assignment] = 1; });
  return '<!DOCTYPE html><html lang="vi"><head><meta charset="UTF-8"><title>' + lrEsc_(lrFileName_(c.class_name, p)) + '</title><style>' +
    '@page{size:A4;margin:14mm 12mm 16mm;@bottom-center{content:"Trang " counter(page) "/" counter(pages);font:9pt Arial}}' +
    'body{font-family:Arial,sans-serif;font-size:10pt;color:#1F2430;margin:0}.head{background:#C90012;color:#fff;padding:12px 16px}.head h1{font-size:15pt;margin:0 0 3px}.head p{margin:0}' +
    'table{width:100%;border-collapse:collapse}.sum{margin:12px 0}.sum td{border:1px solid #CBD0D9;padding:6px 8px;width:25%}.sum b{font-size:12pt}' +
    '.list thead{display:table-header-group}.list tr{page-break-inside:avoid}.list th,.list td{border:1px solid #CBD0D9;padding:5px 6px;text-align:left;vertical-align:top}.list th{background:#F3F4F7}.note{color:#5A6272;font-size:9pt}' +
    '</style></head><body><div class="head"><h1>BÁO CÁO HỌC TẬP – ' + lrEsc_(c.class_name) + '</h1><p>Học TIẾNG ANH cùng thầy Trần Bằng</p></div>' +
    '<p>Thời gian thống kê: từ ' + lrDate_(p.from, true) + ' đến trước ' + lrDate_(p.to, true) + ' (giờ Việt Nam).</p>' +
    (Object.keys(titles).length ? '<p>Bài được giao còn học sinh chưa nộp: ' + Object.keys(titles).map(lrEsc_).join('; ') + '.</p>' : '') +
    '<table class="sum"><tr>' + pairs.slice(0, 4).map(lrPair_).join('') + '</tr><tr>' + pairs.slice(4).map(lrPair_).join('') + '<td></td></tr></table>' +
    '<table class="list"><thead><tr>' + ['STT', 'Mã HS', 'Họ tên', 'Bài tập', 'Số câu đúng', 'Tổng câu', 'Điểm', 'Trạng thái'].map(function (t) { return '<th>' + t + '</th>'; }).join('') + '</tr></thead><tbody>' +
    lrRows_(c, p.to).map(function (r, i) {
      return '<tr>' + [i + 1, r.code, r.name, r.exercise, r.correct, r.total, r.score].map(function (v) { return '<td>' + lrEsc_(v) + '</td>'; }).join('') + '<td style="font-weight:bold;color:' + color[r.kind] + '">' + lrEsc_(r.status) + '</td></tr>';
    }).join('') + '</tbody></table>' +
    '<p class="note">' + (official ? '' : 'Lớp chưa có danh sách học sinh chính thức nên chưa xác định được người chưa nộp. ') + 'IELTS Writing không nằm trong báo cáo này, mỗi bài có file Word riêng.</p></body></html>';
}
function lrPair_(x) { return '<td>' + lrEsc_(x[0]) + '<br><b>' + lrEsc_(x[1]) + '</b></td>'; }

/** Các dòng tổng hợp dùng chung cho bản chữ và bản HTML của email. */
function lrFacts_(d, p) {
  var students = {}, got = 0;
  d.classes.forEach(function (c) { c.students.forEach(function (s) { students[s.code] = 1; }); got += c.submissions.length; });
  var errors = Object.keys(d.errors || {}).sort(function (a, b) { return d.errors[b] - d.errors[a]; }).slice(0, 5);
  var q = d.queue || {};
  return [
    ['Số học sinh', Object.keys(students).length], ['Bài đã nộp trong kỳ (không tính Writing)', got],
    ['Câu dịch đã duyệt trong kỳ', d.translation.approved], ['Câu dịch cần giáo viên xem', d.translation.waiting],
    ['Writing đã chữa xong trong kỳ', d.writing.done], ['Writing có bản nháp chờ duyệt', d.writing.drafts], ['Writing chưa chữa', d.writing.waiting],
    ['Lỗi câu dịch hay gặp', errors.length ? errors.map(function (k) { return k + ' (' + d.errors[k] + ')'; }).join(', ') : 'Chưa có dữ liệu'],
    ['Tác vụ gặp lỗi', (q.failed || 0) + ' bài chấm, ' + (d.sync_failed || 0) + ' bài đồng bộ Google Sheets'],
  ];
}
function lrEmailText_(d, p) {
  return ['Thống kê từ ' + lrDate_(p.from, true) + ' đến trước ' + lrDate_(p.to, true) + '.', ''].concat(
    lrFacts_(d, p).map(function (x) { return x[0] + ': ' + x[1]; }), [''],
    d.classes.map(function (c) { var s = lrSummary_(c, p.to); return c.class_name + ': nộp ' + s.got + ', chưa nộp ' + s.missing + ' (quá hạn ' + s.overdue + '), hoàn thành ' + s.rate; })).join('\n');
}
function lrEmailHtml_(d, p, files) {
  var site = lrSite_(), cell = 'style="border:1px solid #CBD0D9;padding:6px 8px;text-align:left"', link = {};
  files.forEach(function (f) { link[f.class_id] = f.url; });
  return '<div style="font-family:Arial,sans-serif;font-size:14px;color:#1F2430;max-width:720px"><h2 style="background:#C90012;color:#fff;padding:12px 16px;margin:0">' + lrEsc_(lrSubject_(p)) + '</h2>' +
    '<p>Thống kê từ ' + lrDate_(p.from, true) + ' đến trước ' + lrDate_(p.to, true) + '.</p><table style="border-collapse:collapse">' +
    lrFacts_(d, p).map(function (x) { return '<tr><td ' + cell + '>' + lrEsc_(x[0]) + '</td><td ' + cell + '><b>' + lrEsc_(x[1]) + '</b></td></tr>'; }).join('') + '</table>' +
    '<h3>Từng lớp</h3><table style="border-collapse:collapse"><tr>' + ['Lớp', 'Đã nộp', 'Chưa nộp', 'Quá hạn', 'Hoàn thành', 'Báo cáo'].map(function (t) { return '<th ' + cell + '>' + t + '</th>'; }).join('') + '</tr>' +
    d.classes.map(function (c) { var s = lrSummary_(c, p.to); return '<tr>' + [c.class_name, s.got, s.missing, s.overdue, s.rate].map(function (v) { return '<td ' + cell + '>' + lrEsc_(v) + '</td>'; }).join('') + '<td ' + cell + '>' + (link[c.class_id] ? '<a href="' + lrEsc_(link[c.class_id]) + '">Mở PDF</a>' : '') + '</td></tr>'; }).join('') + '</table>' +
    '<h3>Học sinh quá hạn nộp bài</h3>' + lrOverdue_(d, p.to) +
    (site ? '<p><a href="' + lrEsc_(site) + 'quan-ly.html">Mở trang quản lý</a> · <a href="' + lrEsc_(site) + 'quan-ly.html#chua-writing">Bài Writing</a></p>' : '') + lrDriveLink_() + '</div>';
}
function lrOverdue_(d, at) {
  var out = d.classes.map(function (c) {
    var by = {};
    c.missing.forEach(function (m) { if (m.due_at && new Date(m.due_at) <= at) by[m.student_name] = (by[m.student_name] || 0) + 1; });
    var names = Object.keys(by);
    return names.length ? '<p><b>' + lrEsc_(c.class_name) + ':</b> ' + names.map(function (n) { return lrEsc_(n) + ' (' + by[n] + ' bài)'; }).join(', ') + '</p>' : '';
  }).join('');
  return out || '<p>Không có học sinh nào quá hạn.</p>';
}
function lrSite_() { var s = PropertiesService.getScriptProperties().getProperty('LMS_SITE'); return s ? s.replace(/\/?$/, '/') : ''; }
function lrDriveLink_() { var id = PropertiesService.getScriptProperties().getProperty('LMS_DRIVE_ROOT'); return id ? '<p><a href="https://drive.google.com/drive/folders/' + lrEsc_(id) + '">Mở thư mục Google Drive</a></p>' : ''; }
