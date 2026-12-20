/**
 * File: EmailService.gs – gửi báo cáo về MỘT địa chỉ duy nhất (REPORT_EMAIL). Không CC, không BCC,
 * không lấy địa chỉ từ dữ liệu học sinh. Mỗi email/phần đính kèm có khóa riêng; đã SENT thì không gửi lại.
 * Bị gián đoạn giữa lúc gửi và ghi trạng thái → NEEDS_REVIEW (không tự gửi lại).
 */

var SR_EMAIL_RE = /^[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}$/;

function srRecipient_() {
  var to = srCfgStr_('REPORT_EMAIL');
  if (!SR_EMAIL_RE.test(to) || /[,;\s]/.test(to)) throw srError_('EMAIL_CONFIG', 'REPORT_EMAIL phải là MỘT địa chỉ email hợp lệ.');
  return to;
}

function srEmailState_(key) { return PropertiesService.getScriptProperties().getProperty(SR.PROP.EMAIL_PREFIX + srShortHash_(key, 24)) || ''; }
function srSetEmailState_(key, state) { PropertiesService.getScriptProperties().setProperty(SR.PROP.EMAIL_PREFIX + srShortHash_(key, 24), state + '|' + srNowIso_()); }

/** Chia file đính kèm thành nhóm ≤ maxBytes (hàm thuần). File đơn lẻ quá lớn → nhóm riêng "link only". */
function srSplitAttachments_(files, maxBytes) {
  var parts = [], cur = [], size = 0, tooLarge = [];
  files.forEach(function (f) {
    if (f.size > maxBytes) { tooLarge.push(f); return; }
    if (size + f.size > maxBytes && cur.length) { parts.push(cur); cur = []; size = 0; }
    cur.push(f); size += f.size;
  });
  if (cur.length) parts.push(cur);
  return { parts: parts.length ? parts : [[]], tooLarge: tooLarge };
}

/**
 * Gửi một email (có thể nhiều phần). files: [{ id, name, size, url }].
 * Trả về { sent, dryRun, parts, state }.
 */
function srSendReportEmail_(key, subject, html, files) {
  var state = srEmailState_(key).split('|')[0];
  if (state === 'SENT') return { sent: false, state: 'SENT', skipped: true };
  if (state === 'SENDING' || state === 'NEEDS_REVIEW') {
    srSetEmailState_(key, 'NEEDS_REVIEW');
    srLogError_('email', srError_('EMAIL_NEEDS_REVIEW', 'Email "' + subject + '" bị gián đoạn khi gửi lần trước. Kiểm tra hộp thư rồi chạy srMarkEmailVerified_ hoặc gửi lại thủ công.'), key);
    return { sent: false, state: 'NEEDS_REVIEW' };
  }
  var maxBytes = srCfgInt_('MAX_ATTACHMENT_MB', 18) * 1024 * 1024;
  var split = srSplitAttachments_(files, maxBytes);
  var total = split.parts.length;
  if (!srEmailLive_()) {
    srLogReport_({ report_id: key, report_type: 'EMAIL', status: 'DRY_RUN', error_message: 'Không gửi (DRY_RUN = TRUE hoặc EMAIL_ENABLED = FALSE). ' + total + ' phần, ' + files.length + ' file.' });
    return { sent: false, dryRun: true, parts: total };
  }
  var to = srRecipient_();
  var quota = MailApp.getRemainingDailyQuota();
  var pending = split.parts.filter(function (_, i) { return srEmailState_(key + '#P' + (i + 1)).split('|')[0] !== 'SENT'; }).length;
  if (quota < pending) {
    srLogError_('email', srError_('EMAIL_QUOTA', 'Hết quota email hôm nay (còn ' + quota + '). Báo cáo được giữ và gửi ở lần sau.'), key);
    return { sent: false, state: 'QUOTA' };
  }
  srSetEmailState_(key, 'SENDING');
  for (var i = 0; i < total; i++) {
    var pkey = key + '#P' + (i + 1);
    if (srEmailState_(pkey).split('|')[0] === 'SENT') continue;
    var partFiles = split.parts[i];
    var blobs = partFiles.map(function (f) { return DriveApp.getFileById(f.id).getBlob().setName(f.name); });
    var extra = '';
    if (total > 1) extra += '<p style="color:#555">Email phần ' + (i + 1) + '/' + total + '.</p>';
    if (split.tooLarge.length && i === 0) {
      extra += '<p><b>File quá lớn để đính kèm</b> (mở trong Google Drive riêng tư):</p><ul>' + split.tooLarge.map(function (f) {
        return '<li><a href="' + srEsc_(f.url) + '">' + srEsc_(f.name) + '</a></li>'; }).join('') + '</ul>';
    }
    srSetEmailState_(pkey, 'SENDING');
    // KHÔNG tự thử lại lệnh gửi: nếu lỗi sau khi Gmail đã nhận thư sẽ thành gửi trùng. Trạng thái SENDING còn lại → NEEDS_REVIEW.
    MailApp.sendEmail({ to: to, subject: subject + (total > 1 ? ' (phần ' + (i + 1) + '/' + total + ')' : ''), htmlBody: html.replace('<!--PARTS-->', extra),
      attachments: blobs, name: SR.BRAND });
    srSetEmailState_(pkey, 'SENT');
  }
  srSetEmailState_(key, 'SENT');
  srLogReport_({ report_id: key, report_type: 'EMAIL', status: SR.STATUS.SENT, sent_at: srNowIso_(), error_message: total + ' phần, ' + files.length + ' file.' });
  return { sent: true, parts: total };
}

/** Giáo viên đã kiểm tra hộp thư: đánh dấu một email NEEDS_REVIEW là đã gửi (SENT) hoặc cho phép gửi lại (RESET). */
function srMarkEmailVerified_(key, action) {
  srSetEmailState_(key, action === 'RESET' ? 'RESET' : 'SENT');
}

/** Đổi trạng thái mọi email đang NEEDS_REVIEW (dùng khi không biết khóa cụ thể). */
function srResolveStuckEmails_(newState) {
  var props = PropertiesService.getScriptProperties(), all = props.getProperties(), n = 0;
  Object.keys(all).forEach(function (k) {
    if (k.indexOf(SR.PROP.EMAIL_PREFIX) === 0 && String(all[k]).split('|')[0] === 'NEEDS_REVIEW') { props.setProperty(k, newState + '|' + srNowIso_()); n++; }
  });
  return n;
}

/** Thầy ĐÃ nhận đủ email bị báo "gián đoạn": đánh dấu đã gửi, không gửi lại. */
function markStuckEmailsAsSent() { return srNotify_('Đã đánh dấu ' + srResolveStuckEmails_('SENT') + ' email là ĐÃ GỬI.'); }

/** Thầy CHƯA nhận email bị báo "gián đoạn": cho phép gửi lại ở lượt gửi kế tiếp (sendPendingReports). */
function allowResendStuckEmails() { return srNotify_('Cho phép gửi lại ' + srResolveStuckEmails_('RESET') + ' email. Chạy sendPendingReports để gửi.'); }

function srEmailShell_(title, inner) {
  return '<div style="font-family:Arial,Helvetica,sans-serif;max-width:680px;margin:0 auto;color:#1b1b1b">' +
    '<div style="background:#1F3864;color:#fff;padding:12px 16px;font-weight:bold">' + srEsc_(SR.BRAND) + '</div>' +
    '<div style="padding:14px 16px;border:1px solid #C9D7EA;border-top:0">' +
    '<h2 style="color:#1F3864;font-size:18px;margin:0 0 10px 0">' + srEsc_(title) + '</h2>' + inner + '<!--PARTS-->' +
    '<p style="font-size:12px;color:#666;margin-top:16px">Email tự động từ ' + srEsc_(SR.SYSTEM_NAME) + '. Chỉ gửi tới giáo viên. Báo cáo cá nhân lưu trong Google Drive riêng tư.</p></div></div>';
}

function srEmailTable_(head, rows) {
  var th = 'style="background:#2E75B6;color:#fff;padding:6px;border:1px solid #2E75B6;font-size:13px;text-align:left"';
  var td = 'style="padding:6px;border:1px solid #C9D7EA;font-size:13px;vertical-align:top"';
  return '<table style="border-collapse:collapse;width:100%;margin:8px 0"><tr>' + head.map(function (h) { return '<th ' + th + '>' + srEsc_(h) + '</th>'; }).join('') + '</tr>' +
    rows.map(function (r) { return '<tr>' + r.map(function (c) { return '<td ' + td + '>' + srEsc_(c) + '</td>'; }).join('') + '</tr>'; }).join('') + '</table>';
}

/** Gửi email của một kỳ (DAILY/WEEKLY: một email chung; MONTHLY: mỗi lớp một email). */
function srSendPeriodEmails_(type, period) {
  var maxRetry = srCfgInt_('MAX_RETRY', 3);
  var jobs = srJobsForPeriod_(type, period);
  if (!jobs.length) return { done: true, sent: 0, note: 'Không có tác vụ.' };
  if (!jobs.every(function (j) { return srJobFinal_(j, maxRetry); })) return { done: false, note: 'Chưa tạo xong tất cả file.' };
  var regen = PropertiesService.getScriptProperties().getProperty(SR.PROP.EMAIL_PREFIX + 'REGEN_' + type + '_' + period);
  var suffix = regen ? '_R' + regen : '';
  var results = [];
  if (type === 'MONTHLY') {
    var byClass = {};
    jobs.forEach(function (j) { (byClass[j.class_id] = byClass[j.class_id] || []).push(j); });
    Object.keys(byClass).forEach(function (cid) {
      results.push(srSendOne_(type, period, byClass[cid], 'MONTHLY|' + period + '|' + cid + suffix, cid));
    });
  } else {
    results.push(srSendOne_(type, period, jobs, type + '|' + period + suffix, null));
  }
  var sent = results.filter(function (r) { return r.sent || r.skipped; }).length;
  return { done: results.every(function (r) { return r.sent || r.skipped || r.dryRun; }), sent: sent, results: results };
}

function srSendOne_(type, period, jobs, key, classId) {
  var ok = jobs.filter(function (j) { return j.status === SR.STATUS.VALIDATED || j.status === SR.STATUS.SENT; });
  var failed = jobs.filter(function (j) { return j.status === SR.STATUS.FAILED; });
  var files = ok.filter(function (j) { return j.file_id; }).map(function (j) {
    return { id: j.file_id, name: srFileNameFromJob_(j), size: Number(j.file_size) || 200000, url: j.file_url };
  });
  var built = type === 'DAILY' ? srDailyEmail_(period, ok, failed) : type === 'WEEKLY' ? srWeeklyEmail_(period, ok, failed) : srMonthlyEmail_(period, classId, ok, failed);
  var res = srSendReportEmail_(key, built.subject, built.html, files);
  if (res.sent || res.skipped) {
    ok.forEach(function (j) { if (j.status !== SR.STATUS.SENT) srUpdateRow_(SR.SHEETS.REPORT_QUEUE, j._row, { status: SR.STATUS.SENT, updated_at: srNowIso_() }); });
  }
  return res;
}

function srFileNameFromJob_(j) {
  try { return DriveApp.getFileById(j.file_id).getName(); } catch (e) { return j.job_key.replace(/\|/g, '_') + '.pdf'; }
}

function srSummaryRows_(sheetName, period) {
  var latest = {};
  srReadTable_(sheetName).forEach(function (r) { if (String(r.period) === String(period)) latest[r.class_id] = r; });
  return latest;
}

function srDailyEmail_(period, ok, failed) {
  var sums = srSummaryRows_(SR.SHEETS.DAILY_SUMMARY, period);
  var tot = { classes: 0, students: 0, submitted: 0, notSub: 0, attempts: 0 };
  var rows = [], attention = [];
  ok.forEach(function (j) {
    var s = sums[j.class_id];
    if (!s) return;
    tot.classes++;
    if (s.roster_size !== 'N/A') tot.students += Number(s.roster_size) || 0;
    tot.submitted += Number(s.submitted_students) || 0;
    if (s.not_submitted !== 'N/A') tot.notSub += Number(s.not_submitted) || 0;
    tot.attempts += Number(s.attempts) || 0;
    rows.push([j.class_id, s.roster_size, s.submitted_students, s.not_submitted, s.attempts, s.class_average === '' ? '–' : s.class_average + '%']);
    if (Number(s.outside_roster) > 0) attention.push(j.class_id + ': ' + s.outside_roster + ' tên nộp bài ngoài danh sách cần xác minh.');
    if (s.roster_size !== 'N/A' && Number(s.roster_size) === 0) attention.push(j.class_id + ': lớp chưa có danh sách học sinh.');
  });
  failed.forEach(function (j) { attention.push('Không tạo được báo cáo ' + j.class_id + ': ' + String(j.error_message || '').slice(0, 160)); });
  var inner = srEmailTable_(['Chỉ tiêu', 'Giá trị'], [['Tổng số lớp', tot.classes], ['Tổng số học sinh được thống kê (lớp có danh sách)', tot.students],
    ['Số học sinh đã nộp', tot.submitted], ['Số học sinh chưa nộp', tot.notSub], ['Tổng số lượt nộp', tot.attempts]]) +
    '<h3 style="color:#1F3864">Tóm tắt từng lớp</h3>' + srEmailTable_(['Lớp', 'Sĩ số', 'Đã nộp', 'Chưa nộp', 'Lượt nộp', 'Điểm TB'], rows) +
    '<h3 style="color:#1F3864">Các trường hợp cần chú ý</h3>' + (attention.length ? '<ul>' + attention.map(function (a) { return '<li>' + srEsc_(a) + '</li>'; }).join('') + '</ul>' : '<p>Không có.</p>') +
    srDriveLinkHtml_(srDailyFolderParts_(period)) + '<p>PDF từng lớp được đính kèm.</p>';
  return { subject: '[DAILY REPORT] Báo cáo bài tập ngày ' + srVnDate_(period), html: srEmailShell_('Báo cáo bài tập ngày ' + srVnDate_(period), inner) };
}

function srWeeklyEmail_(period, ok, failed) {
  var improved = [], support = [], completion = [], review = [];
  ok.forEach(function (j) {
    try {
      var m = srModelFor_('WEEKLY', period, j.class_id);
      m.rows.forEach(function (r) {
        if (r.compare && r.compare.comparable && r.compare.delta >= 10) improved.push(m.cls.class_name + ' – ' + r.student.full_name + ' (+' + srRound1_(r.compare.delta) + ' điểm %)');
        if ((r.compare && r.compare.comparable && r.compare.delta <= -10) || (r.stats.avg !== null && r.stats.avg < 50)) support.push(m.cls.class_name + ' – ' + r.student.full_name);
      });
      completion.push(m.cls.class_name + ': ' + m.summary.submitted + ' học sinh nộp bài' + (m.official ? '/' + m.summary.roster_size : '') + ', ' + m.summary.attempts + ' lượt.');
      m.wrongAnalysis.slice(0, 2).forEach(function (w) { review.push(m.cls.class_name + ': ' + w.suggestion); });
    } catch (e) { completion.push(j.class_id + ': không đọc lại được dữ liệu để tóm tắt (xem PDF).'); }
  });
  failed.forEach(function (j) { completion.push('Không tạo được báo cáo ' + j.class_id + '.'); });
  function ul(a, empty) { return a.length ? '<ul>' + a.slice(0, 30).map(function (x) { return '<li>' + srEsc_(x) + '</li>'; }).join('') + '</ul>' : '<p>' + srEsc_(empty) + '</p>'; }
  var inner = '<p>Kỳ: ' + srEsc_(srWeeklyPeriod_(period, srTz_()).label) + '.</p>' +
    '<h3 style="color:#1F3864">Học sinh tiến bộ nổi bật</h3>' + ul(improved, 'Chưa có (hoặc chưa đủ dữ liệu so sánh).') +
    '<h3 style="color:#1F3864">Học sinh cần hỗ trợ</h3>' + ul(support, 'Không có.') +
    '<h3 style="color:#1F3864">Tình hình hoàn thành bài tập</h3>' + ul(completion, '–') +
    '<h3 style="color:#1F3864">Đề xuất nội dung ôn tập</h3>' + ul(review, 'Chưa đủ dữ liệu.') + srDriveLinkHtml_(srWeeklyFolderParts_(period)) + '<p>PDF từng lớp được đính kèm.</p>';
  return { subject: '[WEEKLY REPORT] Phân tích tiến bộ học sinh - ' + srVnDate_(period), html: srEmailShell_('Phân tích tiến bộ học sinh tuần', inner) };
}

function srMonthlyEmail_(ym, classId, ok, failed) {
  var cls = classId;
  try { cls = srClassById_(srContext_(), classId).class_name; } catch (e) {}
  var mm = ym.split('-')[1] + '/' + ym.split('-')[0];
  var sums = srSummaryRows_(SR.SHEETS.MONTHLY_SUMMARY, ym)[classId] || {};
  var inner = srEmailTable_(['Chỉ tiêu', 'Giá trị'], [['Sĩ số', sums.roster_size || '–'], ['Đã nộp', sums.submitted_students || '–'], ['Tỷ lệ nộp', sums.submission_rate === undefined ? '–' : sums.submission_rate + '%'],
    ['Điểm TB lớp', sums.class_average === '' || sums.class_average === undefined ? '–' : sums.class_average + '%'], ['Số PDF đính kèm', ok.length]]) +
    (failed.length ? '<p style="color:#B00020">Không tạo được ' + failed.length + ' file – xem tab ERROR_LOG.</p>' : '') +
    srDriveLinkHtml_(srMonthlyFolderParts_(ym, cls)) + '<p>Đính kèm: PDF tổng hợp lớp và PDF cá nhân từng học sinh. Không tự động gửi cho học sinh hoặc phụ huynh.</p>';
  return { subject: '[MONTHLY REPORT] ' + cls + ' - Báo cáo tháng ' + mm, html: srEmailShell_('Báo cáo tháng ' + mm + ' – ' + cls, inner) };
}

function srDriveLinkHtml_(parts) {
  try { return '<p>Thư mục Google Drive (riêng tư): <a href="' + srEsc_(srReportFolder_(parts).getUrl()) + '">mở thư mục</a></p>'; } catch (e) { return ''; }
}

/** Gửi các báo cáo đã tạo xong nhưng chưa gửi (gọi tay hoặc từ scheduler). */
function sendPendingReports() {
  var seen = {}, out = [];
  srReadTable_(SR.SHEETS.REPORT_QUEUE).forEach(function (r) {
    if (r.status === SR.STATUS.VALIDATED) seen[r.report_type + '|' + r.period] = { type: r.report_type, period: String(r.period) };
  });
  Object.keys(seen).forEach(function (k) {
    var res = srSendPeriodEmails_(seen[k].type, seen[k].period);
    out.push(k + ': ' + (res.note || (res.sent + ' email đã gửi / bỏ qua vì đã gửi')));
  });
  return srNotify_(out.length ? out.join('\n') + (srEmailLive_() ? '' : '\n(DRY_RUN hoặc EMAIL_ENABLED = FALSE: không gửi thật)') : 'Không có báo cáo chờ gửi.');
}

/** Gửi email thử tới REPORT_EMAIL (chỉ khi gọi trực tiếp và email đang bật). runAllTests() KHÔNG gọi hàm này. */
function testEmailDelivery() {
  if (!srEmailLive_()) return srNotify_('Email đang tắt (EMAIL_ENABLED = FALSE hoặc DRY_RUN = TRUE). Không gửi. Quota còn lại hôm nay: ' + MailApp.getRemainingDailyQuota());
  var to = srRecipient_();
  MailApp.sendEmail({ to: to, subject: '[TEST] ' + SR.SYSTEM_NAME, htmlBody: srEmailShell_('Email thử nghiệm', '<p>Hệ thống gửi email hoạt động. Thời gian: ' + srEsc_(srNowIso_()) + '</p>').replace('<!--PARTS-->', ''), name: SR.BRAND });
  return srNotify_('Đã gửi email thử tới địa chỉ trong REPORT_EMAIL. Quota còn lại: ' + MailApp.getRemainingDailyQuota());
}

/** Cảnh báo cho giáo viên (một lần cho mỗi khóa), ví dụ báo cáo trễ quá 10 phút. */
function srSendAlertOnce_(key, subject, text) {
  if (srEmailState_('ALERT|' + key).split('|')[0] === 'SENT') return;
  srSetEmailState_('ALERT|' + key, 'SENT');
  if (!srEmailLive_()) return;
  try {
    if (MailApp.getRemainingDailyQuota() < 1) return;
    MailApp.sendEmail({ to: srRecipient_(), subject: '[CẢNH BÁO] ' + subject, htmlBody: srEmailShell_(subject, '<p>' + srEsc_(text) + '</p>').replace('<!--PARTS-->', ''), name: SR.BRAND });
  } catch (e) { srLogError_('alert', e, key); }
}
