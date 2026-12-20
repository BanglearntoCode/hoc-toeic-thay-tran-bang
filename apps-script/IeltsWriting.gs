/**
 * KHÓA IELTS – NHẬN BÀI WRITING (Task 2) VÀO GOOGLE SHEETS, TAB LỚP K1–K5
 * ==========================================================================
 * File này thêm vào CÙNG dự án Apps Script đang chạy (cạnh Code.gs, Toeic.gs, Ielts.gs, ListeningA1B2.gs).
 * Không tạo dự án mới, không tạo Spreadsheet mới, không đổi URL Web App, không có doPost thứ hai.
 * Dùng lại các hàm tiện ích ielts…_ trong Ielts.gs (phải có Ielts.gs trong cùng dự án).
 *
 * Code.gs chỉ cần MỘT dòng trong doPost (cạnh ielts_submit):
 *   if (payload && payload.action === 'ielts_writing_submit') return handleIeltsWritingSubmit_(payload);
 *
 * Hợp đồng riêng (action ielts_writing_submit): KHÔNG đổi hợp đồng ielts_submit của Reading/Listening
 * (correct/total). Bài luận không có điểm: các cột trắc nghiệm (Đúng, Tổng, Tỷ lệ %, Câu sai, Câu bỏ trống) để TRỐNG,
 * không ghi 0. Trạng thái "Chờ chấm". Không tự quy đổi số từ thành band.
 *
 * Ghi vào tab K1–K5 (chung với Reading/Listening, phân biệt bằng cột "Kỹ năng" = Writing).
 * 21 cột đầu giữ nguyên tiêu đề hiện có; Writing chỉ BỔ SUNG các cột còn thiếu Ở CUỐI (từ cột 22):
 *   Task | Chủ đề | Dạng đề | Số từ | Bài viết | Mã lần nộp gốc | Nhận xét của giáo viên |
 *   Task Response | Coherence and Cohesion | Lexical Resource | Grammatical Range and Accuracy
 * Reading/Listening chỉ kiểm tra 21 cột đầu nên không bị ảnh hưởng. Nếu các ô tiêu đề từ cột 22 đã có nội dung KHÁC,
 * máy chủ KHÔNG ghi đè, trả lỗi SHEET_SCHEMA (retry:true) để website giữ bài trong hàng đợi.
 *
 * Bật/tắt riêng Writing không cần tạo deployment mới:
 *   Project Settings → Script Properties → IELTS_WRITING_ENABLED = false  (tạm dừng nhận; website giữ bài và gửi lại sau)
 *   Xóa thuộc tính hoặc đặt true để nhận lại. Phía website: WRITING_CONFIG.SYNC_ENABLED trong ielts/writing/js/config.js.
 *
 * An toàn dữ liệu: KHÔNG clear(), clearContents(), deleteSheet(), deleteRows(); không đổi tên/sắp xếp tab;
 * chỉ ghi tab K1–K5. Không có API đọc bài. Không ghi họ tên hay nội dung bài vào log.
 *
 * Hướng dẫn: docs/HUONG-DAN-IELTS-WRITING.md
 */

var IELTS_WRITING = {
  EXTRA_HEADERS: ['Task', 'Chủ đề', 'Dạng đề', 'Số từ', 'Bài viết', 'Mã lần nộp gốc', 'Nhận xét của giáo viên',
    'Task Response', 'Coherence and Cohesion', 'Lexical Resource', 'Grammatical Range and Accuracy'],
  EXTRA_WIDTHS: [70, 140, 150, 70, 520, 200, 320, 110, 110, 110, 110],
  TASKS: { 'task-2': 'Task 2' },          // whitelist task; thêm 'task-1': 'Task 1' khi mở Task 1
  SKILL_LABEL: 'Writing',
  MODE_LABEL: 'Luyện viết',
  STATUS_LABEL: 'Chờ chấm',
  ESSAY_MAX: 20000,                        // ký tự; Google Sheets giới hạn 50.000 ký tự/ô. Vượt quá → từ chối, KHÔNG cắt.
  MAX_BODY: 60000,                         // ký tự JSON tối đa của một lần nộp
  TEXT_MAX: 120,
  MAX_WORDS: 5000,
  MAX_CONTENT_VERSION: 999,
  ENABLED_PROPERTY: 'IELTS_WRITING_ENABLED'
};

/** Gọi từ doPost khi payload.action === 'ielts_writing_submit'. Luôn trả JSON. */
function handleIeltsWritingSubmit_(payload) {
  if (!ieltsWritingEnabled_()) {
    return json_({ ok: false, retry: true, code: 'WRITING_DISABLED', message: 'Giáo viên đang tạm dừng nhận bài Writing. Bài vẫn được lưu trên máy và sẽ gửi lại sau.' });
  }
  var input;
  try {
    input = ieltsWritingValidate_(payload);
  } catch (err) {
    return json_({ ok: false, retry: false, code: 'INVALID', message: err.userMessage || 'Dữ liệu bài viết không hợp lệ.' });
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
      ieltsWritingEnsureColumns_(sheet);
    } catch (err) {
      if (err && err.userMessage) {
        console.error('ielts_writing_submit SHEET_SCHEMA: ' + input.tab);
        return json_({ ok: false, retry: true, code: 'SHEET_SCHEMA', message: 'Tab của lớp chưa sẵn sàng cho Writing. Giáo viên cần kiểm tra Google Sheets; bài vẫn được giữ để gửi lại.' });
      }
      throw err;
    }
    // Tra trùng và ghi trong CÙNG một khóa: một attemptId chỉ có một dòng (cột "Mã lần nộp" dùng chung với Reading/Listening).
    if (ieltsFindId_(sheet, IELTS_SYNC.COL.ID, input.attemptId)) {
      return json_({ ok: true, attemptId: input.attemptId, duplicate: true });
    }
    var now = new Date();
    var base = [
      ieltsSheetDate_(ss, input.submittedAt),
      ieltsSafe_(input.name),
      input.classLabel,
      IELTS_WRITING.SKILL_LABEL,
      ieltsSafe_(input.title),
      input.lessonId,
      '', '', '', '',                      // Book, Test, Section, Passage
      IELTS_WRITING.MODE_LABEL,
      input.attemptNo,
      '', '', '', '', '',                  // Đúng, Tổng, Tỷ lệ %, Câu sai, Câu bỏ trống: để trống với bài luận
      input.durationSec === null ? '' : input.durationSec,
      IELTS_WRITING.STATUS_LABEL,
      input.attemptId,
      ieltsSheetDate_(ss, now)
    ];
    var extra = [
      IELTS_WRITING.TASKS[input.task],
      ieltsSafe_(input.topic),
      ieltsSafe_(input.questionType),
      input.wordCount,
      ieltsSafe_(input.essay),
      input.parentAttemptId || '',
      '', '', '', '', ''                   // Nhận xét + 4 tiêu chí: giáo viên điền khi chấm
    ];
    var n = IELTS_SYNC.HEADERS.length;
    var row = ieltsAppendRow_(sheet, base.concat(extra), {
      SUBMITTED: IELTS_SYNC.COL.SUBMITTED, RECEIVED: IELTS_SYNC.COL.RECEIVED, PCT: IELTS_SYNC.COL.PCT,
      ID: IELTS_SYNC.COL.ID, WRONG: IELTS_SYNC.COL.WRONG, BLANK: IELTS_SYNC.COL.BLANK,
      TEXT: [n + 6]                        // Mã lần nộp gốc dạng văn bản
    });
    sheet.getRange(row, n + 5).setWrap(true).setVerticalAlignment('top');
    return json_({ ok: true, attemptId: input.attemptId, duplicate: false });
  } catch (err) {
    console.error('ielts_writing_submit WRITE_FAILED: ' + (err && err.message ? String(err.message).slice(0, 200) : 'unknown'));
    return json_({ ok: false, retry: true, code: 'WRITE_FAILED', message: 'Chưa lưu được bài viết, website sẽ tự gửi lại.' });
  } finally {
    lock.releaseLock();
  }
}

function ieltsWritingEnabled_() {
  var v = PropertiesService.getScriptProperties().getProperty(IELTS_WRITING.ENABLED_PROPERTY);
  return !(v !== null && v !== undefined && String(v).trim().toLowerCase() === 'false');
}

/** Cùng thuật toán với ielts/writing/js/words.mjs: cụm không khoảng trắng có ít nhất một chữ cái/chữ số. */
function ieltsWritingCountWords_(text) {
  var s = String(text || '').normalize('NFC').trim();
  if (!s) return 0;
  var parts = s.split(/\s+/), n = 0;
  for (var i = 0; i < parts.length; i++) if (/[\p{L}\p{N}]/u.test(parts[i])) n++;
  return n;
}

/** Giữ nguyên văn bản và xuống dòng; chỉ chuẩn hóa NFC, CRLF → LF, bỏ ký tự điều khiển/ẩn (trừ xuống dòng, tab). */
function ieltsWritingCleanEssay_(v) {
  if (typeof v !== 'string') return '';
  var s = v.normalize ? v.normalize('NFC') : v;
  s = s.replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F\u200B\u200E\u200F\u2028\u2029\u202A-\u202E\u2060-\u206F\uFEFF]/g, '');
  return s.replace(/^\s+|\s+$/g, '');
}

/** Kiểm tra và chuẩn hóa. Ném lỗi có userMessage nếu dữ liệu không hợp lệ. */
function ieltsWritingValidate_(p) {
  var bad = ieltsBad_;
  if (!p || typeof p !== 'object' || Array.isArray(p)) bad('Dữ liệu bài viết không hợp lệ.');
  var size;
  try { size = JSON.stringify(p).length; } catch (e) { bad('Dữ liệu bài viết không hợp lệ.'); }
  if (size > IELTS_WRITING.MAX_BODY) bad('Dữ liệu gửi lên quá lớn.');

  var idRe = /^[A-Za-z0-9_-]{8,64}$/;
  if (typeof p.attemptId !== 'string' || !idRe.test(p.attemptId)) bad('Mã lần nộp không hợp lệ.');
  var parent = null;
  if (p.parentAttemptId !== undefined && p.parentAttemptId !== null && p.parentAttemptId !== '') {
    if (typeof p.parentAttemptId !== 'string' || !idRe.test(p.parentAttemptId) || p.parentAttemptId === p.attemptId) bad('Mã lần nộp gốc không hợp lệ.');
    parent = p.parentAttemptId;
  }
  if (p.studentId !== undefined && p.studentId !== null && (typeof p.studentId !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/.test(p.studentId))) bad('Mã học sinh không hợp lệ.');

  var name = ieltsCleanText_(p.name, IELTS_SYNC.NAME_MAX + 1);
  if (name.length < 2) bad('Thiếu họ và tên học sinh.');
  if (name.length > IELTS_SYNC.NAME_MAX) bad('Họ và tên quá dài.');

  var cls = ieltsClassKey_(p.classCode);
  if (!cls) bad('Lớp không hợp lệ (chỉ nhận IELTS K1 … IELTS K5).');

  if (typeof p.skill !== 'string' || p.skill.trim().toLowerCase() !== 'writing') bad('Kỹ năng không hợp lệ.');
  if (typeof p.task !== 'string' || !IELTS_WRITING.TASKS.hasOwnProperty(p.task)) bad('Task không hợp lệ.');
  if (p.status !== 'pending_review') bad('Trạng thái bài viết không hợp lệ.');

  if (typeof p.lessonId !== 'string' || !/^wt[12]-\d{2}$/.test(p.lessonId)) bad('Mã đề không hợp lệ.');
  var title = ieltsCleanText_(p.lessonTitle, IELTS_SYNC.TITLE_MAX) || p.lessonId;
  var topic = ieltsCleanText_(p.topic, IELTS_WRITING.TEXT_MAX);
  var questionType = ieltsCleanText_(p.questionType, IELTS_WRITING.TEXT_MAX);

  var contentVersion = ieltsOptInt_(p.contentVersion, 1, IELTS_WRITING.MAX_CONTENT_VERSION, 'Phiên bản đề');
  if (!ieltsIsInt_(p.attemptNo) || p.attemptNo < 1 || p.attemptNo > IELTS_SYNC.MAX_ATTEMPT_NO) bad('Lần làm không hợp lệ.');

  if (typeof p.essay !== 'string') bad('Thiếu nội dung bài viết.');
  var essay = ieltsWritingCleanEssay_(p.essay);
  if (essay.length > IELTS_WRITING.ESSAY_MAX) bad('Bài viết dài quá ' + IELTS_WRITING.ESSAY_MAX + ' ký tự.');
  var wordCount = ieltsWritingCountWords_(essay);  // tự tính lại, không tin số từ từ trình duyệt
  if (wordCount < 1) bad('Bài viết đang trống.');
  if (wordCount > IELTS_WRITING.MAX_WORDS) bad('Bài viết quá dài.');

  var durationSec = ieltsOptInt_(p.durationSec, 0, IELTS_SYNC.MAX_DURATION_SEC, 'Thời gian làm');
  var submittedAt = ieltsParseTime_(p.submittedAt);

  return {
    attemptId: p.attemptId, parentAttemptId: parent, name: name, classKey: cls, classLabel: 'IELTS ' + cls,
    tab: IELTS_SYNC.CLASS_TABS[cls], task: p.task, lessonId: p.lessonId, title: title, topic: topic,
    questionType: questionType, contentVersion: contentVersion, attemptNo: p.attemptNo, essay: essay,
    wordCount: wordCount, durationSec: durationSec, submittedAt: submittedAt
  };
}

/**
 * Bảo đảm các cột Writing có ở cuối tab (sau 21 cột chung). Chỉ GHI tiêu đề vào ô trống của cột trống hoàn toàn.
 * Ô tiêu đề đã có nội dung khác, hoặc cột chưa có tiêu đề nhưng đã có dữ liệu → ném lỗi (userMessage), không sửa gì.
 */
function ieltsWritingEnsureColumns_(sheet) {
  var start = IELTS_SYNC.HEADERS.length + 1;
  var want = IELTS_WRITING.EXTRA_HEADERS;
  var have = sheet.getRange(1, start, 1, want.length).getDisplayValues()[0];
  var lastRow = sheet.getLastRow();
  var toWrite = [];
  for (var i = 0; i < want.length; i++) {
    var h = String(have[i]).trim();
    if (h === want[i]) continue;
    if (h !== '') ieltsBad_('Tab "' + sheet.getName() + '": cột ' + (start + i) + ' có tiêu đề "' + h + '", cần "' + want[i] + '".');
    if (lastRow > 1) {
      var vals = sheet.getRange(2, start + i, lastRow - 1, 1).getValues();
      for (var r = 0; r < vals.length; r++) if (vals[r][0] !== '' && vals[r][0] !== null) ieltsBad_('Tab "' + sheet.getName() + '": cột ' + (start + i) + ' chưa có tiêu đề nhưng đã có dữ liệu.');
    }
    toWrite.push(i);
  }
  if (!toWrite.length) return false;
  toWrite.forEach(function (i) {
    sheet.getRange(1, start + i).setValue(want[i]).setFontWeight('bold').setBackground(IELTS_SYNC.HEADER_BG)
      .setFontColor(IELTS_SYNC.HEADER_COLOR).setVerticalAlignment('middle');
    sheet.setColumnWidth(start + i, IELTS_WRITING.EXTRA_WIDTHS[i]);
  });
  return true;
}

/** CHẠY THỦ CÔNG (tùy chọn, chạy lại vẫn an toàn): thêm cột Writing vào cuối các tab K1–K5 đã có. */
function setupIeltsWritingColumns() {
  var ss = getSpreadsheet_();
  var report = [], problems = [];
  Object.keys(IELTS_SYNC.CLASS_TABS).forEach(function (k) {
    var name = IELTS_SYNC.CLASS_TABS[k];
    try {
      var sheet = ieltsEnsureTab_(ss, name, IELTS_SYNC.HEADERS, IELTS_SYNC.COLUMN_WIDTHS).sheet;
      report.push(name + ': ' + (ieltsWritingEnsureColumns_(sheet) ? 'đã thêm cột Writing ở cuối' : 'đã có đủ cột Writing'));
    } catch (err) {
      problems.push(name + ': ' + (err.userMessage || err.message));
    }
  });
  var msg = report.concat(problems.length ? ['--- CẦN XỬ LÝ (chưa thay đổi các tab này) ---'].concat(problems) : []).join('\n');
  Logger.log(msg);
  if (problems.length) throw new Error('Có tab chưa thêm được cột Writing:\n' + problems.join('\n'));
  return msg;
}
