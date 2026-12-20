/**
 * File: Setup.gs – tạo spreadsheet quản trị, các tab, cấu hình mặc định, menu quản trị.
 * Chạy lại nhiều lần an toàn: không tạo trùng, không ghi đè cấu hình hay dữ liệu giáo viên đã nhập.
 */

var SR_SCHEMA = {
  CONFIG: ['key', 'value', 'description'],
  CLASSES: ['class_id', 'class_name', 'course_type', 'roster_mode', 'active', 'roster_confirmed', 'start_date', 'end_date', 'source_labels', 'notes'],
  STUDENTS: ['student_id', 'full_name', 'normalized_name', 'class_id', 'start_date', 'end_date', 'active', 'display_order', 'notes'],
  STUDENT_ALIASES: ['alias_id', 'student_id', 'class_id', 'original_name', 'normalized_alias', 'verified', 'notes'],
  STUDENT_REVIEW: ['review_id', 'issue_type', 'class_id', 'name', 'normalized_name', 'candidate_student_id', 'source', 'detail', 'resolved', 'teacher_note', 'detected_at'],
  ASSIGNMENTS: ['assignment_id', 'class_id', 'course_id', 'test_id', 'assignment_name', 'assigned_at', 'deadline', 'required', 'active', 'notes'],
  SOURCE_MAPPING: ['mapping_id', 'enabled', 'sheet_names', 'profile', 'record_kind', 'class_from', 'fixed_class_id', 'field_map_json', 'status', 'notes'],
  KNOWLEDGE_MAP: ['course_id', 'test_id', 'question', 'knowledge_tag', 'review_suggestion', 'notes'],
  DAILY_SUMMARY: ['period', 'class_id', 'roster_size', 'submitted_students', 'not_submitted', 'attempts', 'submission_rate', 'class_average', 'max_score', 'min_score', 'outside_roster', 'status', 'file_url', 'generated_at'],
  WEEKLY_SUMMARY: ['period', 'class_id', 'roster_size', 'submitted_students', 'not_submitted', 'attempts', 'submission_rate', 'class_average', 'prev_class_average', 'improved_students', 'support_students', 'status', 'file_url', 'generated_at'],
  MONTHLY_SUMMARY: ['period', 'class_id', 'roster_size', 'submitted_students', 'not_submitted', 'attempts', 'submission_rate', 'class_average', 'prev_class_average', 'improved_students', 'support_students', 'status', 'file_url', 'generated_at'],
  REPORT_QUEUE: ['job_key', 'report_type', 'period', 'class_id', 'student_id', 'status', 'retry_count', 'next_attempt_at', 'file_id', 'file_url', 'file_size', 'created_at', 'updated_at', 'error_code', 'error_message'],
  REPORT_LOG: ['report_id', 'report_type', 'period', 'class_id', 'student_id', 'created_at', 'completed_at', 'sent_at', 'file_id', 'file_url', 'status', 'retry_count', 'error_code', 'error_message'],
  WRITING_QUEUE: ['submission_id', 'student_id', 'student_name', 'class_id', 'task_type', 'topic_id', 'topic_title', 'submitted_at', 'attempt_number', 'word_count',
    'processing_status', 'review_status', 'tr_or_ta', 'cc', 'lr', 'gra', 'overall', 'docx_file_id', 'docx_url', 'email_status',
    'processed_at', 'error_message', 'source_sheet', 'request_id', 'essay_hash', 'feedback_file_id', 'retry_count', 'regenerate'],
  WRITING_LOG: ['logged_at', 'submission_id', 'action', 'status', 'detail'],
  AI_ANALYSIS_QUEUE: ['request_id', 'report_type', 'period', 'class_id', 'status', 'request_file_id', 'result_file_id', 'exported_at', 'imported_at', 'error_message'],
  ERROR_LOG: ['logged_at', 'where', 'error_code', 'error_message', 'context', 'resolved']
};

var SR_TAB_ORDER = ['HUONG_DAN', 'CONFIG', 'CLASSES', 'STUDENTS', 'STUDENT_ALIASES', 'STUDENT_REVIEW', 'ASSIGNMENTS', 'SOURCE_MAPPING', 'KNOWLEDGE_MAP',
  'DAILY_SUMMARY', 'WEEKLY_SUMMARY', 'MONTHLY_SUMMARY', 'REPORT_QUEUE', 'REPORT_LOG', 'WRITING_QUEUE', 'WRITING_LOG', 'AI_ANALYSIS_QUEUE', 'ERROR_LOG'];

/** Lớp mặc định. roster_confirmed = FALSE cho tới khi giáo viên xác nhận danh sách. */
var SR_DEFAULT_CLASSES = [
  ['TOEIC_GEN_1', 'TOEIC GEN 1', 'TOEIC', 'SUBMISSIONS_ONLY', true, false, '', '', 'TOEIC GEN 1|GEN 1', 'Chưa có danh sách chính thức: tổng hợp theo học sinh đã nộp.'],
  ['TOEIC_GEN_2', 'TOEIC GEN 2', 'TOEIC', 'OFFICIAL_ROSTER', true, false, '', '', 'TOEIC GEN 2|GEN 2', ''],
  ['TOEIC_GEN_3', 'TOEIC GEN 3', 'TOEIC', 'OFFICIAL_ROSTER', false, false, '', '', 'TOEIC GEN 3|GEN 3', 'Bật active khi lớp bắt đầu.'],
  ['TOEIC_GEN_4', 'TOEIC GEN 4', 'TOEIC', 'OFFICIAL_ROSTER', false, false, '', '', 'TOEIC GEN 4|GEN 4', 'Bật active khi lớp bắt đầu.'],
  ['TOEIC_GEN_5', 'TOEIC GEN 5', 'TOEIC', 'OFFICIAL_ROSTER', false, false, '', '', 'TOEIC GEN 5|GEN 5', 'Bật active khi lớp bắt đầu.'],
  ['IELTS_K1', 'IELTS K1', 'IELTS', 'OFFICIAL_ROSTER', true, false, '', '', 'IELTS K1|K1|LOP K1', ''],
  ['IELTS_K2', 'IELTS K2', 'IELTS', 'OFFICIAL_ROSTER', true, false, '', '', 'IELTS K2|K2', ''],
  ['IELTS_K3', 'IELTS K3', 'IELTS', 'OFFICIAL_ROSTER', true, false, '', '', 'IELTS K3|K3', ''],
  ['IELTS_K4', 'IELTS K4', 'IELTS', 'OFFICIAL_ROSTER', true, false, '', '', 'IELTS K4|K4', ''],
  ['IELTS_K5', 'IELTS K5', 'IELTS', 'OFFICIAL_ROSTER', true, false, '', '', 'IELTS K5|K5', ''],
  ['FOUNDATION', 'FOUNDATION', 'GRAMMAR', 'OFFICIAL_ROSTER', false, false, '', '', 'FOUNDATION', 'Lớp có trong ô chọn lớp của website.']
];

/** Ánh xạ cột mặc định – đã đối chiếu với mã nguồn apps-script/ (Code.gs, Toeic.gs, Ielts.gs, IeltsWriting.gs, ListeningA1B2.gs). */
var SR_DEFAULT_MAPPINGS = [
  {
    mapping_id: 'M_TONG_HOP', sheet_names: 'TONG_HOP', profile: 'TONG_HOP', record_kind: 'SCORED', class_from: 'COLUMN',
    field_map: {
      submission_id: 'Mã kỹ thuật (không sửa)', short_code: 'Mã bài nộp', submitted_at: 'Thời gian nộp', student_name: 'Họ và tên học sinh',
      'class': 'Lớp', test_id: 'Mã chuyên đề', assignment_name: 'Tên chuyên đề', score_fraction: 'Điểm tạm tính (câu chấm tự động)',
      pending_count: 'Số câu chờ giáo viên chấm', wrong: 'Mã câu sai', attempt_code: 'Mã đề', course_id: 'Mã khóa học', course_name: 'Tên khóa học'
    },
    notes: 'Khóa 25 chuyên đề + khóa 12 thì (Code.gs, action submit_lesson). Dòng không có "Mã khóa học" = khóa 25 chuyên đề.'
  },
  {
    mapping_id: 'M_TOEIC', sheet_names: 'TOEIC GEN 1,TOEIC GEN 2,TOEIC GEN 3,TOEIC GEN 4,TOEIC GEN 5', profile: 'TOEIC_CLASS', record_kind: 'SCORED', class_from: 'COLUMN',
    field_map: {
      submitted_at: 'Thời điểm nộp bài', student_name: 'Họ và tên', 'class': 'Lớp', test_label: 'Đề đã làm', score_fraction: 'Số câu đúng',
      wrong: 'Các câu sai', submission_id: 'submissionId'
    },
    notes: 'Luyện đề TOEIC Part 1–7 (Toeic.gs). "Đề đã làm" dạng "Part 3 - Test 05".'
  },
  {
    mapping_id: 'M_IELTS', sheet_names: 'K1,K2,K3,K4,K5', profile: 'IELTS_CLASS', record_kind: 'MIXED', class_from: 'COLUMN',
    field_map: {
      submitted_at: 'Thời điểm nộp', student_name: 'Học sinh', 'class': 'Lớp', skill: 'Kỹ năng', assignment_name: 'Tên đề/bài', test_id: 'Mã đề/bài',
      book: 'Book', test_no: 'Test', section: 'Section', passage: 'Passage', mode: 'Chế độ', attempt: 'Lần làm', correct: 'Đúng', total: 'Tổng',
      wrong: 'Câu sai', blank: 'Câu bỏ trống', duration_sec: 'Thời gian làm (giây)', status: 'Trạng thái', submission_id: 'Mã lần nộp',
      task: 'Task', topic: 'Chủ đề', question_type: 'Dạng đề', word_count: 'Số từ', essay: 'Bài viết', parent_submission_id: 'Mã lần nộp gốc'
    },
    notes: 'IELTS Reading/Listening (Ielts.gs) + IELTS Writing (IeltsWriting.gs, Kỹ năng = Writing, cột 22 trở đi).'
  },
  {
    mapping_id: 'M_LISTENING', sheet_names: 'LISTENING A1-B2', profile: 'LISTENING_A1B2', record_kind: 'SCORED', class_from: 'COLUMN',
    field_map: {
      submitted_at: 'Thời điểm nộp', student_name: 'Học sinh', 'class': 'Lớp', level: 'Trình độ', unit: 'Unit', assignment_name: 'Tên bài',
      test_id: 'Mã bài', mode: 'Chế độ', attempt: 'Lần làm', correct: 'Đúng', total: 'Tổng', wrong: 'Câu sai', blank: 'Câu bỏ trống',
      duration_sec: 'Thời gian làm (giây)', submission_id: 'Mã lần nộp'
    },
    notes: 'Luyện nghe A1–B2 (ListeningA1B2.gs). Lớp do học sinh tự nhập.'
  }
];

/**
 * CHẠY ĐẦU TIÊN. Tạo (hoặc bổ sung) spreadsheet quản trị, thư mục Drive, menu.
 * Không đụng tới spreadsheet kết quả học sinh.
 */
function setupReportingSystem() {
  var props = PropertiesService.getScriptProperties();
  var report = [];
  var ss = null;
  var id = props.getProperty(SR.PROP.ADMIN_SS_ID);
  if (id) {
    try { ss = SpreadsheetApp.openById(id); report.push('Spreadsheet quản trị đã có: giữ nguyên.'); } catch (e) { ss = null; }
  }
  if (!ss) {
    // Cách khuyến nghị: script gắn với spreadsheet quản trị (Tiện ích mở rộng → Apps Script) để có menu.
    // Nếu chạy như project độc lập thì tạo spreadsheet quản trị mới (không có menu – chạy hàm trong trình soạn thảo).
    var bound = srBoundSpreadsheet_();
    if (bound) {
      ss = bound;
      if (!/STUDENT REPORT/i.test(ss.getName())) { try { ss.rename(SR.ADMIN_SS_NAME); } catch (e) {} }
      report.push('Dùng spreadsheet đang gắn script làm spreadsheet quản trị: ' + ss.getUrl());
    } else {
      ss = SpreadsheetApp.create(SR.ADMIN_SS_NAME);
      report.push('Đã tạo spreadsheet quản trị: ' + ss.getUrl() + ' (project độc lập: không có menu, chạy hàm trong trình soạn thảo Apps Script).');
    }
    props.setProperty(SR.PROP.ADMIN_SS_ID, ss.getId());
  }
  SR_ADMIN_SS_ = ss;
  try { ss.setSpreadsheetTimeZone('Asia/Ho_Chi_Minh'); } catch (e) {}

  SR_TAB_ORDER.forEach(function (key) {
    var created = key === 'HUONG_DAN' ? srEnsureGuideTab_(ss) : srEnsureTab_(ss, SR.SHEETS[key], SR_SCHEMA[key]);
    if (created) report.push('Tạo tab ' + SR.SHEETS[key]);
  });
  // Xóa "Sheet1" trống do SpreadsheetApp.create() sinh ra (chỉ khi trống hoàn toàn).
  var s1 = ss.getSheetByName('Sheet1') || ss.getSheetByName('Trang tính1');
  if (s1 && s1.getLastRow() === 0 && ss.getSheets().length > 1) ss.deleteSheet(s1);

  report = report.concat(srSeedConfig_(ss));
  report = report.concat(srSeedTable_(ss, SR.SHEETS.CLASSES, 'class_id', SR_DEFAULT_CLASSES.map(function (r) {
    var o = {};
    SR_SCHEMA.CLASSES.forEach(function (h, i) { o[h] = r[i]; });
    return o;
  })));
  report = report.concat(srSeedTable_(ss, SR.SHEETS.SOURCE_MAPPING, 'mapping_id', SR_DEFAULT_MAPPINGS.map(function (m) {
    return {
      mapping_id: m.mapping_id, enabled: true, sheet_names: m.sheet_names, profile: m.profile, record_kind: m.record_kind,
      class_from: m.class_from, fixed_class_id: '', field_map_json: JSON.stringify(m.field_map), status: 'DEFAULT', notes: m.notes
    };
  })));
  srApplyValidation_(ss);

  var folder = srRootFolder_();
  srSetConfigValueIfEmpty_(ss, 'REPORT_FOLDER_ID', folder.getId());
  report.push('Thư mục báo cáo: ' + folder.getUrl());

  if (srBoundSpreadsheet_()) report.push('Menu "' + SR.MENU_NAME + '" sẽ hiện khi mở lại spreadsheet quản trị.');
  srResetConfigCache_();
  var msg = report.join('\n');
  Logger.log(msg);
  return msg;
}

/** Tạo tab nếu chưa có; nếu có thì chỉ bổ sung cột còn thiếu ở cuối. Trả về true nếu vừa tạo. */
function srEnsureTab_(ss, name, headers) {
  var sh = ss.getSheetByName(name);
  var created = false;
  if (!sh) {
    sh = ss.insertSheet(name);
    created = true;
  }
  if (sh.getLastRow() === 0) {
    sh.getRange(1, 1, 1, headers.length).setValues([headers]);
  } else {
    var map = srHeaderMap_(sh);
    var missing = headers.filter(function (h) { return !map[h]; });
    if (missing.length) sh.getRange(1, sh.getLastColumn() + 1, 1, missing.length).setValues([missing]);
  }
  var width = sh.getLastColumn();
  sh.getRange(1, 1, 1, width).setFontWeight('bold').setBackground(SR.COLORS.NAVY).setFontColor('#FFFFFF').setWrap(true);
  sh.setFrozenRows(1);
  if (!sh.getFilter()) {
    try { sh.getRange(1, 1, Math.max(sh.getMaxRows(), 2), width).createFilter(); } catch (e) {}
  }
  if (created) {
    for (var c = 1; c <= width; c++) sh.setColumnWidth(c, 150);
  }
  return created;
}

function srEnsureGuideTab_(ss) {
  var sh = ss.getSheetByName(SR.SHEETS.HUONG_DAN);
  if (sh) return false;
  sh = ss.insertSheet(SR.SHEETS.HUONG_DAN, 0);
  var lines = [
    [SR.SYSTEM_NAME + ' – HƯỚNG DẪN NHANH'],
    ['1. CONFIG: chỉnh giờ chạy, email nhận, bật/tắt email (EMAIL_ENABLED, DRY_RUN) và AI (AI_ENABLED, AI_MODE).'],
    ['2. CLASSES: active = TRUE mới tạo báo cáo. roster_mode: OFFICIAL_ROSTER (theo danh sách) hoặc SUBMISSIONS_ONLY (chỉ TOEIC GEN 1).'],
    ['   roster_confirmed = TRUE khi thầy đã kiểm tra danh sách lớp. source_labels: các cách ghi tên lớp trong sheet nguồn, cách nhau bằng |.'],
    ['3. STUDENTS: mỗi dòng = một học sinh trong một lớp. student_id là định danh (không dùng tên). display_order = thứ tự trong PDF.'],
    ['4. STUDENT_ALIASES: tên học sinh tự nhập khác danh sách → thêm alias, verified = TRUE thì mới được dùng để ghép.'],
    ['5. STUDENT_REVIEW: các trường hợp cần thầy xác minh (trùng tên, gần giống, ngoài danh sách…). Hệ thống KHÔNG tự gộp.'],
    ['6. ASSIGNMENTS: bài bắt buộc được giao (course_id + test_id). Không có bài giao thì trạng thái "chưa nộp" chỉ phản ánh không có lượt nộp.'],
    ['7. SOURCE_MAPPING: ánh xạ cột của từng tab nguồn. Sửa field_map_json khi sheet nguồn đổi tên cột, rồi chạy validateSourceMapping().'],
    ['8. KNOWLEDGE_MAP: (tùy chọn) gắn dạng kiến thức cho từng câu để phần phân tích câu sai gợi ý ôn tập.'],
    ['9. REPORT_QUEUE / REPORT_LOG / ERROR_LOG: theo dõi tiến trình, lỗi. WRITING_QUEUE: bài Writing chờ chữa.'],
    ['Không sửa tay các cột job_key, submission_id, request_id.'],
    ['Menu "' + SR.MENU_NAME + '" có trên thanh công cụ của file này sau khi chạy setupReportingSystem().']
  ];
  sh.getRange(1, 1, lines.length, 1).setValues(lines);
  sh.getRange(1, 1).setFontWeight('bold').setFontSize(14).setFontColor(SR.COLORS.NAVY);
  sh.setColumnWidth(1, 1000);
  return true;
}

function srSeedConfig_(ss) {
  var sh = ss.getSheetByName(SR.SHEETS.CONFIG);
  var existing = {};
  if (sh.getLastRow() > 1) {
    sh.getRange(2, 1, sh.getLastRow() - 1, 1).getValues().forEach(function (r) { existing[String(r[0]).trim()] = true; });
  }
  var add = SR_CONFIG_DEFAULTS.filter(function (r) { return !existing[r[0]]; }).map(function (r) { return [r[0], r[1], r[2]]; });
  if (add.length) {
    // Email mặc định = tài khoản đang chạy script (không lấy từ dữ liệu học sinh).
    add.forEach(function (r) {
      if (r[0] === 'REPORT_EMAIL' && !r[1]) { try { r[1] = Session.getEffectiveUser().getEmail() || ''; } catch (e) {} }
    });
    var target = sh.getRange(sh.getLastRow() + 1, 1, add.length, 3);
    target.setNumberFormat('@'); // định dạng văn bản TRƯỚC khi ghi để "05:40", "2026-12-20" không bị đổi kiểu
    target.setValues(add);
  }
  sh.getRange(1, 1, Math.max(sh.getLastRow(), 1), 3).setNumberFormat('@');
  sh.setColumnWidth(1, 230); sh.setColumnWidth(2, 260); sh.setColumnWidth(3, 620);
  return add.length ? ['CONFIG: thêm ' + add.length + ' khóa mặc định (không ghi đè khóa đã có).'] : [];
}

function srSetConfigValueIfEmpty_(ss, key, value) {
  var sh = ss.getSheetByName(SR.SHEETS.CONFIG);
  var vals = sh.getRange(2, 1, Math.max(sh.getLastRow() - 1, 1), 2).getValues();
  for (var i = 0; i < vals.length; i++) {
    if (String(vals[i][0]).trim() === key) {
      if (!String(vals[i][1]).trim()) sh.getRange(i + 2, 2).setValue(value);
      return;
    }
  }
}

/** Thêm các dòng mặc định chưa có (theo khóa), không sửa dòng đã có. */
function srSeedTable_(ss, name, keyCol, objs) {
  var sh = ss.getSheetByName(name);
  var map = srHeaderMap_(sh);
  var existing = {};
  if (sh.getLastRow() > 1) {
    sh.getRange(2, map[keyCol], sh.getLastRow() - 1, 1).getValues().forEach(function (r) { existing[String(r[0]).trim()] = true; });
  }
  var add = objs.filter(function (o) { return !existing[o[keyCol]]; });
  if (!add.length) return [];
  var width = sh.getLastColumn();
  var rows = add.map(function (o) {
    var row = [];
    for (var i = 0; i < width; i++) row.push('');
    Object.keys(o).forEach(function (k) { if (map[k]) row[map[k] - 1] = o[k]; });
    return row;
  });
  sh.getRange(srLastDataRow_(sh) + 1, 1, rows.length, width).setValues(rows);
  return [name + ': thêm ' + add.length + ' dòng mặc định.'];
}

function srApplyValidation_(ss) {
  function listRule(values) { return SpreadsheetApp.newDataValidation().requireValueInList(values, true).setAllowInvalid(false).build(); }
  function checkbox() { return SpreadsheetApp.newDataValidation().requireCheckbox().build(); }
  function apply(sheetName, col, rule) {
    var sh = ss.getSheetByName(sheetName);
    var map = srHeaderMap_(sh);
    if (!map[col]) return;
    sh.getRange(2, map[col], Math.max(sh.getMaxRows() - 1, 1), 1).setDataValidation(rule);
  }
  apply(SR.SHEETS.CLASSES, 'roster_mode', listRule([SR.ROSTER_MODE.OFFICIAL, SR.ROSTER_MODE.SUBMISSIONS_ONLY]));
  apply(SR.SHEETS.CLASSES, 'course_type', listRule(['TOEIC', 'IELTS', 'GRAMMAR', 'LISTENING', 'ONE_ON_ONE', 'OTHER']));
  apply(SR.SHEETS.CLASSES, 'active', checkbox());
  apply(SR.SHEETS.CLASSES, 'roster_confirmed', checkbox());
  apply(SR.SHEETS.STUDENTS, 'active', checkbox());
  apply(SR.SHEETS.STUDENT_ALIASES, 'verified', checkbox());
  apply(SR.SHEETS.STUDENT_REVIEW, 'resolved', checkbox());
  apply(SR.SHEETS.ASSIGNMENTS, 'required', checkbox());
  apply(SR.SHEETS.ASSIGNMENTS, 'active', checkbox());
  apply(SR.SHEETS.SOURCE_MAPPING, 'enabled', checkbox());
  apply(SR.SHEETS.SOURCE_MAPPING, 'profile', listRule(['TONG_HOP', 'TOEIC_CLASS', 'IELTS_CLASS', 'LISTENING_A1B2', 'GENERIC']));
  apply(SR.SHEETS.SOURCE_MAPPING, 'record_kind', listRule(['SCORED', 'WRITING', 'MIXED']));
  apply(SR.SHEETS.SOURCE_MAPPING, 'class_from', listRule(['COLUMN', 'SHEET_NAME', 'FIXED']));
  apply(SR.SHEETS.WRITING_QUEUE, 'regenerate', checkbox());
  ['STUDENTS', 'ASSIGNMENTS', 'CLASSES'].forEach(function (k) {
    var sh = ss.getSheetByName(SR.SHEETS[k]);
    var map = srHeaderMap_(sh);
    ['start_date', 'end_date', 'assigned_at', 'deadline'].forEach(function (c) {
      if (map[c]) sh.getRange(2, map[c], Math.max(sh.getMaxRows() - 1, 1), 1).setNumberFormat('yyyy-mm-dd hh:mm');
    });
  });
  // CONFIG: ràng buộc vài khóa quan trọng.
  var cfg = ss.getSheetByName(SR.SHEETS.CONFIG);
  var vals = cfg.getRange(2, 1, Math.max(cfg.getLastRow() - 1, 1), 1).getValues();
  var bools = ['WRITING_ENABLED', 'EMAIL_ENABLED', 'AI_ENABLED', 'DRY_RUN', 'MONTHLY_STUDENT_PDF'];
  for (var i = 0; i < vals.length; i++) {
    var k = String(vals[i][0]).trim();
    var cell = cfg.getRange(i + 2, 2);
    if (bools.indexOf(k) >= 0) cell.setDataValidation(listRule(['TRUE', 'FALSE']));
    if (k === 'AI_MODE') cell.setDataValidation(listRule(['OFF', 'DRIVE_EXCHANGE', 'MANUAL', 'ANTHROPIC_API']));
    if (k === 'SCORE_CALCULATION_MODE') cell.setDataValidation(listRule(['FIRST', 'LAST', 'BEST']));
    if (k === 'WEEKLY_DAY') cell.setDataValidation(listRule(['SUNDAY', 'MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY']));
  }
}

/** Menu quản trị: script độc lập dùng trigger onOpen cài đặt cho spreadsheet quản trị. */
/**
 * Simple trigger onOpen: chỉ chạy khi project GẮN với spreadsheet quản trị
 * (Google chỉ cho script gắn với file tạo menu – https://developers.google.com/apps-script/guides/menus).
 */
function onOpen() {
  try { srOnAdminOpen(); } catch (e) {}
}

/** Tạo menu "TRẦN BẰNG – REPORTS". */
function srOnAdminOpen() {
  SpreadsheetApp.getUi().createMenu(SR.MENU_NAME)
    .addItem('Kiểm tra kết nối', 'testSourceConnection')
    .addItem('Kiểm tra cấu trúc sheet nguồn', 'inspectSourceSpreadsheet')
    .addItem('Cập nhật danh sách lớp (import)', 'importStudents')
    .addItem('Đồng bộ dữ liệu (đối chiếu tên học sinh)', 'reviewStudentMappings')
    .addSeparator()
    .addItem('Tạo báo cáo ngày', 'generateDailyReport')
    .addItem('Tạo báo cáo tuần', 'generateWeeklyReport')
    .addItem('Tạo báo cáo tháng', 'generateMonthlyReport')
    .addSeparator()
    .addItem('Kiểm tra Writing mới', 'scanNewWritingSubmissions')
    .addItem('Xem bài Writing đang chờ', 'showPendingWriting')
    .addSeparator()
    .addItem('Chạy lại báo cáo lỗi', 'retryFailedReports')
    .addItem('Kiểm tra trạng thái hệ thống', 'getSystemStatus')
    .addItem('Đánh dấu mọi lỗi cũ là đã xử lý', 'markAllErrorsResolved')
    .addItem('Bật lịch tự động', 'installReportTriggers')
    .addItem('Tắt lịch tự động', 'removeReportTriggers')
    .addToUi();
}

/** Hiển thị thông báo: hộp thoại nếu đang mở từ spreadsheet, ngược lại ghi Logger. */
function srNotify_(msg) {
  Logger.log(msg);
  try { SpreadsheetApp.getUi().alert(SR.MENU_NAME, String(msg).slice(0, 4000), SpreadsheetApp.getUi().ButtonSet.OK); } catch (e) {}
  return msg;
}
