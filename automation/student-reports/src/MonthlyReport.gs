/**
 * File: MonthlyReport.gs – báo cáo tháng (09:00 ngày 1): PDF tổng hợp từng lớp + PDF cá nhân từng học sinh.
 * Ví dụ: chạy ngày 01/01/2027 → báo cáo tháng 12/2026.
 */

/** Kỳ tháng (hàm thuần). key = 'yyyy-MM' của tháng được báo cáo. */
function srMonthlyPeriod_(ym, tz) {
  var next = srNextMonth_(ym), prev = srPrevMonth_(ym);
  var last = srDaysInMonth_(ym);
  return {
    key: ym, from: srAt_(ym + '-01', '00:00', tz), to: srAt_(next + '-01', '00:00', tz),
    prevFrom: srAt_(prev + '-01', '00:00', tz), prevTo: srAt_(ym + '-01', '00:00', tz),
    label: 'Tháng ' + ym.split('-')[1] + '/' + ym.split('-')[0] + ' (01/' + ym.split('-')[1] + ' – ' + last + '/' + ym.split('-')[1] + '/' + ym.split('-')[0] + ')'
  };
}

/** Tháng cần báo cáo khi chạy vào ngày ymd = tháng dương lịch trước đó. */
function srReportMonthFor_(ymd) { return srPrevMonth_(ymd.slice(0, 7)); }

/** Các tuần trong tháng: 1–7, 8–14, 15–21, 22–28, 29–cuối tháng (hàm thuần). */
function srMonthWeeks_(ym, tz) {
  var last = srDaysInMonth_(ym), out = [];
  for (var d = 1; d <= last; d += 7) {
    var end = Math.min(d + 6, last);
    out.push({ label: srPad2_(d) + '–' + srPad2_(end) + '/' + ym.split('-')[1], from: srAt_(ym + '-' + srPad2_(d), '00:00', tz),
      to: end === last ? srAt_(srNextMonth_(ym) + '-01', '00:00', tz) : srAt_(ym + '-' + srPad2_(end + 1), '00:00', tz) });
  }
  return out;
}

function srWeeklyBuckets_(records, ym, mode, tz) {
  return srMonthWeeks_(ym, tz).map(function (w) {
    var st = srStudentStats_(records.filter(function (r) { return srInPeriod_(r, w.from, w.to); }), mode, tz);
    return { label: w.label, avg: st.avg };
  });
}

function srClassWeekly_(m, ym, mode, tz) {
  return srMonthWeeks_(ym, tz).map(function (w) {
    var avgs = m.rows.map(function (r) { return srStudentStats_(r.records.filter(function (x) { return srInPeriod_(x, w.from, w.to); }), mode, tz).avg; })
      .filter(function (x) { return x !== null; });
    return { label: w.label, avg: srMean_(avgs) };
  });
}

function srRunMonthlyJob_(job) {
  job.period = srNormPeriod_(job.period, true, srTz_());
  var ctx = srContext_();
  var m = srModelFor_('MONTHLY', job.period, job.class_id);
  var folder = srReportFolder_(srMonthlyFolderParts_(job.period, m.cls.class_name));
  var pdf, name;
  if (!job.student_id || job.student_id === 'SUMMARY') {
    name = 'MONTHLY_' + srClassSlug_(m.cls.class_name) + '_' + job.period + '_SUMMARY.pdf';
    pdf = srHtmlToPdf_(srMonthlySummaryHtml_(m, job.period, srClassWeekly_(m, job.period, ctx.mode, ctx.tz)), name);
    var size = srValidatePdf_(pdf);
    var file = srSaveFile_(folder, pdf, job.job_key);
    srWriteSummaryRow_(SR.SHEETS.MONTHLY_SUMMARY, m, job.period, file.getUrl());
    return { file: file, size: size, model: m };
  }
  var row = m.rows.filter(function (r) { return r.student.student_id === job.student_id; })[0];
  if (!row) throw srError_('STUDENT_NOT_IN_REPORT', 'Học sinh ' + job.student_id + ' không thuộc danh sách lớp trong tháng.');
  name = 'MONTHLY_' + srClassSlug_(m.cls.class_name) + '_' + srSlug_(job.student_id, 30) + '_' + srSlug_(row.student.full_name, 50) + '_' + job.period + '.pdf';
  pdf = srHtmlToPdf_(srStudentMonthlyHtml_(m, row, job.period, srWeeklyBuckets_(row.records, job.period, ctx.mode, ctx.tz)), name);
  var sz = srValidatePdf_(pdf);
  return { file: srSaveFile_(folder, pdf, job.job_key), size: sz, model: m };
}

/** Tác vụ tháng: 1 tổng hợp + 1 cá nhân cho mỗi học sinh trong danh sách (kể cả học sinh không nộp bài). */
function prepareMonthlyReports(ymd) {
  var ym = srReportMonthFor_(typeof ymd === 'string' && ymd ? ymd : srTodayYmd_());
  var ctx = srContext_();
  var p = srMonthlyPeriod_(ym, ctx.tz);
  var jobs = [];
  srActiveClasses_(ctx.classes, p.from, p.to).forEach(function (c) {
    jobs.push({ job_key: 'MONTHLY|' + ym + '|' + c.class_id + '|SUMMARY', report_type: 'MONTHLY', period: ym, class_id: c.class_id, student_id: 'SUMMARY' });
    if (!srCfgBool_('MONTHLY_STUDENT_PDF')) return;
    var students;
    if (c.roster_mode === SR.ROSTER_MODE.OFFICIAL) {
      students = srRosterForPeriod_(ctx.students, c.class_id, p.from, p.to);
    } else {
      students = srModelFor_('MONTHLY', ym, c.class_id).rows.map(function (r) { return r.student; });
    }
    students.forEach(function (s) {
      jobs.push({ job_key: 'MONTHLY|' + ym + '|' + c.class_id + '|' + s.student_id, report_type: 'MONTHLY', period: ym, class_id: c.class_id, student_id: s.student_id });
    });
  });
  return srEnqueue_(jobs);
}

function generateMonthlyReport(ymd) {
  srResetContext_();
  var n = prepareMonthlyReports(ymd);
  return srNotify_('Báo cáo tháng: thêm ' + n + ' tác vụ mới. ' + processReportQueue());
}

function regenerateMonthlyReport(ymd) {
  srResetContext_();
  var ym = srReportMonthFor_(typeof ymd === 'string' && ymd ? ymd : srTodayYmd_());
  srResetJobsForPeriod_('MONTHLY', ym);
  return generateMonthlyReport(ymd);
}

function testMonthlyReport() { return srRunFixtureReportTest_('MONTHLY'); }
