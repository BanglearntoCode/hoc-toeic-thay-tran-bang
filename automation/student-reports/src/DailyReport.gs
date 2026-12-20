/**
 * File: DailyReport.gs – kỳ báo cáo ngày, ngữ cảnh dùng chung cho mọi báo cáo, tác vụ tạo PDF ngày.
 */

var SR_CTX_ = null;
var SR_MODEL_CACHE_ = {};

/** Ngữ cảnh (đọc một lần cho mỗi lần chạy): lớp, học sinh, alias, bài giao, mapping kiến thức, bản ghi nguồn. */
function srContext_() {
  if (SR_CTX_) return SR_CTX_;
  var src = srSourceForReport_(); // ném lỗi nếu nguồn lỗi → tác vụ FAILED, KHÔNG đánh dấu "chưa nộp"
  var classes = srLoadClasses_();
  srResolveRecordClasses_(src.records, classes);
  var km = {};
  srReadTable_(SR.SHEETS.KNOWLEDGE_MAP).forEach(function (r) {
    var k = String(r.course_id).trim() + '|' + String(r.test_id).trim() + '|' + String(r.question === undefined ? '' : r.question).trim();
    km[k] = { knowledge_tag: srCleanText_(r.knowledge_tag, 120), review_suggestion: srCleanText_(r.review_suggestion, 300) };
  });
  SR_CTX_ = {
    src: src, classes: classes, students: srLoadStudents_(), aliases: srLoadAliases_(), assignments: srLoadAssignments_(), knowledgeMap: km,
    mode: (srCfgStr_('SCORE_CALCULATION_MODE') || 'FIRST').toUpperCase(), minTests: srCfgInt_('MIN_COMPARABLE_TESTS', 3), tz: srTz_()
  };
  return SR_CTX_;
}

function srResetContext_() { SR_CTX_ = null; SR_MODEL_CACHE_ = {}; srClearSourceCache_(); srResetConfigCache_(); }

function srClassById_(ctx, classId) {
  var c = ctx.classes.filter(function (x) { return x.class_id === classId; })[0];
  if (!c) throw srError_('CLASS_NOT_FOUND', 'Không tìm thấy lớp ' + classId + ' trong CLASSES.');
  return c;
}

/** Kỳ báo cáo ngày (hàm thuần): từ DAILY_START_TIME hôm trước đến trước DAILY_CUTOFF_TIME hôm nay. */
function srDailyPeriod_(ymd, startHm, cutoffHm, tz) {
  var prev = srAddDays_(ymd, -1);
  return {
    key: ymd, from: srAt_(prev, startHm, tz), to: srAt_(ymd, cutoffHm, tz),
    label: 'Từ ' + startHm + ' ngày ' + srVnDate_(prev) + ' đến trước ' + cutoffHm + ' ngày ' + srVnDate_(ymd)
  };
}

/** Dựng mô hình báo cáo (có cache theo loại|kỳ|lớp). */
function srModelFor_(type, periodKey, classId) {
  periodKey = srNormPeriod_(periodKey, type === 'MONTHLY', srTz_());
  var key = type + '|' + periodKey + '|' + classId;
  if (SR_MODEL_CACHE_[key]) return SR_MODEL_CACHE_[key];
  var ctx = srContext_();
  var cls = srClassById_(ctx, classId);
  var p = type === 'DAILY' ? srDailyPeriod_(periodKey, srCfgStr_('DAILY_START_TIME') || '18:00', srCfgStr_('DAILY_CUTOFF_TIME') || '05:40', ctx.tz)
    : type === 'WEEKLY' ? srWeeklyPeriod_(periodKey, ctx.tz) : srMonthlyPeriod_(periodKey, ctx.tz);
  var roster = srRosterForPeriod_(ctx.students, cls.class_id, p.from, p.to);
  var model = srBuildClassModel_({
    type: type, cls: cls, records: ctx.src.records.filter(function (r) { return r.class_id === cls.class_id && r.invalid_reason !== 'MISSING_NAME' && r.invalid_reason !== 'BAD_TIME'; }),
    roster: roster, aliases: ctx.aliases, assignments: ctx.assignments, from: p.from, to: p.to, prevFrom: p.prevFrom || null, prevTo: p.prevTo || null,
    mode: ctx.mode, minTests: ctx.minTests, knowledgeMap: ctx.knowledgeMap, tz: ctx.tz, periodLabel: p.label
  });
  model.period = p;
  if (ctx.src.warnings.length) model.warnings = model.warnings.concat(ctx.src.warnings.map(function (w) { return 'Nguồn dữ liệu: ' + w; }));
  if (type !== 'DAILY') srAttachAiResult_(model, type, periodKey, classId);
  SR_MODEL_CACHE_[key] = model;
  return model;
}

/** Tạo PDF của một tác vụ DAILY. Trả về { file, size }. */
function srRunDailyJob_(job) {
  job.period = srNormPeriod_(job.period, false, srTz_());
  var m = srModelFor_('DAILY', job.period, job.class_id);
  var name = 'DAILY_' + srClassSlug_(m.cls.class_name) + '_' + job.period + '.pdf';
  var pdf = srHtmlToPdf_(srDailyHtml_(m, job.period), name);
  var size = srValidatePdf_(pdf);
  var file = srSaveFile_(srReportFolder_(srDailyFolderParts_(job.period)), pdf, job.job_key);
  srWriteSummaryRow_(SR.SHEETS.DAILY_SUMMARY, m, job.period, file.getUrl());
  return { file: file, size: size, model: m };
}

function srWriteSummaryRow_(sheetName, m, period, url) {
  var s = m.summary;
  srAppendObjects_(sheetName, [{
    period: period, class_id: m.cls.class_id, roster_size: s.roster_size === null ? 'N/A' : s.roster_size, submitted_students: s.submitted,
    not_submitted: s.not_submitted === null ? 'N/A' : s.not_submitted, attempts: s.attempts,
    submission_rate: s.submission_rate === null ? 'N/A' : srRound1_(s.submission_rate), class_average: s.class_avg === null ? '' : srRound1_(s.class_avg),
    max_score: s.max === null ? '' : srRound1_(s.max), min_score: s.min === null ? '' : srRound1_(s.min), outside_roster: s.outside_count,
    prev_class_average: s.prev_class_avg === undefined || s.prev_class_avg === null ? '' : srRound1_(s.prev_class_avg),
    improved_students: s.improved === undefined ? '' : s.improved, support_students: s.support === undefined ? '' : s.support,
    status: 'GENERATED', file_url: url, generated_at: srNowIso_()
  }]);
}

function srTodayYmd_() {
  var manual = srCfgStr_('MANUAL_REPORT_DATE');
  return /^\d{4}-\d{2}-\d{2}$/.test(manual) ? manual : srFmt_(new Date(), 'yyyy-MM-dd');
}

/** Thêm tác vụ báo cáo ngày cho mọi lớp active (không tạo trùng). */
function prepareDailyReports(ymd) {
  ymd = typeof ymd === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(ymd) ? ymd : srTodayYmd_();
  var ctx = srContext_();
  var p = srDailyPeriod_(ymd, srCfgStr_('DAILY_START_TIME') || '18:00', srCfgStr_('DAILY_CUTOFF_TIME') || '05:40', ctx.tz);
  var jobs = srActiveClasses_(ctx.classes, p.from, p.to).map(function (c) {
    return { job_key: 'DAILY|' + ymd + '|' + c.class_id, report_type: 'DAILY', period: ymd, class_id: c.class_id, student_id: '' };
  });
  return srEnqueue_(jobs);
}

/** Hàm quản trị: tạo báo cáo ngày ngay (không gửi email; gửi bằng sendPendingReports hoặc theo lịch). */
function generateDailyReport(ymd) {
  srResetContext_();
  var n = prepareDailyReports(ymd);
  var r = processReportQueue();
  return srNotify_('Báo cáo ngày: thêm ' + n + ' tác vụ mới. ' + r);
}

function regenerateDailyReport(ymd) {
  srResetContext_();
  ymd = typeof ymd === 'string' && ymd ? ymd : srTodayYmd_();
  srResetJobsForPeriod_('DAILY', ymd);
  return generateDailyReport(ymd);
}

function testDailyReport() { return srRunFixtureReportTest_('DAILY'); }
