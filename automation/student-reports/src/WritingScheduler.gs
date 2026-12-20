/**
 * File: WritingScheduler.gs – điều phối module Writing (gọi từ reportScheduler hoặc chạy tay).
 */

/** Một lượt xử lý: xuất yêu cầu mới → nhập kết quả → tạo DOCX. */
function processWritingQueue() {
  if (!srCfgBool_('WRITING_ENABLED')) return 'Writing tắt.';
  var dl = srDeadline_(Math.min(srCfgInt_('BATCH_TIME_LIMIT_SECONDS', 240), 300));
  var exported = 0, imported = 0;
  try { exported = srExportWritingRequests_(); } catch (e) { srLogError_('processWritingQueue:export', e, ''); }
  try { imported = srImportWritingResults_(dl); } catch (e) { srLogError_('processWritingQueue:import', e, ''); }
  var active = srReadTable_(SR.SHEETS.WRITING_QUEUE).some(function (r) {
    return r.processing_status === SR.WRITING_STATUS.PENDING || r.processing_status === SR.WRITING_STATUS.PROCESSING;
  });
  var props = PropertiesService.getScriptProperties();
  if (active && srAiMode_() !== 'OFF') props.setProperty(SR.PROP.WRITING_ACTIVE, '1'); else props.deleteProperty(SR.PROP.WRITING_ACTIVE);
  return 'Writing: xuất ' + exported + ' yêu cầu, tạo ' + imported + ' file Word.';
}

/** Kiểm tra lại (validate) mọi kết quả đang có mà chưa tạo DOCX – dùng sau khi giáo viên sửa file kết quả. */
function validateWritingFeedback() {
  var n = 0;
  srReadTable_(SR.SHEETS.WRITING_QUEUE).forEach(function (q) {
    if (q.processing_status === SR.WRITING_STATUS.NEEDS_REVIEW && q.request_id && q.feedback_file_id) {
      srUpdateRow_(SR.SHEETS.WRITING_QUEUE, q._row, { processing_status: SR.WRITING_STATUS.PROCESSING, error_message: '' });
      n++;
    }
  });
  var done = srImportWritingResults_(srDeadline_(240));
  return srNotify_('Kiểm tra lại ' + n + ' bài NEEDS_REVIEW; tạo ' + done + ' file Word.');
}

/** Tạo DOCX cho các bài đã VALIDATED (nếu lượt trước bị gián đoạn sau khi kiểm tra). */
function generateWritingDocx() {
  return srNotify_('Tạo lại file Word: ' + srImportWritingResults_(srDeadline_(240)) + ' bài.');
}

/**
 * Giáo viên chủ động yêu cầu chấm lại: đánh dấu cột "regenerate" = TRUE trong WRITING_QUEUE (hoặc truyền submission_id).
 * Bài được đưa về PENDING với request_id mới; file Word cũ do hệ thống tạo sẽ được thay khi có bản mới.
 */
function regenerateWritingFeedback(submissionId) {
  var n = 0;
  srReadTable_(SR.SHEETS.WRITING_QUEUE).forEach(function (q) {
    if ((typeof submissionId === 'string' && submissionId && String(q.submission_id) === submissionId) || srTruthy_(q.regenerate)) {
      var rc = Number(q.retry_count || 0) + 1;
      srUpdateRow_(SR.SHEETS.WRITING_QUEUE, q._row, { processing_status: SR.WRITING_STATUS.PENDING, retry_count: rc, request_id: '', regenerate: false,
        email_status: '', error_message: 'Giáo viên yêu cầu chấm lại (lần ' + rc + ').', tr_or_ta: '', cc: '', lr: '', gra: '', overall: '' });
      srLogWriting_({ submission_id: q.submission_id, action: 'REGENERATE', status: SR.WRITING_STATUS.PENDING });
      n++;
    }
  });
  if (n) PropertiesService.getScriptProperties().setProperty(SR.PROP.WRITING_ACTIVE, '1');
  return srNotify_('Đưa ' + n + ' bài về hàng đợi để chấm lại.');
}
