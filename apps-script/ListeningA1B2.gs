/**
 * KHÓA LUYỆN NGHE A1–B2 (module luyen-nghe/) – LƯU KẾT QUẢ LUYỆN TẬP VÀO GOOGLE SHEETS
 * =====================================================================================
 * File này thêm vào CÙNG dự án Apps Script đang chạy (cạnh Code.gs, Toeic.gs, Ielts.gs).
 * Không tạo dự án mới, không tạo Spreadsheet mới, không đổi URL Web App, không có doPost riêng.
 * Dùng các hàm tiện ích ielts…_ trong Ielts.gs (cùng dự án) và getSpreadsheet_() / json_() trong Code.gs.
 *
 * Code.gs chỉ cần MỘT dòng trong doPost (cạnh submit_lesson / submit_toeic):
 *   if (payload && payload.action === 'listening_a1_b2_submit') return handleListeningA1B2Submit_(payload);
 *
 * Phân tuyến theo action: MỌI bài nộp của module Luyện nghe (A1, A2, B1, B2) vào ĐÚNG MỘT tab cố định
 * "LISTENING A1-B2", với mọi lớp (kể cả học sinh lớp IELTS K3 làm Listening A1). Giữ nguyên tên lớp học sinh tự nhập.
 *
 * Website tự chấm (grade.mjs). Điểm gửi về là ĐIỂM LUYỆN TẬP để giáo viên theo dõi. Cột "Loại điểm" chỉ ghi
 * "Chính thức" khi bài đồng thời officialScoring === true và mappingStatus === "verified"; còn lại ghi "Luyện tập".
 * Mỗi lần nộp (cả bài hoặc luyện câu sai) là MỘT dòng; cùng submissionId gửi lại → thành công, không ghi thêm.
 *
 * An toàn dữ liệu: KHÔNG dùng clear(), clearContents(), deleteSheet(), deleteRows(); chỉ đụng tab LISTENING A1-B2.
 */

var LN_SYNC = {
  TAB: 'LISTENING A1-B2',
  HEADERS: ['Thời điểm nộp', 'Học sinh', 'Lớp', 'Trình độ', 'Unit', 'Tên bài', 'Mã bài', 'Chế độ', 'Lần làm', 'Đúng', 'Tổng',
    'Điểm /10', 'Tỷ lệ %', 'Câu sai', 'Câu bỏ trống', 'Thời gian làm (giây)', 'Lượt nghe', 'Loại điểm', 'Trạng thái đối chiếu',
    'Phiên bản', 'Mã lần nộp', 'Thời điểm máy chủ nhận'],
  COLUMN_WIDTHS: [150, 200, 140, 75, 60, 240, 130, 130, 70, 60, 60, 75, 80, 220, 180, 120, 80, 100, 170, 80, 200, 150],
  COL: { SUBMITTED: 1, PCT: 13, WRONG: 14, BLANK: 15, ID: 21, RECEIVED: 22, TEXT: [20] },
  LEVELS: { a1: 'A1', a2: 'A2', b1: 'B1', b2: 'B2' },
  MODES: { full: 'Cả bài', wrong: 'Luyện câu sai' },
  MAPPING_LABELS: {
    verified: 'Đã duyệt (verified)',
    auto_matched: 'Đối chiếu tự động (auto_matched)',
    supplement: 'Bài bổ sung (supplement)'
  },
  CLASS_MAX: 40,
  MAX_ITEMS: 200,
  MAX_PLAY_COUNT: 9999
};

/** Gọi từ doPost khi payload.action === 'listening_a1_b2_submit'. Luôn trả JSON. */
function handleListeningA1B2Submit_(payload) {
  var input;
  try {
    input = lnValidate_(payload);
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
      sheet = ieltsEnsureTab_(ss, LN_SYNC.TAB, LN_SYNC.HEADERS, LN_SYNC.COLUMN_WIDTHS).sheet;
    } catch (err) {
      if (err && err.userMessage) {
        console.error('listening_a1_b2_submit SHEET_SCHEMA');
        return json_({ ok: false, retry: true, code: 'SHEET_SCHEMA', message: 'Tab LISTENING A1-B2 chưa sẵn sàng. Giáo viên cần kiểm tra Google Sheets.' });
      }
      throw err;
    }
    if (ieltsFindId_(sheet, LN_SYNC.COL.ID, input.submissionId)) {
      return json_({ ok: true, submissionId: input.submissionId, duplicate: true });
    }
    var now = new Date();
    var row = [
      ieltsSheetDate_(ss, input.submittedAt),
      ieltsSafe_(input.name),
      ieltsSafe_(input.className),
      LN_SYNC.LEVELS[input.level],
      input.unit === null ? '' : input.unit,
      ieltsSafe_(input.title),
      ieltsSafe_(input.lessonId),
      LN_SYNC.MODES[input.mode],
      input.attemptNo === null ? '' : input.attemptNo,
      input.correct,
      input.total,
      Math.round(100 * input.correct / input.total) / 10,
      input.correct / input.total,
      input.wrong.length ? input.wrong.join(', ') : IELTS_SYNC.EMPTY_LIST,
      input.blank.length ? input.blank.join(', ') : IELTS_SYNC.EMPTY_LIST,
      input.durationSec === null ? '' : input.durationSec,
      input.playCount === null ? '' : input.playCount,
      input.official ? 'Chính thức' : 'Luyện tập',
      LN_SYNC.MAPPING_LABELS[input.mappingStatus] || input.mappingStatus,
      input.version,
      input.submissionId,
      ieltsSheetDate_(ss, now)
    ];
    ieltsAppendRow_(sheet, row, LN_SYNC.COL);
    return json_({ ok: true, submissionId: input.submissionId, duplicate: false });
  } catch (err) {
    console.error('listening_a1_b2_submit WRITE_FAILED: ' + (err && err.message ? String(err.message).slice(0, 200) : 'unknown'));
    return json_({ ok: false, retry: true, code: 'WRITE_FAILED', message: 'Chưa lưu được kết quả, website sẽ tự gửi lại.' });
  } finally {
    lock.releaseLock();
  }
}

function lnValidate_(p) {
  var bad = ieltsBad_;
  if (!p || typeof p !== 'object' || Array.isArray(p)) bad('Dữ liệu kết quả không hợp lệ.');
  var size;
  try { size = JSON.stringify(p).length; } catch (e) { bad('Dữ liệu kết quả không hợp lệ.'); }
  if (size > IELTS_SYNC.MAX_BODY) bad('Dữ liệu gửi lên quá lớn.');

  var id = p.submissionId;
  if (typeof id !== 'string' || !/^[A-Za-z0-9_-]{8,64}$/.test(id)) bad('Mã lần nộp không hợp lệ.');

  var name = ieltsCleanText_(p.name, IELTS_SYNC.NAME_MAX + 1);
  if (name.length < 2) bad('Thiếu họ và tên học sinh.');
  if (name.length > IELTS_SYNC.NAME_MAX) bad('Họ và tên quá dài.');

  // A1–B2: giữ tên lớp học sinh tự nhập (không bắt chọn lớp IELTS), chỉ chặn rỗng / quá dài / ký tự đặc biệt.
  var className = ieltsCleanText_(p.classCode, LN_SYNC.CLASS_MAX + 1);
  if (!className) bad('Thiếu lớp.');
  if (className.length > LN_SYNC.CLASS_MAX || /[<>{}\[\]\\=+@"]/.test(className) || /^[-']/.test(className)) bad('Lớp không hợp lệ.');

  var level = typeof p.level === 'string' ? p.level.trim().toLowerCase() : '';
  if (!LN_SYNC.LEVELS.hasOwnProperty(level)) bad('Trình độ không hợp lệ.');

  var mode = typeof p.mode === 'string' ? p.mode : '';
  if (!LN_SYNC.MODES.hasOwnProperty(mode)) bad('Chế độ làm bài không hợp lệ.');

  var lessonId = p.lessonId;
  if (typeof lessonId !== 'string' || !/^[a-z0-9][a-z0-9_-]{0,59}$/.test(lessonId)) bad('Mã bài không hợp lệ.');
  if (lessonId.indexOf(level + '-') !== 0) bad('Mã bài không thuộc trình độ đã gửi.');
  var unitId = p.unitId;
  if (unitId !== undefined && unitId !== null && (typeof unitId !== 'string' || !/^[a-z0-9][a-z0-9_-]{0,39}$/.test(unitId))) bad('Mã Unit không hợp lệ.');
  var unit = ieltsOptInt_(p.unitNumber, 1, 99, 'Unit');
  if (unit === null && typeof unitId === 'string') {
    var um = /-u(\d{1,2})$/.exec(unitId);
    if (um) unit = Number(um[1]);
  }
  var title = ieltsCleanText_(p.lessonTitle, IELTS_SYNC.TITLE_MAX) || lessonId;

  var version = typeof p.version === 'string' ? p.version.trim() : '';
  if (!/^\d{1,3}(\.\d{1,3}){0,3}$/.test(version)) bad('Phiên bản dữ liệu không hợp lệ.');

  var attemptNo = ieltsOptInt_(p.attempt, 1, IELTS_SYNC.MAX_ATTEMPT_NO, 'Lần làm');
  if (!ieltsIsInt_(p.total) || p.total < 1 || p.total > LN_SYNC.MAX_ITEMS) bad('Tổng số câu không hợp lệ.');
  if (!ieltsIsInt_(p.correct) || p.correct < 0 || p.correct > p.total) bad('Số câu đúng không hợp lệ.');
  var wrong = lnLabelList_(p.wrongLabels, 'câu sai');
  var blank = lnLabelList_(p.blankLabels, 'câu bỏ trống');
  for (var i = 0; i < blank.length; i++) if (wrong.indexOf(blank[i]) !== -1) bad('Một câu không thể vừa sai vừa bỏ trống.');
  if (p.correct + wrong.length + blank.length !== p.total) bad('Số câu đúng, sai, bỏ trống không khớp tổng số câu.');

  var mapping = typeof p.mappingStatus === 'string' ? p.mappingStatus.trim() : '';
  if (!/^[a-z_]{1,30}$/.test(mapping)) bad('Trạng thái đối chiếu không hợp lệ.');
  var official = p.officialScoring === true && mapping === 'verified';

  return {
    submissionId: id, name: name, className: className, level: level, mode: mode,
    lessonId: lessonId, unit: unit, title: title, version: version, attemptNo: attemptNo,
    correct: p.correct, total: p.total, wrong: wrong, blank: blank,
    durationSec: ieltsOptInt_(p.durationSec, 0, IELTS_SYNC.MAX_DURATION_SEC, 'Thời gian làm'),
    playCount: ieltsOptInt_(p.playCount, 0, LN_SYNC.MAX_PLAY_COUNT, 'Lượt nghe'),
    mappingStatus: mapping, official: official, submittedAt: ieltsParseTime_(p.submittedAt)
  };
}

/** Nhãn câu giống giao diện: "3" (bài một phần) hoặc "G2-Q03" (bài nhiều phần). Không trùng. */
function lnLabelList_(v, label) {
  if (v === undefined || v === null) return [];
  if (!Array.isArray(v) || v.length > LN_SYNC.MAX_ITEMS) ieltsBad_('Danh sách ' + label + ' không hợp lệ.');
  var seen = {};
  for (var i = 0; i < v.length; i++) {
    if (typeof v[i] !== 'string' || !/^(?:G[1-9][0-9]?-Q[0-9]{2,3}|[1-9][0-9]{0,2})$/.test(v[i])) ieltsBad_('Danh sách ' + label + ' không hợp lệ.');
    if (seen[v[i]]) ieltsBad_('Danh sách ' + label + ' bị trùng.');
    seen[v[i]] = true;
  }
  return v.slice();
}
