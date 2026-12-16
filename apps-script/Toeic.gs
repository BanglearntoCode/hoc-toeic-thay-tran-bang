/**
 * KHÓA LUYỆN ĐỀ TOEIC – LƯU KẾT QUẢ VÀO GOOGLE SHEETS
 * ====================================================
 * File này thêm vào CÙNG dự án Apps Script đang chạy (cạnh Code.gs). Không tạo dự án mới,
 * không tạo Spreadsheet mới, không đổi URL Web App.
 *
 * Website đã chấm điểm TOEIC ở trình duyệt; máy chủ CHỈ KIỂM TRA và GHI một dòng tóm tắt
 * vào tab của lớp (TOEIC GEN 1 … TOEIC GEN 5). Không có đáp án TOEIC trên Sheets, không có API đọc dữ liệu.
 *
 * Code.gs chỉ cần thêm MỘT dòng trong doPost, ngay sau dòng xử lý submit_lesson:
 *   if (payload && payload.action === 'submit_toeic') return handleToeicSubmit_(payload);
 *
 * An toàn dữ liệu: file này KHÔNG dùng clear(), clearContents(), deleteSheet(), deleteRows()
 * và không đụng tới TONG_HOP, DAP_AN, DAP_AN_12_THI hay bất kỳ tab nào khác ngoài 5 tab TOEIC GEN.
 *
 * Hướng dẫn từng bước: docs/HUONG-DAN-GOOGLE-SHEETS-TOEIC.md
 */

var TOEIC = {
  COURSE_ID: 'KHOA_LUYEN_DE_TOEIC',
  // Mỗi lớp = một tab cùng tên. Phải khớp với TOEIC_CLASSES trong assets/js/config.js.
  CLASSES: ['TOEIC GEN 1', 'TOEIC GEN 2', 'TOEIC GEN 3', 'TOEIC GEN 4', 'TOEIC GEN 5'],
  HEADERS: ['Thời điểm nộp bài', 'Họ và tên', 'Lớp', 'Đề đã làm', 'Số câu đúng', 'Các câu sai', 'submissionId'],
  COLUMN_WIDTHS: [165, 230, 120, 140, 110, 280, 120],
  HEADER_BG: '#CC0010',          // màu đỏ thương hiệu của website
  HEADER_COLOR: '#FFFFFF',
  TIME_ZONE: 'Asia/Ho_Chi_Minh', // GMT+7
  DATE_FORMAT: 'dd/MM/yyyy HH:mm:ss',
  NAME_MAX: 100,
  MAX_QUESTIONS: 200,
  MAX_TEST_NUMBER: 99,
  LOCK_MS: 10000,
  // submittedAt lệch quá xa giờ máy chủ (đồng hồ máy học sinh sai) thì dùng giờ máy chủ thay thế.
  MAX_PAST_MS: 60 * 24 * 60 * 60 * 1000,
  MAX_FUTURE_MS: 10 * 60 * 1000,
  EMPTY_WRONG: 'Không có'
};

// ------------------------- CHẠY MỘT LẦN -------------------------

/**
 * Tạo 5 tab TOEIC GEN 1 … TOEIC GEN 5 (nếu chưa có) với tiêu đề và định dạng chuẩn.
 * Chạy lại nhiều lần vẫn an toàn: tab đã đúng cấu trúc được giữ nguyên dữ liệu;
 * tab trùng tên nhưng khác cấu trúc được BÁO LỖI, không bị sửa hay xóa.
 */
function setupToeicSheets() {
  var ss = toeicSpreadsheet_();
  var report = [];
  var problems = [];
  TOEIC.CLASSES.forEach(function (name) {
    try {
      var r = ensureToeicSheet_(ss, name);
      report.push(name + ': ' + (r.created ? 'đã tạo mới' : r.initialized ? 'đã ghi tiêu đề vào tab trống' : 'đã có, giữ nguyên dữ liệu'));
    } catch (err) {
      problems.push(name + ': ' + err.message);
    }
  });
  var msg = report.concat(problems.length ? ['--- CẦN XỬ LÝ ---'].concat(problems) : []).join('\n');
  Logger.log(msg);
  if (problems.length) throw new Error('Có tab không tương thích, chưa thay đổi các tab này:\n' + problems.join('\n'));
  return msg;
}

// ------------------------- NHẬN BÀI NỘP -------------------------

/** Gọi từ doPost khi payload.action === 'submit_toeic'. Luôn trả JSON. */
function handleToeicSubmit_(payload) {
  var input;
  try {
    input = validateToeicSubmission_(payload);
  } catch (err) {
    return toeicJson_({ ok: false, error: 'INVALID', code: 'INVALID', message: err.userMessage || 'Dữ liệu kết quả không hợp lệ.' });
  }

  var lock = LockService.getScriptLock();
  if (!lock.tryLock(TOEIC.LOCK_MS)) {
    return toeicJson_({ ok: false, error: 'BUSY', code: 'BUSY', message: 'Hệ thống đang bận, vui lòng gửi lại sau.' });
  }
  try {
    var ss = toeicSpreadsheet_();
    var sheet = getToeicSheet_(ss, input.className);
    // Kiểm tra trùng và ghi nằm trong CÙNG một khóa để không có hai dòng cho một submissionId.
    if (findToeicSubmission_(sheet, input.submissionId)) {
      return toeicJson_({ ok: true, submissionId: input.submissionId, duplicate: true });
    }
    saveToeicSubmission_(ss, sheet, input);
    return toeicJson_({ ok: true, submissionId: input.submissionId, duplicate: false });
  } catch (err) {
    // Không ghi họ tên hay dữ liệu học sinh vào log.
    console.error('submit_toeic WRITE_FAILED: ' + (err && err.message ? String(err.message).slice(0, 200) : 'unknown'));
    return toeicJson_({ ok: false, error: 'WRITE_FAILED', code: 'WRITE_FAILED', message: 'Không thể lưu kết quả.' });
  } finally {
    lock.releaseLock();
  }
}

/** Kiểm tra toàn bộ dữ liệu gửi lên. Ném lỗi (userMessage) nếu không hợp lệ. Trả về dữ liệu đã chuẩn hóa. */
function validateToeicSubmission_(p) {
  function bad(msg) { var e = new Error(msg); e.userMessage = msg; throw e; }
  function isInt(v) { return typeof v === 'number' && isFinite(v) && Math.floor(v) === v; }
  if (!p || typeof p !== 'object') bad('Dữ liệu kết quả không hợp lệ.');
  if (p.courseId !== TOEIC.COURSE_ID) bad('Sai mã khóa học.');

  var id = p.submissionId;
  if (typeof id !== 'string' || !/^[A-Za-z0-9-]{8,64}$/.test(id)) bad('Mã bài nộp không hợp lệ.');

  if (typeof p.studentName !== 'string') bad('Thiếu họ và tên.');
  var name = p.studentName;
  if (name.normalize) name = name.normalize('NFC');
  name = name.replace(/[\u0000-\u001F\u007F-\u009F\u200B-\u200F\u2028-\u202E\u2060-\u206F\uFEFF]/g, ' ').replace(/\s+/g, ' ').trim();
  if (!name) bad('Thiếu họ và tên.');
  if (name.length > TOEIC.NAME_MAX) bad('Họ và tên quá dài.');

  if (TOEIC.CLASSES.indexOf(p.className) === -1) bad('Lớp không hợp lệ.');
  if (!isInt(p.part) || p.part < 1 || p.part > 7) bad('Part không hợp lệ.');
  if (!isInt(p.testNumber) || p.testNumber < 1 || p.testNumber > TOEIC.MAX_TEST_NUMBER) bad('Số đề không hợp lệ.');
  if (!isInt(p.totalQuestions) || p.totalQuestions < 1 || p.totalQuestions > TOEIC.MAX_QUESTIONS) bad('Tổng số câu không hợp lệ.');
  if (!isInt(p.correctCount) || p.correctCount < 0 || p.correctCount > p.totalQuestions) bad('Số câu đúng không hợp lệ.');

  var wrong = p.wrongQuestions;
  if (!Array.isArray(wrong)) bad('Danh sách câu sai không hợp lệ.');
  for (var i = 0; i < wrong.length; i++) {
    if (!isInt(wrong[i]) || wrong[i] < 1 || wrong[i] > TOEIC.MAX_QUESTIONS) bad('Danh sách câu sai không hợp lệ.');
    if (i > 0 && wrong[i] <= wrong[i - 1]) bad('Danh sách câu sai phải tăng dần và không trùng.');
  }
  // Câu bỏ trống được website tính là câu sai, nên: đúng + sai = tổng số câu tính điểm.
  if (p.correctCount + wrong.length !== p.totalQuestions) bad('Số câu đúng và danh sách câu sai không khớp tổng số câu.');

  if (typeof p.submittedAt !== 'string' || p.submittedAt.length > 40) bad('Thời điểm nộp bài không hợp lệ.');
  var t = new Date(p.submittedAt);
  if (isNaN(t.getTime())) bad('Thời điểm nộp bài không hợp lệ.');
  var now = Date.now();
  if (t.getTime() > now + TOEIC.MAX_FUTURE_MS || t.getTime() < now - TOEIC.MAX_PAST_MS) t = new Date(now);

  return {
    submissionId: id,
    studentName: name,
    className: p.className,
    part: p.part,
    testNumber: p.testNumber,
    correctCount: p.correctCount,
    totalQuestions: p.totalQuestions,
    wrongQuestions: wrong.slice(),
    submittedAt: t
  };
}

// ------------------------- TAB CỦA LỚP -------------------------

/** Lấy tab của lớp; nếu chưa có thì tạo đúng cấu trúc. Tab sai cấu trúc → lỗi (không sửa). */
function getToeicSheet_(ss, className) {
  if (TOEIC.CLASSES.indexOf(className) === -1) throw new Error('Lớp không có trong danh sách TOEIC.');
  var sheet = ss.getSheetByName(className);
  if (sheet && toeicHeadersMatch_(sheet)) return sheet;
  return ensureToeicSheet_(ss, className).sheet;
}

/**
 * Bảo đảm tab tồn tại với tiêu đề chuẩn. Trả về {sheet, created, initialized}.
 *  - Chưa có tab: tạo ở CUỐI danh sách tab, ghi tiêu đề và định dạng.
 *  - Tab trống hoàn toàn: ghi tiêu đề và định dạng.
 *  - Tab có đúng tiêu đề: giữ nguyên dữ liệu, chỉ bổ sung định dạng còn thiếu.
 *  - Tab khác cấu trúc: ném lỗi, KHÔNG sửa gì.
 */
function ensureToeicSheet_(ss, name) {
  var sheet = ss.getSheetByName(name);
  var created = false, initialized = false;
  if (!sheet) {
    sheet = ss.insertSheet(name, ss.getNumSheets());
    created = true;
  } else if (!toeicHeadersMatch_(sheet)) {
    if (sheet.getLastRow() === 0 && sheet.getLastColumn() === 0) {
      initialized = true;
    } else {
      throw new Error('Tab "' + name + '" đã có dữ liệu nhưng tiêu đề không đúng cấu trúc TOEIC (cần: ' +
        TOEIC.HEADERS.join(' | ') + '). Hãy đổi tên tab cũ rồi chạy lại setupToeicSheets.');
    }
  }
  var n = TOEIC.HEADERS.length;
  if (created || initialized) {
    sheet.getRange(1, 1, 1, n).setValues([TOEIC.HEADERS]);
    for (var c = 0; c < n; c++) sheet.setColumnWidth(c + 1, TOEIC.COLUMN_WIDTHS[c]);
  }
  sheet.getRange(1, 1, 1, n).setFontWeight('bold').setBackground(TOEIC.HEADER_BG).setFontColor(TOEIC.HEADER_COLOR)
    .setVerticalAlignment('middle');
  if (sheet.getFrozenRows() < 1) sheet.setFrozenRows(1);
  var rows = sheet.getMaxRows();
  if (rows > 1) {
    sheet.getRange(2, 1, rows - 1, 1).setNumberFormat(TOEIC.DATE_FORMAT);
    sheet.getRange(2, 5, rows - 1, 3).setNumberFormat('@');  // E, F, G là văn bản (8/10 không thành ngày)
    sheet.getRange(2, 6, rows - 1, 1).setWrap(true);
  }
  if (!sheet.getFilter()) sheet.getRange(1, 1, Math.max(rows, 2), n).createFilter();
  sheet.hideColumns(7); // cột G: submissionId (ẩn, dùng chống ghi trùng)
  return { sheet: sheet, created: created, initialized: initialized };
}

function toeicHeadersMatch_(sheet) {
  var n = TOEIC.HEADERS.length;
  if (sheet.getLastColumn() < n) return false;
  var row = sheet.getRange(1, 1, 1, n).getDisplayValues()[0];
  for (var i = 0; i < n; i++) if (String(row[i]).trim() !== TOEIC.HEADERS[i]) return false;
  return true;
}

/** true nếu submissionId đã có trong cột G của tab. */
function findToeicSubmission_(sheet, submissionId) {
  var last = sheet.getLastRow();
  if (last < 2) return false;
  var found = sheet.getRange(2, 7, last - 1, 1).createTextFinder(submissionId).matchEntireCell(true).matchCase(true).findNext();
  return !!found;
}

/** Ghi một dòng mới ngay dưới dòng cuối (không ghi đè dòng cũ). */
function saveToeicSubmission_(ss, sheet, input) {
  var row = sheet.getLastRow() + 1;
  var maxRows = sheet.getMaxRows();
  if (row > maxRows) {
    sheet.insertRowsAfter(maxRows, 500);
  } else if (row === maxRows) {
    sheet.insertRowsBefore(maxRows, 500); // chèn trong vùng lọc để bộ lọc tự mở rộng
  }
  var range = sheet.getRange(row, 1, 1, TOEIC.HEADERS.length);
  // A: ngày giờ; E, F, G: văn bản thuần (để "8/10" không bị hiểu là ngày). B–D giữ định dạng tự động,
  // họ tên bắt đầu bằng = + - @ được thêm dấu ' phía trước (cùng cách với Code.gs) nên không thành công thức.
  sheet.getRange(row, 1).setNumberFormat(TOEIC.DATE_FORMAT);
  sheet.getRange(row, 5, 1, 3).setNumberFormat('@');
  range.setValues([[
    toeicSheetDate_(ss, input.submittedAt),
    toeicSafe_(input.studentName),
    input.className,
    'Part ' + input.part + ' - Test ' + (input.testNumber < 10 ? '0' : '') + input.testNumber,
    input.correctCount + '/' + input.totalQuestions,
    input.wrongQuestions.length ? input.wrongQuestions.join(', ') : TOEIC.EMPTY_WRONG,
    input.submissionId
  ]]);
  sheet.getRange(row, 6).setWrap(true);
  SpreadsheetApp.flush();
}

// ------------------------- TIỆN ÍCH RIÊNG CỦA TOEIC -------------------------
// Đặt tên riêng (tiền tố toeic) để không phụ thuộc hay trùng với hàm trong Code.gs.

/** Cùng cách chọn Spreadsheet với Code.gs: Script Property SPREADSHEET_ID, nếu không có thì file đang gắn. */
function toeicSpreadsheet_() {
  var id = PropertiesService.getScriptProperties().getProperty('SPREADSHEET_ID');
  if (id) return SpreadsheetApp.openById(id.trim());
  var active = SpreadsheetApp.getActiveSpreadsheet();
  if (!active) throw new Error('Chưa cấu hình SPREADSHEET_ID trong Script Properties.');
  return active;
}

/**
 * Giá trị Date để ô hiển thị đúng giờ Việt Nam (GMT+7) với định dạng dd/MM/yyyy HH:mm:ss,
 * kể cả khi múi giờ của file Sheets không phải GMT+7.
 */
function toeicSheetDate_(ss, date) {
  var fmt = 'yyyy-MM-dd HH:mm:ss';
  var vn = Utilities.formatDate(date, TOEIC.TIME_ZONE, fmt);
  return Utilities.parseDate(vn, ss.getSpreadsheetTimeZone() || TOEIC.TIME_ZONE, fmt);
}

/** Chặn công thức: nội dung bắt đầu bằng = + - @ (hoặc tab/CR) được ghi như văn bản. */
function toeicSafe_(v) {
  var s = String(v === null || v === undefined ? '' : v);
  return /^[=+\-@\t\r]/.test(s) ? "'" + s : s;
}

function toeicJson_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
