/**
 * File: SchemaInspector.gs – kiểm tra cấu trúc spreadsheet kết quả (CHỈ ĐỌC).
 * Chỉ ghi ra: tên tab, tên cột, kiểu dữ liệu, số dòng. KHÔNG ghi tên học sinh, nội dung bài hay giá trị ô.
 * Kết quả ghi vào tab SCHEMA_INSPECTION của spreadsheet QUẢN TRỊ (không ghi vào sheet nguồn).
 */

var SR_IGNORED_TAB_SIGNATURES = [
  { label: 'Sheet đáp án (bỏ qua)', headers: ['Mã chuyên đề', 'Mã câu', 'Đáp án'] },
  { label: 'Sheet chi tiết bài nộp kiểu cũ (bỏ qua)', headers: ['Phần', 'Mã câu', 'Nội dung câu hỏi', 'Câu trả lời của học sinh'] }
];

/** Từ khóa nhận diện cột cho mapping đề xuất (khóa học mới, cấu trúc lạ). */
var SR_FIELD_KEYWORDS = {
  submitted_at: ['thoi diem nop', 'thoi gian nop', 'ngay nop', 'timestamp', 'submitted'],
  student_name: ['ho va ten', 'ho ten', 'hoc sinh', 'ten hoc sinh', 'student', 'name'],
  'class': ['lop', 'class'],
  test_id: ['ma de', 'ma bai', 'ma chuyen de', 'test id', 'lesson'],
  assignment_name: ['ten de', 'ten bai', 'ten chuyen de', 'title'],
  correct: ['dung', 'so cau dung', 'correct'],
  total: ['tong', 'tong so cau', 'total'],
  wrong: ['cau sai', 'cac cau sai', 'wrong'],
  submission_id: ['submissionid', 'ma lan nop', 'ma ky thuat', 'attempt id'],
  essay: ['bai viet', 'essay'],
  attempt: ['lan lam', 'attempt']
};

/** Kiểu dữ liệu của một cột từ các giá trị mẫu (hàm thuần). */
function srColumnType_(samples) {
  var counts = { date: 0, number: 0, text: 0, bool: 0, empty: 0 };
  samples.forEach(function (v) {
    if (v === '' || v === null || v === undefined) counts.empty++;
    else if (Object.prototype.toString.call(v) === '[object Date]') counts.date++;
    else if (typeof v === 'number') counts.number++;
    else if (typeof v === 'boolean') counts.bool++;
    else counts.text++;
  });
  var kinds = Object.keys(counts).filter(function (k) { return k !== 'empty' && counts[k] > 0; });
  if (!kinds.length) return 'trống';
  if (kinds.length === 1) return { date: 'ngày giờ', number: 'số', text: 'văn bản', bool: 'đúng/sai' }[kinds[0]];
  return 'hỗn hợp (' + kinds.join('+') + ')';
}

/** Phân tích một tab: trả về meta không chứa giá trị ô (hàm thuần). */
function srInspectSheetMeta_(name, values, mappings) {
  var head = (values[0] || []).map(function (h) { return String(h).trim(); });
  var body = values.slice(1);
  var sample = body.slice(Math.max(0, body.length - 200)); // 200 dòng gần nhất
  var types = head.map(function (h, c) { return srColumnType_(sample.map(function (r) { return r[c]; })); });
  var meta = { name: name, rows: body.length, columns: head.length, headers: head, types: types, status: '', mapping_id: '', missing: [], unrecognized: [], warnings: [] };

  var mapping = null;
  mappings.forEach(function (m) { if (m.sheets.indexOf(name) >= 0) mapping = m; });
  if (mapping) {
    meta.mapping_id = mapping.mapping_id;
    var mapped = {};
    Object.keys(mapping.fields).forEach(function (f) { mapped[mapping.fields[f]] = f; });
    var req = SR_REQUIRED_FIELDS[mapping.profile] || SR_REQUIRED_FIELDS.GENERIC;
    meta.missing = req.filter(function (f) { return head.indexOf(mapping.fields[f]) < 0; });
    meta.unrecognized = head.filter(function (h) { return h && !mapped[h]; });
    meta.status = meta.missing.length ? 'SAI CẤU TRÚC – thiếu cột bắt buộc' : 'ĐÃ NHẬN DIỆN';
    // Ô điểm dạng "8/10" bị Sheets đổi thành ngày?
    ['score_fraction'].forEach(function (f) {
      var c = head.indexOf(mapping.fields[f] || '\u0000');
      if (c >= 0 && sample.some(function (r) { return Object.prototype.toString.call(r[c]) === '[object Date]'; })) {
        meta.warnings.push('Cột "' + mapping.fields[f] + '" có ô bị Google Sheets hiểu nhầm thành ngày; hệ thống sẽ khôi phục theo locale, nên định dạng cột là Văn bản thuần.');
      }
    });
    return meta;
  }
  for (var i = 0; i < SR_IGNORED_TAB_SIGNATURES.length; i++) {
    var sig = SR_IGNORED_TAB_SIGNATURES[i];
    if (sig.headers.every(function (h) { return head.indexOf(h) >= 0; })) { meta.status = sig.label; return meta; }
  }
  if (!head.length || body.length === 0 && head.every(function (h) { return !h; })) { meta.status = 'Tab trống'; return meta; }
  meta.status = 'CHƯA NHẬN DIỆN';
  meta.proposed = srProposeFieldMap_(head);
  return meta;
}

/** Đề xuất field_map bằng từ khóa tên cột (chỉ đề xuất, giáo viên xác nhận). */
function srProposeFieldMap_(head) {
  var fm = {};
  var normHead = head.map(function (h) { return srNormalizeName_(h); });
  Object.keys(SR_FIELD_KEYWORDS).forEach(function (f) {
    for (var i = 0; i < normHead.length; i++) {
      if (!normHead[i]) continue;
      var hit = SR_FIELD_KEYWORDS[f].some(function (k) { return normHead[i] === k || normHead[i].indexOf(k) === 0; });
      if (hit && !Object.keys(fm).some(function (x) { return fm[x] === head[i]; })) { fm[f] = head[i]; break; }
    }
  });
  return fm;
}

/** Hàm quản trị: kiểm tra toàn bộ tab của sheet nguồn và ghi kết quả vào tab SCHEMA_INSPECTION (quản trị). */
function inspectSourceSpreadsheet() {
  srResetConfigCache_();
  var ss = srSourceSs_();
  var mappings = srLoadMappings_();
  var metas = [];
  var oldDetail = 0;
  ss.getSheets().forEach(function (sh) {
    var lastRow = sh.getLastRow(), lastCol = sh.getLastColumn();
    var values = lastRow && lastCol ? sh.getRange(1, 1, Math.min(lastRow, 1), lastCol).getValues() : [[]];
    // Lấy mẫu kiểu dữ liệu từ tối đa 200 dòng cuối, không đọc toàn bộ.
    if (lastRow > 1) {
      var start = Math.max(2, lastRow - 199);
      values = values.concat(sh.getRange(start, 1, lastRow - start + 1, lastCol).getValues());
    }
    var meta = srInspectSheetMeta_(sh.getName(), values, mappings);
    meta.rows = Math.max(lastRow - 1, 0);
    if (meta.status === SR_IGNORED_TAB_SIGNATURES[1].label) { oldDetail++; return; }
    metas.push(meta);
  });
  // Tab được khai báo trong mapping nhưng không tồn tại.
  var names = ss.getSheets().map(function (s) { return s.getName(); });
  mappings.forEach(function (m) {
    m.sheets.forEach(function (n) {
      if (names.indexOf(n) < 0) metas.push({ name: n, rows: 0, columns: 0, headers: [], types: [], status: 'CHƯA TỒN TẠI (khai báo trong ' + m.mapping_id + ')', mapping_id: m.mapping_id, missing: [], unrecognized: [], warnings: [] });
    });
  });

  var admin = srAdminSs_();
  var sh = admin.getSheetByName('SCHEMA_INSPECTION') || admin.insertSheet('SCHEMA_INSPECTION');
  sh.clear(); // tab của hệ thống báo cáo, không phải dữ liệu nguồn
  var rows = [['Tab', 'Số dòng dữ liệu', 'Số cột', 'Trạng thái', 'Mapping', 'Cột bắt buộc còn thiếu', 'Cột chưa ánh xạ', 'Cột : kiểu dữ liệu', 'Cảnh báo', 'Mapping đề xuất (JSON)']];
  metas.forEach(function (m) {
    rows.push([m.name, m.rows, m.columns, m.status, m.mapping_id, m.missing.join(', '), m.unrecognized.join(', '),
      m.headers.map(function (h, i) { return h + ' : ' + m.types[i]; }).join('\n'), m.warnings.join('\n'),
      m.proposed ? JSON.stringify(m.proposed) : '']);
  });
  rows.push(['(Sheet chi tiết bài nộp kiểu cũ)', oldDetail + ' tab', '', 'Bỏ qua – dữ liệu đã có trong TONG_HOP', '', '', '', '', '', '']);
  sh.getRange(1, 1, rows.length, rows[0].length).setValues(rows.map(function (r) { return r.map(srSafeCell_); }));
  sh.getRange(1, 1, 1, rows[0].length).setFontWeight('bold').setBackground(SR.COLORS.NAVY).setFontColor('#FFFFFF');
  sh.setFrozenRows(1);
  sh.getRange(2, 1, rows.length - 1, rows[0].length).setWrap(true).setVerticalAlignment('top');

  // Đề xuất mapping GENERIC cho tab chưa nhận diện (enabled = FALSE, chờ giáo viên duyệt). Không ghi đè dòng có sẵn.
  var proposals = metas.filter(function (m) { return m.status === 'CHƯA NHẬN DIỆN' && m.proposed && m.proposed.student_name && m.proposed.submitted_at; });
  if (proposals.length) {
    var existing = srReadTable_(SR.SHEETS.SOURCE_MAPPING).map(function (r) { return String(r.mapping_id); });
    srAppendObjects_(SR.SHEETS.SOURCE_MAPPING, proposals.filter(function (m) { return existing.indexOf('P_' + srClassSlug_(m.name)) < 0; }).map(function (m) {
      return { mapping_id: 'P_' + srClassSlug_(m.name), enabled: false, sheet_names: m.name, profile: 'GENERIC', record_kind: 'SCORED',
        class_from: 'COLUMN', fixed_class_id: '', field_map_json: JSON.stringify(m.proposed), status: 'PROPOSED',
        notes: 'Đề xuất tự động – kiểm tra rồi bật enabled. Có thể thêm "_course_id", "_course_name", "_skill".' };
    }));
  }
  var bad = metas.filter(function (m) { return m.missing && m.missing.length; }).length;
  return srNotify_('Đã kiểm tra ' + metas.length + ' tab (bỏ qua ' + oldDetail + ' sheet chi tiết kiểu cũ). Tab sai cấu trúc: ' + bad +
    '. Đề xuất mapping mới: ' + proposals.length + '. Xem tab SCHEMA_INSPECTION trong spreadsheet quản trị.');
}

/** Kiểm tra SOURCE_MAPPING: JSON hợp lệ, tab tồn tại, đủ cột bắt buộc. */
function validateSourceMapping() {
  srResetConfigCache_();
  var lines = [];
  var mappings;
  try { mappings = srLoadMappings_(); } catch (e) { return srNotify_('LỖI: ' + srErrMsg_(e)); }
  var ss = srSourceSs_();
  mappings.forEach(function (m) {
    m.sheets.forEach(function (n) {
      var sh = ss.getSheetByName(n);
      if (!sh) { lines.push('• ' + m.mapping_id + ' / ' + n + ': tab chưa tồn tại'); return; }
      var head = sh.getLastColumn() ? sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(function (h) { return String(h).trim(); }) : [];
      var req = SR_REQUIRED_FIELDS[m.profile] || SR_REQUIRED_FIELDS.GENERIC;
      var missing = req.filter(function (f) { return !m.fields[f] || head.indexOf(m.fields[f]) < 0; });
      lines.push('• ' + m.mapping_id + ' / ' + n + ': ' + (missing.length ? 'THIẾU ' + missing.join(', ') : 'hợp lệ'));
    });
  });
  return srNotify_(lines.join('\n') || 'Không có mapping nào được bật.');
}
