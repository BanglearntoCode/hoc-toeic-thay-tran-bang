/**
 * File: WritingQueue.gs – hàng đợi WRITING_QUEUE: phát hiện bài mới, mỗi submission đúng một dòng, checkpoint trạng thái.
 * Trạng thái: PENDING → PROCESSING (đã gửi Claude) → CORRECTED → VALIDATED → DOCX_GENERATED → SENT; FAILED; NEEDS_REVIEW.
 * Không bao giờ xóa dòng; bài chưa xử lý được giữ lại và gửi bổ sung sau.
 */

/** Hàm quản trị: quét bài Writing mới từ sheet nguồn và đưa vào hàng đợi (không tạo trùng). */
function scanNewWritingSubmissions() {
  if (!srCfgBool_('WRITING_ENABLED')) return srNotifyQuiet_('Module Writing đang tắt (WRITING_ENABLED = FALSE).');
  var recs = srAssignAttemptNumbers_(srWritingRecords_());
  var existing = {};
  srReadTable_(SR.SHEETS.WRITING_QUEUE).forEach(function (r) { existing[String(r.submission_id)] = true; });
  var classes = srLoadClasses_();
  srResolveRecordClasses_(recs, classes);
  var students = srLoadStudents_(), aliases = srLoadAliases_();
  var catalog = srWritingCatalog_();
  var add = [];
  recs.forEach(function (r) {
    var sid = r.submission_id || 'NOID-' + srShortHash_(r.dedup_key, 16);
    if (existing[sid]) return; // hệ thống gửi lại cùng submission → bỏ qua
    existing[sid] = true;
    var studentId = '';
    var cls = classes.filter(function (c) { return c.class_id === r.class_id; })[0];
    if (cls && cls.roster_mode === SR.ROSTER_MODE.OFFICIAL) {
      var m = srBuildMatcher_(srRosterForPeriod_(students, cls.class_id, null, null), aliases, cls.class_id)(r.normalized_name);
      if (m && m.student_id) studentId = m.student_id;
    }
    var topic = catalog[r.topic_id];
    var skip = srWritingSkipReason_(r, topic);
    var status = skip ? SR.WRITING_STATUS.NEEDS_REVIEW : SR.WRITING_STATUS.PENDING;
    var err = skip === 'EMPTY_ESSAY' ? 'Thiếu nội dung bài viết.' : skip === 'MISSING_TOPIC' ? 'Thiếu đề bài: không tìm thấy mã đề ' + r.topic_id + ' trong danh sách đề.'
      : skip === 'BAD_TIME' ? 'Thời gian nộp không đọc được.' : '';
    add.push({
      submission_id: sid, student_id: studentId, student_name: r.student_name, class_id: r.class_id || r.class_label, task_type: r.task_type || (topic && topic.task_type) || '2',
      topic_id: r.topic_id, topic_title: topic ? topic.title : r.topic || r.assignment_name, submitted_at: r.submitted_at ? srFmt_(r.submitted_at, 'yyyy-MM-dd HH:mm:ss') : '',
      attempt_number: r.attempt_number, word_count: srCountWords_(r.essay), processing_status: status, review_status: studentId || !cls || cls.roster_mode !== SR.ROSTER_MODE.OFFICIAL ? '' : 'Tên ngoài danh sách lớp',
      email_status: '', error_message: err, source_sheet: r.source_sheet, essay_hash: srSha256_(String(r.essay || '')), retry_count: 0, regenerate: false
    });
  });
  srAppendObjects_(SR.SHEETS.WRITING_QUEUE, add);
  add.forEach(function (a) { srLogWriting_({ submission_id: a.submission_id, action: 'SCAN', status: a.processing_status, detail: a.error_message }); });
  if (add.some(function (a) { return a.processing_status === SR.WRITING_STATUS.PENDING; })) PropertiesService.getScriptProperties().setProperty(SR.PROP.WRITING_ACTIVE, '1');
  return srNotifyQuiet_('Quét Writing: ' + add.length + ' bài mới vào hàng đợi.');
}

/** Thông báo chỉ khi chạy tay từ menu (trigger thì chỉ ghi log). */
function srNotifyQuiet_(msg) {
  Logger.log(msg);
  try { SpreadsheetApp.getActive() && SpreadsheetApp.getUi().alert(SR.MENU_NAME, msg, SpreadsheetApp.getUi().ButtonSet.OK); } catch (e) {}
  return msg;
}

/** Hàm quản trị: hiển thị số bài theo trạng thái và danh sách bài đang chờ. */
/** Lý do không gửi chữa (hàm thuần): EMPTY_ESSAY | MISSING_TOPIC | BAD_TIME | '' (hợp lệ). */
function srWritingSkipReason_(r, topic) {
  if (!String(r.essay || '').trim()) return 'EMPTY_ESSAY';
  if (arguments.length > 1 && !topic) return 'MISSING_TOPIC';
  if (arguments.length > 1 && !r.submitted_at) return 'BAD_TIME';
  return '';
}

function showPendingWriting() {
  var rows = srReadTable_(SR.SHEETS.WRITING_QUEUE);
  var by = {};
  rows.forEach(function (r) { by[r.processing_status] = (by[r.processing_status] || 0) + 1; });
  var pending = rows.filter(function (r) { return [SR.WRITING_STATUS.SENT, SR.WRITING_STATUS.DOCX_GENERATED].indexOf(String(r.processing_status)) < 0; });
  return srNotify_('WRITING_QUEUE: ' + (Object.keys(by).map(function (k) { return k + ' ' + by[k]; }).join(' · ') || 'trống') + '\n\nĐang chờ / cần xem:\n' +
    (pending.slice(0, 30).map(function (r) { return '• ' + r.student_name + ' – ' + r.topic_title + ' – lần ' + r.attempt_number + ' – ' + r.processing_status + (r.error_message ? ' (' + String(r.error_message).slice(0, 80) + ')' : ''); }).join('\n') || 'Không có.') +
    '\n\nAI_MODE hiện tại: ' + srAiMode_() + (srAiMode_() === 'OFF' ? ' → bài được GIỮ trong hàng đợi, không tạo nhận xét giả.' : ''));
}

/** Lấy lại bài gốc NGUYÊN VĂN từ sheet nguồn theo submission_id (không lưu bài viết trong sheet quản trị). */
function srEssayFor_(q) {
  var recs = srWritingRecords_();
  var r = recs.filter(function (x) { return (x.submission_id || 'NOID-' + srShortHash_(x.dedup_key, 16)) === String(q.submission_id); })[0];
  if (!r) throw srError_('WRITING_SOURCE_MISSING', 'Không tìm thấy bài ' + q.submission_id + ' trong sheet nguồn.');
  return r;
}
