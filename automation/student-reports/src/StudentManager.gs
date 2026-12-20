/**
 * File: StudentManager.gs – danh sách học sinh chính thức, alias, ghép bài nộp với học sinh.
 * Không dùng tên làm định danh. Không tự gộp tên gần giống. Không coi người nộp bài là học sinh chính thức.
 */

function srLoadStudents_() {
  return srReadTable_(SR.SHEETS.STUDENTS).map(function (r) {
    return {
      student_id: String(r.student_id || '').trim(), full_name: srCleanText_(r.full_name, 120),
      normalized_name: srNormalizeName_(r.normalized_name || r.full_name), class_id: String(r.class_id || '').trim(),
      start_date: srParseDate_(r.start_date), end_date: srParseDate_(r.end_date), active: srTruthy_(r.active),
      display_order: Number(r.display_order) || 999999, _row: r._row
    };
  }).filter(function (s) { return s.student_id && s.class_id; });
}

function srLoadAliases_() {
  return srReadTable_(SR.SHEETS.STUDENT_ALIASES).map(function (r) {
    return {
      student_id: String(r.student_id || '').trim(), class_id: String(r.class_id || '').trim(),
      normalized_alias: srNormalizeName_(r.normalized_alias || r.original_name), verified: srTruthy_(r.verified)
    };
  }).filter(function (a) { return a.student_id && a.normalized_alias; });
}

/** Danh sách chính thức của lớp trong kỳ, giữ thứ tự display_order (rồi theo thứ tự dòng). */
function srRosterForPeriod_(students, classId, from, to) {
  return students.filter(function (s) {
    if (s.class_id !== classId || !s.active) return false;
    if (s.start_date && to && s.start_date.getTime() >= to.getTime()) return false;
    if (s.end_date && from && s.end_date.getTime() < from.getTime()) return false;
    return true;
  }).sort(function (a, b) { return a.display_order - b.display_order || (a._row || 0) - (b._row || 0); });
}

/**
 * Bộ ghép tên (hàm thuần) cho MỘT lớp: tên chuẩn hóa → { student_id } | { ambiguous: true } | null.
 * Alias chỉ dùng khi verified = TRUE và cùng lớp (hoặc alias không ghi lớp).
 */
function srBuildMatcher_(roster, aliases, classId) {
  var byName = {};
  function add(name, id) {
    if (!name) return;
    if (!byName[name]) byName[name] = [];
    if (byName[name].indexOf(id) < 0) byName[name].push(id);
  }
  var ids = {};
  roster.forEach(function (s) { ids[s.student_id] = true; add(s.normalized_name, s.student_id); });
  aliases.forEach(function (a) {
    if (!a.verified || !ids[a.student_id]) return;
    if (a.class_id && a.class_id !== classId) return;
    add(a.normalized_alias, a.student_id);
  });
  return function (normalizedName) {
    var hit = byName[normalizedName];
    if (!hit) return null;
    if (hit.length > 1) return { ambiguous: true, candidates: hit };
    return { student_id: hit[0] };
  };
}

/**
 * Chia bản ghi của một lớp theo học sinh (hàm thuần).
 * OFFICIAL_ROSTER: theo danh sách + matcher; tên không ghép được → outside (cần xác minh), tên trùng → ambiguous.
 * SUBMISSIONS_ONLY: mỗi tên chuẩn hóa là một học sinh (không suy đoán sĩ số, không lấy danh sách lớp khác).
 */
function srGroupByStudent_(records, cls, roster, aliases) {
  var res = { students: [], byStudent: {}, outside: [], ambiguous: [] };
  if (cls.roster_mode === SR.ROSTER_MODE.SUBMISSIONS_ONLY) {
    var names = {};
    records.forEach(function (r) {
      var key = r.normalized_name;
      if (!key) return;
      if (!names[key]) names[key] = { counts: {}, first: r.submitted_at ? r.submitted_at.getTime() : 0 };
      names[key].counts[r.student_name] = (names[key].counts[r.student_name] || 0) + 1;
      var id = 'SUB-' + key.replace(/\s+/g, '-');
      (res.byStudent[id] = res.byStudent[id] || []).push(r);
    });
    Object.keys(names).sort(function (a, b) { return a < b ? -1 : a > b ? 1 : 0; }).forEach(function (key) {
      var counts = names[key].counts;
      var display = Object.keys(counts).sort(function (a, b) { return counts[b] - counts[a]; })[0];
      res.students.push({ student_id: 'SUB-' + key.replace(/\s+/g, '-'), full_name: display, normalized_name: key, from_submissions: true });
    });
    return res;
  }
  var match = srBuildMatcher_(roster, aliases, cls.class_id);
  roster.forEach(function (s) { res.students.push(s); res.byStudent[s.student_id] = []; });
  var outside = {}, amb = {};
  records.forEach(function (r) {
    var m = match(r.normalized_name);
    if (m && m.student_id) { res.byStudent[m.student_id].push(r); return; }
    var bucket = m && m.ambiguous ? amb : outside;
    var k = r.normalized_name || '(trống)';
    if (!bucket[k]) bucket[k] = { name: r.student_name, normalized_name: k, records: [], candidates: m && m.candidates || [] };
    bucket[k].records.push(r);
  });
  res.outside = Object.keys(outside).map(function (k) { return outside[k]; });
  res.ambiguous = Object.keys(amb).map(function (k) { return amb[k]; });
  return res;
}

/** Tên gần giống trong danh sách (gợi ý cho STUDENT_REVIEW, không tự gộp). */
function srSimilarNames_(normalizedName, roster, maxDistance) {
  var d = maxDistance === undefined ? 2 : maxDistance;
  return roster.filter(function (s) {
    return s.normalized_name !== normalizedName && srLevenshtein_(s.normalized_name, normalizedName) <= d;
  }).map(function (s) { return s.student_id; });
}

/** Thêm các vấn đề vào STUDENT_REVIEW, bỏ qua vấn đề đã có (cùng issue_type + class_id + normalized_name). */
function srAddReviewItems_(items) {
  if (!items.length) return 0;
  var existing = {};
  srReadTable_(SR.SHEETS.STUDENT_REVIEW).forEach(function (r) {
    existing[[r.issue_type, r.class_id, srNormalizeName_(r.normalized_name || r.name)].join('|')] = true;
  });
  var add = items.filter(function (it) {
    var k = [it.issue_type, it.class_id, it.normalized_name].join('|');
    if (existing[k]) return false;
    existing[k] = true;
    return true;
  }).map(function (it) {
    return {
      review_id: 'RV-' + srShortHash_(it.issue_type + it.class_id + it.normalized_name, 10), issue_type: it.issue_type,
      class_id: it.class_id, name: it.name, normalized_name: it.normalized_name, candidate_student_id: (it.candidates || []).join(', '),
      source: it.source || '', detail: it.detail || '', resolved: false, teacher_note: '', detected_at: srNowIso_()
    };
  });
  srAppendObjects_(SR.SHEETS.STUDENT_REVIEW, add);
  return add.length;
}

/** Đối chiếu tên nộp bài với danh sách lớp, ghi các trường hợp cần xác minh vào STUDENT_REVIEW. */
function reviewStudentMappings() {
  srResetConfigCache_();
  var src = srSourceForReport_();
  var classes = srLoadClasses_();
  srResolveRecordClasses_(src.records, classes);
  var students = srLoadStudents_(), aliases = srLoadAliases_();
  var items = [];
  var unassigned = 0;
  src.records.forEach(function (r) { if (!r.class_id) unassigned++; });
  classes.filter(function (c) { return c.active && c.roster_mode === SR.ROSTER_MODE.OFFICIAL; }).forEach(function (c) {
    var roster = srRosterForPeriod_(students, c.class_id, null, null);
    var recs = src.records.filter(function (r) { return r.class_id === c.class_id; });
    var g = srGroupByStudent_(recs, c, roster, aliases);
    g.outside.forEach(function (o) {
      var sim = srSimilarNames_(o.normalized_name, roster, 2);
      items.push({ issue_type: sim.length ? 'SUBMISSION_NAME_SIMILAR' : 'SUBMISSION_NOT_IN_ROSTER', class_id: c.class_id, name: o.name,
        normalized_name: o.normalized_name, candidates: sim, source: 'Sheet kết quả', detail: o.records.length + ' lượt nộp' });
    });
    g.ambiguous.forEach(function (o) {
      items.push({ issue_type: 'DUPLICATE_NAME_IN_ROSTER', class_id: c.class_id, name: o.name, normalized_name: o.normalized_name,
        candidates: o.candidates, source: 'Sheet kết quả', detail: 'Tên trùng nhiều học sinh – cần thêm alias để phân biệt.' });
    });
  });
  var added = srAddReviewItems_(items);
  return srNotify_('Đối chiếu xong. Thêm ' + added + ' mục mới vào STUDENT_REVIEW. Bản ghi không nhận diện được lớp: ' + unassigned + '.');
}

/** Kiểm tra danh sách lớp: trùng mã, trùng tên, lớp active chưa có học sinh, chưa xác nhận. */
function validateStudentRoster() {
  srResetConfigCache_();
  var classes = srLoadClasses_(), students = srLoadStudents_();
  var lines = [];
  classes.filter(function (c) { return c.active; }).forEach(function (c) {
    var rs = students.filter(function (s) { return s.class_id === c.class_id; });
    var ids = {}, names = {};
    var dupId = [], dupName = [];
    rs.forEach(function (s) {
      if (ids[s.student_id]) dupId.push(s.student_id); ids[s.student_id] = true;
      if (names[s.normalized_name]) dupName.push(s.full_name); names[s.normalized_name] = true;
    });
    var w = [];
    if (c.roster_mode === SR.ROSTER_MODE.OFFICIAL && !rs.length) w.push('chưa có học sinh');
    if (c.roster_mode === SR.ROSTER_MODE.OFFICIAL && !c.roster_confirmed) w.push('chưa xác nhận danh sách');
    if (dupId.length) w.push('trùng student_id: ' + dupId.length);
    if (dupName.length) w.push('trùng tên: ' + dupName.length + ' (cần alias)');
    lines.push('• ' + c.class_name + ' [' + c.roster_mode + ']: ' + rs.filter(function (s) { return s.active; }).length + ' học sinh active' + (w.length ? ' – ' + w.join('; ') : ' – OK'));
  });
  return srNotify_(lines.join('\n') || 'Chưa có lớp active.');
}
