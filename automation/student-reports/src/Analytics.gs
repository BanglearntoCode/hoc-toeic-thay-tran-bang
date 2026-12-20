/**
 * File: Analytics.gs – thống kê, đối chiếu, chấm điểm, phân tích tiến bộ (HÀM THUẦN, kiểm thử được ngoài Apps Script).
 *
 * Quy tắc (PHẦN 12 của yêu cầu):
 *  - Tỷ lệ đúng = đúng / tổng × 100; không chia cho 0; ô trống không thành 0 điểm; chưa nộp ≠ 0 điểm.
 *  - Một bài làm nhiều lần: lưu số lần, điểm lần đầu / lần cuối / cao nhất; mặc định phân tích theo LẦN ĐẦU (CONFIG).
 *  - Điểm trung bình học sinh = trung bình tỷ lệ đúng từng bài; trung bình lớp = trung bình các học sinh có điểm hợp lệ.
 *  - Writing KHÔNG vào bất kỳ thống kê trắc nghiệm nào. Lượt "luyện lại câu sai" không tính điểm (vẫn tính hoạt động).
 */

function srInPeriod_(r, from, to) {
  if (!r.submitted_at) return false;
  var t = r.submitted_at.getTime();
  return (!from || t >= from.getTime()) && (!to || t < to.getTime());
}

/** Thống kê của MỘT học sinh trong kỳ. */
function srStudentStats_(records, mode, tz) {
  var nonWriting = records.filter(function (r) { return !r.is_writing; });
  var scored = nonWriting.filter(function (r) { return r.graded && !r.is_retry_mode; });
  var ungraded = nonWriting.filter(function (r) { return !r.graded && !r.is_retry_mode; });
  var tests = {};
  scored.slice().sort(function (a, b) { return a.submitted_at - b.submitted_at; }).forEach(function (r) {
    var t = tests[r.test_key];
    if (!t) {
      t = tests[r.test_key] = { test_key: r.test_key, course_id: r.course_id, course_name: r.course_name, skill: r.skill,
        test_id: r.test_id, assignment_name: r.assignment_name || r.test_id, attempts: [] };
    }
    t.attempts.push({ time: r.submitted_at, pct: r.pct, correct: r.correct, total: r.total, wrong: r.wrong.concat(r.blank || []),
      pending: r.pending_count || 0 });
  });
  var testList = Object.keys(tests).map(function (k) {
    var t = tests[k], a = t.attempts;
    t.first = a[0];
    t.last = a[a.length - 1];
    t.best = a.reduce(function (m, x) { return x.pct > m.pct ? x : m; }, a[0]);
    t.used = mode === 'LAST' ? t.last : mode === 'BEST' ? t.best : t.first;
    t.count = a.length;
    t.improvement = a.length > 1 ? t.last.pct - t.first.pct : null;
    return t;
  }).sort(function (x, y) { return x.first.time - y.first.time; });

  var pcts = testList.map(function (t) { return t.used.pct; });
  var sumC = 0, sumT = 0;
  testList.forEach(function (t) { sumC += t.used.correct; sumT += t.used.total; });
  var byCourse = srGroupAvg_(testList, function (t) { return t.course_id; }, function (t) { return t.course_name; });
  var bySkill = srGroupAvg_(testList, function (t) { return t.skill; }, function (t) { return SR_SKILL_VI[t.skill] || t.skill; });

  // Lỗi lặp lại: cùng một câu của cùng một đề sai ở ≥ 2 lượt.
  var wrongCount = {};
  testList.forEach(function (t) {
    t.attempts.forEach(function (a) { a.wrong.forEach(function (q) { var k = t.test_key + '|' + q; wrongCount[k] = (wrongCount[k] || 0) + 1; }); });
  });
  var repeated = Object.keys(wrongCount).filter(function (k) { return wrongCount[k] >= 2; }).map(function (k) {
    var p = k.split('|'); return { course_id: p[0], test_id: p[1], question: p[2], times: wrongCount[k] };
  });
  var days = {};
  records.forEach(function (r) { if (r.submitted_at) days[srFmt_(r.submitted_at, 'yyyy-MM-dd', tz)] = true; });
  var last = records.reduce(function (m, r) { return r.submitted_at && (!m || r.submitted_at > m) ? r.submitted_at : m; }, null);
  var totalWrong = 0, totalQ = 0;
  testList.forEach(function (t) { t.attempts.forEach(function (a) { totalWrong += a.wrong.length; totalQ += a.total; }); });
  return {
    attempts: nonWriting.length, scored_attempts: scored.length, ungraded_attempts: ungraded.length,
    writing_count: records.length - nonWriting.length, tests: testList, test_count: testList.length,
    avg: srMean_(pcts), overall_pct: sumT > 0 ? sumC / sumT * 100 : null,
    max: pcts.length ? Math.max.apply(null, pcts) : null, min: pcts.length ? Math.min.apply(null, pcts) : null,
    by_course: byCourse, by_skill: bySkill, repeated_wrong: repeated, active_days: Object.keys(days).length,
    last_submission: last, error_rate: totalQ > 0 ? totalWrong / totalQ * 100 : null,
    pending_questions: testList.reduce(function (s, t) { return s + (t.used.pending || 0); }, 0),
    ungraded_records: ungraded
  };
}

function srGroupAvg_(tests, keyFn, labelFn) {
  var g = {};
  tests.forEach(function (t) {
    var k = keyFn(t);
    if (!g[k]) g[k] = { key: k, label: labelFn(t), pcts: [] };
    g[k].pcts.push(t.used.pct);
  });
  return Object.keys(g).map(function (k) { return { key: k, label: g[k].label, avg: srMean_(g[k].pcts), tests: g[k].pcts.length }; });
}

/** Trạng thái học sinh trong PDF (luôn có chữ). */
function srStudentStatus_(stats, scope, missing) {
  if (stats.attempts === 0) {
    return { label: stats.writing_count > 0 ? SR.LABEL.WRITING_ONLY : SR.LABEL.NOT_SUBMITTED, kind: 'NOT_SUBMITTED', missing: missing };
  }
  if (stats.scored_attempts === 0) return { label: SR.LABEL.UNGRADED, kind: 'UNGRADED', missing: missing };
  if (scope.length && missing.length) return { label: SR.LABEL.INCOMPLETE, kind: 'INCOMPLETE', missing: missing };
  return { label: scope.length ? SR.LABEL.COMPLETED : SR.LABEL.SUBMITTED, kind: 'OK', missing: [] };
}

/** Phân loại tiến bộ theo chênh lệch điểm phần trăm. */
function srClassifyDelta_(delta) {
  if (delta === null || delta === undefined) return SR.LABEL.NOT_ENOUGH_DATA;
  if (delta >= 10) return SR.PROGRESS.STRONG_UP;
  if (delta >= 3) return SR.PROGRESS.UP;
  if (delta > -3) return SR.PROGRESS.STABLE;
  if (delta > -10) return SR.PROGRESS.WATCH;
  return SR.PROGRESS.SUPPORT;
}

/**
 * So sánh hai kỳ của một học sinh. Chỉ so sánh trên CÙNG khóa học xuất hiện ở cả hai kỳ (tránh kết luận
 * "yếu đi" khi chuyển sang dạng bài khó hơn) và mỗi kỳ cần ≥ minTests bài so sánh được.
 */
function srCompareStats_(cur, prev, minTests) {
  var res = { comparable: false, cur_avg: cur.avg, prev_avg: prev ? prev.avg : null, delta: null, label: SR.LABEL.NOT_ENOUGH_DATA, courses: [] };
  if (!prev) return res;
  var prevCourses = {};
  prev.tests.forEach(function (t) { (prevCourses[t.course_id] = prevCourses[t.course_id] || []).push(t.used.pct); });
  var curCommon = [], prevCommon = [];
  var curCourses = {};
  cur.tests.forEach(function (t) {
    if (prevCourses[t.course_id]) { curCommon.push(t.used.pct); (curCourses[t.course_id] = curCourses[t.course_id] || []).push(t.used.pct); }
  });
  Object.keys(curCourses).forEach(function (c) { prevCommon = prevCommon.concat(prevCourses[c]); });
  res.courses = Object.keys(curCourses);
  if (curCommon.length < minTests || prevCommon.length < minTests) return res;
  res.comparable = true;
  res.cur_comparable_avg = srMean_(curCommon);
  res.prev_comparable_avg = srMean_(prevCommon);
  res.delta = res.cur_comparable_avg - res.prev_comparable_avg;
  res.label = srClassifyDelta_(res.delta);
  return res;
}

/** Điểm mạnh / điểm yếu theo quy tắc (không suy diễn thái độ, tính cách). */
function srStrengthsWeaknesses_(stats) {
  var strengths = [], weaknesses = [], suggestions = [];
  stats.by_course.forEach(function (c) {
    if (c.tests >= 2 && c.avg >= 80) strengths.push(c.label + ': trung bình ' + srPctText_(c.avg) + ' trên ' + c.tests + ' bài.');
    if (c.tests >= 1 && c.avg < 65) weaknesses.push(c.label + ': trung bình ' + srPctText_(c.avg) + ' (' + c.tests + ' bài).');
  });
  stats.tests.forEach(function (t) {
    if (t.used.pct < 65) suggestions.push('Làm lại ' + t.course_name + ' – ' + t.assignment_name + ' (lần dùng để phân tích đạt ' + srPctText_(t.used.pct) + ').');
  });
  if (stats.repeated_wrong.length) {
    weaknesses.push('Có ' + stats.repeated_wrong.length + ' câu sai lặp lại qua nhiều lượt làm.');
    suggestions.push('Xem lại phần chữa của các câu sai lặp lại trước khi làm bài mới.');
  }
  if (!stats.test_count) suggestions.push('Hoàn thành ít nhất một bài được chấm tự động để có dữ liệu phân tích.');
  return { strengths: strengths, weaknesses: weaknesses, suggestions: suggestions.slice(0, 6) };
}

/**
 * Phân tích câu sai của lớp: khóa = khóa học + đề + câu (KHÔNG gộp câu 1 của hai đề khác nhau).
 * Mẫu số = số học sinh đã làm đề đó (theo lượt dùng để phân tích).
 */
function srWrongAnalysis_(studentStatsList, knowledgeMap, limit) {
  var attempted = {}, wrong = {}, meta = {};
  studentStatsList.forEach(function (s) {
    s.tests.forEach(function (t) {
      attempted[t.test_key] = (attempted[t.test_key] || 0) + 1;
      meta[t.test_key] = t;
      srUnique_(t.used.wrong).forEach(function (q) {
        var k = t.test_key + '|' + q;
        wrong[k] = (wrong[k] || 0) + 1;
      });
    });
  });
  var km = knowledgeMap || {};
  var rows = Object.keys(wrong).map(function (k) {
    var p = k.split('|'), testKey = p[0] + '|' + p[1], t = meta[testKey];
    var tag = km[k] || km[testKey + '|'] || null;
    var rate = wrong[k] / attempted[testKey] * 100;
    return {
      course_id: p[0], course_name: t.course_name, test_id: p[1], assignment_name: t.assignment_name, question: p[2],
      wrong_students: wrong[k], attempted: attempted[testKey], rate: rate,
      knowledge: tag ? tag.knowledge_tag : (p[0] === 'GRAMMAR_25' || p[0] === 'TENSES_12' ? t.assignment_name : ''),
      suggestion: tag && tag.review_suggestion ? tag.review_suggestion
        : 'Ôn lại câu ' + p[2] + ' (' + t.course_name + ' – ' + t.assignment_name + ')' + (rate >= 50 ? '; nên chữa lại trên lớp.' : '.')
    };
  });
  rows.sort(function (a, b) { return b.wrong_students - a.wrong_students || b.rate - a.rate || (a.test_id < b.test_id ? -1 : 1); });
  return rows.slice(0, limit || 15);
}

/**
 * Dựng mô hình báo cáo của MỘT lớp trong MỘT kỳ.
 * input: { cls, records (bản ghi của lớp, mọi thời điểm), roster, aliases, assignments, from, to, prevFrom, prevTo,
 *          mode, minTests, knowledgeMap, tz, periodLabel, type }
 */
function srBuildClassModel_(input) {
  var cls = input.cls;
  var inPeriod = input.records.filter(function (r) { return srInPeriod_(r, input.from, input.to); });
  var group = srGroupByStudent_(inPeriod, cls, input.roster, input.aliases);
  var allGroup = srGroupByStudent_(input.records.filter(function (r) { return !input.to || (r.submitted_at && r.submitted_at < input.to); }),
    cls, input.roster, input.aliases);
  var prevGroup = input.prevFrom ? srGroupByStudent_(input.records.filter(function (r) { return srInPeriod_(r, input.prevFrom, input.prevTo); }),
    cls, input.roster, input.aliases) : null;
  var scope = srAssignmentsInScope_(input.assignments || [], cls.class_id, input.from, input.to);
  var official = cls.roster_mode === SR.ROSTER_MODE.OFFICIAL;
  var warnings = [];
  if (!official) warnings.push(cls.class_id === 'TOEIC_GEN_1' ? SR.GEN1_NOTE : 'Lớp ' + cls.class_name + ' đang ở chế độ SUBMISSIONS_ONLY: báo cáo dựa trên học sinh đã nộp bài trong kỳ.');
  if (official && !cls.roster_confirmed) warnings.push(SR.NO_ROSTER_WARNING);
  if (official && !group.students.length) warnings.push('Lớp chưa có học sinh nào trong STUDENTS: không thể thống kê chưa nộp.');
  if (!scope.length) warnings.push('Chưa có danh sách bài tập bắt buộc cho kỳ này: trạng thái "chưa nộp" chỉ phản ánh không có lượt nộp trong kỳ thống kê, không kết luận vi phạm hạn nộp.');

  var rows = group.students.map(function (s, i) {
    var recs = group.byStudent[s.student_id] || [];
    var stats = srStudentStats_(recs, input.mode, input.tz);
    var missing = scope.length ? srMissingAssignments_(allGroup.byStudent[s.student_id] || [], scope, input.to) : [];
    var status = srStudentStatus_(stats, scope, missing);
    var row = { stt: i + 1, student: s, stats: stats, status: status, note: '', records: recs };
    if (status.kind === 'INCOMPLETE') row.note = 'Còn thiếu: ' + missing.map(function (a) { return a.assignment_name || (a.course_id + ' ' + a.test_id); }).join(', ');
    if (stats.pending_questions) row.note = (row.note ? row.note + '. ' : '') + stats.pending_questions + ' câu chờ giáo viên chấm.';
    if (prevGroup) {
      var prevStats = srStudentStats_(prevGroup.byStudent[s.student_id] || [], input.mode, input.tz);
      row.prev = prevStats;
      row.compare = srCompareStats_(stats, prevStats, input.minTests);
    }
    row.sw = srStrengthsWeaknesses_(stats);
    return row;
  });

  var graded = rows.filter(function (r) { return r.stats.avg !== null; });
  var avgs = graded.map(function (r) { return r.stats.avg; });
  var submittedRows = rows.filter(function (r) { return r.stats.attempts > 0; });
  var notSubmitted = official ? rows.filter(function (r) { return r.status.kind === 'NOT_SUBMITTED'; }) : [];
  var sumC = 0, sumT = 0;
  graded.forEach(function (r) { r.stats.tests.forEach(function (t) { sumC += t.used.correct; sumT += t.used.total; }); });
  var summary = {
    roster_size: official ? rows.length : null,
    submitted: submittedRows.length,
    not_submitted: official ? notSubmitted.length : null,
    attempts: rows.reduce(function (s, r) { return s + r.stats.attempts; }, 0),
    required_count: scope.length,
    complete_full: scope.length ? rows.filter(function (r) { return r.status.kind === 'OK'; }).length : null,
    complete_partial: scope.length ? rows.filter(function (r) { return r.status.kind === 'INCOMPLETE'; }).length : null,
    submission_rate: official && rows.length ? submittedRows.length / rows.length * 100 : null,
    class_avg: srMean_(avgs),
    max: avgs.length ? Math.max.apply(null, avgs) : null,
    min: avgs.length ? Math.min.apply(null, avgs) : null,
    overall_pct: sumT > 0 ? sumC / sumT * 100 : null,
    outside_count: group.outside.length + group.ambiguous.length,
    writing_excluded: rows.reduce(function (s, r) { return s + r.stats.writing_count; }, 0)
  };
  if (prevGroup) {
    var prevAvgs = rows.map(function (r) { return r.prev.avg; }).filter(function (x) { return x !== null; });
    summary.prev_class_avg = srMean_(prevAvgs);
    summary.improved = rows.filter(function (r) { return r.compare.comparable && r.compare.delta >= 3; }).length;
    summary.declined = rows.filter(function (r) { return r.compare.comparable && r.compare.delta <= -3; }).length;
    summary.support = rows.filter(function (r) { return (r.compare.comparable && r.compare.delta <= -10) || (r.stats.avg !== null && r.stats.avg < 50); }).length;
  }
  var model = {
    type: input.type, cls: cls, official: official, from: input.from, to: input.to, prevFrom: input.prevFrom, prevTo: input.prevTo,
    periodLabel: input.periodLabel, warnings: warnings, rows: rows, summary: summary, scope: scope,
    outside: group.outside.map(function (o) { return { name: o.name, stats: srStudentStats_(o.records, input.mode, input.tz) }; }),
    ambiguous: group.ambiguous.map(function (o) { return { name: o.name, candidates: o.candidates, stats: srStudentStats_(o.records, input.mode, input.tz) }; }),
    notSubmitted: notSubmitted,
    wrongAnalysis: srWrongAnalysis_(graded.map(function (r) { return r.stats; }), input.knowledgeMap, 15)
  };
  model.comments = srRuleComments_(model);
  return model;
}

/** Nhận xét chung theo quy tắc (dùng khi không có/không dùng được phân tích của Claude). */
function srRuleComments_(m) {
  var s = m.summary, c = { situation: [], highlights: [], support: [], review: [], reteach: [] };
  if (s.attempts === 0) {
    c.situation.push('Không có lượt nộp bài (thuộc phạm vi báo cáo PDF) nào trong kỳ thống kê.');
  } else {
    c.situation.push(s.submitted + ' học sinh nộp ' + s.attempts + ' lượt bài' + (s.submission_rate !== null ? ' (tỷ lệ nộp ' + srPctText_(s.submission_rate) + ')' : '') +
      (s.class_avg !== null ? '; điểm trung bình lớp ' + srPctText_(s.class_avg) + '.' : '; chưa có bài được chấm tự động.'));
  }
  m.rows.filter(function (r) { return r.stats.avg !== null && r.stats.avg >= 85; })
    .sort(function (a, b) { return b.stats.avg - a.stats.avg; }).slice(0, 5)
    .forEach(function (r) { c.highlights.push(r.student.full_name + ': trung bình ' + srPctText_(r.stats.avg) + ' (' + r.stats.test_count + ' bài).'); });
  m.rows.filter(function (r) { return r.stats.avg !== null && r.stats.avg < 50; })
    .forEach(function (r) { c.support.push(r.student.full_name + ': trung bình ' + srPctText_(r.stats.avg) + ' – cần hỗ trợ thêm.'); });
  if (m.official) m.notSubmitted.slice(0, 20).forEach(function (r) { c.support.push(r.student.full_name + ': ' + r.status.label + '.'); });
  m.wrongAnalysis.slice(0, 5).forEach(function (w) {
    c.review.push(w.course_name + ' – ' + w.assignment_name + ', câu ' + w.question + ': ' + w.wrong_students + '/' + w.attempted + ' học sinh sai' + (w.knowledge ? ' (' + w.knowledge + ')' : '') + '.');
  });
  m.wrongAnalysis.filter(function (w) { return w.attempted >= 3 && w.rate >= 50; }).slice(0, 5).forEach(function (w) {
    c.reteach.push('Chữa lại câu ' + w.question + ' – ' + w.course_name + ' ' + w.assignment_name + ' (' + srPctText_(w.rate) + ' học sinh sai).');
  });
  if (!c.highlights.length) c.highlights.push('Chưa có học sinh đạt từ 85% trở lên trong kỳ.');
  if (!c.support.length) c.support.push('Không có học sinh dưới 50% hoặc chưa nộp bài trong kỳ.');
  if (!c.review.length) c.review.push('Chưa đủ dữ liệu câu sai để đề xuất ôn tập.');
  if (!c.reteach.length) c.reteach.push('Không có câu nào trên 50% học sinh sai (với ít nhất 3 học sinh làm).');
  return c;
}
