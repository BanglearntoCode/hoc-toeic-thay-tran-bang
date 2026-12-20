/**
 * File: AiAnalyzer.gs – trao đổi dữ liệu với Claude một cách an toàn.
 *
 * AI_MODE:
 *  - OFF (mặc định): không gửi gì cho AI. Báo cáo dùng nhận xét theo quy tắc; Writing giữ trong hàng đợi.
 *  - DRIVE_EXCHANGE: Apps Script ghi YÊU CẦU (JSON ẩn danh) vào Drive TRAN_BANG_REPORTS/AI_EXCHANGE/…_REQUESTS.
 *    Scheduled task Claude Code (Claude Pro) đọc yêu cầu qua connector Google Drive và tạo file RESULT_<request_id>
 *    trong …_RESULTS. Apps Script đọc, KIỂM TRA, rồi mới dùng. Không cookie, không token phiên, không API không chính thức.
 *  - MANUAL: như trên nhưng giáo viên tự mở Claude (claude.ai) và tạo file kết quả.
 *  - ANTHROPIC_API: gọi Anthropic API chính thức (CÓ PHÍ, mặc định tắt). Khóa đặt trong Script Properties ANTHROPIC_API_KEY.
 *
 * Ẩn danh: học sinh → mã S-xxxx (băm có muối bí mật trong Script Properties), lớp → loại khóa. Không gửi tên, lớp, học phí.
 * Mọi văn bản AI trả về được coi là dữ liệu không tin cậy: kiểm tra cấu trúc, giới hạn độ dài, escape khi hiển thị.
 */

var SR_AI_FOLDERS = {
  ANALYSIS_REQ: ['AI_EXCHANGE', 'ANALYSIS_REQUESTS'], ANALYSIS_RES: ['AI_EXCHANGE', 'ANALYSIS_RESULTS'],
  WRITING_REQ: ['AI_EXCHANGE', 'WRITING_REQUESTS'], WRITING_RES: ['AI_EXCHANGE', 'WRITING_RESULTS'],
  ARCHIVE: ['AI_EXCHANGE', 'ARCHIVE']
};

function srSalt_() {
  var props = PropertiesService.getScriptProperties();
  var s = props.getProperty('SR_ANON_SALT');
  if (!s) { s = Utilities.getUuid(); props.setProperty('SR_ANON_SALT', s); }
  return s;
}

/** Mã ẩn danh ổn định của học sinh (không suy ngược được nếu không có muối). */
function srAnonToken_(studentId) { return 'S-' + srShortHash_(srSalt_() + '|' + studentId, 8).toUpperCase(); }

function srAnalysisRequestId_(type, period, classId) { return 'AN-' + type + '-' + period + '-' + srShortHash_(srSalt_() + classId, 6).toUpperCase(); }

/** Dữ liệu ẩn danh tối thiểu cho phân tích lớp (hàm thuần, nhận hàm token để kiểm thử). */
function srBuildAnalysisPayload_(m, requestId, tokenFn) {
  return {
    schema: 'analysis_request_v1', request_id: requestId, report_type: m.type, period_label: m.periodLabel,
    class_type: m.cls.course_type || 'OTHER', roster_mode: m.cls.roster_mode, roster_confirmed: m.cls.roster_confirmed,
    min_comparable_tests: srCfgInt_('MIN_COMPARABLE_TESTS', 3),
    class_summary: {
      roster_size: m.summary.roster_size, submitted: m.summary.submitted, attempts: m.summary.attempts,
      class_avg: m.summary.class_avg === null ? null : srRound1_(m.summary.class_avg),
      prev_class_avg: m.summary.prev_class_avg === undefined || m.summary.prev_class_avg === null ? null : srRound1_(m.summary.prev_class_avg)
    },
    students: m.rows.map(function (r) {
      return {
        token: tokenFn(r.student.student_id), status: r.status.kind, tests: r.stats.test_count, attempts: r.stats.attempts, active_days: r.stats.active_days,
        avg: r.stats.avg === null ? null : srRound1_(r.stats.avg), prev_avg: r.prev && r.prev.avg !== null ? srRound1_(r.prev.avg) : null,
        comparable: !!(r.compare && r.compare.comparable), delta: r.compare && r.compare.comparable ? srRound1_(r.compare.delta) : null,
        progress_label: r.compare ? r.compare.label : null,
        by_course: r.stats.by_course.map(function (c) { return { course: c.key, avg: srRound1_(c.avg), tests: c.tests }; }),
        by_skill: r.stats.by_skill.map(function (c) { return { skill: c.key, avg: srRound1_(c.avg), tests: c.tests }; }),
        repeated_wrong: r.stats.repeated_wrong.length, error_rate: r.stats.error_rate === null ? null : srRound1_(r.stats.error_rate),
        missing_assignments: r.status.missing.length
      };
    }),
    top_wrong_questions: m.wrongAnalysis.slice(0, 10).map(function (w) {
      return { course: w.course_id, test: w.test_id, question: w.question, wrong_students: w.wrong_students, attempted: w.attempted, knowledge: w.knowledge || null };
    }),
    output_contract: 'Trả về DUY NHẤT một JSON theo prompts/CLAUDE_' + m.type + '_ANALYSIS.md (schema analysis_result_v1).'
  };
}

/** Kiểm tra kết quả phân tích của Claude (hàm thuần). Trả về { ok, errors, value }. */
function srValidateAnalysisResult_(obj, requestId, tokens) {
  var errors = [];
  function str(v, max) { return typeof v === 'string' && v.trim() && v.length <= max; }
  if (!obj || typeof obj !== 'object') return { ok: false, errors: ['Không phải JSON object.'] };
  if (obj.schema !== 'analysis_result_v1') errors.push('schema phải là analysis_result_v1.');
  if (obj.request_id !== requestId) errors.push('request_id không khớp.');
  if (!str(obj.class_summary, 2500)) errors.push('class_summary thiếu hoặc quá dài.');
  var sugg = Array.isArray(obj.teaching_suggestions) ? obj.teaching_suggestions.filter(function (x) { return str(x, 400); }).slice(0, 8) : [];
  var students = {};
  (Array.isArray(obj.students) ? obj.students : []).forEach(function (s) {
    if (!s || tokens.indexOf(s.token) < 0) { errors.push('Mã học sinh lạ trong kết quả: ' + String(s && s.token).slice(0, 20)); return; }
    if (!str(s.comment, 1500)) { errors.push('Nhận xét của ' + s.token + ' thiếu hoặc quá dài.'); return; }
    students[s.token] = {
      comment: s.comment.trim(),
      goals: (Array.isArray(s.goals) ? s.goals : []).filter(function (x) { return str(x, 300); }).slice(0, 5),
      plan: (Array.isArray(s.plan) ? s.plan : []).filter(function (x) { return str(x, 300); }).slice(0, 6)
    };
  });
  return { ok: errors.length === 0, errors: errors, value: { class_summary: obj.class_summary, teaching_suggestions: sugg, students: students } };
}

/** Lấy JSON từ văn bản (bỏ BOM, khối ```json … ```, chữ thừa trước/sau). */
function srParseJsonLoose_(text) {
  var t = String(text || '').replace(/^\uFEFF/, '');
  var a = t.indexOf('{'), b = t.lastIndexOf('}');
  if (a < 0 || b <= a) throw srError_('AI_RESULT_INVALID', 'Không tìm thấy JSON trong file kết quả.');
  return JSON.parse(t.slice(a, b + 1));
}

/** Đọc nội dung chữ của file Drive (Google Docs → xuất txt; file thường → UTF-8). */
function srReadDriveText_(file) {
  if (file.getMimeType() === 'application/vnd.google-apps.document') {
    var url = 'https://docs.google.com/document/d/' + file.getId() + '/export?format=txt';
    var res = UrlFetchApp.fetch(url, { headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() }, muteHttpExceptions: true });
    if (res.getResponseCode() !== 200) throw srError_('DRIVE_READ', 'Không đọc được Google Doc kết quả (HTTP ' + res.getResponseCode() + ').');
    return res.getContentText('UTF-8');
  }
  return file.getBlob().getDataAsString('UTF-8');
}

/** Tìm file kết quả RESULT_<requestId> (tên có thể có đuôi .json/.txt hoặc là Google Doc). */
function srFindResultFile_(folderParts, requestId) {
  var folder = srFolderPath_(folderParts);
  var names = ['RESULT_' + requestId, 'RESULT_' + requestId + '.json', 'RESULT_' + requestId + '.txt'];
  for (var i = 0; i < names.length; i++) {
    var it = folder.getFilesByName(names[i]);
    if (it.hasNext()) return it.next();
  }
  // Connector Google Drive của Claude có thể tạo Google Doc ở thư mục gốc "My Drive" (không chọn được thư mục):
  // tìm đúng tên RESULT_<mã yêu cầu> trong Drive của chính giáo viên rồi chuyển vào thư mục kết quả.
  for (var j = 0; j < names.length; j++) {
    var all = DriveApp.getFilesByName(names[j]);
    while (all.hasNext()) {
      var f = all.next();
      if (f.isTrashed()) continue;
      try { if (f.getOwner() && f.getOwner().getEmail() !== Session.getEffectiveUser().getEmail()) continue; } catch (e) { continue; }
      try { f.moveTo(folder); } catch (e) {}
      return f;
    }
  }
  return null;
}

function srWriteJsonFile_(folderParts, name, obj) {
  var blob = Utilities.newBlob(JSON.stringify(obj, null, 2), 'application/json', name);
  return srSaveFile_(srFolderPath_(folderParts), blob, 'AI_EXCHANGE');
}

function srArchiveFile_(file) {
  try { file.moveTo(srFolderPath_(SR_AI_FOLDERS.ARCHIVE)); } catch (e) { /* không chặn luồng chính */ }
}

/** Xuất yêu cầu phân tích tuần/tháng (chạy trước giờ scheduled task Claude). */
function srExportAnalysisRequests_(type, period) {
  var mode = srAiMode_();
  if (mode === 'OFF') return 0;
  var ctx = srContext_();
  var p = type === 'WEEKLY' ? srWeeklyPeriod_(period, ctx.tz) : srMonthlyPeriod_(period, ctx.tz);
  var existing = {};
  srReadTable_(SR.SHEETS.AI_ANALYSIS_QUEUE).forEach(function (r) { existing[String(r.request_id)] = true; });
  var n = 0;
  srActiveClasses_(ctx.classes, p.from, p.to).forEach(function (c) {
    var rid = srAnalysisRequestId_(type, period, c.class_id);
    if (existing[rid]) return;
    try {
      var m = srModelFor_(type, period, c.class_id);
      var payload = srBuildAnalysisPayload_(m, rid, srAnonToken_);
      if (mode === 'ANTHROPIC_API') {
        var text = srCallAnthropic_(SR_PROMPTS['CLAUDE_' + type + '_ANALYSIS'], JSON.stringify(payload), 4000);
        srWriteJsonFile_(SR_AI_FOLDERS.ANALYSIS_RES, 'RESULT_' + rid + '.json', srParseJsonLoose_(text));
      }
      var f = srWriteJsonFile_(SR_AI_FOLDERS.ANALYSIS_REQ, 'REQ_' + rid + '.json', payload);
      srAppendObjects_(SR.SHEETS.AI_ANALYSIS_QUEUE, [{ request_id: rid, report_type: type, period: period, class_id: c.class_id, status: 'EXPORTED',
        request_file_id: f.getId(), exported_at: srNowIso_() }]);
      n++;
    } catch (e) {
      srLogError_('srExportAnalysisRequests_', e, rid);
      srAppendObjects_(SR.SHEETS.AI_ANALYSIS_QUEUE, [{ request_id: rid, report_type: type, period: period, class_id: c.class_id, status: 'FAILED', error_message: srErrMsg_(e) }]);
    }
  });
  return n;
}

/** Gắn kết quả phân tích của Claude vào mô hình nếu có và hợp lệ; ngược lại giữ nhận xét theo quy tắc. */
function srAttachAiResult_(m, type, period, classId) {
  if (srAiMode_() === 'OFF') return;
  var rid = srAnalysisRequestId_(type, period, classId);
  var row = srReadTable_(SR.SHEETS.AI_ANALYSIS_QUEUE).filter(function (r) { return String(r.request_id) === rid; })[0];
  if (!row) return;
  try {
    var file = srFindResultFile_(SR_AI_FOLDERS.ANALYSIS_RES, rid);
    if (!file) { m.warnings.push('Chưa có kết quả phân tích của Claude cho kỳ này: dùng nhận xét theo quy tắc.'); return; }
    var tokens = {};
    m.rows.forEach(function (r) { tokens[srAnonToken_(r.student.student_id)] = r.student.student_id; });
    var v = srValidateAnalysisResult_(srParseJsonLoose_(srReadDriveText_(file)), rid, Object.keys(tokens));
    if (!v.ok) {
      srUpdateRow_(SR.SHEETS.AI_ANALYSIS_QUEUE, row._row, { status: 'NEEDS_REVIEW', result_file_id: file.getId(), error_message: v.errors.join(' | ').slice(0, 500) });
      m.warnings.push('Kết quả phân tích của Claude không hợp lệ (xem AI_ANALYSIS_QUEUE): dùng nhận xét theo quy tắc.');
      return;
    }
    m.aiComments = { class_summary: v.value.class_summary, teaching_suggestions: v.value.teaching_suggestions };
    m.aiStudents = {};
    Object.keys(v.value.students).forEach(function (t) { m.aiStudents[tokens[t]] = v.value.students[t]; });
    srUpdateRow_(SR.SHEETS.AI_ANALYSIS_QUEUE, row._row, { status: 'IMPORTED', result_file_id: file.getId(), imported_at: srNowIso_(), error_message: '' });
  } catch (e) {
    srLogError_('srAttachAiResult_', e, rid);
    m.warnings.push('Không đọc được kết quả phân tích của Claude: dùng nhận xét theo quy tắc.');
  }
}

/**
 * Anthropic API chính thức (CÓ PHÍ, mặc định TẮT). Chỉ chạy khi AI_ENABLED = TRUE, AI_MODE = ANTHROPIC_API và có
 * ANTHROPIC_API_KEY trong Script Properties. Gói Claude Pro KHÔNG bao gồm API.
 */
function srCallAnthropic_(system, userText, maxTokens) {
  if (srAiMode_() !== 'ANTHROPIC_API') throw srError_('AI_DISABLED', 'AI_MODE không phải ANTHROPIC_API.');
  var key = PropertiesService.getScriptProperties().getProperty(SR.PROP.ANTHROPIC_API_KEY);
  if (!key) throw srError_('AI_NO_KEY', 'Chưa có ANTHROPIC_API_KEY trong Script Properties.');
  var res = UrlFetchApp.fetch('https://api.anthropic.com/v1/messages', {
    method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01' },
    payload: JSON.stringify({ model: srCfgStr_('ANTHROPIC_MODEL') || 'claude-sonnet-5-5', max_tokens: maxTokens || 8000, system: system,
      messages: [{ role: 'user', content: userText }] })
  });
  var code = res.getResponseCode();
  if (code === 429 || code === 529) throw srError_('AI_QUOTA', 'Anthropic API hết hạn mức / quá tải (HTTP ' + code + ').');
  if (code !== 200) throw srError_('AI_HTTP', 'Anthropic API lỗi HTTP ' + code + '.');
  var body = JSON.parse(res.getContentText());
  return (body.content || []).filter(function (c) { return c.type === 'text'; }).map(function (c) { return c.text; }).join('');
}
