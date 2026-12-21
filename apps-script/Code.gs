/**
 * BACKEND NHẬN BÀI NỘP – HỌC TOEIC CÙNG THẦY TRẦN BẰNG
 * =====================================================
 * Google Apps Script Web App. NHẬN bài nộp, chấm theo sheet DAP_AN và ghi vào Google Spreadsheet.
 * Không có chức năng đọc/trả danh sách hay bài làm của học sinh khác.
 *
 * NHIỀU KHÓA HỌC: dùng chung một Spreadsheet, một Web App, một sheet TONG_HOP.
 * Mỗi khóa có sheet đáp án RIÊNG, khai báo trong CONFIG.COURSES (không nhận tên sheet từ trình duyệt):
 *    KHOA_NGU_PHAP_25_BUOI → DAP_AN          KHOA_LUYEN_12_THI → DAP_AN_12_THI
 * Đáp án được tra theo (mã khóa + mã buổi + mã câu), nên B01-MCQ-01 của hai khóa không bao giờ bị lẫn.
 *
 * Hai loại bài nộp:
 *  - action "submit_lesson": bài tập theo buổi của các khóa học (đề bốc ngẫu nhiên 30/50/full câu).
 *    Ghi MỘT dòng vào TONG_HOP (không tạo sheet riêng cho từng bài), gồm mã câu sai, bài dịch chờ chấm
 *    và danh sách câu đã bốc. Trả về kết quả chấm của CHÍNH bài vừa nộp sau khi đã ghi thành công.
 *  - action "submit": trang làm bài cũ (topic.html#grammar-XX), giữ nguyên như trước.
 *  - action "submit_toeic" (Toeic.gs), "ielts_submit" (Ielts.gs, tab K1–K5),
 *    "listening_a1_b2_submit" (ListeningA1B2.gs, tab LISTENING A1-B2): kết quả luyện tập do website tự chấm.
 *  - action "ielts_writing_submit" (IeltsWriting.gs, tab K1–K5): bài IELTS Writing chờ giáo viên chấm.
 *  - action "ielts_full_test_submit" (IeltsFullTest.gs, tab FULL TEST K1–K5): một dòng tổng hợp cho mỗi lượt Full Test.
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
  ANSWER_SHEET: 'DAP_AN', // sheet đáp án của khóa mặc định (và của trang cũ topic.html)

  // ---- Các khóa học ----
  // Mã khóa (courseId) PHẢI khớp với SITE_CONFIG.COURSES[...].ID trong assets/js/config.js.
  // answerSheet: sheet đáp án riêng của khóa. Thêm khóa mới: thêm một dòng ở đây rồi chạy lại setup().
  COURSES: {
    KHOA_NGU_PHAP_25_BUOI: { title: 'Khóa 25 chuyên đề ngữ pháp', answerSheet: 'DAP_AN' },
    KHOA_LUYEN_12_THI: { title: 'Luyện tập 12 thì trong tiếng Anh', answerSheet: 'DAP_AN_12_THI' }
  },
  // Bài nộp KHÔNG có courseId (phiên bản website cũ) được coi là của khóa này.
  DEFAULT_COURSE_ID: 'KHOA_NGU_PHAP_25_BUOI',
  // Phải khớp với SITE_CONFIG.CLASSES trong assets/js/config.js
  ALLOWED_CLASSES: ['TOEIC GEN 1', 'TOEIC GEN 2', 'IELTS K1', 'IELTS K2', 'IELTS K3', 'IELTS K4', 'IELTS K5', 'FOUNDATION'],
  MAX_QUESTIONS: { A: 50, B: 50, C: 20 },
  MAX_LENGTH: { A: 1, B: 200, C: 1000 },
  MAX_NAME_LENGTH: 100,
  MAX_TITLE_LENGTH: 200,
  MAX_QUESTION_TEXT: 1000,
  TOPIC_ID_PATTERN: /^grammar-(0[1-9]|1[0-9]|2[0-5])$/,
  // Trang cũ: true thì trả điểm tự động về cho học sinh. Bài tập theo buổi luôn trả kết quả chi tiết.
  RETURN_SCORE_TO_STUDENT: false,

  // ---- Bài tập theo buổi ----
  LESSON_ID_PATTERN: /^[A-Za-z0-9_]{1,20}$/,
  // Phải khớp với SITE_CONFIG.EXAM_FORMATS trong assets/js/config.js
  EXAM_FORMATS: {
    de30: { label: 'Đề 30 câu', multiple_choice: 10, fill_blank: 10, translation: 10 },
    de50: { label: 'Đề 50 câu', multiple_choice: 20, fill_blank: 20, translation: 10 },
    full: { label: 'Đề full', multiple_choice: 50, fill_blank: 50, translation: 20 }
  },
  LESSON_MAX_LENGTH: { multiple_choice: 1, fill_blank: 200, translation: 1000 }
};

var TECH_ID_HEADER = 'Mã kỹ thuật (không sửa)';
var SUMMARY_HEADERS = [
  'Mã bài nộp', 'Thời gian nộp', 'Họ và tên học sinh', 'Lớp', 'Mã chuyên đề', 'Tên chuyên đề',
  'Tổng số câu đã trả lời', 'Điểm trắc nghiệm', 'Điểm phần tự điền', 'Trạng thái chấm phần dịch',
  'Tên sheet chi tiết', 'Trạng thái ghi nhận bài nộp', TECH_ID_HEADER,
  // Thêm cho bài tập theo buổi (tự thêm vào sheet TONG_HOP cũ nếu chưa có)
  'Dạng đề', 'Mã đề', 'Điểm tạm tính (câu chấm tự động)', 'Số câu chờ giáo viên chấm', 'Số câu chưa trả lời',
  'Mã câu sai', 'Bài dịch / câu chờ giáo viên chấm', 'Danh sách câu đã bốc',
  // Nhiều khóa học (thêm vào cuối, không đổi thứ tự cột cũ). Dùng Bộ lọc của Google Sheets để xem theo khóa.
  'Mã khóa học', 'Tên khóa học'
];
var ANSWER_HEADERS = ['Mã chuyên đề', 'Mã câu', 'Đáp án', 'Ghi chú', 'Loại câu', 'Cách chấm', 'Giải thích', 'Đáp án (nội dung)', 'Nội dung câu hỏi'];
var DETAIL_HEADERS = ['Phần', 'Mã câu', 'Nội dung câu hỏi', 'Câu trả lời của học sinh', 'Đáp án đúng', 'Kết quả chấm tự động', 'Ghi chú chấm bài'];
var PART_NAMES = { A: 'A – Trắc nghiệm', B: 'B – Tự điền', C: 'C – Dịch Việt-Anh' };
var LESSON_PART_NAMES = { multiple_choice: 'Trắc nghiệm', fill_blank: 'Tự điền', translation: 'Dịch Việt–Anh' };
var LESSON_TYPES = ['multiple_choice', 'fill_blank', 'translation'];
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
  if (payload && payload.action === 'submit_lesson') return handleLessonSubmit_(payload);
  if (payload && payload.action === 'submit_toeic') return handleToeicSubmit_(payload);
  if (payload && payload.action === 'ielts_submit') return handleIeltsSubmit_(payload);
  if (payload && payload.action === 'ielts_writing_submit') return handleIeltsWritingSubmit_(payload);
  if (payload && payload.action === 'ielts_full_test_submit') return handleIeltsFullTestSubmit_(payload);
  if (payload && payload.action === 'listening_a1_b2_submit') return handleListeningA1B2Submit_(payload);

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

    var row = {};
    row['Mã bài nộp'] = code;
    row['Thời gian nộp'] = now;
    row['Họ và tên học sinh'] = safe_(input.name);
    row['Lớp'] = safe_(input.className);
    row['Mã chuyên đề'] = input.topicId;
    row['Tên chuyên đề'] = safe_(input.topicTitle);
    row['Tổng số câu đã trả lời'] = grading.answeredCount + '/' + grading.totalCount;
    row['Điểm trắc nghiệm'] = grading.scoreA;
    row['Điểm phần tự điền'] = grading.scoreB;
    row['Trạng thái chấm phần dịch'] = grading.statusC;
    row['Tên sheet chi tiết'] = detailSheet.getName();
    row['Trạng thái ghi nhận bài nộp'] = 'Đã ghi nhận';
    row[TECH_ID_HEADER] = input.submissionId;
    appendByHeaders_(summary, row);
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

// ======================================================================
//                    BÀI TẬP THEO BUỔI (submit_lesson)
// ======================================================================

function handleLessonSubmit_(payload) {
  var input;
  try {
    input = validateLesson_(payload);
  } catch (err) {
    return fail_('INVALID', err.message);
  }

  var ss, key, graded;
  try {
    ss = getSpreadsheet_();
    key = loadLessonKey_(ss, input.lessonId, input.courseId); // chỉ đọc sheet đáp án của đúng khóa
    checkItemsAgainstKey_(input, key); // ném lỗi nếu đề không khớp ngân hàng câu hỏi
    graded = gradeLesson_(input, key);
  } catch (err) {
    if (err && err.userMessage) return fail_('INVALID', err.userMessage);
    console.error('Lỗi chấm bài: ' + (err && err.stack || err));
    return fail_('WRITE_FAILED', 'Hệ thống chưa chấm được bài. Em vui lòng bấm "Nộp lại" hoặc báo giáo viên.');
  }

  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(25000);
  } catch (err) {
    return fail_('BUSY', 'Hệ thống đang bận, em vui lòng bấm "Nộp lại" sau vài giây.');
  }

  try {
    var summary = ensureSheet_(ss, CONFIG.SUMMARY_SHEET, SUMMARY_HEADERS);
    var existing = findSubmission_(summary, input.submissionId);
    if (existing) {
      // Nộp lại cùng một lượt (ví dụ mạng lỗi): không ghi thêm, trả lại kết quả.
      return json_({ ok: true, duplicate: true, submissionId: input.submissionId, submissionCode: existing.code,
        receivedAt: existing.time, result: publicResult_(graded) });
    }

    var now = new Date();
    var code = input.submissionId.replace(/-/g, '').slice(0, 8).toUpperCase();
    var fmt = CONFIG.EXAM_FORMATS[input.format];
    var s = graded.scores;

    var row = {};
    row['Mã bài nộp'] = code;
    row['Thời gian nộp'] = now;
    row['Họ và tên học sinh'] = safe_(input.name);
    row['Lớp'] = safe_(input.className);
    row['Mã chuyên đề'] = input.lessonId;
    row['Tên chuyên đề'] = safe_(input.lessonTitle);
    row['Tổng số câu đã trả lời'] = s.answered + '/' + s.total;
    row['Điểm trắc nghiệm'] = scoreText_(s.multiple_choice);
    row['Điểm phần tự điền'] = scoreText_(s.fill_blank) + (s.fill_blank.pending ? ' (+' + s.fill_blank.pending + ' câu chờ GV)' : '');
    row['Trạng thái chấm phần dịch'] = s.translation.count ? 'Chờ chấm (' + s.translation.pending + '/' + s.translation.count + ' câu có trả lời)' : 'Không có';
    row['Trạng thái ghi nhận bài nộp'] = 'Đã ghi nhận';
    row[TECH_ID_HEADER] = input.submissionId;
    row['Dạng đề'] = fmt.label;
    row['Mã đề'] = safe_(input.attemptCode);
    row['Điểm tạm tính (câu chấm tự động)'] = s.provisional.total ? s.provisional.correct + '/' + s.provisional.total : 'Chưa có';
    row['Số câu chờ giáo viên chấm'] = s.pending;
    row['Số câu chưa trả lời'] = s.unanswered;
    // Không tạo sheet riêng cho từng bài: mọi thông tin cần thiết nằm trên một dòng TONG_HOP.
    row['Mã câu sai'] = graded.items.filter(function (g) { return g.status === 'incorrect' || g.status === 'blank'; })
      .map(function (g) { return g.id; }).join(', ');
    row['Bài dịch / câu chờ giáo viên chấm'] = safe_(graded.items.filter(function (g) { return g.status === 'pending'; })
      .map(function (g) { return g.id + ': ' + g.answer; }).join('\n').slice(0, 45000));
    row['Danh sách câu đã bốc'] = input.items.map(function (it) { return it.id; }).join(', ');
    row['Mã khóa học'] = input.courseId;
    row['Tên khóa học'] = getCourse_(input.courseId).title; // lấy từ cấu hình backend, không lấy từ trình duyệt
    appendByHeaders_(summary, row);
    SpreadsheetApp.flush();

    return json_({ ok: true, submissionId: input.submissionId, submissionCode: code, receivedAt: now.toISOString(),
      result: publicResult_(graded) });
  } catch (err) {
    console.error('Lỗi ghi bài nộp theo buổi: ' + (err && err.stack || err));
    return fail_('WRITE_FAILED', 'Hệ thống chưa ghi được bài nộp. Em vui lòng bấm "Nộp lại" hoặc báo giáo viên.');
  } finally {
    lock.releaseLock();
  }
}

function userError_(msg) { var e = new Error(msg); e.userMessage = msg; return e; }

/** Cấu hình một khóa theo mã khóa, hoặc null nếu mã không được khai báo. */
function getCourse_(courseId) {
  courseId = String(courseId || '');
  return Object.prototype.hasOwnProperty.call(CONFIG.COURSES, courseId) ? CONFIG.COURSES[courseId] : null;
}

/**
 * Xác định khóa của bài nộp:
 *  - không gửi courseId (website phiên bản cũ) → khóa mặc định;
 *  - có courseId nhưng không khai báo trong CONFIG.COURSES → từ chối.
 */
function resolveCourseId_(raw) {
  if (raw === undefined || raw === null || String(raw).trim() === '') return CONFIG.DEFAULT_COURSE_ID;
  var id = String(raw).trim();
  if (!/^[A-Za-z0-9_]{1,60}$/.test(id) || !getCourse_(id)) throw new Error('Khóa học không hợp lệ.');
  return id;
}

function validateLesson_(p) {
  if (!p || typeof p !== 'object') throw new Error('Yêu cầu không hợp lệ.');
  var submissionId = String(p.submissionId || '');
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(submissionId)) throw new Error('Mã bài nộp không hợp lệ.');

  var courseId = resolveCourseId_(p.courseId);

  var lessonId = String(p.lessonId || '');
  if (!CONFIG.LESSON_ID_PATTERN.test(lessonId)) throw new Error('Mã buổi học không hợp lệ.');

  var format = String(p.format || '');
  var fmt = CONFIG.EXAM_FORMATS.hasOwnProperty(format) ? CONFIG.EXAM_FORMATS[format] : null;
  if (!fmt) throw new Error('Dạng đề không hợp lệ.');

  var student = p.student || {};
  var name = clean_(student.name, CONFIG.MAX_NAME_LENGTH);
  if (name.length < 2) throw new Error('Thiếu họ và tên học sinh.');
  if (/[<>{}\[\]\\=]/.test(name)) throw new Error('Họ và tên chứa ký tự không hợp lệ.');
  var className = String(student.className || '');
  if (CONFIG.ALLOWED_CLASSES.indexOf(className) === -1) throw new Error('Lớp không hợp lệ.');

  if (!Array.isArray(p.items)) throw new Error('Bài nộp không có câu hỏi.');
  var idPattern = new RegExp('^' + lessonId + '-[A-Za-z0-9_-]{1,30}$');
  var seen = {};
  var counts = { multiple_choice: 0, fill_blank: 0, translation: 0 };
  var items = p.items.map(function (it) {
    it = it || {};
    var id = String(it.id || '');
    var type = String(it.type || '');
    if (!idPattern.test(id)) throw new Error('Mã câu không thuộc buổi đã chọn: ' + id.slice(0, 40));
    if (seen[id]) throw new Error('Đề bị trùng câu: ' + id);
    seen[id] = true;
    if (LESSON_TYPES.indexOf(type) === -1) throw new Error('Dạng câu không hợp lệ: ' + id);
    counts[type]++;
    var ans = clean_(it.answer, CONFIG.LESSON_MAX_LENGTH[type]);
    if (type === 'multiple_choice' && ans && !/^[A-H]$/.test(ans)) throw new Error('Đáp án trắc nghiệm không hợp lệ: ' + id);
    return { id: id, type: type, answer: ans, prompt: clean_(it.prompt, CONFIG.MAX_QUESTION_TEXT) };
  });
  LESSON_TYPES.forEach(function (t) {
    if (counts[t] !== fmt[t]) throw new Error(fmt.label + ' cần ' + fmt[t] + ' câu ' + LESSON_PART_NAMES[t].toLowerCase() + ', bài nộp có ' + counts[t] + ' câu.');
  });

  var flagged = Array.isArray(p.flagged) ? p.flagged.filter(function (x) { return seen[String(x)]; }).map(String) : [];
  return {
    submissionId: submissionId.toLowerCase(),
    attemptCode: clean_(p.attemptCode, 20).replace(/[^A-Za-z0-9-]/g, ''),
    courseId: courseId,
    lessonId: lessonId,
    lessonTitle: clean_(p.lessonTitle, CONFIG.MAX_TITLE_LENGTH) || lessonId,
    format: format,
    name: name,
    className: className,
    items: items,
    flagged: flagged,
    startedAt: clean_(p.startedAt, 40)
  };
}

/**
 * Đọc sheet đáp án CỦA ĐÚNG KHÓA theo tên cột. Trả về { id: {...} } của một buổi.
 * Khóa chưa có sheet đáp án → báo lỗi rõ ràng (không chấm, không tra sang sheet của khóa khác).
 * Sheet có nhưng buổi chưa có đáp án → trả {} (bài vẫn được lưu, các câu chờ giáo viên chấm như trước).
 */
function loadLessonKey_(ss, lessonId, courseId) {
  var course = getCourse_(courseId || CONFIG.DEFAULT_COURSE_ID);
  if (!course) throw userError_('Khóa học không hợp lệ.');
  var sheet = ss.getSheetByName(course.answerSheet);
  var key = {};
  if (!sheet) {
    throw userError_('Khóa "' + course.title + '" chưa được cấu hình đáp án (thiếu sheet ' + course.answerSheet +
      '). Bài làm của em vẫn được giữ trên máy này, em vui lòng báo giáo viên.');
  }
  if (sheet.getLastRow() < 2) return key;
  var values = sheet.getRange(1, 1, sheet.getLastRow(), sheet.getLastColumn()).getDisplayValues();
  var head = values[0].map(function (h) { return String(h).trim(); });
  function col(name) { return head.indexOf(name); }
  var c = {
    lesson: col('Mã chuyên đề'), id: col('Mã câu'), answer: col('Đáp án'), note: col('Ghi chú'),
    type: col('Loại câu'), mode: col('Cách chấm'), expl: col('Giải thích'), text: col('Đáp án (nội dung)'), prompt: col('Nội dung câu hỏi')
  };
  if (c.lesson < 0 || c.id < 0 || c.answer < 0) return key;
  function get(r, i) { return i < 0 ? '' : String(r[i] || '').trim(); }
  for (var i = 1; i < values.length; i++) {
    var r = values[i];
    if (get(r, c.lesson) !== lessonId) continue;
    var id = get(r, c.id);
    if (!id) continue;
    var type = get(r, c.type) || guessType_(id);
    var list = get(r, c.answer).split('|').map(function (x) { return x.trim(); }).filter(String);
    key[id] = {
      type: type,
      mode: get(r, c.mode),
      accepted: list,
      note: get(r, c.note),
      explanation: get(r, c.expl),
      correctText: get(r, c.text),
      prompt: get(r, c.prompt)
    };
  }
  return key;
}

function guessType_(id) {
  if (/-MCQ-/i.test(id)) return 'multiple_choice';
  if (/-FILL-/i.test(id)) return 'fill_blank';
  if (/-TRANS-/i.test(id)) return 'translation';
  return '';
}

/** Nếu buổi đã có đáp án trong DAP_AN thì mọi câu nộp lên phải có trong ngân hàng và đúng dạng. */
function checkItemsAgainstKey_(input, key) {
  if (!Object.keys(key).length) return; // chưa nhập đáp án: vẫn lưu bài, các câu chờ giáo viên
  var bad = input.items.filter(function (it) { return !key[it.id] || key[it.id].type !== it.type; })
    .map(function (it) { return it.id; });
  if (bad.length) {
    throw userError_('Đề không khớp với ngân hàng câu hỏi hiện tại (' + bad.slice(0, 5).join(', ') +
      (bad.length > 5 ? '...' : '') + '). Em tải lại trang và làm đề mới, hoặc báo giáo viên.');
  }
}

/** Chuẩn hóa để so khớp câu tự điền: khoảng trắng, chữ hoa/thường, dấu nháy cong. Không bỏ từ hay dấu câu. */
function normalizeFill_(s) {
  var t = String(s || '');
  if (t.normalize) t = t.normalize('NFC');
  return t.replace(/[‘’ʼ`´]/g, "'").replace(/[“”]/g, '"').replace(/\s+/g, ' ').trim().toLowerCase();
}

/** Chấm (hàm thuần, không đụng spreadsheet – dễ kiểm thử). */
function gradeLesson_(input, key) {
  var items = [];
  var s = {
    total: input.items.length, answered: 0, unanswered: 0, pending: 0,
    multiple_choice: { count: 0, correct: 0, graded: 0, pending: 0 },
    fill_blank: { count: 0, correct: 0, graded: 0, pending: 0 },
    translation: { count: 0, answered: 0, pending: 0 },
    provisional: { correct: 0, total: 0, percent: null }
  };
  input.items.forEach(function (it) {
    var k = key[it.id] || null;
    var ans = it.answer;
    var has = ans !== '';
    var g = { id: it.id, type: it.type, answer: ans, status: '', correctOption: '', correctText: '',
      accepted: [], samples: [], explanation: k ? k.explanation : '', reviewNote: '', prompt: (k && k.prompt) || it.prompt, note: k ? k.note : '' };
    if (has) s.answered++; else s.unanswered++;
    var st = s[it.type];
    st.count++;

    if (it.type === 'multiple_choice') {
      var co = k && k.accepted.length ? k.accepted[0].toUpperCase() : '';
      if (!co) { g.status = has ? 'pending' : 'skipped'; g.reviewNote = 'Chưa có đáp án trong hệ thống.'; }
      else {
        g.correctOption = co; g.correctText = k.correctText;
        g.status = !has ? 'blank' : (ans === co ? 'correct' : 'incorrect');
      }
    } else if (it.type === 'fill_blank') {
      var auto = k && k.accepted.length && k.mode !== 'teacher_review';
      if (!auto) {
        g.status = has ? 'pending' : 'skipped';
        g.samples = k ? k.accepted : [];
        if (!k || !k.accepted.length) g.reviewNote = 'Chưa có đáp án đủ tin cậy để chấm tự động.';
      } else {
        g.accepted = k.accepted;
        var n = normalizeFill_(ans);
        var ok = has && k.accepted.some(function (a) { return normalizeFill_(a) === n; });
        g.status = !has ? 'blank' : (ok ? 'correct' : 'incorrect');
        if (g.status === 'incorrect' && /review/.test(k.mode)) {
          g.reviewNote = 'Nếu cách viết của em cũng đúng ngữ pháp, giáo viên có thể xem lại câu này.';
        }
      }
    } else { // translation: không bao giờ tự chấm sai
      g.status = has ? 'pending' : 'skipped';
      g.samples = k ? k.accepted : [];
      if (has) st.answered++;
    }

    if (g.status === 'correct' || g.status === 'incorrect' || g.status === 'blank') {
      st.graded++;
      s.provisional.total++;
      if (g.status === 'correct') { st.correct++; s.provisional.correct++; }
    } else if (g.status === 'pending') {
      st.pending++; s.pending++;
    }
    items.push(g);
  });
  if (s.provisional.total) s.provisional.percent = Math.round((s.provisional.correct / s.provisional.total) * 1000) / 10;
  return { items: items, scores: s };
}

/** Kết quả trả cho học sinh: chỉ của bài vừa nộp, không có thông tin của người khác. */
function publicResult_(graded) {
  return {
    scores: graded.scores,
    items: graded.items.map(function (g) {
      return { id: g.id, status: g.status, correctOption: g.correctOption, correctText: g.correctText,
        accepted: g.accepted, samples: g.samples, explanation: g.explanation, reviewNote: g.reviewNote };
    })
  };
}

function scoreText_(st) {
  if (!st.count) return 'Không có';
  if (!st.graded) return 'Chưa có đáp án';
  return st.correct + '/' + st.graded;
}

// ------------------------- KIỂM TRA DỮ LIỆU (trang cũ) -------------------------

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

// ------------------------- CHẤM ĐIỂM (trang cũ) -------------------------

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

/** Tạo sheet nếu chưa có; nếu đã có thì bổ sung các cột tiêu đề còn thiếu vào cuối (không xóa/đổi cột cũ). */
function ensureSheet_(ss, name, headers) {
  var sheet = ss.getSheetByName(name);
  if (!sheet) {
    sheet = ss.insertSheet(name, 0);
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]).setFontWeight('bold').setBackground('#d32f2f').setFontColor('#ffffff');
    sheet.setFrozenRows(1);
    return sheet;
  }
  var lastCol = Math.max(sheet.getLastColumn(), 1);
  var current = sheet.getRange(1, 1, 1, lastCol).getDisplayValues()[0].map(function (h) { return String(h).trim(); });
  var missing = headers.filter(function (h) { return current.indexOf(h) === -1; });
  if (missing.length && current.join('') !== '') {
    sheet.getRange(1, lastCol + 1, 1, missing.length).setValues([missing])
      .setFontWeight('bold').setBackground('#d32f2f').setFontColor('#ffffff');
  }
  return sheet;
}

function headerIndex_(sheet) {
  var lastCol = Math.max(sheet.getLastColumn(), 1);
  var head = sheet.getRange(1, 1, 1, lastCol).getDisplayValues()[0];
  var map = {};
  head.forEach(function (h, i) { map[String(h).trim()] = i; });
  return { map: map, width: lastCol };
}

/** Thêm một dòng mới (không ghi đè dòng cũ), đặt giá trị theo tên cột. */
function appendByHeaders_(sheet, obj) {
  var h = headerIndex_(sheet);
  var row = [];
  for (var i = 0; i < h.width; i++) row.push('');
  Object.keys(obj).forEach(function (k) { if (h.map.hasOwnProperty(k)) row[h.map[k]] = obj[k]; });
  sheet.appendRow(row);
}

function findSubmission_(summary, submissionId) {
  var last = summary.getLastRow();
  if (last < 2) return null;
  var h = headerIndex_(summary);
  var col = h.map.hasOwnProperty(TECH_ID_HEADER) ? h.map[TECH_ID_HEADER] + 1 : 13;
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
 * CHẠY MỘT LẦN sau khi dán code: tạo sheet TONG_HOP và DAP_AN (nếu chưa có).
 * Đáp án khóa ngữ pháp: nhập file CSV do tools/dong_bo_hoc_lieu.py tạo vào sheet DAP_AN
 * (xem docs/HUONG-DAN-GOOGLE-SHEETS.md).
 */
function setup() {
  // Chạy lại nhiều lần vẫn an toàn: không xóa sheet, không xóa dữ liệu, không tạo cột trùng.
  // TONG_HOP: chỉ thêm các cột còn thiếu vào cuối (ví dụ "Mã khóa học", "Tên khóa học").
  var ss = getSpreadsheet_();
  ensureSheet_(ss, CONFIG.SUMMARY_SHEET, SUMMARY_HEADERS);
  var created = [];
  answerSheetNames_().forEach(function (name) {
    if (ss.getSheetByName(name)) return; // sheet đáp án đã có: giữ nguyên, không đụng vào
    var ans = ensureSheet_(ss, name, ANSWER_HEADERS);
    // Định dạng văn bản để Google Sheets không tự đổi đáp án thành số/ngày
    ans.getRange('A:I').setNumberFormat('@');
    created.push(name);
  });
  console.log('Đã kiểm tra sheet ' + CONFIG.SUMMARY_SHEET + ' và các sheet đáp án: ' + answerSheetNames_().join(', ') +
    (created.length ? ' (tạo mới: ' + created.join(', ') + ')' : ' (không tạo mới sheet nào)') + ' trong: ' + ss.getUrl());
}

/** Tên các sheet đáp án của mọi khóa (không trùng). */
function answerSheetNames_() {
  var names = [];
  Object.keys(CONFIG.COURSES).forEach(function (id) {
    var n = CONFIG.COURSES[id].answerSheet;
    if (n && names.indexOf(n) === -1) names.push(n);
  });
  if (names.indexOf(CONFIG.ANSWER_SHEET) === -1) names.unshift(CONFIG.ANSWER_SHEET);
  return names;
}

/** Chạy từ trình soạn thảo: thống kê số câu đáp án theo từng buổi, cho TỪNG KHÓA (DAP_AN, DAP_AN_12_THI...). */
function kiemTraDapAn() {
  var ss = getSpreadsheet_();
  Object.keys(CONFIG.COURSES).forEach(function (courseId) {
    var course = CONFIG.COURSES[courseId];
    console.log('===== ' + course.title + ' (' + courseId + ') – sheet ' + course.answerSheet + ' =====');
    var sheet = ss.getSheetByName(course.answerSheet);
    if (!sheet) { console.log('Chưa có sheet ' + course.answerSheet + '. Chạy hàm setup để tạo.'); return; }
    if (sheet.getLastRow() < 2) { console.log('Sheet ' + course.answerSheet + ' chưa có dữ liệu.'); return; }
    var values = sheet.getRange(1, 1, sheet.getLastRow(), sheet.getLastColumn()).getDisplayValues();
    var head = values[0].map(function (h) { return String(h).trim(); });
    var cL = head.indexOf('Mã chuyên đề'), cT = head.indexOf('Loại câu'), cM = head.indexOf('Cách chấm'), cI = head.indexOf('Mã câu');
    if (cL < 0) { console.log('Sheet ' + course.answerSheet + ' thiếu cột "Mã chuyên đề".'); return; }
    var stat = {}, seen = {}, dup = 0;
    values.slice(1).forEach(function (r) {
      var l = r[cL]; if (!l) return;
      var t = cT >= 0 ? r[cT] : '?';
      stat[l] = stat[l] || {};
      stat[l][t] = (stat[l][t] || 0) + 1;
      if (cM >= 0 && r[cM] === 'teacher_review') stat[l].teacher_review = (stat[l].teacher_review || 0) + 1;
      if (cI >= 0 && r[cI]) { var k = l + '|' + r[cI]; if (seen[k]) dup++; seen[k] = true; }
    });
    Object.keys(stat).sort().forEach(function (l) { console.log(l + ': ' + JSON.stringify(stat[l])); });
    if (dup) console.log('CẢNH BÁO: có ' + dup + ' mã câu bị lặp (dòng sau sẽ được dùng). Nên xóa dòng cũ.');
  });
}

/** Chạy thử ghi một bài nộp theo buổi của khóa 25 chuyên đề (lấy 30 câu đầu tiên của buổi trong DAP_AN). */
function testSubmitLesson() {
  testSubmitLessonFor_('KHOA_NGU_PHAP_25_BUOI', 'B03');
}

/** Chạy thử ghi một bài nộp của khóa Luyện tập 12 thì, Buổi 01 (cần có đáp án B01 trong DAP_AN_12_THI). */
function testSubmitLesson12Thi() {
  testSubmitLessonFor_('KHOA_LUYEN_12_THI', 'B01');
}

function testSubmitLessonFor_(courseId, lessonId) {
  var ss = getSpreadsheet_();
  var key;
  try { key = loadLessonKey_(ss, lessonId, courseId); }
  catch (err) { console.log('Không chạy thử được: ' + (err.userMessage || err.message)); return; }
  var ids = { multiple_choice: [], fill_blank: [], translation: [] };
  Object.keys(key).forEach(function (id) { if (ids[key[id].type]) ids[key[id].type].push(id); });
  var fmt = CONFIG.EXAM_FORMATS.de30;
  var items = [];
  LESSON_TYPES.forEach(function (t) {
    ids[t].slice(0, fmt[t]).forEach(function (id, i) {
      items.push({ id: id, type: t, answer: t === 'multiple_choice' ? (i % 2 ? 'A' : key[id].accepted[0]) : (i % 3 ? 'test' : '') });
    });
  });
  if (items.length !== fmt.multiple_choice + fmt.fill_blank + fmt.translation) {
    console.log('Sheet ' + getCourse_(courseId).answerSheet + ' chưa đủ đáp án của ' + lessonId + ' để tạo đề 30 câu.');
    return;
  }
  var fake = {
    action: 'submit_lesson', submissionId: Utilities.getUuid(), attemptCode: 'TEST-0001', courseId: courseId,
    lessonId: lessonId, lessonTitle: 'Buổi thử', format: 'de30',
    student: { name: 'Học Sinh Thử', className: 'FOUNDATION' }, items: items, flagged: []
  };
  console.log(doPost({ postData: { contents: JSON.stringify(fake) } }).getContent());
}

/** Chạy thử ghi một bài nộp giả của trang cũ (không qua website). */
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
