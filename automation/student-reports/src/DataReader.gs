/**
 * File: DataReader.gs – ĐỌC (chỉ đọc) spreadsheet kết quả theo SOURCE_MAPPING.
 * Không ghi, không sắp xếp, không đổi tên tab nguồn. Đọc mỗi tab một lần cho mỗi lần chạy (cache trong bộ nhớ).
 */

var SR_SOURCE_CACHE_ = null;

function srSourceSs_() {
  var id = srCfgStr_('SOURCE_SPREADSHEET_ID');
  if (!id) throw srError_('SOURCE_NOT_CONFIGURED', 'Chưa điền SOURCE_SPREADSHEET_ID trong tab CONFIG.');
  try {
    return SpreadsheetApp.openById(id);
  } catch (e) {
    throw srError_('SOURCE_UNAVAILABLE', 'Không mở được spreadsheet kết quả (kiểm tra ID và quyền truy cập).');
  }
}

/** Phân tích các dòng SOURCE_MAPPING (hàm thuần). Ném lỗi nếu field_map_json hỏng. */
function srParseMappings_(rows) {
  var out = [];
  rows.forEach(function (r) {
    if (!srTruthy_(r.enabled)) return;
    var fm;
    try { fm = JSON.parse(String(r.field_map_json || '{}')); } catch (e) {
      throw srError_('MAPPING_INVALID', 'field_map_json của ' + r.mapping_id + ' không phải JSON hợp lệ.');
    }
    var fields = {}, constants = {};
    Object.keys(fm).forEach(function (k) { if (k.charAt(0) === '_') constants[k] = fm[k]; else fields[k] = String(fm[k]); });
    out.push({
      mapping_id: String(r.mapping_id), profile: String(r.profile || 'GENERIC'), record_kind: String(r.record_kind || 'SCORED'),
      class_from: String(r.class_from || 'COLUMN'), fixed_class_id: String(r.fixed_class_id || ''),
      sheets: String(r.sheet_names || '').split(',').map(function (s) { return s.trim(); }).filter(String),
      fields: fields, constants: constants
    });
  });
  return out;
}

function srTruthy_(v) {
  if (v === true) return true;
  var s = String(v === null || v === undefined ? '' : v).trim().toUpperCase();
  return s === 'TRUE' || s === '1' || s === 'YES' || s === 'X' || s === 'CÓ';
}

function srLoadMappings_() { return srParseMappings_(srReadTable_(SR.SHEETS.SOURCE_MAPPING)); }

/**
 * Ô điểm dạng "8/10" có thể bị Google Sheets hiểu nhầm thành NGÀY. Khôi phục theo locale:
 * vi_VN, en_GB… (ngày/tháng) → 8/10; en_US (tháng/ngày) → 8/10. Không khôi phục được → null.
 */
function srRecoverFractionFromDate_(d, locale, tz) {
  if (Object.prototype.toString.call(d) !== '[object Date]') return null;
  var day = Number(srFmt_(d, 'd', tz)), month = Number(srFmt_(d, 'M', tz));
  var monthFirst = /^en_US|^en$|^es_US|^fil/.test(String(locale || ''));
  return monthFirst ? month + '/' + day : day + '/' + month;
}

/** Đọc các bản ghi của một tab theo mapping (getValues một lần). */
function srReadSheetRecords_(sheet, mapping, tz, locale) {
  var lastRow = sheet.getLastRow(), lastCol = sheet.getLastColumn();
  var result = { records: [], missingFields: [], rows: Math.max(lastRow - 1, 0) };
  if (lastRow < 1 || lastCol < 1) return result;
  var values = sheet.getRange(1, 1, lastRow, lastCol).getValues();
  var head = values[0].map(function (h) { return String(h).trim(); });
  var idx = {};
  Object.keys(mapping.fields).forEach(function (f) { idx[f] = head.indexOf(mapping.fields[f]); });
  var req = SR_REQUIRED_FIELDS[mapping.profile] || SR_REQUIRED_FIELDS.GENERIC;
  result.missingFields = req.filter(function (f) { return idx[f] === undefined || idx[f] < 0; });
  if (result.missingFields.length) return result; // sai cấu trúc: KHÔNG đọc tiếp
  for (var i = 1; i < values.length; i++) {
    var row = values[i];
    var get = function (f) {
      var c = idx[f];
      if (c === undefined || c < 0) return undefined;
      var v = row[c];
      if (f === 'score_fraction' && Object.prototype.toString.call(v) === '[object Date]') return srRecoverFractionFromDate_(v, locale, tz);
      return v;
    };
    var rec = srNormalizeRecord_(mapping.profile, get, {
      sheetName: sheet.getName(), rowNumber: i + 1, mappingId: mapping.mapping_id, classFrom: mapping.class_from,
      constants: mapping.constants
    }, tz);
    if (rec) {
      if (mapping.class_from === 'FIXED') rec.fixed_class_id = mapping.fixed_class_id;
      result.records.push(rec);
    }
  }
  return result;
}

/**
 * Đọc toàn bộ nguồn theo mapping. Trả về { records, warnings, errors, sheets }.
 * - Tab không tồn tại: cảnh báo (lớp đó chưa từng có bài nộp qua tab này).
 * - Tab có nhưng thiếu cột bắt buộc / lỗi đọc: errors (báo cáo phải DỪNG, không đánh dấu "chưa nộp").
 */
function srReadSource_() {
  if (SR_SOURCE_CACHE_) return SR_SOURCE_CACHE_;
  var tz = srTz_();
  var ss = srSourceSs_();
  var locale = '';
  try { locale = ss.getSpreadsheetLocale(); } catch (e) {}
  var mappings = srLoadMappings_();
  if (!mappings.length) throw srError_('MAPPING_EMPTY', 'SOURCE_MAPPING không có dòng nào được bật.');
  var all = [], warnings = [], errors = [], sheets = [];
  mappings.forEach(function (m) {
    m.sheets.forEach(function (name) {
      var sh = ss.getSheetByName(name);
      if (!sh) { warnings.push('Tab "' + name + '" chưa tồn tại trong sheet nguồn.'); return; }
      try {
        var r = srWithRetry_(function () { return srReadSheetRecords_(sh, m, tz, locale); }, 3);
        if (r.missingFields.length) {
          errors.push('Tab "' + name + '" thiếu cột bắt buộc: ' + r.missingFields.join(', ') + ' (mapping ' + m.mapping_id + ').');
          return;
        }
        sheets.push({ name: name, mapping_id: m.mapping_id, rows: r.rows });
        all = all.concat(r.records);
      } catch (e) {
        errors.push('Không đọc được tab "' + name + '": ' + srErrMsg_(e));
      }
    });
  });
  var d = srDedupe_(all);
  SR_SOURCE_CACHE_ = { records: d.records, duplicates: d.duplicates, warnings: warnings, errors: errors, sheets: sheets, readAt: new Date() };
  return SR_SOURCE_CACHE_;
}

/** Bản ghi nguồn cho báo cáo: ném lỗi nếu nguồn lỗi (tuyệt đối không coi là "chưa nộp"). */
function srSourceForReport_() {
  return srAssertSourceComplete_(srReadSource_());
}

/** Nguồn có lỗi → ném SOURCE_INCOMPLETE (tác vụ FAILED, KHÔNG tạo PDF đánh dấu cả lớp "chưa nộp"). Hàm thuần. */
function srAssertSourceComplete_(src) {
  if (src.errors.length) throw srError_('SOURCE_INCOMPLETE', 'Dữ liệu nguồn không đọc được đầy đủ: ' + src.errors.join(' | '));
  return src;
}

function srClearSourceCache_() { SR_SOURCE_CACHE_ = null; }

/** Kiểm tra nhanh kết nối (không ghi dữ liệu cá nhân ra log). */
function testSourceConnection() {
  srResetConfigCache_();
  var lines = [];
  try {
    var ss = srSourceSs_();
    lines.push('Mở được spreadsheet nguồn: ' + ss.getName());
    lines.push('Số tab: ' + ss.getSheets().length);
    var src = srReadSource_();
    lines.push('Số bản ghi hợp lệ đọc được: ' + src.records.length + ' (bỏ ' + src.duplicates + ' bản ghi trùng).');
    src.sheets.forEach(function (s) { lines.push('  • ' + s.name + ': ' + s.rows + ' dòng'); });
    if (src.warnings.length) lines.push('Cảnh báo:\n  - ' + src.warnings.join('\n  - '));
    if (src.errors.length) lines.push('LỖI:\n  - ' + src.errors.join('\n  - '));
    lines.push(src.errors.length ? 'KẾT LUẬN: CHƯA đọc được đầy đủ dữ liệu.' : 'KẾT LUẬN: đọc dữ liệu thực tế thành công.');
  } catch (e) {
    lines.push('KHÔNG kết nối được: ' + srErrMsg_(e));
  }
  return srNotify_(lines.join('\n'));
}
