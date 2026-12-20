/**
 * KHÓA IELTS (Reading, Listening) – LƯU KẾT QUẢ LUYỆN TẬP VÀO GOOGLE SHEETS
 * ==========================================================================
 * File này thêm vào CÙNG dự án Apps Script đang chạy (cạnh Code.gs và Toeic.gs).
 * Không tạo dự án mới, không tạo Spreadsheet mới, không đổi URL Web App, không có doPost riêng.
 *
 * Code.gs chỉ cần MỘT dòng trong doPost (cạnh submit_lesson / submit_toeic):
 *   if (payload && payload.action === 'ielts_submit') return handleIeltsSubmit_(payload);
 *
 * Phân tuyến: theo action của module (ielts_submit), KHÔNG đoán từ chữ "Listening" hay tên lớp.
 *   Lớp "IELTS K1" hoặc "K1" → tab K1 … "IELTS K5" hoặc "K5" → tab K5. Reading và Listening chung tab,
 *   phân biệt bằng cột "Kỹ năng". Lớp khác (K6, K10, rỗng, lạ) bị từ chối. Tên tab KHÔNG nhận từ trình duyệt.
 *
 * Website tự chấm trên trình duyệt (điểm luyện tập để giáo viên theo dõi, không phải điểm thi, không quy đổi band).
 * Máy chủ chỉ KIỂM TRA và GHI MỘT dòng cho MỖI lần nộp; cùng attemptId gửi lại → trả thành công, không ghi thêm.
 *
 * An toàn dữ liệu: KHÔNG dùng clear(), clearContents(), deleteSheet(), deleteRows(), không đổi tên/sắp xếp tab,
 * không đụng TONG_HOP, DAP_AN, DAP_AN_12_THI, TOEIC GEN 1–5 hay tab nào khác ngoài K1–K5.
 *
 * Hướng dẫn: docs/HUONG-DAN-GOOGLE-SHEETS-IELTS-LUYEN-NGHE.md
 */

var IELTS_SYNC = {
  // Danh sách cho phép CHÍNH XÁC: mã chuẩn hóa → tên tab.
  CLASS_TABS: { K1: 'K1', K2: 'K2', K3: 'K3', K4: 'K4', K5: 'K5' },
  HEADERS: ['Thời điểm nộp', 'Học sinh', 'Lớp', 'Kỹ năng', 'Tên đề/bài', 'Mã đề/bài', 'Book', 'Test', 'Section', 'Passage',
    'Chế độ', 'Lần làm', 'Đúng', 'Tổng', 'Tỷ lệ %', 'Câu sai', 'Câu bỏ trống', 'Thời gian làm (giây)', 'Trạng thái',
    'Mã lần nộp', 'Thời điểm máy chủ nhận'],
  COLUMN_WIDTHS: [150, 200, 90, 85, 260, 150, 60, 60, 70, 75, 130, 70, 60, 60, 80, 220, 180, 120, 200, 200, 150],
  // Cột (1-based) theo HEADERS – dùng khi định dạng và tra trùng.
  COL: { SUBMITTED: 1, PCT: 15, WRONG: 16, BLANK: 17, ID: 20, RECEIVED: 21 },
  SKILLS: { reading: 'Reading', listening: 'Listening' },
  MODES: { practice: 'Luyện tập', test: 'Thi thử', retry: 'Luyện lại câu sai' },
  STATUS_SCORED: 'Đã chấm tự động (luyện tập)',
  EMPTY_LIST: 'Không có',
  HEADER_BG: '#CC0010',
  HEADER_COLOR: '#FFFFFF',
  TIME_ZONE: 'Asia/Ho_Chi_Minh',
  DATE_FORMAT: 'dd/MM/yyyy HH:mm:ss',
  PCT_FORMAT: '0.0%',
  MAX_BODY: 20000,          // ký tự JSON tối đa của một lần nộp
  NAME_MAX: 100,
  TITLE_MAX: 200,
  MAX_QUESTION_NUMBER: 60,
  MAX_TOTAL: 60,
  MAX_DURATION_SEC: 6 * 60 * 60,
  MAX_ATTEMPT_NO: 9999,
  LOCK_MS: 20000,
  MAX_PAST_MS: 60 * 24 * 60 * 60 * 1000,  // submittedAt quá cũ/quá xa tương lai (đồng hồ máy học sinh sai) → dùng giờ máy chủ
  MAX_FUTURE_MS: 10 * 60 * 1000
};

// ------------------------- CHẠY THỦ CÔNG (một lần, chạy lại vẫn an toàn) -------------------------

/**
 * Tạo các tab K1, K2, K3, K4, K5 và LISTENING A1-B2 nếu chưa có.
 *  - Tab chưa có: tạo ở CUỐI danh sách tab, ghi tiêu đề.
 *  - Tab đã có nhưng trống hoàn toàn: ghi tiêu đề.
 *  - Tab đã có đúng tiêu đề: giữ nguyên dữ liệu.
 *  - Tab trùng tên nhưng có dữ liệu khác cấu trúc: DỪNG ghi tab đó, báo lỗi rõ ràng; không xóa/đổi tên/ghi đè.
 * Không sửa tab cũ nào khác (TONG_HOP, DAP_AN…, TOEIC GEN 1–5).
 */
function setupIeltsListeningTabs() {
  var ss = getSpreadsheet_();
  var report = [], problems = [];
  var jobs = [];
  Object.keys(IELTS_SYNC.CLASS_TABS).forEach(function (k) {
    jobs.push({ name: IELTS_SYNC.CLASS_TABS[k], headers: IELTS_SYNC.HEADERS, widths: IELTS_SYNC.COLUMN_WIDTHS });
  });
  jobs.push({ name: LN_SYNC.TAB, headers: LN_SYNC.HEADERS, widths: LN_SYNC.COLUMN_WIDTHS });
  jobs.forEach(function (j) {
    try {
      var r = ieltsEnsureTab_(ss, j.name, j.headers, j.widths);
      report.push(j.name + ': ' + (r.created ? 'đã tạo mới' : r.initialized ? 'đã ghi tiêu đề vào tab trống' : 'đã có đúng cấu trúc, giữ nguyên dữ liệu'));
    } catch (err) {
      problems.push(j.name + ': ' + (err.userMessage || err.message));
    }
  });
  var msg = report.concat(problems.length ? ['--- CẦN XỬ LÝ (chưa thay đổi các tab này) ---'].concat(problems) : []).join('\n');
  Logger.log(msg);
  if (problems.length) throw new Error('Có tab trùng tên nhưng khác cấu trúc, chưa thay đổi các tab này:\n' + problems.join('\n'));
  return msg;
}

// ------------------------- NHẬN BÀI NỘP -------------------------

/** Gọi từ doPost khi payload.action === 'ielts_submit'. Luôn trả JSON. */
function handleIeltsSubmit_(payload) {
  var input;
  try {
    input = ieltsValidate_(payload);
  } catch (err) {
    return json_({ ok: false, retry: false, code: 'INVALID', message: err.userMessage || 'Dữ liệu kết quả không hợp lệ.' });
  }

  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(IELTS_SYNC.LOCK_MS);
  } catch (err) {
    return json_({ ok: false, retry: true, code: 'BUSY', message: 'Hệ thống đang bận, website sẽ tự gửi lại.' });
  }
  try {
    var ss = getSpreadsheet_();
    var sheet;
    try {
      sheet = ieltsEnsureTab_(ss, input.tab, IELTS_SYNC.HEADERS, IELTS_SYNC.COLUMN_WIDTHS).sheet;
    } catch (err) {
      if (err && err.userMessage) {
        console.error('ielts_submit SHEET_SCHEMA: ' + input.tab);
        return json_({ ok: false, retry: true, code: 'SHEET_SCHEMA', message: 'Tab của lớp chưa sẵn sàng. Giáo viên cần kiểm tra Google Sheets.' });
      }
      throw err;
    }
    // Tra trùng và ghi trong CÙNG một khóa: một attemptId chỉ có một dòng.
    if (ieltsFindId_(sheet, IELTS_SYNC.COL.ID, input.attemptId)) {
      return json_({ ok: true, attemptId: input.attemptId, duplicate: true });
    }
    var now = new Date();
    var row = [
      ieltsSheetDate_(ss, input.submittedAt),
      ieltsSafe_(input.name),
      input.classLabel,
      IELTS_SYNC.SKILLS[input.skill],
      ieltsSafe_(input.title),
      ieltsSafe_(input.code),
      input.book === null ? '' : input.book,
      input.test === null ? '' : input.test,
      input.section === null ? '' : input.section,
      input.passage === null ? '' : input.passage,
      IELTS_SYNC.MODES[input.mode],
      input.attemptNo === null ? '' : input.attemptNo,
      input.correct,
      input.total,
      input.correct / input.total,
      input.wrong.length ? input.wrong.join(', ') : IELTS_SYNC.EMPTY_LIST,
      input.blank.length ? input.blank.join(', ') : IELTS_SYNC.EMPTY_LIST,
      input.durationSec === null ? '' : input.durationSec,
      IELTS_SYNC.STATUS_SCORED,
      input.attemptId,
      ieltsSheetDate_(ss, now)
    ];
    ieltsAppendRow_(sheet, row, IELTS_SYNC.COL);
    return json_({ ok: true, attemptId: input.attemptId, duplicate: false });
  } catch (err) {
    // Không ghi họ tên hay dữ liệu học sinh vào log.
    console.error('ielts_submit WRITE_FAILED: ' + (err && err.message ? String(err.message).slice(0, 200) : 'unknown'));
    return json_({ ok: false, retry: true, code: 'WRITE_FAILED', message: 'Chưa lưu được kết quả, website sẽ tự gửi lại.' });
  } finally {
    lock.releaseLock();
  }
}

/** Kiểm tra và chuẩn hóa. Ném lỗi có userMessage nếu dữ liệu không hợp lệ. */
function ieltsValidate_(p) {
  var bad = ieltsBad_;
  if (!p || typeof p !== 'object' || Array.isArray(p)) bad('Dữ liệu kết quả không hợp lệ.');
  var size;
  try { size = JSON.stringify(p).length; } catch (e) { bad('Dữ liệu kết quả không hợp lệ.'); }
  if (size > IELTS_SYNC.MAX_BODY) bad('Dữ liệu gửi lên quá lớn.');

  var attemptId = p.attemptId;
  if (typeof attemptId !== 'string' || !/^[A-Za-z0-9_-]{8,64}$/.test(attemptId)) bad('Mã lần nộp không hợp lệ.');

  var name = ieltsCleanText_(p.name, IELTS_SYNC.NAME_MAX + 1);
  if (name.length < 2) bad('Thiếu họ và tên học sinh.');
  if (name.length > IELTS_SYNC.NAME_MAX) bad('Họ và tên quá dài.');

  var cls = ieltsClassKey_(p.classCode);
  if (!cls) bad('Lớp không hợp lệ (chỉ nhận IELTS K1 … IELTS K5).');

  var skill = typeof p.skill === 'string' ? p.skill.trim().toLowerCase() : '';
  if (!IELTS_SYNC.SKILLS.hasOwnProperty(skill)) bad('Kỹ năng không hợp lệ.');

  var mode = typeof p.mode === 'string' ? p.mode : '';
  if (!IELTS_SYNC.MODES.hasOwnProperty(mode)) bad('Chế độ làm bài không hợp lệ.');

  // Chỉ nhận bài ĐÃ CHẤM. Bài chờ chấm (needs_review…) không có điểm, không ghi thành 0.
  if (p.status !== undefined && p.status !== 'scored') bad('Bài chưa được chấm, không ghi điểm.');

  var code = skill === 'listening' ? p.testId : p.lessonId;
  if (typeof code !== 'string' || !/^[A-Za-z0-9_.-]{1,60}$/.test(code)) bad('Mã đề/bài không hợp lệ.');
  var title = ieltsCleanText_(skill === 'listening' ? p.title : p.lessonTitle, IELTS_SYNC.TITLE_MAX) || code;

  var book = ieltsOptInt_(p.book, 1, 99, 'Book');
  var test = ieltsOptInt_(p.test, 1, 9, 'Test');
  var section = ieltsOptInt_(p.section, 1, 4, 'Section');
  var passage = null;
  if (p.passage !== undefined && p.passage !== null && p.passage !== '') {
    var pm = /^(?:passage-)?([1-3])$/.exec(String(p.passage));
    if (!pm) bad('Passage không hợp lệ.');
    passage = Number(pm[1]);
  }
  if (skill === 'listening' && section === null) bad('Thiếu Section của bài Listening.');

  var attemptNo = ieltsOptInt_(p.attemptNo, 1, IELTS_SYNC.MAX_ATTEMPT_NO, 'Lần làm');
  if (!ieltsIsInt_(p.total) || p.total < 1 || p.total > IELTS_SYNC.MAX_TOTAL) bad('Tổng số câu không hợp lệ.');
  if (!ieltsIsInt_(p.correct) || p.correct < 0 || p.correct > p.total) bad('Số câu đúng không hợp lệ.');
  var wrong = ieltsNumberList_(p.wrongNumbers, 'câu sai');
  var blank = ieltsNumberList_(p.blankNumbers, 'câu bỏ trống');
  for (var i = 0; i < blank.length; i++) if (wrong.indexOf(blank[i]) !== -1) bad('Một câu không thể vừa sai vừa bỏ trống.');
  // Câu bỏ trống KHÔNG tính hai lần: đúng + sai + trống = tổng.
  if (p.correct + wrong.length + blank.length !== p.total) bad('Số câu đúng, sai, bỏ trống không khớp tổng số câu.');

  var durationSec = ieltsOptInt_(p.durationSec, 0, IELTS_SYNC.MAX_DURATION_SEC, 'Thời gian làm');
  var submittedAt = ieltsParseTime_(p.submittedAt);

  return {
    attemptId: attemptId, name: name, classKey: cls, classLabel: 'IELTS ' + cls, tab: IELTS_SYNC.CLASS_TABS[cls],
    skill: skill, mode: mode, code: code, title: title, book: book, test: test, section: section, passage: passage,
    attemptNo: attemptNo, correct: p.correct, total: p.total, wrong: wrong, blank: blank,
    durationSec: durationSec, submittedAt: submittedAt
  };
}

/** "IELTS K3", " ielts  k3 ", "K3" → "K3". K6, K10, rỗng, lạ → ''. */
function ieltsClassKey_(raw) {
  if (typeof raw !== 'string') return '';
  var s = raw.replace(/[\s\u00A0\u200B-\u200D\uFEFF]+/g, ' ').trim().toUpperCase();
  var m = /^(?:IELTS )?(K[1-9][0-9]*)$/.exec(s);
  if (!m) return '';
  return IELTS_SYNC.CLASS_TABS.hasOwnProperty(m[1]) ? m[1] : '';
}

// ------------------------- TIỆN ÍCH CHUNG CHO IELTS VÀ LISTENING A1–B2 -------------------------
// Tiền tố ielts… để không trùng hàm trong Code.gs / Toeic.gs (các file .gs dùng chung global scope).

function ieltsBad_(msg) { var e = new Error(msg); e.userMessage = msg; throw e; }
function ieltsIsInt_(v) { return typeof v === 'number' && isFinite(v) && Math.floor(v) === v; }

function ieltsOptInt_(v, min, max, label) {
  if (v === undefined || v === null || v === '') return null;
  if (!ieltsIsInt_(v) || v < min || v > max) ieltsBad_(label + ' không hợp lệ.');
  return v;
}

/** Danh sách số câu: số nguyên 1..MAX, tăng dần, không trùng. */
function ieltsNumberList_(v, label) {
  if (v === undefined || v === null) return [];
  if (!Array.isArray(v) || v.length > IELTS_SYNC.MAX_TOTAL) ieltsBad_('Danh sách ' + label + ' không hợp lệ.');
  for (var i = 0; i < v.length; i++) {
    if (!ieltsIsInt_(v[i]) || v[i] < 1 || v[i] > IELTS_SYNC.MAX_QUESTION_NUMBER) ieltsBad_('Danh sách ' + label + ' không hợp lệ.');
    if (i > 0 && v[i] <= v[i - 1]) ieltsBad_('Danh sách ' + label + ' phải tăng dần và không trùng.');
  }
  return v.slice();
}

/** Chuỗi văn bản: NFC, bỏ ký tự điều khiển/ẩn, gộp khoảng trắng, cắt độ dài. Không phải chuỗi → ''. */
function ieltsCleanText_(v, max) {
  if (typeof v !== 'string') return '';
  var s = v.normalize ? v.normalize('NFC') : v;
  s = s.replace(/[\u0000-\u001F\u007F-\u009F\u200B-\u200F\u2028-\u202E\u2060-\u206F\uFEFF]/g, ' ').replace(/\s+/g, ' ').trim();
  return s.slice(0, max);
}

/** Thời điểm nộp ISO hợp lệ. Lệch quá xa giờ máy chủ thì dùng giờ máy chủ. */
function ieltsParseTime_(v) {
  if (typeof v !== 'string' || v.length > 40) ieltsBad_('Thời điểm nộp bài không hợp lệ.');
  var t = new Date(v);
  if (isNaN(t.getTime())) ieltsBad_('Thời điểm nộp bài không hợp lệ.');
  var now = Date.now();
  if (t.getTime() > now + IELTS_SYNC.MAX_FUTURE_MS || t.getTime() < now - IELTS_SYNC.MAX_PAST_MS) t = new Date(now);
  return t;
}

/** Chặn công thức: chuỗi bắt đầu bằng = + - @ (kể cả sau khoảng trắng) hoặc tab/CR được ghi như văn bản. */
function ieltsSafe_(v) {
  var s = String(v === null || v === undefined ? '' : v);
  return /^[\s]*[=+\-@]/.test(s) || /^[\t\r\n]/.test(s) ? "'" + s : s;
}

/**
 * Giá trị Date hiển thị đúng giờ Việt Nam (dd/MM/yyyy HH:mm:ss) kể cả khi múi giờ của file Sheets khác GMT+7.
 * Không thay đổi múi giờ chung của bảng tính.
 */
function ieltsSheetDate_(ss, date) {
  var fmt = 'yyyy-MM-dd HH:mm:ss';
  var vn = Utilities.formatDate(date, IELTS_SYNC.TIME_ZONE, fmt);
  return Utilities.parseDate(vn, ss.getSpreadsheetTimeZone() || IELTS_SYNC.TIME_ZONE, fmt);
}

function ieltsHeadersMatch_(sheet, headers) {
  var n = headers.length;
  if (sheet.getLastColumn() < n) return false;
  var row = sheet.getRange(1, 1, 1, n).getDisplayValues()[0];
  for (var i = 0; i < n; i++) if (String(row[i]).trim() !== headers[i]) return false;
  return true;
}

/**
 * Bảo đảm tab có đúng tiêu đề. Trả về {sheet, created, initialized}.
 * Chỉ tạo tab còn thiếu hoặc ghi tiêu đề vào tab TRỐNG HOÀN TOÀN. Tab khác cấu trúc → ném lỗi (userMessage), không sửa gì.
 */
function ieltsEnsureTab_(ss, name, headers, widths) {
  var sheet = ss.getSheetByName(name);
  var created = false, initialized = false;
  if (sheet && ieltsHeadersMatch_(sheet, headers)) return { sheet: sheet, created: false, initialized: false };
  if (!sheet) {
    sheet = ss.insertSheet(name, ss.getNumSheets());
    created = true;
  } else if (sheet.getLastRow() === 0 && sheet.getLastColumn() === 0) {
    initialized = true;
  } else {
    var e = new Error('Tab "' + name + '" đã có dữ liệu nhưng tiêu đề không đúng cấu trúc (cần: ' + headers.join(' | ') +
      '). Không ghi vào tab này. Hãy tự đổi tên tab cũ (sau khi kiểm tra dữ liệu) rồi chạy lại setupIeltsListeningTabs.');
    e.userMessage = e.message;
    throw e;
  }
  var n = headers.length;
  sheet.getRange(1, 1, 1, n).setValues([headers]).setFontWeight('bold').setBackground(IELTS_SYNC.HEADER_BG)
    .setFontColor(IELTS_SYNC.HEADER_COLOR).setVerticalAlignment('middle');
  for (var c = 0; c < n && c < widths.length; c++) sheet.setColumnWidth(c + 1, widths[c]);
  if (sheet.getFrozenRows() < 1) sheet.setFrozenRows(1);
  return { sheet: sheet, created: created, initialized: initialized };
}

/** true nếu id có trong cột col (so khớp CHÍNH XÁC cả ô, phân biệt hoa thường). */
function ieltsFindId_(sheet, col, id) {
  var last = sheet.getLastRow();
  if (last < 2) return false;
  return !!sheet.getRange(2, col, last - 1, 1).createTextFinder(id).matchEntireCell(true).matchCase(true).findNext();
}

/**
 * Thêm MỘT dòng ngay dưới dòng cuối (không ghi đè). cols: {SUBMITTED, RECEIVED, PCT, ID, WRONG, BLANK, TEXT[]}.
 * Định dạng ngày giờ / phần trăm / văn bản đặt cho đúng các ô của dòng mới (không đổi định dạng cả cột).
 */
function ieltsAppendRow_(sheet, values, cols) {
  var row = sheet.getLastRow() + 1;
  if (row > sheet.getMaxRows()) sheet.insertRowsAfter(sheet.getMaxRows(), 200);
  sheet.getRange(row, cols.SUBMITTED).setNumberFormat(IELTS_SYNC.DATE_FORMAT);
  sheet.getRange(row, cols.RECEIVED).setNumberFormat(IELTS_SYNC.DATE_FORMAT);
  sheet.getRange(row, cols.PCT).setNumberFormat(IELTS_SYNC.PCT_FORMAT);
  [cols.WRONG, cols.BLANK, cols.ID].concat(cols.TEXT || []).forEach(function (c) { sheet.getRange(row, c).setNumberFormat('@'); });
  sheet.getRange(row, 1, 1, values.length).setValues([values]);
  SpreadsheetApp.flush();
  return row;
}
