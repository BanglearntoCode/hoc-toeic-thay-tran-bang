/**
 * KHÓA IELTS – NHẬN KẾT QUẢ FULL TEST (Listening + Reading) VÀO GOOGLE SHEETS
 * ==========================================================================================
 * File này thêm vào CÙNG dự án Apps Script đang chạy (cạnh Code.gs, Ielts.gs…). Không tạo dự án / Spreadsheet mới,
 * KHÔNG đổi URL Web App, không có doPost riêng. Dùng lại các hàm tiện ích ielts…_ trong Ielts.gs (phải có Ielts.gs).
 *
 * Code.gs chỉ cần MỘT dòng trong doPost (cạnh ielts_submit):
 *   if (payload && payload.action === 'ielts_full_test_submit') return handleIeltsFullTestSubmit_(payload);
 *
 * Mỗi lượt Full Test = MỘT dòng tổng hợp (không tách thành từng Section / Passage).
 *  - IELTS_LISTENING_FULL_TEST → tab "FULL TEST K1" … "FULL TEST K5" (giữ nguyên như trước).
 *  - IELTS_READING_FULL_TEST   → tab RIÊNG "READING FULL K1" … "READING FULL K5" (đúng/tổng từng Passage, thống kê dạng câu).
 *    Tách tab để Listening giữ nguyên cấu trúc cột cũ (tab đã có dữ liệu không bị đổi tiêu đề).
 * Tab tạo khi cần, ở cuối danh sách tab.
 * Không đụng tab K1–K5 hiện có của Reading/Listening Section/Writing, TONG_HOP, DAP_AN, TOEIC GEN…
 * Cùng attemptId gửi lại → trả thành công, không ghi thêm dòng.
 * Lớp chỉ nhận IELTS K1 … IELTS K5 (cùng danh sách CLASS_TABS trong Ielts.gs). Lớp TOEIC / lớp lạ bị từ chối.
 *
 * Website tự chấm trên trình duyệt; band quy đổi theo bảng của khóa học (website gửi lên, máy chủ KIỂM TRA lại
 * đúng bảng trước khi ghi). An toàn dữ liệu: không clear/delete/sắp xếp/đổi tên tab. Không ghi họ tên vào log.
 *
 * Tạm dừng nhận không cần deployment mới: Script Properties → IELTS_FULL_TEST_ENABLED = false.
 * Hướng dẫn: docs/HUONG-DAN-IELTS-LISTENING-FULL-TEST.md
 */

var IELTS_FULL = {
  TAB_PREFIX: 'FULL TEST ',                       // + K1…K5
  KINDS: { IELTS_LISTENING_FULL_TEST: { skill: 'listening', label: 'Listening Full Test', parts: 4 },
           IELTS_READING_FULL_TEST: { skill: 'reading', label: 'Reading Full Test', parts: 3 } },
  MODES: { practice: 'Practice', mock: 'Mock Test' },
  HEADERS: ['Thời điểm nộp', 'Học sinh', 'Lớp', 'Kỹ năng', 'Định danh', 'Tên đề', 'Mã đề', 'Cambridge', 'Test', 'Chế độ', 'Lần làm',
    'Bắt đầu', 'Thời gian làm (giây)', 'Phần 1', 'Phần 2', 'Phần 3', 'Phần 4', 'Đúng', 'Tổng', 'Band Score', 'Band Label', 'Tỷ lệ %',
    'Câu sai', 'Câu bỏ trống', 'Nhóm nhiều lựa chọn', 'Câu trả lời', 'Mã lần nộp', 'Thời điểm máy chủ nhận'],
  WIDTHS: [150, 200, 90, 130, 210, 230, 110, 80, 60, 95, 70, 150, 110, 65, 65, 65, 65, 60, 60, 90, 95, 80, 220, 180, 200, 420, 200, 150],
  COL: { SUBMITTED: 1, START: 12, PCT: 22, WRONG: 23, BLANK: 24, ID: 27, RECEIVED: 28, TEXT: [25, 26] },
  BANDS: [[39, 9.0], [37, 8.5], [35, 8.0], [33, 7.5], [30, 7.0], [27, 6.5], [23, 6.0], [20, 5.5], [16, 5.0], [13, 4.5], [10, 4.0], [7, 3.5], [5, 3.0], [3, 2.5]],
  BELOW: 'Below 2.5',
  // Reading Full Test: tab riêng, có tổng số câu từng Passage (số câu mỗi Passage lấy theo đề, không cố định 13/13/14).
  READING: {
    TAB_PREFIX: 'READING FULL ',
    HEADERS: ['Thời điểm nộp', 'Học sinh', 'Lớp', 'Kỹ năng', 'Định danh', 'Tên đề', 'Mã đề', 'Cambridge', 'Test', 'Chế độ', 'Lần làm',
      'Bắt đầu', 'Thời gian làm (giây)', 'P1 đúng', 'P1 tổng', 'P2 đúng', 'P2 tổng', 'P3 đúng', 'P3 tổng', 'Đúng', 'Tổng', 'Band Score', 'Band Label', 'Tỷ lệ %',
      'Câu sai', 'Câu bỏ trống', 'Thống kê dạng câu', 'Nhóm chọn hai', 'Câu trả lời', 'Mã lần nộp', 'Thời điểm máy chủ nhận'],
    WIDTHS: [150, 200, 90, 130, 210, 230, 110, 80, 60, 95, 70, 150, 110, 60, 60, 60, 60, 60, 60, 60, 60, 90, 95, 80, 220, 180, 320, 160, 420, 200, 150],
    COL: { SUBMITTED: 1, START: 12, PCT: 24, WRONG: 25, BLANK: 26, ID: 30, RECEIVED: 31, TEXT: [27, 28, 29] }
  },
  MAX_BODY: 20000,
  ANSWER_MAX: 80,
  ENABLED_PROPERTY: 'IELTS_FULL_TEST_ENABLED'
};

/** Gọi từ doPost khi payload.action === 'ielts_full_test_submit'. Luôn trả JSON. */
function handleIeltsFullTestSubmit_(payload) {
  var prop = PropertiesService.getScriptProperties().getProperty(IELTS_FULL.ENABLED_PROPERTY);
  if (prop !== null && String(prop).toLowerCase() === 'false') {
    return json_({ ok: false, retry: true, code: 'FULL_TEST_DISABLED', message: 'Giáo viên đang tạm dừng nhận kết quả Full Test. Kết quả vẫn được lưu trên máy và sẽ gửi lại sau.' });
  }
  var input;
  try { input = ieltsFullValidate_(payload); }
  catch (err) { return json_({ ok: false, retry: false, code: 'INVALID', message: err.userMessage || 'Dữ liệu kết quả không hợp lệ.' }); }

  var lock = LockService.getScriptLock();
  try { lock.waitLock(IELTS_SYNC.LOCK_MS); }
  catch (err) { return json_({ ok: false, retry: true, code: 'BUSY', message: 'Hệ thống đang bận, website sẽ tự gửi lại.' }); }
  try {
    var ss = getSpreadsheet_();
    var sheet;
    var isReading = input.kind === 'IELTS_READING_FULL_TEST';
    var L = isReading ? IELTS_FULL.READING : IELTS_FULL;
    try { sheet = ieltsEnsureTab_(ss, input.tab, L.HEADERS, L.WIDTHS).sheet; }
    catch (err) {
      if (err && err.userMessage) return json_({ ok: false, retry: true, code: 'SHEET_SCHEMA', message: 'Tab Full Test của lớp chưa sẵn sàng. Giáo viên cần kiểm tra Google Sheets.' });
      throw err;
    }
    if (ieltsFindId_(sheet, L.COL.ID, input.attemptId)) return json_({ ok: true, attemptId: input.attemptId, duplicate: true });
    var p = input.parts;
    if (isReading) {
      var t = input.partTotals;
      var rrow = [
        ieltsSheetDate_(ss, input.submittedAt), ieltsSafe_(input.name), input.classLabel, input.kindLabel, input.kind,
        ieltsSafe_(input.title), input.code, input.book === null ? '' : input.book, input.test === null ? '' : input.test,
        IELTS_FULL.MODES[input.mode], input.attemptNo === null ? '' : input.attemptNo,
        input.startedAt ? ieltsSheetDate_(ss, input.startedAt) : '', input.durationSec === null ? '' : input.durationSec,
        p[0], t[0], p[1], t[1], p[2], t[2],
        input.correct, input.total, input.band === null ? '' : input.band, input.bandLabel, input.correct / input.total,
        input.wrong.length ? input.wrong.join(', ') : IELTS_SYNC.EMPTY_LIST,
        input.blank.length ? input.blank.join(', ') : IELTS_SYNC.EMPTY_LIST,
        ieltsSafe_(input.typeStats.join('; ')), ieltsSafe_(input.multi.join('; ')), ieltsSafe_(input.answers), input.attemptId, ieltsSheetDate_(ss, new Date())
      ];
      ieltsAppendRow_(sheet, rrow, L.COL);
      if (input.startedAt) sheet.getRange(sheet.getLastRow(), L.COL.START).setNumberFormat(IELTS_SYNC.DATE_FORMAT);
      return json_({ ok: true, attemptId: input.attemptId, duplicate: false });
    }
    var row = [
      ieltsSheetDate_(ss, input.submittedAt), ieltsSafe_(input.name), input.classLabel, input.kindLabel, input.kind,
      ieltsSafe_(input.title), input.code, input.book === null ? '' : input.book, input.test === null ? '' : input.test,
      IELTS_FULL.MODES[input.mode], input.attemptNo === null ? '' : input.attemptNo,
      input.startedAt ? ieltsSheetDate_(ss, input.startedAt) : '', input.durationSec === null ? '' : input.durationSec,
      p[0] === undefined ? '' : p[0], p[1] === undefined ? '' : p[1], p[2] === undefined ? '' : p[2], p[3] === undefined ? '' : p[3],
      input.correct, input.total, input.band === null ? '' : input.band, input.bandLabel, input.correct / input.total,
      input.wrong.length ? input.wrong.join(', ') : IELTS_SYNC.EMPTY_LIST,
      input.blank.length ? input.blank.join(', ') : IELTS_SYNC.EMPTY_LIST,
      ieltsSafe_(input.multi.join('; ')), ieltsSafe_(input.answers), input.attemptId, ieltsSheetDate_(ss, new Date())
    ];
    ieltsAppendRow_(sheet, row, IELTS_FULL.COL);
    if (input.startedAt) sheet.getRange(sheet.getLastRow(), IELTS_FULL.COL.START).setNumberFormat(IELTS_SYNC.DATE_FORMAT);
    return json_({ ok: true, attemptId: input.attemptId, duplicate: false });
  } catch (err) {
    console.error('ielts_full_test_submit WRITE_FAILED: ' + (err && err.message ? String(err.message).slice(0, 200) : 'unknown'));
    return json_({ ok: false, retry: true, code: 'WRITE_FAILED', message: 'Chưa lưu được kết quả, website sẽ tự gửi lại.' });
  } finally {
    lock.releaseLock();
  }
}

/** Band theo bảng của khóa học từ số câu đúng /40 (null = Below 2.5). */
function ieltsFullBand_(raw) {
  for (var i = 0; i < IELTS_FULL.BANDS.length; i++) if (raw >= IELTS_FULL.BANDS[i][0]) return IELTS_FULL.BANDS[i][1];
  return null;
}

function ieltsFullValidate_(p) {
  var bad = ieltsBad_;
  if (!p || typeof p !== 'object' || Array.isArray(p)) bad('Dữ liệu kết quả không hợp lệ.');
  var size; try { size = JSON.stringify(p).length; } catch (e) { bad('Dữ liệu kết quả không hợp lệ.'); }
  if (size > IELTS_FULL.MAX_BODY) bad('Dữ liệu gửi lên quá lớn.');
  if (typeof p.attemptId !== 'string' || !/^[A-Za-z0-9_-]{8,64}$/.test(p.attemptId)) bad('Mã lần nộp không hợp lệ.');
  var kind = IELTS_FULL.KINDS.hasOwnProperty(p.kind) ? IELTS_FULL.KINDS[p.kind] : null;
  if (!kind) bad('Loại Full Test không hợp lệ.');
  if (p.skill !== kind.skill) bad('Kỹ năng không khớp loại Full Test.');
  var name = ieltsCleanText_(p.name, IELTS_SYNC.NAME_MAX + 1);
  if (name.length < 2) bad('Thiếu họ và tên học sinh.');
  if (name.length > IELTS_SYNC.NAME_MAX) bad('Họ và tên quá dài.');
  var cls = ieltsClassKey_(p.classCode);
  if (!cls) bad('Lớp không hợp lệ (chỉ nhận IELTS K1 … IELTS K5).');
  if (!IELTS_FULL.MODES.hasOwnProperty(p.mode)) bad('Chế độ làm bài không hợp lệ.');
  if (typeof p.testId !== 'string' || !/^CAM\d{2}-T\d{2}$/.test(p.testId)) bad('Mã đề không hợp lệ.');
  var title = ieltsCleanText_(p.title, IELTS_SYNC.TITLE_MAX) || p.testId;
  var book = ieltsOptInt_(p.book, 1, 99, 'Cambridge');
  var test = ieltsOptInt_(p.test, 1, 9, 'Test');
  if (!ieltsIsInt_(p.total) || p.total !== 40) bad('Tổng số câu Full Test phải là 40.');
  if (!ieltsIsInt_(p.correct) || p.correct < 0 || p.correct > p.total) bad('Số câu đúng không hợp lệ.');
  if (!Array.isArray(p.parts) || p.parts.length !== kind.parts) bad('Điểm từng phần không hợp lệ.');
  var parts = [], partTotals = [], sum = 0, max = 0;
  for (var i = 0; i < p.parts.length; i++) {
    var x = p.parts[i];
    if (!x || x.part !== i + 1 || !ieltsIsInt_(x.correct) || !ieltsIsInt_(x.total) || x.correct < 0 || x.correct > x.total) bad('Điểm từng phần không hợp lệ.');
    if (kind.skill === 'reading' && (x.total < 1 || x.total > 38)) bad('Số câu từng Passage không hợp lệ.');
    parts.push(x.correct); partTotals.push(x.total); sum += x.correct; max += x.total;
  }
  if (sum !== p.correct || max !== p.total) bad('Tổng điểm các phần không khớp tổng số câu đúng.');
  var band = ieltsFullBand_(p.correct);
  var label = band === null ? IELTS_FULL.BELOW : band.toFixed(1);
  if (p.band !== band || p.bandLabel !== label) bad('Band Score không khớp bảng quy đổi của khóa học.');
  var wrong = ieltsNumberList_(p.wrongNumbers, 'câu sai');
  var blank = ieltsNumberList_(p.blankNumbers, 'câu bỏ trống');
  for (var k = 0; k < blank.length; k++) if (wrong.indexOf(blank[k]) !== -1) bad('Một câu không thể vừa sai vừa bỏ trống.');
  if (p.correct + wrong.length + blank.length !== p.total) bad('Số câu đúng, sai, bỏ trống không khớp tổng số câu.');
  var multi = [];
  if (Array.isArray(p.multiResults)) for (var m = 0; m < p.multiResults.length && m < 20; m++) {
    var s = ieltsCleanText_(p.multiResults[m], 40); if (s) multi.push(s);
  }
  var typeStats = [];
  if (Array.isArray(p.typeStats)) for (var ts = 0; ts < p.typeStats.length && ts < 20; ts++) {
    var tx = ieltsCleanText_(p.typeStats[ts], 80); if (tx) typeStats.push(tx);
  }
  var answers = '';
  if (Array.isArray(p.answers) && p.answers.length <= 40) {
    answers = p.answers.map(function (a, n) { return (n + 1) + ': ' + (ieltsCleanText_(a, IELTS_FULL.ANSWER_MAX) || '–'); }).join(' | ');
  }
  return {
    attemptId: p.attemptId, kind: p.kind, kindLabel: kind.label, name: name, classLabel: 'IELTS ' + cls,
    tab: (kind.skill === 'reading' ? IELTS_FULL.READING.TAB_PREFIX : IELTS_FULL.TAB_PREFIX) + IELTS_SYNC.CLASS_TABS[cls],
    mode: p.mode, code: p.testId, title: title, book: book, test: test,
    attemptNo: ieltsOptInt_(p.attemptNo, 1, IELTS_SYNC.MAX_ATTEMPT_NO, 'Lần làm'),
    durationSec: ieltsOptInt_(p.durationSec, 0, IELTS_SYNC.MAX_DURATION_SEC, 'Thời gian làm'),
    submittedAt: ieltsParseTime_(p.submittedAt),
    startedAt: typeof p.startedAt === 'string' && p.startedAt ? ieltsParseTime_(p.startedAt) : null,
    parts: parts, partTotals: partTotals, typeStats: typeStats, correct: p.correct, total: p.total, band: band, bandLabel: label,
    wrong: wrong, blank: blank, multi: multi, answers: answers
  };
}

/** Chạy thủ công một lần (chạy lại vẫn an toàn): tạo các tab FULL TEST K1…K5 nếu chưa có. */
function setupIeltsFullTestTabs() {
  var ss = getSpreadsheet_(), out = [];
  Object.keys(IELTS_SYNC.CLASS_TABS).forEach(function (k) {
    var r = ieltsEnsureTab_(ss, IELTS_FULL.TAB_PREFIX + IELTS_SYNC.CLASS_TABS[k], IELTS_FULL.HEADERS, IELTS_FULL.WIDTHS);
    out.push(IELTS_FULL.TAB_PREFIX + k + ': ' + (r.created ? 'đã tạo mới' : r.initialized ? 'đã ghi tiêu đề' : 'đã có, giữ nguyên'));
  });
  Logger.log(out.join('\n'));
  return out.join('\n');
}

/** Chạy thủ công một lần (chạy lại vẫn an toàn): tạo các tab READING FULL K1…K5 cho Reading Full Test nếu chưa có. */
function setupIeltsReadingFullTestTabs() {
  var ss = getSpreadsheet_(), out = [];
  Object.keys(IELTS_SYNC.CLASS_TABS).forEach(function (k) {
    var r = ieltsEnsureTab_(ss, IELTS_FULL.READING.TAB_PREFIX + IELTS_SYNC.CLASS_TABS[k], IELTS_FULL.READING.HEADERS, IELTS_FULL.READING.WIDTHS);
    out.push(IELTS_FULL.READING.TAB_PREFIX + k + ': ' + (r.created ? 'đã tạo mới' : r.initialized ? 'đã ghi tiêu đề' : 'đã có, giữ nguyên'));
  });
  Logger.log(out.join('\n'));
  return out.join('\n');
}
