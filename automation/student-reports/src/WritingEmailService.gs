/**
 * File: WritingEmailService.gs – email IELTS Writing hằng ngày (06:00), TÁCH RIÊNG khỏi email PDF.
 * Mỗi bài một file DOCX. Không gửi email trống. Bài đang chờ được thông báo một lần và gửi bổ sung khi chữa xong.
 */

function sendWritingReports() {
  if (!srCfgBool_('WRITING_ENABLED')) return { done: true, note: 'Writing tắt.' };
  var rows = srReadTable_(SR.SHEETS.WRITING_QUEUE);
  var ready = rows.filter(function (r) { return r.processing_status === SR.WRITING_STATUS.DOCX_GENERATED && r.email_status !== 'SENT' && r.docx_file_id; });
  var waiting = rows.filter(function (r) { return [SR.WRITING_STATUS.PENDING, SR.WRITING_STATUS.PROCESSING, SR.WRITING_STATUS.CORRECTED, SR.WRITING_STATUS.VALIDATED, SR.WRITING_STATUS.NEEDS_REVIEW, SR.WRITING_STATUS.FAILED].indexOf(String(r.processing_status)) >= 0; });
  var newWaiting = waiting.filter(function (r) { return !r.email_status; });
  if (!ready.length && !newWaiting.length) return { done: true, note: 'Không có bài Writing mới hoặc đã chữa xong – không gửi email trống.' };
  var ymd = srFmt_(new Date(), 'yyyy-MM-dd');
  var tableRows = ready.map(function (r) {
    return [r.student_name, r.class_id, r.topic_title, 'Lần ' + r.attempt_number, 'Task ' + r.task_type, r.overall === '' ? '–' : Number(r.overall).toFixed(1), 'Đính kèm'];
  });
  var waitRows = waiting.map(function (r) { return [r.student_name, r.class_id, r.topic_title, 'Lần ' + r.attempt_number, srWritingStatusVi_(r.processing_status)]; });
  var inner = srEmailTable_(['Chỉ tiêu', 'Giá trị'], [['Bài Writing mới được ghi nhận', newWaiting.length + ready.filter(function (r) { return !r.email_status; }).length],
    ['Bài đã chữa (gửi kèm hôm nay)', ready.length], ['Bài đang chờ', waiting.length]]) +
    (ready.length ? '<h3 style="color:#1F3864">Bài đã chữa</h3>' + srEmailTable_(['Học sinh', 'Lớp', 'Chủ đề', 'Lần nộp', 'Task', 'Band ước tính', 'File Word'], tableRows) : '') +
    (waiting.length ? '<h3 style="color:#1F3864">Bài đang chờ</h3>' + srEmailTable_(['Học sinh', 'Lớp', 'Chủ đề', 'Lần nộp', 'Trạng thái'], waitRows.slice(0, 50)) : '') +
    '<p style="font-size:12px;color:#555">' + srEsc_(SR.WRITING_SCORE_NOTE) + ' Band là điểm của từng bài Task, không phải điểm IELTS Writing chính thức.</p>' +
    srDriveLinkHtml_(['WRITING']);
  var files = ready.map(function (r) {
    var f = DriveApp.getFileById(r.docx_file_id);
    return { id: r.docx_file_id, name: f.getName(), size: f.getSize(), url: r.docx_url };
  });
  var key = 'WRITING|' + ymd + '|' + srShortHash_(ready.map(function (r) { return r.submission_id; }).concat(newWaiting.map(function (r) { return 'W' + r.submission_id; })).join(','), 12);
  var res = srSendReportEmail_(key, '[IELTS WRITING] Bài chữa ngày ' + srVnDate_(ymd), srEmailShell_('IELTS Writing – bài chữa ngày ' + srVnDate_(ymd), inner), files);
  if (res.sent || res.skipped) {
    ready.forEach(function (r) { srUpdateRow_(SR.SHEETS.WRITING_QUEUE, r._row, { email_status: 'SENT', processing_status: SR.WRITING_STATUS.SENT }); srLogWriting_({ submission_id: r.submission_id, action: 'EMAIL', status: 'SENT' }); });
    newWaiting.forEach(function (r) { srUpdateRow_(SR.SHEETS.WRITING_QUEUE, r._row, { email_status: 'NOTIFIED' }); });
    return { done: true, note: 'Đã gửi.' };
  }
  return { done: !!res.dryRun, note: res.dryRun ? 'DRY_RUN – không gửi.' : 'Chưa gửi được (' + (res.state || '') + ').' };
}

function srWritingStatusVi_(s) {
  return { PENDING: 'Chờ chữa (chưa gửi Claude)', PROCESSING: 'Đã gửi Claude, chờ kết quả', CORRECTED: 'Đang kiểm tra', VALIDATED: 'Đang tạo file Word',
    NEEDS_REVIEW: 'Cần thầy kiểm tra', FAILED: 'Lỗi – xem WRITING_QUEUE' }[s] || s;
}
