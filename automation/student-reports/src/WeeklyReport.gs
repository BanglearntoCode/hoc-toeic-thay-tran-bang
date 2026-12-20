/**
 * File: WeeklyReport.gs – báo cáo tiến bộ tuần (gửi 08:00 Chủ nhật).
 * Kỳ: 00:00 Chủ nhật tuần trước → trước 00:00 Chủ nhật hiện tại; so sánh với 7 ngày liền trước.
 */

var SR_WEEKDAYS = { SUNDAY: 0, MONDAY: 1, TUESDAY: 2, WEDNESDAY: 3, THURSDAY: 4, FRIDAY: 5, SATURDAY: 6 };

/** Ngày báo cáo tuần gần nhất ≤ ymd (theo WEEKLY_DAY). Hàm thuần. */
function srWeekAnchor_(ymd, weekdayName) {
  var target = SR_WEEKDAYS[String(weekdayName || 'SUNDAY').toUpperCase()];
  if (target === undefined) target = 0;
  var back = (srWeekday_(ymd) - target + 7) % 7;
  return srAddDays_(ymd, -back);
}

/** Kỳ tuần (hàm thuần). key = ngày gửi (Chủ nhật). */
function srWeeklyPeriod_(anchorYmd, tz) {
  var start = srAddDays_(anchorYmd, -7), prevStart = srAddDays_(anchorYmd, -14);
  return {
    key: anchorYmd, from: srAt_(start, '00:00', tz), to: srAt_(anchorYmd, '00:00', tz),
    prevFrom: srAt_(prevStart, '00:00', tz), prevTo: srAt_(start, '00:00', tz),
    label: 'Từ 00:00 ngày ' + srVnDate_(start) + ' đến trước 00:00 ngày ' + srVnDate_(anchorYmd)
  };
}

function srRunWeeklyJob_(job) {
  job.period = srNormPeriod_(job.period, false, srTz_());
  var m = srModelFor_('WEEKLY', job.period, job.class_id);
  var name = 'WEEKLY_' + srClassSlug_(m.cls.class_name) + '_' + job.period + '.pdf';
  var pdf = srHtmlToPdf_(srWeeklyHtml_(m, job.period), name);
  var size = srValidatePdf_(pdf);
  var file = srSaveFile_(srReportFolder_(srWeeklyFolderParts_(job.period)), pdf, job.job_key);
  srWriteSummaryRow_(SR.SHEETS.WEEKLY_SUMMARY, m, job.period, file.getUrl());
  return { file: file, size: size, model: m };
}

function prepareWeeklyReports(ymd) {
  var anchor = srWeekAnchor_(typeof ymd === 'string' && ymd ? ymd : srTodayYmd_(), srCfgStr_('WEEKLY_DAY'));
  var ctx = srContext_();
  var p = srWeeklyPeriod_(anchor, ctx.tz);
  return srEnqueue_(srActiveClasses_(ctx.classes, p.from, p.to).map(function (c) {
    return { job_key: 'WEEKLY|' + anchor + '|' + c.class_id, report_type: 'WEEKLY', period: anchor, class_id: c.class_id, student_id: '' };
  }));
}

function generateWeeklyReport(ymd) {
  srResetContext_();
  var n = prepareWeeklyReports(ymd);
  return srNotify_('Báo cáo tuần: thêm ' + n + ' tác vụ mới. ' + processReportQueue());
}

function regenerateWeeklyReport(ymd) {
  srResetContext_();
  var anchor = srWeekAnchor_(typeof ymd === 'string' && ymd ? ymd : srTodayYmd_(), srCfgStr_('WEEKLY_DAY'));
  srResetJobsForPeriod_('WEEKLY', anchor);
  return generateWeeklyReport(anchor);
}

function testWeeklyReport() { return srRunFixtureReportTest_('WEEKLY'); }
