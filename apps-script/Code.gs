/**
 * BACKEND NHẬN BÀI NỘP – HỌC TOEIC CÙNG THẦY TRẦN BẰNG
 * =====================================================
 * Google Apps Script Web App. Chỉ NHẬN bài nộp và ghi vào Google Spreadsheet.
 * Không có chức năng đọc/trả dữ liệu spreadsheet cho học sinh.
 *
 * Cấu hình (Project Settings → Script Properties):
 *   SPREADSHEET_ID   ID của Google Spreadsheet của giáo viên.
 *                    Có thể bỏ trống nếu script được tạo từ chính spreadsheet đó
 *                    (Tiện ích mở rộng → Apps Script).
 *
 * Hướng dẫn đầy đủ: docs/HUONG-DAN-GOOGLE-SHEETS.md
 */

// ------------------------- CẤU HÌNH -------------------------
var CONFIG = {
  SUMMARY_SHEET: 'TONG_HOP',
  ANSWER_SHEET: 'DAP_AN',
  // Phải khớp với SITE_CONFIG.CLASSES trong assets/js/config.js
  ALLOWED_CLASSES: ['TOEIC GEN 1', 'TOEIC GEN 2', 'IELTS K1', 'IELTS K2', 'IELTS K3', 'IELTS K4', 'IELTS K5', 'FOUNDATION'],
  MAX_QUESTIONS: { A: 50, B: 50, C: 20 },
  MAX_LENGTH: { A: 1, B: 200, C: 1000 },
  MAX_NAME_LENGTH: 100,
  MAX_TITLE_LENGTH: 200,
  MAX_QUESTION_TEXT: 1000,
  TOPIC_ID_PATTERN: /^grammar-(0[1-9]|1[0-9]|2[0-5])$/,
  // true: trả điểm tự động về cho học sinh xem sau khi nộp. Mặc định không trả.
  RETURN_SCORE_TO_STUDENT: false
};

var SUMMARY_HEADERS = [
  'Mã bài nộp', 'Thời gian nộp', 'Họ và tên học sinh', 'Lớp', 'Mã chuyên đề', 'Tên chuyên đề',
  'Tổng số câu đã trả lời', 'Điểm trắc nghiệm', 'Điểm phần tự điền', 'Trạng thái chấm phần dịch',
  'Tên sheet chi tiết', 'Trạng thái ghi nhận bài nộp', 'Mã kỹ thuật (không sửa)'
];
var ANSWER_HEADERS = ['Mã chuyên đề', 'Mã câu', 'Đáp án', 'Ghi chú'];
var DETAIL_HEADERS = ['Phần', 'Mã câu', 'Nội dung câu hỏi', 'Câu trả lời của học sinh', 'Đáp án đúng', 'Kết quả chấm tự động', 'Ghi chú chấm bài'];
var PART_NAMES = { A: 'A – Trắc nghiệm', B: 'B – Tự điền', C: 'C – Dịch Việt-Anh' };

// ------------------------- ENDPOINTS -------------------------

/** Kiểm tra Web App đang chạy. Không trả bất kỳ dữ liệu nào. */
function doGet() {
  return json_({ ok: true, service: 'hoc-toeic-submit', message: 'Web App đang hoạt động. Chỉ nhận bài nộp qua POST.' });
}

function doPost(e) {
  var payload;
  try {
    payload = JSON.parse((e && e.postData && e.postData.contents) || '');
  } catch (err) {
    return fail_('BAD_JSON', 'Dữ liệu gửi lên không hợp lệ.');
  }

  var input;
  try {
    input = validate_(payload);
  } catch (err) {
    return fail_('INVALID', err.message);
  }

  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(25000);
  } catch (err) {
    return fail_('BUSY', 'Hệ thống đang bận, em vui lòng bấm "Nộp lại" sau vài giây.');
  }

  var detailSheet = null;
  try {
    var ss = getSpreadsheet_();
    var summary = ensureSheet_(ss, CONFIG.SUMMARY_SHEET, SUMMARY_HEADERS);

    // Chống nộp trùng: cùng một mã kỹ thuật thì trả lại kết quả đã ghi.
    var existing = findSubmission_(summary, input.submissionId);
    if (existing) {
      return json_({ ok: true, duplicate: true, submissionId: input.submissionId, submissionCode: existing.code, receivedAt: existing.time });
    }

    var now = new Date();
    var code = input.submissionId.replace(/-/g, '').slice(0, 8).toUpperCase();
    var grading = grade_(ss, input);

    detailSheet = ss.insertSheet(uniqueSheetName_(ss, buildSheetName_(now, input, code)));
    writeDetail_(detailSheet, now, code, input, grading);

    summary.appendRow([
      code,
      now,
      safe_(input.name),
      safe_(input.className),
      input.topicId,
      safe_(input.topicTitle),
      grading.answeredCount + '/' + grading.totalCount,
      grading.scoreA,
      grading.scoreB,
      grading.statusC,
      detailSheet.getName(),
      'Đã ghi nhận',
      input.submissionId
    ]);
    SpreadsheetApp.flush();

    var res = { ok: true, submissionId: input.submissionId, submissionCode: code, receivedAt: now.toISOString() };
    if (CONFIG.RETURN_SCORE_TO_STUDENT) { res.scoreA = grading.scoreA; res.scoreB = grading.scoreB; }
    return json_(res);
  } catch (err) {
    console.error('Lỗi ghi bài nộp: ' + (err && err.stack || err));
    // Dọn sheet chi tiết dở dang để lần nộp lại không bị thừa
    try { if (detailSheet) detailSheet.getParent().deleteSheet(detailSheet); } catch (e2) {}
    return fail_('WRITE_FAILED', 'Hệ thống chưa ghi được bài nộp. Em vui lòng bấm "Nộp lại" hoặc báo giáo viên.');
  } finally {
    lock.releaseLock();
  }
}

// ------------------------- KIỂM TRA DỮ LIỆU -------------------------

function validate_(p) {
  if (!p || typeof p !== 'object' || p.action !== 'submit') throw new Error('Yêu cầu không hợp lệ.');

  var submissionId = String(p.submissionId || '');
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(submissionId)) throw new Error('Mã bài nộp không hợp lệ.');

  var topicId = String(p.topicId || '');
  if (!CONFIG.TOPIC_ID_PATTERN.test(topicId)) throw new Error('Mã chuyên đề không hợp lệ.');

  var student = p.student || {};
  var name = clean_(student.name, CONFIG.MAX_NAME_LENGTH);
  if (name.length < 2) throw new Error('Thiếu họ và tên học sinh.');
  if (/[<>{}\[\]\\=]/.test(name)) throw new Error('Họ và tên chứa ký tự không hợp lệ.');

  var className = String(student.className || '');
  if (CONFIG.ALLOWED_CLASSES.indexOf(className) === -1) throw new Error('Lớp không hợp lệ.');

  var answers = { A: {}, B: {}, C: {} };
  var questions = {};
  var src = p.answers || {};
  var qsrc = p.questions || {};
  ['A', 'B', 'C'].forEach(function (part) {
    var obj = src[part] || {};
    if (typeof obj !== 'object') throw new Error('Dữ liệu câu trả lời không hợp lệ.');
    var ids = Object.keys(obj);
    if (ids.length > CONFIG.MAX_QUESTIONS[part]) throw new Error('Số câu phần ' + part + ' vượt quá giới hạn.');
    ids.forEach(function (id) {
      if (!new RegExp('^' + part + '\\d{2,3}$').test(id)) throw new Error('Mã câu không hợp lệ: ' + id);
      var v = clean_(obj[id], CONFIG.MAX_LENGTH[part]);
      if (part === 'A' && v && !/^[ABCD]$/.test(v)) throw new Error('Đáp án trắc nghiệm không hợp lệ.');
      answers[part][id] = v;
      questions[id] = clean_(qsrc[id], CONFIG.MAX_QUESTION_TEXT);
    });
  });
  var total = Object.keys(answers.A).length + Object.keys(answers.B).length + Object.keys(answers.C).length;
  if (total === 0) throw new Error('Bài nộp không có câu hỏi nào.');

  return {
    submissionId: submissionId.toLowerCase(),
    topicId: topicId,
    topicTitle: clean_(p.topicTitle, CONFIG.MAX_TITLE_LENGTH) || topicId,
    name: name,
    className: className,
    answers: answers,
    questions: questions,
    flagged: Array.isArray(p.flagged) ? p.flagged.filter(function (x) { return /^[ABC]\d{2,3}$/.test(x); }).slice(0, 120) : []
  };
}

/** Chuẩn hóa chuỗi: bỏ ký tự điều khiển, gộp khoảng trắng, cắt độ dài. */
function clean_(v, max) {
  if (v === null || v === undefined) return '';
  return String(v).replace(/[\u0000-\u001F\u007F]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
}

/** Chặn chèn công thức vào spreadsheet (=, +, -, @). */
function safe_(v) {
  var s = String(v === null || v === undefined ? '' : v);
  return /^[=+\-@]/.test(s) ? "'" + s : s;
}

// ------------------------- CHẤM ĐIỂM -------------------------

/** So sánh đáp án: không phân biệt hoa/thường, bỏ khoảng trắng thừa. */
function normalizeAnswer_(s) {
  return String(s || '').replace(/[‘’ʼ]/g, "'").replace(/\s+/g, ' ').trim().toLowerCase();
}

/** Đọc đáp án của một chuyên đề từ sheet DAP_AN: { A01: ['B'], B01: ['watches', 'watch'] } */
function loadAnswerKey_(ss, topicId) {
  var sheet = ss.getSheetByName(CONFIG.ANSWER_SHEET);
  var key = {};
  if (!sheet || sheet.getLastRow() < 2) return key;
  var rows = sheet.getRange(2, 1, sheet.getLastRow() - 1, 3).getDisplayValues();
  rows.forEach(function (r) {
    if (String(r[0]).trim() !== topicId) return;
    var qid = String(r[1]).trim().toUpperCase();
    var accepted = String(r[2]).split('|').map(function (x) { return x.trim(); }).filter(String);
    if (qid && accepted.length) key[qid] = accepted;
  });
  return key;
}

function grade_(ss, input) {
  var key = loadAnswerKey_(ss, input.topicId);
  var rows = [];
  var stats = { A: { correct: 0, keyed: 0 }, B: { correct: 0, keyed: 0 } };
  var answered = 0, total = 0;

  ['A', 'B', 'C'].forEach(function (part) {
    Object.keys(input.answers[part]).sort().forEach(function (qid) {
      var ans = input.answers[part][qid];
      total++;
      if (ans) answered++;
      var accepted = key[qid] || null;
      var correctText = '', result = '';
      if (part === 'C') {
        correctText = accepted ? accepted.join(' | ') : '';
        result = 'Chờ giáo viên chấm';
      } else if (accepted) {
        correctText = accepted.join(' | ');
        stats[part].keyed++;
        var ok = ans && accepted.some(function (a) {
          return part === 'A' ? a.toUpperCase() === ans : normalizeAnswer_(a) === normalizeAnswer_(ans);
        });
        if (ok) stats[part].correct++;
        result = !ans ? 'Bỏ trống' : (ok ? 'Đúng' : 'Sai');
      } else {
        result = 'Chưa có đáp án';
      }
      rows.push([PART_NAMES[part], qid, input.questions[qid] || '', ans, correctText, result,
        input.flagged.indexOf(qid) !== -1 ? 'HS đánh dấu "Chưa chắc"' : '']);
    });
  });

  function score(part) {
    var n = Object.keys(input.answers[part]).length;
    if (!n) return 'Không có';
    if (!stats[part].keyed) return 'Chưa có đáp án';
    return stats[part].correct + '/' + stats[part].keyed;
  }
  return {
    rows: rows,
    answeredCount: answered,
    totalCount: total,
    scoreA: score('A'),
    scoreB: score('B'),
    statusC: Object.keys(input.answers.C).length ? 'Chờ chấm' : 'Không có'
  };
}

// ------------------------- GHI SPREADSHEET -------------------------

function getSpreadsheet_() {
  var id = PropertiesService.getScriptProperties().getProperty('SPREADSHEET_ID');
  if (id) return SpreadsheetApp.openById(id.trim());
  var active = SpreadsheetApp.getActiveSpreadsheet();
  if (!active) throw new Error('Chưa cấu hình SPREADSHEET_ID trong Script Properties.');
  return active;
}

function ensureSheet_(ss, name, headers) {
  var sheet = ss.getSheetByName(name);
  if (!sheet) {
    sheet = ss.insertSheet(name, 0);
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]).setFontWeight('bold').setBackground('#d32f2f').setFontColor('#ffffff');
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function findSubmission_(summary, submissionId) {
  var last = summary.getLastRow();
  if (last < 2) return null;
  var col = SUMMARY_HEADERS.length;
  var found = summary.getRange(2, col, last - 1, 1).createTextFinder(submissionId).matchEntireCell(true).findNext();
  if (!found) return null;
  var row = summary.getRange(found.getRow(), 1, 1, 2).getValues()[0];
  return { code: row[0], time: row[1] instanceof Date ? row[1].toISOString() : String(row[1]) };
}

/** Bỏ dấu tiếng Việt, viết hoa, chỉ giữ A-Z 0-9 và _. */
function slug_(s) {
  return String(s || '')
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/đ/g, 'd').replace(/Đ/g, 'D')
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

/** Ví dụ: 20261209_TOEIC_GEN1_NGUYEN_VAN_A_GR01_ID1A2B3C4D */
function buildSheetName_(date, input, code) {
  var day = Utilities.formatDate(date, Session.getScriptTimeZone() || 'Asia/Ho_Chi_Minh', 'yyyyMMdd');
  var cls = slug_(input.className).replace(/_(\d+)$/, '$1'); // TOEIC GEN 1 -> TOEIC_GEN1
  var gr = 'GR' + input.topicId.replace('grammar-', '');
  var name = slug_(input.name).slice(0, 40);
  return [day, cls, name, gr, 'ID' + code].filter(String).join('_').slice(0, 95);
}

function uniqueSheetName_(ss, base) {
  var name = base, i = 2;
  while (ss.getSheetByName(name)) { name = base + '_' + i; i++; }
  return name;
}

function writeDetail_(sheet, now, code, input, grading) {
  var info = [
    ['THÔNG TIN BÀI NỘP', ''],
    ['Mã bài nộp', code],
    ['Thời gian nộp', now],
    ['Họ và tên', safe_(input.name)],
    ['Lớp', safe_(input.className)],
    ['Mã chuyên đề', input.topicId],
    ['Tên chuyên đề', safe_(input.topicTitle)],
    ['Số câu đã trả lời', grading.answeredCount + '/' + grading.totalCount],
    ['Điểm trắc nghiệm', grading.scoreA],
    ['Điểm phần tự điền', grading.scoreB],
    ['Phần dịch', grading.statusC]
  ];
  sheet.getRange(1, 1, info.length, 2).setValues(info);
  sheet.getRange(1, 1).setFontWeight('bold').setFontColor('#d32f2f');
  sheet.getRange(2, 1, info.length - 1, 1).setFontWeight('bold');

  var start = info.length + 2;
  sheet.getRange(start, 1, 1, DETAIL_HEADERS.length).setValues([DETAIL_HEADERS])
    .setFontWeight('bold').setBackground('#d32f2f').setFontColor('#ffffff');
  if (grading.rows.length) {
    var safeRows = grading.rows.map(function (r) { return r.map(safe_); });
    sheet.getRange(start + 1, 1, safeRows.length, DETAIL_HEADERS.length).setValues(safeRows).setWrap(true).setVerticalAlignment('top');
  }
  sheet.setColumnWidth(1, 150); sheet.setColumnWidth(2, 80); sheet.setColumnWidth(3, 380);
  sheet.setColumnWidth(4, 300); sheet.setColumnWidth(5, 200); sheet.setColumnWidth(6, 150); sheet.setColumnWidth(7, 220);
  sheet.setFrozenRows(start);
}

// ------------------------- TIỆN ÍCH -------------------------

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
function fail_(code, message) {
  return json_({ ok: false, code: code, message: message });
}

/**
 * CHẠY MỘT LẦN sau khi dán code: tạo sheet TONG_HOP và DAP_AN.
 * Thêm vài dòng đáp án DỮ LIỆU MẪU cho grammar-01 (xóa khi có đáp án thật).
 */
function setup() {
  var ss = getSpreadsheet_();
  ensureSheet_(ss, CONFIG.SUMMARY_SHEET, SUMMARY_HEADERS);
  var ans = ss.getSheetByName(CONFIG.ANSWER_SHEET);
  if (!ans) {
    ans = ensureSheet_(ss, CONFIG.ANSWER_SHEET, ANSWER_HEADERS);
    // Định dạng văn bản để Google Sheets không tự đổi đáp án thành số/ngày
    ans.getRange('A:D').setNumberFormat('@');
    var note = 'DỮ LIỆU MẪU – CẦN THAY THẾ';
    var sample = [
      ['grammar-01', 'A01', 'B', note], ['grammar-01', 'A02', 'C', note], ['grammar-01', 'A03', 'B', note],
      ['grammar-01', 'A04', 'C', note], ['grammar-01', 'A05', 'B', note],
      ['grammar-01', 'B01', 'watches', note], ['grammar-01', 'B02', "don't have | do not have", note],
      ['grammar-01', 'B03', 'Does', note], ['grammar-01', 'B04', 'boils', note], ['grammar-01', 'B05', 'get', note]
    ];
    ans.getRange(2, 1, sample.length, 4).setValues(sample);
  }
  console.log('Đã tạo xong sheet ' + CONFIG.SUMMARY_SHEET + ' và ' + CONFIG.ANSWER_SHEET + ' trong: ' + ss.getUrl());
}

/** Chạy thử ghi một bài nộp giả từ trình soạn thảo Apps Script (không qua website). */
function testSubmit() {
  var fake = {
    action: 'submit',
    submissionId: Utilities.getUuid(),
    topicId: 'grammar-01',
    topicTitle: 'Chuyên đề 01 (DỮ LIỆU MẪU – CẦN THAY THẾ)',
    student: { name: 'Học Sinh Thử', className: 'FOUNDATION' },
    answers: { A: { A01: 'B', A02: 'A' }, B: { B01: ' Watches ', B02: 'do not have' }, C: { C01: 'I go to school every day.' } },
    questions: { A01: 'Câu thử A01', A02: 'Câu thử A02', B01: 'Câu thử B01', B02: 'Câu thử B02', C01: 'Câu thử C01' },
    flagged: ['A02']
  };
  var res = doPost({ postData: { contents: JSON.stringify(fake) } });
  console.log(res.getContent());
}
