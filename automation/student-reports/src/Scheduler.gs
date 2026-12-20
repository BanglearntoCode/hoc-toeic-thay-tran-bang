/**
 * File: Scheduler.gs – điều phối lịch bằng MỘT trigger everyMinutes(1) + kiểm tra "đã đến hạn và chưa làm".
 *  - Không so khớp đúng phút (trigger có thể chạy muộn): điều kiện là now ≥ giờ hạn và mốc chưa được đánh dấu xong.
 *  - Không đọc sheet nguồn khi không có việc; CONFIG được cache 10 phút.
 *  - LockService chống chạy chồng. Không gửi trước giờ mục tiêu. Chưa xong khi tới giờ gửi → DELAYED, tiếp tục xử lý;
 *    chậm quá DELAY_ALERT_MINUTES → ghi ERROR_LOG và báo giáo viên (một lần).
 *  - Ngày 1 trùng Chủ nhật: lịch tháng và lịch tuần là các mốc độc lập, đều chạy.
 * Thời gian thực thi phụ thuộc nền tảng Google; hệ thống không bảo đảm chính xác tuyệt đối từng phút.
 */

var SR_HANDLER = 'reportScheduler';

/**
 * Các mốc đến hạn tại thời điểm `now` (hàm thuần). cfg: đối tượng CONFIG; isDone(slotKey) → boolean.
 * Trả về [{ slot, period, key, dueAt }].
 */
function srDueSlots_(now, cfg, isDone, tz) {
  var ymd = srFmt_(now, 'yyyy-MM-dd', tz);
  var nowMin = srParseHm_(srFmt_(now, 'HH:mm', tz));
  var dow = srWeekday_(ymd);
  var weeklyDow = SR_WEEKDAYS[String(cfg.WEEKLY_DAY || 'SUNDAY').toUpperCase()];
  if (weeklyDow === undefined) weeklyDow = 0;
  var out = [];
  function add(slot, period, hm) {
    var m = srParseHm_(hm);
    if (m === null || nowMin < m) return;
    var key = slot + '_' + period;
    if (!isDone(key)) out.push({ slot: slot, period: period, key: key, dueAt: srAt_(ymd, hm, tz) });
  }
  add('DAILY_PREPARE', ymd, cfg.DAILY_PREPARE_TIME || '05:40');
  add('DAILY_SEND', ymd, cfg.DAILY_SEND_TIME || '06:00');
  if (dow === weeklyDow) {
    add('WEEKLY_AI_EXPORT', ymd, cfg.WEEKLY_AI_EXPORT_TIME || '06:30');
    add('WEEKLY_PREPARE', ymd, cfg.WEEKLY_PREPARE_TIME || '07:30');
    add('WEEKLY_SEND', ymd, cfg.WEEKLY_SEND_TIME || '08:00');
  }
  if (ymd.slice(8) === '01') {
    var ym = srReportMonthFor_(ymd);
    add('MONTHLY_AI_EXPORT', ym, cfg.MONTHLY_AI_EXPORT_TIME || '06:30');
    add('MONTHLY_PREPARE', ym, cfg.MONTHLY_PREPARE_TIME || '08:00');
    add('MONTHLY_SEND', ym, cfg.MONTHLY_SEND_TIME || '09:00');
  }
  if (String(cfg.WRITING_ENABLED).toUpperCase() === 'TRUE') {
    var every = Math.max(5, parseInt(cfg.WRITING_SCAN_INTERVAL_MINUTES, 10) || 30);
    var bucket = Math.floor(nowMin / every);
    add('WRITING_SCAN', ymd + '_' + bucket, srPad2_(Math.floor(bucket * every / 60)) + ':' + srPad2_(bucket * every % 60));
    add('WRITING_SEND', ymd, cfg.WRITING_SEND_TIME || '06:00');
  }
  add('CLEANUP', ymd, '03:00');
  return out;
}

function srSlotDone_(key) { return !!PropertiesService.getScriptProperties().getProperty(SR.PROP.SLOT_DONE_PREFIX + key); }
function srMarkSlotDone_(key) { PropertiesService.getScriptProperties().setProperty(SR.PROP.SLOT_DONE_PREFIX + key, srNowIso_()); }

/** Handler của trigger mỗi phút. */
function reportScheduler() {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(2000)) return; // lượt trước còn chạy → bỏ lượt này (chống chạy trùng)
  var dl = srDeadline_(Math.min(srCfgInt_('BATCH_TIME_LIMIT_SECONDS', 240), 300));
  try {
    var props = PropertiesService.getScriptProperties();
    props.setProperty(SR.PROP.LAST_SCHEDULER_RUN, srNowIso_());
    var now = new Date();
    var slots = srDueSlots_(now, srConfig_(), srSlotDone_, srTz_());
    for (var i = 0; i < slots.length; i++) {
      if (dl.left() < 90000) break;
      try { srRunSlot_(slots[i], now); } catch (e) { srLogError_('scheduler:' + slots[i].slot, e, slots[i].key); }
    }
    if (props.getProperty(SR.PROP.QUEUE_ACTIVE) && dl.left() > 90000) processReportQueue();
    if (props.getProperty(SR.PROP.WRITING_ACTIVE) && dl.left() > 90000) processWritingQueue();
  } catch (e) {
    srLogError_('reportScheduler', e, '');
  } finally {
    lock.releaseLock();
  }
}

function srRunSlot_(s, now) {
  switch (s.slot) {
    case 'DAILY_PREPARE': prepareDailyReports(s.period); srMarkSlotDone_(s.key); break;
    case 'WEEKLY_PREPARE': prepareWeeklyReports(s.period); srMarkSlotDone_(s.key); break;
    case 'MONTHLY_PREPARE': prepareMonthlyReports(srNextMonth_(s.period) + '-01'); // ngày 1 của tháng sau tháng báo cáo srMarkSlotDone_(s.key); break;
    case 'WEEKLY_AI_EXPORT': srExportAnalysisRequests_('WEEKLY', s.period); srMarkSlotDone_(s.key); break;
    case 'MONTHLY_AI_EXPORT': srExportAnalysisRequests_('MONTHLY', s.period); srMarkSlotDone_(s.key); break;
    case 'DAILY_SEND': srSendSlot_('DAILY', s.period, s, now, 'DAILY_PREPARE_' + s.period); break;
    case 'WEEKLY_SEND': srSendSlot_('WEEKLY', s.period, s, now, 'WEEKLY_PREPARE_' + s.period); break;
    case 'MONTHLY_SEND': srSendSlot_('MONTHLY', s.period, s, now, 'MONTHLY_PREPARE_' + s.period); break;
    case 'WRITING_SCAN': scanNewWritingSubmissions(); processWritingQueue(); srMarkSlotDone_(s.key); break;
    case 'WRITING_SEND': if (sendWritingReports().done) srMarkSlotDone_(s.key); break;
    case 'CLEANUP': srCleanupTemp_(14); srCleanupSlotMarkers_(40); srMarkSlotDone_(s.key); break;
  }
}

/** Gửi theo lịch: chỉ khi giờ gửi đã đến (đảm bảo bởi srDueSlots_) và mọi file đã tạo xong. */
function srSendSlot_(type, period, s, now, prepareKey) {
  if (!srSlotDone_(prepareKey)) return; // chưa chuẩn bị: lượt sau (mốc chuẩn bị luôn đứng trước)
  var res = srSendPeriodEmails_(type, period);
  if (res.done) { srMarkSlotDone_(s.key); return; }
  // Chưa xong khi đã tới giờ gửi → DELAYED.
  srJobsForPeriod_(type, period).forEach(function (j) {
    if (j.status === SR.STATUS.PENDING) srUpdateRow_(SR.SHEETS.REPORT_QUEUE, j._row, { status: SR.STATUS.DELAYED, updated_at: srNowIso_() });
  });
  var lateMin = (now.getTime() - s.dueAt.getTime()) / 60000;
  if (lateMin > srCfgInt_('DELAY_ALERT_MINUTES', 10)) {
    var msg = 'Báo cáo ' + type + ' kỳ ' + period + ' chậm ' + Math.round(lateMin) + ' phút so với giờ gửi. Hệ thống vẫn tiếp tục xử lý.';
    if (!srSlotDone_('ALERT_' + s.key)) { srLogError_('scheduler', srError_('REPORT_DELAYED', msg), s.key); srMarkSlotDone_('ALERT_' + s.key); }
    srSendAlertOnce_(s.key, 'Báo cáo ' + type + ' bị chậm', msg);
  }
}

function srCleanupSlotMarkers_(days) {
  var props = PropertiesService.getScriptProperties();
  var all = props.getProperties();
  var cutoff = srFmt_(new Date(Date.now() - days * 86400000), 'yyyy-MM-dd');
  Object.keys(all).forEach(function (k) {
    if (k.indexOf(SR.PROP.SLOT_DONE_PREFIX) !== 0) return;
    var v = String(all[k]).slice(0, 10);
    if (v && v < cutoff) props.deleteProperty(k);
  });
}

/** Bật lịch tự động: một trigger mỗi phút cho reportScheduler (thay trigger cũ CỦA HỆ THỐNG NÀY). */
function installReportTriggers() {
  removeReportTriggers(true);
  ScriptApp.newTrigger(SR_HANDLER).timeBased().everyMinutes(1).create();
  // Đánh dấu các mốc đã qua của HÔM NAY là xong để không gửi bù ngay lập tức khi vừa bật.
  var now = new Date();
  srDueSlots_(now, srConfig_(), srSlotDone_, srTz_()).forEach(function (s) {
    if (s.slot !== 'WRITING_SCAN') srMarkSlotDone_(s.key);
  });
  return srNotify_('Đã bật lịch tự động (trigger mỗi phút). Các mốc đã qua của hôm nay được bỏ qua; báo cáo đầu tiên chạy ở mốc kế tiếp.\n' +
    'Email thật chỉ gửi khi EMAIL_ENABLED = TRUE và DRY_RUN = FALSE.');
}

/** Tắt lịch: chỉ xóa trigger của reportScheduler; không đụng trigger khác (kể cả của website). */
function removeReportTriggers(silent) {
  var n = 0;
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === SR_HANDLER) { ScriptApp.deleteTrigger(t); n++; }
  });
  return silent === true ? n : srNotify_('Đã tắt lịch tự động (xóa ' + n + ' trigger của hệ thống báo cáo).');
}

/** Trạng thái hệ thống (không đọc dữ liệu học sinh). */
/** Đánh dấu mọi lỗi hiện có trong ERROR_LOG là đã xử lý (resolved = TRUE). Lỗi mới sau đó vẫn được đếm. */
function markAllErrorsResolved() {
  var rows = srReadTable_(SR.SHEETS.ERROR_LOG).filter(function (r) { return !srTruthy_(r.resolved); });
  rows.forEach(function (r) { srUpdateRow_(SR.SHEETS.ERROR_LOG, r._row, { resolved: true }); });
  return srNotify_('Đã đánh dấu ' + rows.length + ' lỗi trong ERROR_LOG là đã xử lý.');
}

function getSystemStatus() {
  srResetConfigCache_();
  var props = PropertiesService.getScriptProperties();
  var lines = [SR.SYSTEM_NAME + ' v' + SR.VERSION];
  var cfg = srConfig_();
  lines.push('DRY_RUN = ' + cfg.DRY_RUN + ' · EMAIL_ENABLED = ' + cfg.EMAIL_ENABLED + ' · AI_ENABLED = ' + cfg.AI_ENABLED + ' · AI_MODE = ' + cfg.AI_MODE + ' · WRITING_ENABLED = ' + cfg.WRITING_ENABLED);
  lines.push('Email thật: ' + (srEmailLive_() ? 'BẬT' : 'TẮT') + ' · Người nhận: ' + (cfg.REPORT_EMAIL ? 'đã cấu hình' : 'CHƯA cấu hình'));
  var trig = ScriptApp.getProjectTriggers().filter(function (t) { return t.getHandlerFunction() === SR_HANDLER; }).length;
  lines.push('Trigger lịch tự động: ' + (trig ? 'ĐANG BẬT' : 'CHƯA BẬT') + ' · Lần chạy gần nhất: ' + (props.getProperty(SR.PROP.LAST_SCHEDULER_RUN) || 'chưa chạy'));
  try { lines.push('Quota email còn lại hôm nay: ' + MailApp.getRemainingDailyQuota()); } catch (e) {}
  function count(name, col) {
    var c = {};
    srReadTable_(name).forEach(function (r) { var k = String(r[col] || '(trống)'); c[k] = (c[k] || 0) + 1; });
    return Object.keys(c).map(function (k) { return k + ': ' + c[k]; }).join(', ') || 'trống';
  }
  lines.push('REPORT_QUEUE – ' + count(SR.SHEETS.REPORT_QUEUE, 'status'));
  lines.push('WRITING_QUEUE – ' + count(SR.SHEETS.WRITING_QUEUE, 'processing_status'));
  lines.push('AI_ANALYSIS_QUEUE – ' + count(SR.SHEETS.AI_ANALYSIS_QUEUE, 'status'));
  var errs = srReadTable_(SR.SHEETS.ERROR_LOG).filter(function (r) { return !srTruthy_(r.resolved); }).length;
  lines.push('Lỗi chưa xử lý trong ERROR_LOG: ' + errs);
  var due = srDueSlots_(new Date(), cfg, srSlotDone_, srTz_()).map(function (s) { return s.slot + ' ' + s.period; });
  lines.push('Mốc đến hạn chưa xong: ' + (due.join(', ') || 'không có'));
  return srNotify_(lines.join('\n'));
}
