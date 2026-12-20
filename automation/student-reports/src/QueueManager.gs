/**
 * File: QueueManager.gs – hàng đợi REPORT_QUEUE: khóa duy nhất, checkpoint, thử lại có giới hạn.
 * Khóa: DAILY|ngày|lớp · WEEKLY|kỳ|lớp · MONTHLY|kỳ|lớp|SUMMARY hoặc |student_id.
 * Một file lỗi chỉ tạo lại file đó, không tạo lại toàn bộ báo cáo.
 */

var SR_STALE_PROCESSING_MS = 15 * 60 * 1000;

/** Thêm tác vụ chưa có. Trả về số tác vụ mới. */
function srEnqueue_(jobs) {
  if (!jobs.length) return 0;
  var existing = {};
  srReadTable_(SR.SHEETS.REPORT_QUEUE).forEach(function (r) { existing[String(r.job_key)] = true; });
  var now = srNowIso_();
  var add = jobs.filter(function (j) { if (existing[j.job_key]) return false; existing[j.job_key] = true; return true; }).map(function (j) {
    return { job_key: j.job_key, report_type: j.report_type, period: j.period, class_id: j.class_id, student_id: j.student_id || '',
      status: SR.STATUS.PENDING, retry_count: 0, next_attempt_at: '', created_at: now, updated_at: now };
  });
  srAppendObjects_(SR.SHEETS.REPORT_QUEUE, add);
  if (add.length) PropertiesService.getScriptProperties().setProperty(SR.PROP.QUEUE_ACTIVE, '1');
  return add.length;
}

/** Tác vụ có thể xử lý ngay (hàm thuần). */
function srRunnableJobs_(rows, nowMs, maxRetry) {
  return rows.filter(function (r) {
    var st = String(r.status);
    if (st === SR.STATUS.PENDING || st === SR.STATUS.DELAYED) return true;
    if (st === SR.STATUS.FAILED) {
      var next = srParseDate_(r.next_attempt_at);
      return Number(r.retry_count || 0) < maxRetry && (!next || next.getTime() <= nowMs);
    }
    if (st === SR.STATUS.PROCESSING) {
      var upd = srParseDate_(r.updated_at);
      return !upd || nowMs - upd.getTime() > SR_STALE_PROCESSING_MS; // bị gián đoạn: tiếp tục từ checkpoint
    }
    return false;
  }).sort(function (a, b) {
    var order = { DAILY: 0, WEEKLY: 1, MONTHLY: 2 };
    return (order[a.report_type] - order[b.report_type]) || (a._row - b._row);
  });
}

/** Xử lý hàng đợi trong giới hạn thời gian/batch. Trả về mô tả ngắn. */
function processReportQueue() {
  var limit = srCfgInt_('BATCH_TIME_LIMIT_SECONDS', 240);
  var dl = srDeadline_(Math.min(limit, 300));
  var batch = srCfgInt_('BATCH_SIZE', 20), maxRetry = srCfgInt_('MAX_RETRY', 3);
  var rows = srReadTable_(SR.SHEETS.REPORT_QUEUE);
  var todo = srRunnableJobs_(rows, Date.now(), maxRetry);
  var done = 0, failed = 0;
  for (var i = 0; i < todo.length && i < batch; i++) {
    if (dl.left() < 60000) break; // chừa thời gian ghi checkpoint
    var job = todo[i];
    srUpdateRow_(SR.SHEETS.REPORT_QUEUE, job._row, { status: SR.STATUS.PROCESSING, updated_at: srNowIso_() });
    try {
      var res = job.report_type === 'DAILY' ? srRunDailyJob_(job) : job.report_type === 'WEEKLY' ? srRunWeeklyJob_(job) : srRunMonthlyJob_(job);
      srUpdateRow_(SR.SHEETS.REPORT_QUEUE, job._row, { status: SR.STATUS.VALIDATED, file_id: res.file.getId(), file_url: res.file.getUrl(),
        file_size: res.size, updated_at: srNowIso_(), error_code: '', error_message: '' });
      srLogReport_({ report_id: job.job_key, report_type: job.report_type, period: job.period, class_id: job.class_id, student_id: job.student_id,
        completed_at: srNowIso_(), file_id: res.file.getId(), file_url: res.file.getUrl(), status: SR.STATUS.VALIDATED, retry_count: job.retry_count });
      done++;
    } catch (e) {
      var rc = Number(job.retry_count || 0) + 1;
      srUpdateRow_(SR.SHEETS.REPORT_QUEUE, job._row, { status: SR.STATUS.FAILED, retry_count: rc, next_attempt_at: srFmt_(srNextRetryAt_(rc), 'yyyy-MM-dd HH:mm:ss'),
        updated_at: srNowIso_(), error_code: srErrCode_(e), error_message: srErrMsg_(e) });
      srLogError_('processReportQueue', e, job.job_key);
      failed++;
    }
  }
  var remaining = srRunnableJobs_(srReadTable_(SR.SHEETS.REPORT_QUEUE), Date.now() + 3600000, maxRetry).length;
  if (!remaining) PropertiesService.getScriptProperties().deleteProperty(SR.PROP.QUEUE_ACTIVE);
  return 'Hàng đợi: tạo xong ' + done + ' file, lỗi ' + failed + ', còn chờ ' + remaining + '.';
}

function srJobsForPeriod_(type, period, classId) {
  return srReadTable_(SR.SHEETS.REPORT_QUEUE).filter(function (r) {
    return r.report_type === type && String(r.period) === String(period) && (!classId || r.class_id === classId);
  });
}

/** Tác vụ đã ở trạng thái cuối (để gửi): VALIDATED, SENT, SKIPPED hoặc FAILED hết lượt thử. */
function srJobFinal_(r, maxRetry) {
  var st = String(r.status);
  return st === SR.STATUS.VALIDATED || st === SR.STATUS.SENT || st === SR.STATUS.SKIPPED ||
    (st === SR.STATUS.FAILED && Number(r.retry_count || 0) >= maxRetry);
}

/** Chạy lại: đặt các tác vụ của kỳ về PENDING (dùng khi giáo viên chủ động tạo lại). */
function srResetJobsForPeriod_(type, period) {
  var n = 0;
  srJobsForPeriod_(type, period).forEach(function (r) {
    srUpdateRow_(SR.SHEETS.REPORT_QUEUE, r._row, { status: SR.STATUS.PENDING, retry_count: 0, next_attempt_at: '', updated_at: srNowIso_(), error_code: 'REGENERATE', error_message: '' });
    n++;
  });
  // Cho phép gửi lại email của kỳ này (bản tạo lại có hậu tố _R…).
  var props = PropertiesService.getScriptProperties();
  var k = SR.PROP.EMAIL_PREFIX + 'REGEN_' + type + '_' + period;
  props.setProperty(k, String(Number(props.getProperty(k) || 0) + 1));
  if (n) props.setProperty(SR.PROP.QUEUE_ACTIVE, '1');
  return n;
}

/** Hàm quản trị: thử lại các tác vụ lỗi (kể cả đã hết lượt) và email NEEDS_REVIEW đã được giáo viên xác minh. */
function retryFailedReports() {
  var n = 0;
  srReadTable_(SR.SHEETS.REPORT_QUEUE).forEach(function (r) {
    if (r.status === SR.STATUS.FAILED) {
      srUpdateRow_(SR.SHEETS.REPORT_QUEUE, r._row, { status: SR.STATUS.PENDING, retry_count: 0, next_attempt_at: '', updated_at: srNowIso_() });
      n++;
    }
  });
  if (n) PropertiesService.getScriptProperties().setProperty(SR.PROP.QUEUE_ACTIVE, '1');
  srResetContext_();
  var r2 = processReportQueue();
  return srNotify_('Đặt lại ' + n + ' tác vụ lỗi. ' + r2);
}
