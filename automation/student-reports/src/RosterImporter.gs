/**
 * File: RosterImporter.gs – import danh sách học sinh từ bản Google Sheets của "Danh sách học sinh (1).xlsx".
 *
 * CHỈ lấy: tên học sinh, lớp, mã học sinh (nếu có), trạng thái học (nếu rõ ràng), thời gian tham gia (nếu có).
 * KHÔNG lấy: học phí, số điện thoại, nội dung trao đổi với phụ huynh, người giới thiệu, thông tin cá nhân khác.
 * KHÔNG import sheet "Đang tư vấn" (chưa nhập học).
 * Đối chiếu sheet IELTS tổng hợp với từng sheet lớp; mâu thuẫn → STUDENT_REVIEW, không tự quyết.
 */

var SR_ROSTER_COLUMNS = {
  name: ['ho va ten', 'ho ten', 'ten hoc sinh', 'hoc sinh', 'hoc vien', 'ten hoc vien', 'full name', 'name', 'ten'],
  student_code: ['ma hoc sinh', 'ma hs', 'ma hv', 'ma hoc vien', 'student id', 'id'],
  status: ['trang thai', 'tinh trang', 'status'],
  start: ['ngay vao hoc', 'ngay nhap hoc', 'ngay bat dau', 'bat dau', 'ngay vao', 'start date'],
  class_label: ['lop', 'class', 'khoa']
};

/** Cột KHÔNG BAO GIỜ đọc (kể cả khi tiêu đề trùng từ khóa khác). */
var SR_ROSTER_FORBIDDEN = ['hoc phi', 'so dien thoai', 'sdt', 'dien thoai', 'phone', 'phu huynh', 'gioi thieu', 'nguoi gioi thieu',
  'zalo', 'facebook', 'email', 'dia chi', 'cccd', 'ngay sinh', 'ghi chu', 'trao doi', 'thanh toan', 'chuyen khoan', 'tien'];

/** Xác định vai trò của sheet theo tên (hàm thuần). */
function srClassifyRosterSheet_(sheetName) {
  var n = srNormalizeName_(sheetName);
  if (/dang tu van|tu van/.test(n)) return { kind: 'SKIP', reason: 'Danh sách đang tư vấn – không import.' };
  var m = /^(?:lop\s+)?k\s*(\d+)\b/.exec(n);
  if (m) return { kind: 'CLASS', class_id: 'IELTS_K' + Number(m[1]), class_name: 'IELTS K' + Number(m[1]), course_type: 'IELTS' };
  m = /toeic\s*gen\s*(\d+)/.exec(n);
  if (m) return { kind: 'CLASS', class_id: 'TOEIC_GEN_' + Number(m[1]), class_name: 'TOEIC GEN ' + Number(m[1]), course_type: 'TOEIC' };
  if (n === 'ielts') return { kind: 'AGGREGATE' };
  if (/1\s*1|1-1|kem rieng/.test(n) || /^ielts\s+\S+/.test(n)) {
    var slug = srClassSlug_(sheetName);
    return { kind: 'CLASS', class_id: slug, class_name: srCleanText_(sheetName, 60), course_type: /1\s*1/.test(n) ? 'ONE_ON_ONE' : 'IELTS', is_new: true };
  }
  return { kind: 'UNKNOWN', reason: 'Không nhận diện được sheet.' };
}

/** Tìm hàng tiêu đề và vị trí các cột được phép đọc (hàm thuần). */
function srDetectRosterColumns_(values) {
  for (var r = 0; r < Math.min(values.length, 10); r++) {
    var norm = values[r].map(function (h) { return srNormalizeName_(h); });
    var cols = {};
    Object.keys(SR_ROSTER_COLUMNS).forEach(function (field) {
      for (var c = 0; c < norm.length; c++) {
        var h = norm[c];
        if (!h || SR_ROSTER_FORBIDDEN.some(function (f) { return h.indexOf(f) >= 0; })) continue;
        if (Object.keys(cols).some(function (k) { return cols[k] === c; })) continue;
        if (SR_ROSTER_COLUMNS[field].some(function (k) { return h === k || h.indexOf(k) === 0; })) { cols[field] = c; break; }
      }
    });
    if (cols.name !== undefined) return { headerRow: r, cols: cols };
  }
  return null;
}

/** Trạng thái học rõ ràng → true/false; không rõ → null. */
function srParseStudyStatus_(v) {
  var s = srNormalizeName_(v);
  if (!s) return null;
  if (/^(dang hoc|con hoc|active|hoc)$/.test(s) || /dang hoc/.test(s)) return true;
  if (/nghi|bao luu|da hoan thanh|ket thuc|dung hoc|inactive|chuyen lop/.test(s)) return false;
  return null;
}

/** Đọc một sheet danh sách thành các dòng học sinh (chỉ trường được phép). Hàm thuần. */
function srParseRosterSheet_(values, tz) {
  var det = srDetectRosterColumns_(values);
  if (!det) return { rows: [], error: 'Không tìm thấy cột tên học sinh.' };
  var out = [];
  for (var r = det.headerRow + 1; r < values.length; r++) {
    var row = values[r];
    var name = srCleanText_(row[det.cols.name], 120);
    if (!name || /^\d+$/.test(name) || srNormalizeName_(name).length < 2) continue;
    out.push({
      full_name: name, normalized_name: srNormalizeName_(name),
      student_code: det.cols.student_code !== undefined ? srCleanText_(row[det.cols.student_code], 40) : '',
      status_raw: det.cols.status !== undefined ? srCleanText_(row[det.cols.status], 60) : '',
      active: det.cols.status !== undefined ? srParseStudyStatus_(row[det.cols.status]) : true,
      start_date: det.cols.start !== undefined ? srParseDate_(row[det.cols.start], tz) : null,
      class_label: det.cols.class_label !== undefined ? srCleanText_(row[det.cols.class_label], 60) : '',
      order: out.length + 1
    });
  }
  return { rows: out, columnsUsed: Object.keys(det.cols) };
}

/**
 * Lập kế hoạch import (hàm thuần): trả về { newClasses, students, review }.
 * existingStudents: STUDENTS hiện có (để không tạo trùng khi chạy lại).
 */
function srPlanRosterImport_(sheets, existingStudents, existingClassIds) {
  var plan = { newClasses: [], students: [], review: [], skipped: [] };
  var aggregate = {}; // class_id → { normalized_name: name }
  var perClass = {};
  sheets.forEach(function (s) {
    var kind = srClassifyRosterSheet_(s.name);
    if (kind.kind === 'SKIP' || kind.kind === 'UNKNOWN') { plan.skipped.push(s.name + ': ' + kind.reason); return; }
    if (s.parsed.error) { plan.skipped.push(s.name + ': ' + s.parsed.error); return; }
    if (kind.kind === 'AGGREGATE') {
      s.parsed.rows.forEach(function (row) {
        var k = srClassifyRosterSheet_(row.class_label || '');
        if (k.kind !== 'CLASS') {
          plan.review.push({ issue_type: 'AGGREGATE_CLASS_UNKNOWN', class_id: '', name: row.full_name, normalized_name: row.normalized_name,
            source: s.name, detail: 'Sheet tổng hợp không ghi rõ lớp.' });
          return;
        }
        (aggregate[k.class_id] = aggregate[k.class_id] || {})[row.normalized_name] = row.full_name;
      });
      return;
    }
    if (existingClassIds.indexOf(kind.class_id) < 0 && !plan.newClasses.some(function (c) { return c.class_id === kind.class_id; })) {
      plan.newClasses.push({ class_id: kind.class_id, class_name: kind.class_name, course_type: kind.course_type, roster_mode: SR.ROSTER_MODE.OFFICIAL,
        active: false, roster_confirmed: false, source_labels: kind.class_name, notes: 'Tạo khi import từ sheet "' + s.name + '". Bật active sau khi kiểm tra.' });
    }
    perClass[kind.class_id] = { sheet: s.name, rows: s.parsed.rows };
  });

  Object.keys(perClass).forEach(function (classId) {
    var info = perClass[classId];
    var existing = existingStudents.filter(function (x) { return x.class_id === classId; });
    var seen = {};
    var maxOrder = existing.reduce(function (m, x) { return Math.max(m, x.display_order < 999999 ? x.display_order : 0); }, 0);
    var seq = existing.length;
    info.rows.forEach(function (row) {
      if (seen[row.normalized_name]) {
        plan.review.push({ issue_type: 'DUPLICATE_NAME', class_id: classId, name: row.full_name, normalized_name: row.normalized_name, source: info.sheet,
          detail: 'Tên xuất hiện nhiều lần trong cùng lớp – đã thêm đủ, cần alias để phân biệt khi chấm.' });
      }
      seen[row.normalized_name] = (seen[row.normalized_name] || 0) + 1;
      var already = existing.filter(function (x) { return x.normalized_name === row.normalized_name; }).length;
      var planned = plan.students.filter(function (x) { return x.class_id === classId && x.normalized_name === row.normalized_name; }).length;
      if (already > planned) { plan.students.push({ _skip: true, class_id: classId, normalized_name: row.normalized_name }); return; }
      seq++;
      var id = row.student_code ? 'HS-' + row.student_code.replace(/[^A-Za-z0-9_-]/g, '') : classId + '-' + ('00' + seq).slice(-3);
      plan.students.push({
        student_id: id, full_name: row.full_name, normalized_name: row.normalized_name, class_id: classId,
        start_date: row.start_date || '', end_date: '', active: row.active !== false, display_order: maxOrder + row.order,
        notes: row.active === null ? 'Trạng thái chưa rõ: "' + row.status_raw + '"' : ''
      });
      if (row.active === null) {
        plan.review.push({ issue_type: 'UNKNOWN_STATUS', class_id: classId, name: row.full_name, normalized_name: row.normalized_name, source: info.sheet,
          detail: 'Trạng thái học chưa xác định: ' + row.status_raw });
      }
      var similar = info.rows.filter(function (o) { return o.normalized_name !== row.normalized_name && srLevenshtein_(o.normalized_name, row.normalized_name) <= 2; });
      if (similar.length) {
        plan.review.push({ issue_type: 'SIMILAR_NAME', class_id: classId, name: row.full_name, normalized_name: row.normalized_name, source: info.sheet,
          detail: 'Gần giống: ' + similar.map(function (o) { return o.full_name; }).join(', ') });
      }
    });
    var agg = aggregate[classId];
    if (agg) {
      Object.keys(agg).forEach(function (n) {
        if (!seen[n]) plan.review.push({ issue_type: 'ONLY_IN_SUMMARY_SHEET', class_id: classId, name: agg[n], normalized_name: n, source: 'IELTS (tổng hợp)',
          detail: 'Có trong sheet tổng hợp nhưng không có trong sheet lớp – KHÔNG tự thêm.' });
      });
      Object.keys(seen).forEach(function (n) {
        if (!agg[n]) {
          var r0 = info.rows.filter(function (x) { return x.normalized_name === n; })[0];
          plan.review.push({ issue_type: 'ONLY_IN_CLASS_SHEET', class_id: classId, name: r0.full_name, normalized_name: n, source: info.sheet,
            detail: 'Có trong sheet lớp nhưng không có trong sheet tổng hợp – đã thêm, cần xác minh.' });
        }
      });
    }
  });
  Object.keys(aggregate).forEach(function (classId) {
    if (!perClass[classId]) {
      Object.keys(aggregate[classId]).forEach(function (n) {
        plan.review.push({ issue_type: 'ONLY_IN_SUMMARY_SHEET', class_id: classId, name: aggregate[classId][n], normalized_name: n, source: 'IELTS (tổng hợp)',
          detail: 'Lớp không có sheet riêng – KHÔNG tự thêm.' });
      });
    }
  });
  plan.students = plan.students.filter(function (s) { return !s._skip; });
  return plan;
}

/** Hàm quản trị: import danh sách từ ROSTER_SPREADSHEET_ID vào STUDENTS / CLASSES / STUDENT_REVIEW. */
function importStudents() {
  srResetConfigCache_();
  var id = srCfgStr_('ROSTER_SPREADSHEET_ID');
  if (!id) return srNotify_('Chưa điền ROSTER_SPREADSHEET_ID trong CONFIG. Xem docs/IMPORT_STUDENTS.md.');
  var ss = SpreadsheetApp.openById(id);
  var tz = srTz_();
  var sheets = ss.getSheets().map(function (sh) {
    var lr = sh.getLastRow(), lc = sh.getLastColumn();
    var values = lr && lc ? sh.getRange(1, 1, lr, lc).getValues() : [];
    return { name: sh.getName(), parsed: srParseRosterSheet_(values, tz) };
  });
  var existingStudents = srLoadStudents_();
  var existingClassIds = srLoadClasses_().map(function (c) { return c.class_id; });
  var plan = srPlanRosterImport_(sheets, existingStudents, existingClassIds);
  srAppendObjects_(SR.SHEETS.CLASSES, plan.newClasses);
  srAppendObjects_(SR.SHEETS.STUDENTS, plan.students);
  var added = srAddReviewItems_(plan.review);
  return srNotify_('Import xong.\n- Lớp mới (active = FALSE, chờ kiểm tra): ' + plan.newClasses.length +
    '\n- Học sinh thêm mới: ' + plan.students.length + '\n- Mục cần xác minh mới trong STUDENT_REVIEW: ' + added +
    (plan.skipped.length ? '\n- Bỏ qua:\n  ' + plan.skipped.join('\n  ') : '') +
    '\nSau khi kiểm tra, đặt roster_confirmed = TRUE cho từng lớp trong CLASSES.');
}
