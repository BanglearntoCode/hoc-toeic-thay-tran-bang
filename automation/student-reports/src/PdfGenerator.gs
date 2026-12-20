/**
 * File: PdfGenerator.gs – dựng HTML báo cáo (hàm thuần) và chuyển sang PDF bằng Apps Script.
 * Mọi dữ liệu học sinh đều qua srEsc_() (chống HTML injection). Writing không bao giờ xuất hiện trong các PDF này.
 * Màu: ≥90% xanh lá đậm, 80–<90 xanh lá, 65–<80 xanh dương, 50–<65 cam, <50 đỏ. Trạng thái luôn có chữ.
 */

function srPdfCss_(landscape) {
  return '@page { size: A4 ' + (landscape ? 'landscape' : 'portrait') + '; margin: 12mm 10mm 14mm 10mm; }' +
    'body { font-family: Arial, "Helvetica Neue", "Noto Sans", sans-serif; font-size: 10pt; color: #1b1b1b; margin: 0; }' +
    '.brand { background: #1F3864; color: #fff; padding: 8px 12px; font-weight: bold; font-size: 11pt; letter-spacing: .3px; }' +
    '.brand small { font-weight: normal; color: #cfe0f5; font-size: 8.5pt; }' +
    'h1 { color: #1F3864; font-size: 16pt; margin: 10px 0 2px 0; }' +
    '.sub { color: #2E75B6; font-size: 10pt; margin-bottom: 8px; }' +
    'h2 { color: #fff; background: #2E75B6; font-size: 11.5pt; padding: 5px 8px; margin: 14px 0 6px 0; page-break-after: avoid; }' +
    'h3 { color: #1F3864; font-size: 10.5pt; margin: 10px 0 4px 0; page-break-after: avoid; }' +
    'table { border-collapse: collapse; width: 100%; }' +
    'table.data { margin-bottom: 6px; }' +
    'table.data th { background: #1F3864; color: #fff; border: 1px solid #1F3864; padding: 4px 5px; font-size: 9pt; text-align: left; }' +
    'table.data td { border: 1px solid #9DB7D5; padding: 3px 5px; font-size: 9pt; vertical-align: top; }' +
    'table.data tr { page-break-inside: avoid; }' +
    'thead { display: table-header-group; }' +
    'td.name { white-space: nowrap; font-weight: bold; }' +
    'td.num, th.num { text-align: center; }' +
    '.kv td { border: 1px solid #C9D7EA; padding: 3px 6px; font-size: 9.5pt; } .kv td.k { background: #EAF1FB; width: 38%; font-weight: bold; color: #1F3864; }' +
    '.p90 { background: #C6E0B4; color: #1E5E20; font-weight: bold; } .p80 { background: #E2F0D9; color: #2E7D32; font-weight: bold; }' +
    '.p65 { background: #DDEBF7; color: #1F4E79; font-weight: bold; } .p50 { background: #FCE4D6; color: #C55A11; font-weight: bold; }' +
    '.p0 { background: #F8D7DA; color: #B00020; font-weight: bold; }' +
    '.st-no { background: #F8D7DA; color: #B00020; font-weight: bold; } .st-inc { background: #FFF2CC; color: #BF6900; font-weight: bold; }' +
    '.st-ung { background: #EDEDED; color: #595959; font-weight: bold; } .st-ok { color: #1E5E20; font-weight: bold; }' +
    '.warn { border: 1px solid #E0A800; background: #FFF8E1; color: #7A5200; padding: 6px 8px; margin: 6px 0; font-size: 9pt; }' +
    '.muted { color: #666; font-style: italic; } .note { font-size: 8.5pt; color: #444; }' +
    'ul { margin: 2px 0 6px 18px; padding: 0; } li { margin: 1px 0; }' +
    '.chart { border: 1px solid #C9D7EA; padding: 6px 8px; margin: 6px 0; page-break-inside: avoid; }' +
    '.chart-title { font-weight: bold; color: #1F3864; margin-bottom: 4px; }' +
    '.chart-table td { padding: 2px 4px; font-size: 8.5pt; vertical-align: middle; } .chart-label { width: 28%; }' +
    '.bar-row { width: 100%; } .bar-leg { width: 60px; font-size: 7.5pt; color: #555; } .bar-cell { } .bar-val { width: 48px; text-align: right; font-weight: bold; }' +
    '.bar-track { width: 100%; height: 9px; } .bar-track td { height: 9px; padding: 0; font-size: 4pt; line-height: 9px; }' +
    '.chart-legend, .chart-note { font-size: 7.5pt; color: #555; margin-top: 3px; } .sw { display: inline-block; width: 10px; height: 8px; }' +
    '.footer { margin-top: 14px; border-top: 1px solid #9DB7D5; padding-top: 4px; font-size: 8pt; color: #555; }' +
    '.student-block { border: 1px solid #C9D7EA; padding: 6px 8px; margin: 6px 0; page-break-inside: avoid; }';
}

function srPdfShell_(title, subtitle, body, landscape) {
  return '<!DOCTYPE html><html lang="vi"><head><meta charset="UTF-8"><title>' + srEsc_(title) + '</title><style>' + srPdfCss_(landscape) + '</style></head><body>' +
    '<div class="brand">' + srEsc_(SR.BRAND) + ' <small>· ' + srEsc_(SR.SYSTEM_NAME) + '</small></div>' +
    '<h1>' + srEsc_(title) + '</h1><div class="sub">' + srEsc_(subtitle) + '</div>' + body +
    '<div class="footer">Báo cáo tạo tự động lúc ' + srEsc_(srFmt_(new Date(), 'dd/MM/yyyy HH:mm')) + ' (giờ Việt Nam) · ' +
    'Tài liệu nội bộ của giáo viên – không chia sẻ công khai. Bài IELTS Writing được xử lý riêng, không có trong báo cáo này.</div></body></html>';
}

function srPctClass_(p) {
  if (p === null || p === undefined || !isFinite(p)) return '';
  if (p >= 90) return 'p90';
  if (p >= 80) return 'p80';
  if (p >= 65) return 'p65';
  if (p >= 50) return 'p50';
  return 'p0';
}

function srPctTd_(p) { return '<td class="num ' + srPctClass_(p) + '">' + srPctText_(p) + '</td>'; }

function srStatusTd_(status) {
  var cls = { NOT_SUBMITTED: 'st-no', INCOMPLETE: 'st-inc', UNGRADED: 'st-ung', OK: 'st-ok' }[status.kind] || '';
  return '<td class="' + cls + '">' + srEsc_(status.label) + '</td>';
}

function srTimeText_(d) { return d ? srFmt_(d, 'dd/MM/yyyy HH:mm') : '–'; }

function srKv_(pairs) {
  return '<table class="kv">' + pairs.map(function (p) { return '<tr><td class="k">' + srEsc_(p[0]) + '</td><td>' + srEsc_(p[1]) + '</td></tr>'; }).join('') + '</table>';
}

function srList_(items, empty) {
  if (!items || !items.length) return '<div class="muted">' + srEsc_(empty || 'Không có.') + '</div>';
  return '<ul>' + items.map(function (x) { return '<li>' + srEsc_(x) + '</li>'; }).join('') + '</ul>';
}

function srWarnings_(m) {
  return m.warnings.map(function (w) { return '<div class="warn">' + srEsc_(w) + '</div>'; }).join('');
}

function srNumText_(v) { return v === null || v === undefined ? '–' : String(v); }

/** I. Tổng quan lớp (dùng chung ngày/tuần/tháng). */
function srOverviewHtml_(m, dateLabel) {
  var s = m.summary;
  var pairs = [
    ['Tên lớp', m.cls.class_name], ['Ngày báo cáo', dateLabel], ['Khoảng thời gian thống kê', m.periodLabel],
    ['Tổng sĩ số', m.official ? srNumText_(s.roster_size) : 'Không áp dụng (chưa có danh sách chính thức)'],
    ['Số học sinh đã nộp bài thuộc phạm vi PDF', srNumText_(s.submitted)],
    ['Số học sinh chưa nộp bài', m.official ? srNumText_(s.not_submitted) : 'Không thống kê'],
    ['Số lượt làm bài', srNumText_(s.attempts)],
    ['Số bài tập bắt buộc được giao', s.required_count ? String(s.required_count) : 'Chưa có danh sách bài giao'],
    ['Số học sinh hoàn thành đầy đủ', s.required_count ? srNumText_(s.complete_full) : '–'],
    ['Số học sinh hoàn thành một phần', s.required_count ? srNumText_(s.complete_partial) : '–'],
    ['Tỷ lệ nộp bài', m.official ? srPctText_(s.submission_rate) : 'Không tính (không có sĩ số chính thức)'],
    ['Điểm trung bình (trung bình theo học sinh)', srPctText_(s.class_avg)],
    ['Tỷ lệ đúng trên tổng số câu', srPctText_(s.overall_pct)],
    ['Điểm cao nhất', srPctText_(s.max)], ['Điểm thấp nhất', srPctText_(s.min)]
  ];
  if (s.writing_excluded) pairs.push(['Bài IELTS Writing (xử lý riêng, không tính ở đây)', String(s.writing_excluded)]);
  return srKv_(pairs);
}

/** II. Bảng điểm toàn bộ lớp. */
function srRosterTableHtml_(m) {
  var h = '<table class="data"><thead><tr><th class="num">STT</th><th>Họ và tên</th><th class="num">Số bài đã làm</th>' +
    '<th class="num">Số bài cần hoàn thành</th><th class="num">Điểm TB</th><th>Nộp gần nhất</th><th>Trạng thái</th><th>Ghi chú</th></tr></thead><tbody>';
  if (!m.rows.length) h += '<tr><td colspan="8" class="muted">Không có học sinh nào trong danh sách / không có học sinh nộp bài.</td></tr>';
  m.rows.forEach(function (r) {
    var no = r.status.kind === 'NOT_SUBMITTED';
    h += '<tr><td class="num">' + r.stt + '</td><td class="name">' + srEsc_(r.student.full_name) + '</td>' +
      '<td class="num">' + (no ? '–' : r.stats.test_count + (r.stats.ungraded_attempts ? ' (+' + r.stats.ungraded_attempts + ' chờ chấm)' : '')) + '</td>' +
      '<td class="num">' + (m.summary.required_count ? m.summary.required_count : '–') + '</td>' +
      (no ? '<td class="num">–</td>' : srPctTd_(r.stats.avg)) +
      '<td>' + (no ? '–' : srTimeText_(r.stats.last_submission)) + '</td>' + srStatusTd_(r.status) + '<td class="note">' + srEsc_(r.note) + '</td></tr>';
  });
  return h + '</tbody></table>';
}

/** III. Bảng kết quả chi tiết (mỗi bài một dòng). */
function srDetailTableHtml_(m) {
  var h = '<table class="data"><thead><tr><th class="num">STT</th><th>Họ và tên</th><th>Khóa học</th><th>Tên bài tập</th><th>Thời gian nộp</th>' +
    '<th class="num">Số lần làm</th><th class="num">Số câu đúng</th><th class="num">Tổng số câu</th><th class="num">Tỷ lệ đúng</th><th>Danh sách câu sai</th><th>Trạng thái</th></tr></thead><tbody>';
  var n = 0;
  m.rows.concat(m.outside.map(function (o) { return { student: { full_name: o.name + ' (ngoài danh sách)' }, stats: o.stats }; })).forEach(function (r) {
    r.stats.tests.forEach(function (t) {
      n++;
      var multi = t.count > 1 ? 'Lần đầu ' + srPctText_(t.first.pct) + ' · Lần cuối ' + srPctText_(t.last.pct) + ' · Cao nhất ' + srPctText_(t.best.pct) : 'Đã chấm';
      h += '<tr><td class="num">' + n + '</td><td class="name">' + srEsc_(r.student.full_name) + '</td><td>' + srEsc_(t.course_name) + '</td>' +
        '<td>' + srEsc_(t.assignment_name) + '</td><td>' + srTimeText_(t.used.time) + '</td><td class="num">' + t.count + '</td>' +
        '<td class="num">' + t.used.correct + '</td><td class="num">' + t.used.total + '</td>' + srPctTd_(t.used.pct) +
        '<td class="note">' + srEsc_(t.used.wrong.length ? t.used.wrong.join(', ') : 'Không có') + '</td><td class="note">' + srEsc_(multi) +
        (t.used.pending ? '; ' + t.used.pending + ' câu chờ GV chấm' : '') + '</td></tr>';
    });
    r.stats.ungraded_records.forEach(function (u) {
      n++;
      h += '<tr><td class="num">' + n + '</td><td class="name">' + srEsc_(r.student.full_name) + '</td><td>' + srEsc_(u.course_name) + '</td>' +
        '<td>' + srEsc_(u.assignment_name || u.test_id) + '</td><td>' + srTimeText_(u.submitted_at) + '</td><td class="num">1</td>' +
        '<td class="num">–</td><td class="num">–</td><td class="num">–</td><td>–</td><td class="st-ung">' + srEsc_(SR.LABEL.UNGRADED) + '</td></tr>';
    });
  });
  if (!n) h += '<tr><td colspan="11" class="muted">Không có bài nộp thuộc phạm vi báo cáo trong kỳ.</td></tr>';
  return h + '</tbody></table>' + '<div class="note">Điểm phân tích mỗi bài theo quy tắc: ' + srEsc_(srScoreModeText_()) + '. Lượt "luyện lại câu sai" không tính điểm.</div>';
}

function srScoreModeText_() {
  var m = srCfgStr_('SCORE_CALCULATION_MODE').toUpperCase();
  return m === 'LAST' ? 'điểm lần cuối' : m === 'BEST' ? 'điểm cao nhất' : 'điểm lần đầu (năng lực ban đầu)';
}

/** IV. Danh sách chưa nộp (không hiển thị cho lớp SUBMISSIONS_ONLY). */
function srNotSubmittedHtml_(m) {
  if (!m.official) return '';
  if (!m.rows.length) return '<div class="muted">Lớp chưa có danh sách học sinh.</div>';
  if (!m.notSubmitted.length) return '<div class="st-ok">100% học sinh trong lớp đã nộp bài thuộc phạm vi báo cáo.</div>';
  var h = '<table class="data"><thead><tr><th class="num">STT</th><th>Họ và tên</th><th>Trạng thái</th></tr></thead><tbody>';
  m.notSubmitted.forEach(function (r, i) { h += '<tr><td class="num">' + (i + 1) + '</td><td class="name">' + srEsc_(r.student.full_name) + '</td>' + srStatusTd_(r.status) + '</tr>'; });
  return h + '</tbody></table>';
}

/** V. Phân tích câu sai. */
function srWrongHtml_(m) {
  if (!m.wrongAnalysis.length) return '<div class="muted">Không có câu sai nào được ghi nhận trong kỳ.</div>';
  var h = '<table class="data"><thead><tr><th>Khóa học</th><th>Mã đề / bài</th><th class="num">Câu</th><th class="num">Số HS sai</th><th class="num">Tỷ lệ HS sai</th><th>Dạng kiến thức</th><th>Đề xuất ôn tập</th></tr></thead><tbody>';
  m.wrongAnalysis.forEach(function (w) {
    h += '<tr><td>' + srEsc_(w.course_name) + '</td><td>' + srEsc_(w.test_id + (w.assignment_name && w.assignment_name !== w.test_id ? ' – ' + w.assignment_name : '')) + '</td>' +
      '<td class="num">' + srEsc_(w.question) + '</td><td class="num">' + w.wrong_students + '/' + w.attempted + '</td>' + srPctTd_(w.rate) +
      '<td>' + srEsc_(w.knowledge || 'Chưa có mapping') + '</td><td class="note">' + srEsc_(w.suggestion) + '</td></tr>';
  });
  return h + '</tbody></table>';
}

/** Ngoài danh sách cần xác minh (không cộng vào sĩ số). */
function srOutsideHtml_(m) {
  if (!m.outside.length && !m.ambiguous.length) return '';
  var h = '<h2>' + srEsc_(SR.LABEL.OUTSIDE) + '</h2><div class="note">Không tính vào sĩ số. Thầy kiểm tra trong tab STUDENT_REVIEW / STUDENT_ALIASES.</div>' +
    '<table class="data"><thead><tr><th class="num">STT</th><th>Tên học sinh nhập khi nộp</th><th class="num">Số lượt</th><th class="num">Điểm TB</th><th>Ghi chú</th></tr></thead><tbody>';
  var i = 0;
  m.outside.forEach(function (o) {
    i++;
    h += '<tr><td class="num">' + i + '</td><td class="name">' + srEsc_(o.name) + '</td><td class="num">' + o.stats.attempts + '</td>' + srPctTd_(o.stats.avg) + '<td>Không có trong danh sách lớp</td></tr>';
  });
  m.ambiguous.forEach(function (o) {
    i++;
    h += '<tr><td class="num">' + i + '</td><td class="name">' + srEsc_(o.name) + '</td><td class="num">' + o.stats.attempts + '</td>' + srPctTd_(o.stats.avg) + '<td>Trùng tên nhiều học sinh (' + srEsc_(o.candidates.join(', ')) + ') – cần alias</td></tr>';
  });
  return h + '</tbody></table>';
}

/** VI. Nhận xét chung (Claude nếu có kết quả hợp lệ, ngược lại theo quy tắc). */
function srCommentsHtml_(m) {
  var c = m.comments, ai = m.aiComments;
  var h = '';
  if (ai && ai.class_summary) {
    h += '<div class="note"><b>Phân tích bởi Claude</b> (dữ liệu ẩn danh; thầy kiểm tra trước khi sử dụng).</div><p>' + srEsc_(ai.class_summary) + '</p>';
    if (ai.teaching_suggestions && ai.teaching_suggestions.length) h += '<h3>Đề xuất giảng dạy (Claude)</h3>' + srList_(ai.teaching_suggestions);
    h += '<h3>Thống kê theo quy tắc</h3>';
  }
  h += '<h3>Tình hình học tập</h3>' + srList_(c.situation) + '<h3>Học sinh có kết quả nổi bật</h3>' + srList_(c.highlights) +
    '<h3>Học sinh cần hỗ trợ</h3>' + srList_(c.support) + '<h3>Kiến thức cần ôn tập</h3>' + srList_(c.review) + '<h3>Nội dung nên giảng lại</h3>' + srList_(c.reteach);
  return h;
}

// ======================= BÁO CÁO NGÀY =======================
function srDailyHtml_(m, reportDate) {
  var body = srWarnings_(m) +
    '<h2>I. TỔNG QUAN LỚP</h2>' + srOverviewHtml_(m, srVnDate_(reportDate)) +
    '<h2>II. BẢNG ĐIỂM TOÀN BỘ LỚP</h2>' + srRosterTableHtml_(m) +
    '<h2>III. BẢNG KẾT QUẢ CHI TIẾT</h2>' + srDetailTableHtml_(m) +
    (m.official ? '<h2>IV. DANH SÁCH HỌC SINH CHƯA NỘP BÀI</h2>' + srNotSubmittedHtml_(m) : '') +
    '<h2>' + (m.official ? 'V' : 'IV') + '. PHÂN TÍCH CÂU SAI</h2>' + srWrongHtml_(m) +
    srOutsideHtml_(m) +
    '<h2>' + (m.official ? 'VI' : 'V') + '. NHẬN XÉT CHUNG</h2>' + srCommentsHtml_(m);
  return srPdfShell_('BÁO CÁO BÀI TẬP NGÀY ' + srVnDate_(reportDate) + ' – ' + m.cls.class_name, 'Kỳ thống kê: ' + m.periodLabel, body, true);
}

// ======================= BÁO CÁO TUẦN =======================
function srWeeklyHtml_(m, reportDate) {
  var s = m.summary;
  var body = srWarnings_(m) + '<h2>I. TỔNG QUAN LỚP</h2>' + srOverviewHtml_(m, srVnDate_(reportDate)) +
    srKv_([['Điểm TB lớp tuần trước', srPctText_(s.prev_class_avg)], ['Số học sinh tiến bộ (≥ +3 điểm %)', srNumText_(s.improved)],
      ['Số học sinh giảm (≤ −3 điểm %)', srNumText_(s.declined)], ['Số học sinh cần hỗ trợ', srNumText_(s.support)]]);
  body += '<h2>II. BẢNG KẾT QUẢ ĐẦY ĐỦ DANH SÁCH HỌC SINH</h2>' + srRosterTableHtml_(m);
  body += '<h2>III. SO SÁNH TUẦN TRƯỚC VÀ TUẦN NÀY</h2>' + srCompareTableHtml_(m, 'Tuần trước', 'Tuần này') +
    srBarChartHtml_('Điểm trung bình lớp', [{ label: m.cls.class_name, value: s.class_avg, value2: s.prev_class_avg }], { legend1: 'Tuần này', legend2: 'Tuần trước' });
  body += '<h2>IV. HỌC SINH TIẾN BỘ NỔI BẬT</h2>' + srProgressList_(m, function (r) { return r.compare.comparable && r.compare.delta >= 3; }, -1);
  body += '<h2>V. HỌC SINH CÓ KẾT QUẢ GIẢM</h2>' + srProgressList_(m, function (r) { return r.compare.comparable && r.compare.delta <= -3; }, 1);
  body += m.official ? '<h2>VI. HỌC SINH CHƯA NỘP BÀI</h2>' + srNotSubmittedHtml_(m) : '<h2>VI. HỌC SINH CHƯA NỘP BÀI</h2><div class="muted">Không thống kê (lớp chưa có danh sách chính thức).</div>';
  body += srOutsideHtml_(m);
  body += '<h2>VII. PHÂN TÍCH RIÊNG TỪNG HỌC SINH</h2>' + m.rows.map(function (r) { return srStudentBlockHtml_(m, r, 'tuần'); }).join('');
  body += '<h2>VIII. ĐỀ XUẤT KẾ HOẠCH TUẦN TIẾP THEO</h2>' + srCommentsHtml_(m);
  return srPdfShell_('BÁO CÁO TIẾN BỘ TUẦN – ' + m.cls.class_name, 'Kỳ thống kê: ' + m.periodLabel + ' · So sánh với 7 ngày liền trước', body, true);
}

function srCompareTableHtml_(m, prevLabel, curLabel) {
  var h = '<table class="data"><thead><tr><th class="num">STT</th><th>Họ và tên</th><th class="num">Bài ' + srEsc_(prevLabel) + '</th><th class="num">TB ' + srEsc_(prevLabel) + '</th>' +
    '<th class="num">Bài ' + srEsc_(curLabel) + '</th><th class="num">TB ' + srEsc_(curLabel) + '</th><th class="num">Chênh lệch (điểm %)</th><th>Đánh giá</th></tr></thead><tbody>';
  m.rows.forEach(function (r) {
    var c = r.compare;
    h += '<tr><td class="num">' + r.stt + '</td><td class="name">' + srEsc_(r.student.full_name) + '</td><td class="num">' + r.prev.test_count + '</td>' + srPctTd_(r.prev.avg) +
      '<td class="num">' + r.stats.test_count + '</td>' + srPctTd_(r.stats.avg) +
      '<td class="num">' + (c.comparable ? (c.delta >= 0 ? '+' : '') + srRound1_(c.delta) : '–') + '</td><td>' + srEsc_(c.label) + '</td></tr>';
  });
  return h + '</tbody></table><div class="note">Chỉ so sánh trên cùng khóa học có ở cả hai kỳ, mỗi kỳ cần ít nhất ' +
    srCfgInt_('MIN_COMPARABLE_TESTS', 3) + ' bài. Không kết luận học sinh yếu đi khi chuyển sang dạng bài khó hơn.</div>';
}

function srProgressList_(m, pred, dir) {
  var list = m.rows.filter(pred).sort(function (a, b) { return dir * (a.compare.delta - b.compare.delta); });
  if (!list.length) return '<div class="muted">Không có học sinh nào thuộc nhóm này (hoặc chưa đủ dữ liệu so sánh).</div>';
  return srList_(list.map(function (r) {
    return r.student.full_name + ': ' + srPctText_(r.compare.prev_comparable_avg) + ' → ' + srPctText_(r.compare.cur_comparable_avg) +
      ' (' + (r.compare.delta >= 0 ? '+' : '') + srRound1_(r.compare.delta) + ' điểm %) – ' + r.compare.label;
  }));
}

function srStudentBlockHtml_(m, r, unit) {
  var st = r.stats, sw = r.sw;
  var ai = m.aiStudents && m.aiStudents[r.student.student_id];
  var assigned = m.scope.length, done = assigned ? assigned - r.status.missing.length : null;
  var h = '<div class="student-block"><h3>' + r.stt + '. ' + srEsc_(r.student.full_name) + ' – ' + srEsc_(r.status.label) + '</h3>';
  h += srKv_([
    ['Số ngày có hoạt động học tập', String(st.active_days)], ['Tổng số lượt nộp', String(st.attempts)],
    ['Tổng số bài được giao', assigned ? String(assigned) : 'Chưa có danh sách bài giao'],
    ['Số bài đã hoàn thành', assigned ? String(done) : '–'], ['Tỷ lệ hoàn thành', assigned ? srPctText_(done / assigned * 100) : '–'],
    ['Điểm TB ' + unit + ' trước', srPctText_(r.prev ? r.prev.avg : null)], ['Điểm TB ' + unit + ' này', srPctText_(st.avg)],
    ['Chênh lệch (điểm %)', r.compare && r.compare.comparable ? (r.compare.delta >= 0 ? '+' : '') + srRound1_(r.compare.delta) + ' – ' + r.compare.label : SR.LABEL.NOT_ENOUGH_DATA],
    ['Kết quả từng khóa học', st.by_course.map(function (c) { return c.label + ': ' + srPctText_(c.avg) + ' (' + c.tests + ' bài)'; }).join('; ') || '–'],
    ['Kết quả từng kỹ năng', st.by_skill.map(function (c) { return c.label + ': ' + srPctText_(c.avg); }).join('; ') || '–'],
    ['Tần suất mắc lỗi (câu sai / tổng câu đã làm)', srPctText_(st.error_rate)],
    ['Những lỗi sai lặp lại', st.repeated_wrong.length ? st.repeated_wrong.slice(0, 10).map(function (w) { return w.test_id + ' câu ' + w.question + ' (' + w.times + ' lần)'; }).join(', ') : 'Không có'],
    ['Mức độ cải thiện qua các lần làm', srImprovementText_(st)]
  ]);
  h += '<b>Điểm mạnh</b>' + srList_(sw.strengths, 'Chưa đủ dữ liệu để xác định điểm mạnh.') +
    '<b>Điểm yếu</b>' + srList_(sw.weaknesses, 'Chưa phát hiện điểm yếu rõ ràng từ dữ liệu.') +
    '<b>Đề xuất bài tập ' + srEsc_(unit) + ' tới</b>' + srList_(sw.suggestions, 'Tiếp tục làm bài theo kế hoạch của lớp.');
  if (ai && ai.comment) h += '<b>Nhận xét (Claude, thầy kiểm tra trước khi dùng)</b><p>' + srEsc_(ai.comment) + '</p>';
  return h + '</div>';
}

function srImprovementText_(st) {
  var multi = st.tests.filter(function (t) { return t.count > 1; });
  if (!multi.length) return 'Chưa có bài nào làm nhiều lần.';
  return multi.slice(0, 6).map(function (t) {
    return t.assignment_name + ': ' + srPctText_(t.first.pct) + ' → ' + srPctText_(t.last.pct) + ' (' + t.count + ' lần)';
  }).join('; ');
}

// ======================= BÁO CÁO THÁNG – LỚP =======================
function srMonthlySummaryHtml_(m, monthKey, weekly) {
  var s = m.summary;
  var body = srWarnings_(m) + '<h2>I. TỔNG QUAN</h2>' + srOverviewHtml_(m, srVnDate_(srFmt_(new Date(), 'yyyy-MM-dd'))) +
    srKv_([['Tổng số bài tập (bài khác nhau đã được làm)', String(srDistinctTests_(m))], ['Điểm TB lớp tháng trước', srPctText_(s.prev_class_avg)],
      ['Số học sinh tiến bộ', srNumText_(s.improved)], ['Số học sinh cần hỗ trợ', srNumText_(s.support)]]);
  body += '<h2>II. DANH SÁCH HỌC SINH VÀ KẾT QUẢ THÁNG</h2>' + srRosterTableHtml_(m);
  body += '<h2>III. BIỂU ĐỒ TIẾN BỘ VÀ SO SÁNH THÁNG TRƯỚC</h2>' +
    srBarChartHtml_('Điểm trung bình lớp theo tuần trong tháng', weekly.map(function (w) { return { label: w.label, value: w.avg }; })) +
    srBarChartHtml_('So sánh với tháng trước', [{ label: m.cls.class_name, value: s.class_avg, value2: s.prev_class_avg }], { legend1: 'Tháng này', legend2: 'Tháng trước' }) +
    srCompareTableHtml_(m, 'Tháng trước', 'Tháng này');
  body += m.official ? '<h2>IV. DANH SÁCH CHƯA NỘP</h2>' + srNotSubmittedHtml_(m) : '';
  body += '<h2>V. PHÂN TÍCH CÂU SAI</h2>' + srWrongHtml_(m) + srOutsideHtml_(m);
  body += '<h2>VI. ĐỀ XUẤT KẾ HOẠCH GIẢNG DẠY</h2>' + srCommentsHtml_(m);
  return srPdfShell_('BÁO CÁO THÁNG ' + monthKey.split('-')[1] + '/' + monthKey.split('-')[0] + ' – ' + m.cls.class_name, 'Kỳ thống kê: ' + m.periodLabel, body, true);
}

function srDistinctTests_(m) {
  var k = {};
  m.rows.forEach(function (r) { r.stats.tests.forEach(function (t) { k[t.test_key] = 1; }); });
  return Object.keys(k).length;
}

// ======================= BÁO CÁO THÁNG – CÁ NHÂN =======================
function srStudentMonthlyHtml_(m, r, monthKey, weeklyStudent) {
  var st = r.stats, sw = r.sw;
  var ai = m.aiStudents && m.aiStudents[r.student.student_id];
  var assigned = m.scope.length, done = assigned ? assigned - r.status.missing.length : null;
  var mm = monthKey.split('-')[1] + '/' + monthKey.split('-')[0];
  var best = st.tests.slice().sort(function (a, b) { return b.used.pct - a.used.pct; }).slice(0, 3);
  var redo = st.tests.filter(function (t) { return t.used.pct < 65; });
  var body = '<h2>1–3. THÔNG TIN</h2>' + srKv_([['Học sinh', r.student.full_name], ['Mã học sinh', r.student.student_id], ['Lớp', m.cls.class_name],
    ['Tháng báo cáo', mm], ['Trạng thái trong tháng', r.status.label]]);
  body += '<h2>4–9. HOẠT ĐỘNG HỌC TẬP</h2>' + srKv_([
    ['Tổng số bài tập được giao', assigned ? String(assigned) : 'Chưa có danh sách bài giao'], ['Tổng số bài đã hoàn thành', assigned ? String(done) : String(st.test_count) + ' bài được chấm'],
    ['Tỷ lệ hoàn thành', assigned ? srPctText_(done / assigned * 100) : '–'], ['Số ngày học tập', String(st.active_days)],
    ['Tổng số lượt nộp bài', String(st.attempts)], ['Tổng thời gian học', 'Không có dữ liệu đủ tin cậy (thời gian mở bài không phản ánh thời gian học thực tế).']]);
  body += '<h2>10–11. KẾT QUẢ THEO KHÓA HỌC VÀ KỸ NĂNG</h2>' +
    srBarChartHtml_('Điểm trung bình từng khóa học', st.by_course.map(function (c) { return { label: c.label + ' (' + c.tests + ' bài)', value: c.avg }; })) +
    srBarChartHtml_('Điểm trung bình từng kỹ năng', st.by_skill.map(function (c) { return { label: c.label, value: c.avg }; }));
  body += '<h2>12–13. KẾT QUẢ THEO TUẦN VÀ SO SÁNH THÁNG TRƯỚC</h2>' +
    srBarChartHtml_('Kết quả theo từng tuần', weeklyStudent.map(function (w) { return { label: w.label, value: w.avg }; })) +
    srKv_([['Điểm TB tháng trước', srPctText_(r.prev ? r.prev.avg : null)], ['Điểm TB tháng này', srPctText_(st.avg)],
      ['Đánh giá', r.compare && r.compare.comparable ? (r.compare.delta >= 0 ? '+' : '') + srRound1_(r.compare.delta) + ' điểm % – ' + r.compare.label : SR.LABEL.NOT_ENOUGH_DATA]]);
  body += '<h2>14. NHỮNG BÀI ĐẠT KẾT QUẢ TỐT NHẤT</h2>' + srList_(best.map(function (t) { return t.course_name + ' – ' + t.assignment_name + ': ' + srPctText_(t.used.pct); }), 'Chưa có bài được chấm.');
  body += '<h2>15. NHỮNG BÀI CẦN LÀM LẠI</h2>' + srList_(redo.map(function (t) { return t.course_name + ' – ' + t.assignment_name + ': ' + srPctText_(t.used.pct); }), 'Không có bài dưới 65%.');
  body += '<h2>16. CÁC LỖI SAI THƯỜNG XUYÊN</h2>' + srList_(st.repeated_wrong.slice(0, 12).map(function (w) { return w.test_id + ' – câu ' + w.question + ': sai ' + w.times + ' lần'; }), 'Không có câu sai lặp lại.');
  body += '<h2>17–18. ĐIỂM MẠNH VÀ ĐIỂM YẾU</h2><b>Điểm mạnh</b>' + srList_(sw.strengths, 'Chưa đủ dữ liệu.') + '<b>Điểm yếu</b>' + srList_(sw.weaknesses, 'Chưa phát hiện điểm yếu rõ ràng.');
  body += '<h2>19. NHẬN XÉT CÁ NHÂN HÓA</h2>' + (ai && ai.comment ? '<div class="note">Claude phân tích từ dữ liệu ẩn danh – thầy kiểm tra trước khi gửi phụ huynh.</div><p>' + srEsc_(ai.comment) + '</p>' :
    '<p>' + srEsc_(srRuleStudentComment_(r)) + '</p>');
  body += '<h2>20–21. MỤC TIÊU VÀ KẾ HOẠCH THÁNG TIẾP THEO</h2>' + srList_(ai && ai.goals && ai.goals.length ? ai.goals : srRuleGoals_(r)) +
    srList_(ai && ai.plan && ai.plan.length ? ai.plan : sw.suggestions, 'Duy trì nhịp làm bài đều đặn mỗi tuần.');
  body += '<h2>22. ĐÁNH GIÁ MỤC TIÊU THÁNG TRƯỚC</h2><div class="muted">Hệ thống chưa lưu mục tiêu tháng trước cho học sinh này. Từ tháng sau, mục tiêu ở mục 20 sẽ được dùng để đánh giá.</div>';
  return srPdfShell_('BÁO CÁO HỌC TẬP THÁNG ' + mm, r.student.full_name + ' · ' + m.cls.class_name + ' · Tài liệu để giáo viên xem xét trước khi gửi phụ huynh', body, false);
}

function srRuleStudentComment_(r) {
  var st = r.stats;
  if (r.status.kind === 'NOT_SUBMITTED') return 'Trong tháng, hệ thống chưa ghi nhận bài nộp thuộc phạm vi báo cáo của em. Thầy khuyến khích em bắt đầu lại với các bài cơ bản của lớp và duy trì đều đặn mỗi tuần.';
  if (r.status.kind === 'UNGRADED') return 'Em đã nộp bài trong tháng nhưng các bài hiện chưa có điểm chấm tự động; giáo viên sẽ cập nhật sau khi chấm.';
  var parts = ['Trong tháng, em đã hoàn thành ' + st.test_count + ' bài được chấm với tỷ lệ đúng trung bình ' + srPctText_(st.avg) + ', hoạt động trong ' + st.active_days + ' ngày.'];
  if (r.sw.strengths.length) parts.push('Điểm tích cực: ' + r.sw.strengths[0]);
  if (r.sw.weaknesses.length) parts.push('Cần chú ý: ' + r.sw.weaknesses[0]);
  if (r.compare && r.compare.comparable) parts.push('So với tháng trước: ' + r.compare.label.toLowerCase() + '.');
  return parts.join(' ');
}

function srRuleGoals_(r) {
  var st = r.stats, goals = [];
  if (st.avg !== null) goals.push('Nâng tỷ lệ đúng trung bình lên khoảng ' + srPctText_(Math.min(100, Math.ceil((st.avg + 5) / 5) * 5)) + ' trên cùng loại bài.');
  goals.push('Học tập ít nhất ' + Math.max(8, st.active_days) + ' ngày trong tháng.');
  if (st.repeated_wrong.length) goals.push('Không lặp lại các câu sai đã chữa.');
  return goals;
}

// ======================= CHUYỂN PDF =======================
/** HTML → PDF (Apps Script). */
function srHtmlToPdf_(html, fileName) {
  var blob = Utilities.newBlob(html, 'text/html', fileName.replace(/\.pdf$/i, '') + '.html');
  var pdf = blob.getAs('application/pdf');
  pdf.setName(fileName);
  return pdf;
}

/** Kiểm tra PDF trước khi lưu/gửi. */
function srValidatePdf_(blob) {
  var bytes = blob.getBytes();
  if (!bytes || bytes.length < 800) throw srError_('PDF_INVALID', 'File PDF quá nhỏ hoặc rỗng.');
  var head = String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3]);
  if (head !== '%PDF') throw srError_('PDF_INVALID', 'File tạo ra không phải PDF.');
  return bytes.length;
}
