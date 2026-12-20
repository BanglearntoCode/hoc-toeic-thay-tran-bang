/**
 * File: Logger.gs – truy cập spreadsheet quản trị, đọc/ghi bảng theo tên cột, nhật ký báo cáo.
 * KHÔNG ghi họ tên, nội dung bài viết hay dữ liệu cá nhân vào console log.
 */

var SR_ADMIN_SS_ = null;

function srAdminSs_() {
  if (SR_ADMIN_SS_) return SR_ADMIN_SS_;
  var id = PropertiesService.getScriptProperties().getProperty(SR.PROP.ADMIN_SS_ID);
  if (!id) throw srError_('NOT_SETUP', 'Chưa chạy setupReportingSystem(): chưa có spreadsheet quản trị.');
  var bound = srBoundSpreadsheet_();
  SR_ADMIN_SS_ = bound && bound.getId() === id ? bound : SpreadsheetApp.openById(id);
  return SR_ADMIN_SS_;
}

/** Spreadsheet chứa script (khi project gắn với spreadsheet quản trị) hoặc null (project độc lập). */
function srBoundSpreadsheet_() {
  try { return SpreadsheetApp.getActive() || null; } catch (e) { return null; }
}

function srAdminSheet_(name) {
  var sh = srAdminSs_().getSheetByName(name);
  if (!sh) throw srError_('ADMIN_SHEET_MISSING', 'Thiếu tab ' + name + ' trong spreadsheet quản trị. Hãy chạy lại setupReportingSystem().');
  return sh;
}

/** Đọc một tab thành mảng đối tượng theo tên cột. Mỗi đối tượng có _row (số dòng 1-based). */
/**
 * Ô "trống" theo nghĩa dữ liệu: '', null, hoặc FALSE (ô checkbox chưa tick – cột có checkbox làm mọi dòng
 * tới cuối trang tính chứa FALSE, khiến getLastRow() = 1000 dù chưa có dữ liệu).
 */
function srIsBlankCell_(v) { return v === '' || v === null || v === undefined || v === false; }

/** Dòng cuối cùng có dữ liệu thật (bỏ qua các dòng chỉ có checkbox chưa tick). Hàm thuần trên mảng giá trị. */
function srLastDataRowFromValues_(values) {
  for (var i = values.length - 1; i >= 0; i--) {
    if (values[i].some(function (v) { return !srIsBlankCell_(v); })) return i + 1;
  }
  return 0;
}

function srLastDataRow_(sh) {
  var last = sh.getLastRow(), cols = sh.getLastColumn();
  if (last < 1 || cols < 1) return last;
  return Math.max(1, srLastDataRowFromValues_(sh.getRange(1, 1, last, cols).getValues()));
}

function srReadTable_(name) {
  var sh = srAdminSheet_(name);
  var last = sh.getLastRow(), lastCol = sh.getLastColumn();
  if (last < 2 || lastCol < 1) return [];
  var values = sh.getRange(1, 1, last, lastCol).getValues();
  var head = values[0].map(function (h) { return String(h).trim(); });
  var out = [];
  for (var i = 1; i < values.length; i++) {
    var r = values[i], empty = true, obj = { _row: i + 1 };
    for (var c = 0; c < head.length; c++) {
      if (!head[c]) continue;
      obj[head[c]] = r[c];
      if (!srIsBlankCell_(r[c])) empty = false;
    }
    if (!empty) out.push(srNormRow_(name, obj));
  }
  return out;
}

/** Sửa các cột mã (period, test_id…) mà Sheets có thể đã tự đổi kiểu (hàm thuần, sửa tại chỗ). */
function srNormRow_(sheetName, obj) {
  if (obj.period !== undefined) {
    var monthly = String(obj.report_type || '').toUpperCase() === 'MONTHLY' || sheetName === SR.SHEETS.MONTHLY_SUMMARY;
    obj.period = srNormPeriod_(obj.period, monthly, srTz_());
  }
  ['test_id', 'class_id', 'student_id', 'course_id', 'job_key', 'request_id', 'submission_id', 'topic_id'].forEach(function (k) {
    if (obj[k] !== undefined && obj[k] !== null && typeof obj[k] !== 'string') {
      obj[k] = Object.prototype.toString.call(obj[k]) === '[object Date]' ? srFmt_(obj[k], 'yyyy-MM-dd') : String(obj[k]);
    }
  });
  return obj;
}

function srHeaderMap_(sh) {
  var lastCol = Math.max(sh.getLastColumn(), 1);
  var head = sh.getRange(1, 1, 1, lastCol).getValues()[0];
  var map = {};
  head.forEach(function (h, i) { if (String(h).trim()) map[String(h).trim()] = i + 1; });
  return map;
}

/** Thêm nhiều dòng theo tên cột (giá trị chuỗi được chặn công thức). */
function srAppendObjects_(name, objs) {
  if (!objs || !objs.length) return;
  var sh = srAdminSheet_(name);
  var map = srHeaderMap_(sh);
  var width = sh.getLastColumn();
  var rows = objs.map(function (o) {
    var row = [];
    for (var i = 0; i < width; i++) row.push('');
    Object.keys(o).forEach(function (k) { if (map[k]) row[map[k] - 1] = srSafeCell_(o[k]); });
    return row;
  });
  sh.getRange(srLastDataRow_(sh) + 1, 1, rows.length, width).setValues(rows);
}

/** Cập nhật một số cột của một dòng. */
function srUpdateRow_(name, rowIndex, patch) {
  var sh = srAdminSheet_(name);
  var map = srHeaderMap_(sh);
  Object.keys(patch).forEach(function (k) {
    if (map[k]) sh.getRange(rowIndex, map[k]).setValue(srSafeCell_(patch[k]));
  });
}

function srNowIso_() { return srFmt_(new Date(), "yyyy-MM-dd HH:mm:ss"); }

/** Ghi nhật ký báo cáo (REPORT_LOG). Chỉ ghi mã, trạng thái, link file – không ghi nội dung bài. */
function srLogReport_(entry) {
  try {
    srAppendObjects_(SR.SHEETS.REPORT_LOG, [{
      report_id: entry.report_id || '',
      report_type: entry.report_type || '',
      period: entry.period || '',
      class_id: entry.class_id || '',
      student_id: entry.student_id || '',
      created_at: entry.created_at || srNowIso_(),
      completed_at: entry.completed_at || '',
      sent_at: entry.sent_at || '',
      file_id: entry.file_id || '',
      file_url: entry.file_url || '',
      status: entry.status || '',
      retry_count: entry.retry_count || 0,
      error_code: entry.error_code || '',
      error_message: String(entry.error_message || '').slice(0, 500)
    }]);
  } catch (e) {
    console.error('REPORT_LOG write failed: ' + String(e && e.message).slice(0, 200));
  }
}

function srLogWriting_(entry) {
  try {
    srAppendObjects_(SR.SHEETS.WRITING_LOG, [{
      logged_at: srNowIso_(),
      submission_id: entry.submission_id || '',
      action: entry.action || '',
      status: entry.status || '',
      detail: String(entry.detail || '').slice(0, 500)
    }]);
  } catch (e) {
    console.error('WRITING_LOG write failed: ' + String(e && e.message).slice(0, 200));
  }
}
