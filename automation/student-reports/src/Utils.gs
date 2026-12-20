/**
 * File: Utils.gs – tiện ích dùng chung (ngày giờ theo múi giờ, chuỗi, băm, HTML an toàn).
 * Các hàm ở đây là hàm thuần (trừ khi ghi rõ) để kiểm thử được ngoài Apps Script.
 */

/** Định dạng ngày theo múi giờ cấu hình. */
function srFmt_(date, pattern, tz) {
  return Utilities.formatDate(date, tz || srTz_(), pattern);
}

/** Tạo Date tại thời điểm "yyyy-MM-dd HH:mm" theo múi giờ cấu hình. */
function srAt_(ymd, hm, tz) {
  return Utilities.parseDate(ymd + ' ' + (hm || '00:00') + ':00', tz || srTz_(), 'yyyy-MM-dd HH:mm:ss');
}

/** Cộng ngày cho chuỗi yyyy-MM-dd (lịch, không phụ thuộc giờ). */
function srAddDays_(ymd, n) {
  var p = ymd.split('-').map(Number);
  var d = new Date(Date.UTC(p[0], p[1] - 1, p[2] + n));
  return d.getUTCFullYear() + '-' + srPad2_(d.getUTCMonth() + 1) + '-' + srPad2_(d.getUTCDate());
}

/** Thứ trong tuần của chuỗi yyyy-MM-dd: 0 = Chủ nhật … 6 = Thứ bảy. */
function srWeekday_(ymd) {
  var p = ymd.split('-').map(Number);
  return new Date(Date.UTC(p[0], p[1] - 1, p[2])).getUTCDay();
}

/** Tháng trước của yyyy-MM: '2027-01' → '2026-12'. */
function srPrevMonth_(ym) {
  var p = ym.split('-').map(Number);
  var y = p[0], m = p[1] - 1;
  if (m === 0) { y--; m = 12; }
  return y + '-' + srPad2_(m);
}

function srNextMonth_(ym) {
  var p = ym.split('-').map(Number);
  var y = p[0], m = p[1] + 1;
  if (m === 13) { y++; m = 1; }
  return y + '-' + srPad2_(m);
}

function srDaysInMonth_(ym) {
  var p = ym.split('-').map(Number);
  return new Date(Date.UTC(p[0], p[1], 0)).getUTCDate();
}

function srPad2_(n) { return (n < 10 ? '0' : '') + n; }

/** 'HH:mm' hợp lệ → số phút; không hợp lệ → null. */
function srParseHm_(hm) {
  var m = /^(\d{1,2}):(\d{2})$/.exec(String(hm || '').trim());
  if (!m) return null;
  var h = Number(m[1]), mi = Number(m[2]);
  if (h > 23 || mi > 59) return null;
  return h * 60 + mi;
}

/** yyyy-MM-dd → dd/MM/yyyy */
function srVnDate_(ymd) {
  var p = String(ymd).split('-');
  return p.length === 3 ? p[2] + '/' + p[1] + '/' + p[0] : String(ymd);
}

/** Bỏ dấu tiếng Việt, đưa về chữ thường, gộp khoảng trắng. Dùng để ĐỐI CHIẾU, không dùng làm định danh. */
function srNormalizeName_(s) {
  var t = String(s === null || s === undefined ? '' : s);
  if (t.normalize) t = t.normalize('NFD');
  t = t.replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D');
  t = t.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
  return t;
}

/** Chuẩn hóa tên lớp để đối chiếu: 'IELTS  k2' → 'IELTS K2'. */
function srNormalizeLabel_(s) {
  return srNormalizeName_(s).toUpperCase();
}

/** Tên hiển thị: NFC, gộp khoảng trắng, bỏ ký tự điều khiển. */
function srCleanText_(s, max) {
  var t = String(s === null || s === undefined ? '' : s);
  if (t.normalize) t = t.normalize('NFC');
  t = t.replace(/[\u0000-\u001F\u007F-\u009F\u200B-\u200F\u2028-\u202E\u2060-\u206F\uFEFF]/g, ' ').replace(/\s+/g, ' ').trim();
  return max ? t.slice(0, max) : t;
}

/** Tên file an toàn: bỏ dấu, chỉ giữ chữ, số, gạch dưới. */
function srSlug_(s, max) {
  var t = srNormalizeName_(s).replace(/\s+/g, '_').replace(/[^a-z0-9_]/g, '');
  // Viết hoa chữ cái đầu mỗi từ để dễ đọc: nguyen_minh_anh → Nguyen_Minh_Anh
  t = t.split('_').filter(String).map(function (w) { return w.charAt(0).toUpperCase() + w.slice(1); }).join('_');
  return (max ? t.slice(0, max) : t) || 'Khong_Ten';
}

/** Mã lớp dạng tên file: 'TOEIC GEN 2' → 'TOEIC_GEN_2'. */
function srClassSlug_(s) {
  return srNormalizeLabel_(s).replace(/\s+/g, '_').replace(/[^A-Z0-9_]/g, '') || 'LOP';
}

/** Escape HTML – BẮT BUỘC cho mọi dữ liệu học sinh đưa vào PDF/email. */
function srEsc_(v) {
  return String(v === null || v === undefined ? '' : v)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

/** Chặn công thức khi GHI vào sheet quản trị (=, +, -, @, tab, CR). */
function srSafeCell_(v) {
  if (v === null || v === undefined) return '';
  if (typeof v !== 'string') return v;
  if (/^[=+\-@\t\r]/.test(v)) return "'" + v;
  // Chuỗi trông như ngày/giờ/phân số/số có số 0 đứng đầu: ghi dạng VĂN BẢN để Sheets không tự đổi kiểu
  // (ví dụ "2026-12-20" bị đổi thành Date, "05:40" thành giờ, "8/10" thành ngày, "01" thành 1).
  if (SR_TEXT_LIKE_RE.test(v.trim())) return "'" + v;
  return v;
}

var SR_TEXT_LIKE_RE = /^(\d{4}-\d{1,2}(-\d{1,2})?([ T]\d{1,2}:\d{2}(:\d{2})?)?|\d{1,2}:\d{2}(:\d{2})?|\d{1,4}[\/.]\d{1,2}([\/.]\d{2,4})?( \d{1,2}:\d{2}(:\d{2})?)?|0\d+|\d+[eE]\d+)$/;

/**
 * Mã kỳ báo cáo đọc từ sheet → chuỗi chuẩn (hàm thuần). Sheets có thể đã đổi "2026-12-20" thành Date
 * hoặc "2026-11" thành Date ngày 01/11. monthly = true → 'yyyy-MM', ngược lại 'yyyy-MM-dd'.
 */
function srNormPeriod_(v, monthly, tz) {
  if (v === null || v === undefined || v === '') return '';
  if (Object.prototype.toString.call(v) === '[object Date]') {
    if (isNaN(v.getTime())) return '';
    return srFmt_(v, monthly ? 'yyyy-MM' : 'yyyy-MM-dd', tz);
  }
  if (typeof v === 'number' && isFinite(v) && v > 20000 && v < 80000) return srNormPeriod_(srParseDate_(v, tz), monthly, tz);
  var s = String(v).trim().replace(/^'/, '');
  var m = /^(\d{4})-(\d{1,2})(?:-(\d{1,2}))?/.exec(s);
  if (m) return m[1] + '-' + srPad2_(Number(m[2])) + (monthly ? '' : m[3] ? '-' + srPad2_(Number(m[3])) : '');
  var d = srParseDate_(s, tz);
  return d ? srFmt_(d, monthly ? 'yyyy-MM' : 'yyyy-MM-dd', tz) : s;
}

/**
 * Giờ "HH:mm" từ ô CONFIG (hàm thuần). Chấp nhận "5:40", "05:40:00", phần của ngày (0.236…), Date.
 * Trả về '' nếu không hiểu được.
 */
function srNormHm_(display, raw, tz) {
  var s = String(display === null || display === undefined ? '' : display).trim().replace(/^'/, '');
  var m = /^(\d{1,2}):(\d{2})(?::\d{2})?(?:\s*([AaPp])[Mm])?$/.exec(s);
  if (m) {
    var h = Number(m[1]);
    if (m[3]) { h = h % 12 + (/p/i.test(m[3]) ? 12 : 0); }
    return h <= 23 && Number(m[2]) <= 59 ? srPad2_(h) + ':' + m[2] : '';
  }
  var frac = typeof raw === 'number' ? raw : /^0?\.\d+$|^0$/.test(s) ? Number(s) : NaN;
  if (isFinite(frac) && frac >= 0 && frac < 1) {
    var mins = Math.round(frac * 1440) % 1440;
    return srPad2_(Math.floor(mins / 60)) + ':' + srPad2_(mins % 60);
  }
  if (Object.prototype.toString.call(raw) === '[object Date]' && !isNaN(raw.getTime())) {
    var t = Math.round(raw.getTime() / 60000) * 60000; // ô chỉ có giờ: Sheets trả Date năm 1899 (có thể lệch giây)
    return srFmt_(new Date(t), 'HH:mm', tz);
  }
  return '';
}

/** Ngày "yyyy-MM-dd" từ ô CONFIG (hàm thuần): chấp nhận Date, "20/12/2026", "2026-12-20". */
function srNormYmd_(display, raw, tz) {
  if (Object.prototype.toString.call(raw) === '[object Date]' && !isNaN(raw.getTime())) return srFmt_(raw, 'yyyy-MM-dd', tz);
  var s = String(display === null || display === undefined ? '' : display).trim().replace(/^'/, '');
  if (!s) return '';
  if (/^\d{4}-\d{1,2}-\d{1,2}$/.test(s)) return srNormPeriod_(s, false, tz);
  var d = srParseDate_(s, tz);
  return d ? srFmt_(d, 'yyyy-MM-dd', tz) : '';
}

/** So sánh mã bài/đề: "01" và 1 (Sheets bỏ số 0 đầu) được coi là một. */
function srSameId_(a, b) {
  var x = String(a === null || a === undefined ? '' : a).trim(), y = String(b === null || b === undefined ? '' : b).trim();
  if (x === y) return true;
  return /^\d+$/.test(x) && /^\d+$/.test(y) && Number(x) === Number(y);
}

/** SHA-256 dạng hex (Apps Script). */
function srSha256_(s) {
  var bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(s), Utilities.Charset.UTF_8);
  return bytes.map(function (b) { var v = (b + 256) % 256; return (v < 16 ? '0' : '') + v.toString(16); }).join('');
}

function srShortHash_(s, n) { return srSha256_(s).slice(0, n || 10); }

function srRound1_(x) { return Math.round(x * 10) / 10; }

function srMean_(arr) {
  if (!arr || !arr.length) return null;
  var s = 0;
  for (var i = 0; i < arr.length; i++) s += arr[i];
  return s / arr.length;
}

/** Hiển thị phần trăm; null → '–' (không bao giờ hiển thị 0 thay cho "không có dữ liệu"). */
function srPctText_(p) {
  return (p === null || p === undefined || !isFinite(p)) ? '–' : srRound1_(p).toFixed(1).replace(/\.0$/, '') + '%';
}

function srUnique_(arr) {
  var seen = {}, out = [];
  arr.forEach(function (x) { var k = String(x); if (!seen[k]) { seen[k] = 1; out.push(x); } });
  return out;
}

/** Khoảng cách Levenshtein (dùng gợi ý tên gần giống, KHÔNG tự gộp). */
function srLevenshtein_(a, b) {
  a = String(a); b = String(b);
  if (a === b) return 0;
  var m = a.length, n = b.length;
  if (!m) return n;
  if (!n) return m;
  var prev = [], cur = [];
  for (var j = 0; j <= n; j++) prev[j] = j;
  for (var i = 1; i <= m; i++) {
    cur = [i];
    for (var k = 1; k <= n; k++) {
      cur[k] = Math.min(prev[k] + 1, cur[k - 1] + 1, prev[k - 1] + (a.charAt(i - 1) === b.charAt(k - 1) ? 0 : 1));
    }
    prev = cur;
  }
  return prev[n];
}

/** Chuyển giá trị ô (Date, số serial, chuỗi nhiều định dạng) thành Date. Không đọc được → null. */
function srParseDate_(v, tz) {
  if (v === null || v === undefined || v === '') return null;
  if (Object.prototype.toString.call(v) === '[object Date]') return isNaN(v.getTime()) ? null : v;
  if (typeof v === 'number' && isFinite(v)) {
    // Số serial của Sheets (ngày kể từ 1899-12-30), giả định theo múi giờ báo cáo.
    if (v > 20000 && v < 80000) {
      var ms = Math.round((v - 25569) * 86400000);
      var asUtc = new Date(ms);
      var ymd = asUtc.toISOString().slice(0, 10), hms = asUtc.toISOString().slice(11, 19);
      return Utilities.parseDate(ymd + ' ' + hms, tz || srTz_(), 'yyyy-MM-dd HH:mm:ss');
    }
    return null;
  }
  var s = String(v).trim();
  if (!s) return null;
  var m;
  // dd/MM/yyyy [HH:mm[:ss]]
  m = /^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{4})(?:[ T,]+(\d{1,2}):(\d{2})(?::(\d{2}))?)?$/.exec(s);
  if (m) {
    return srMakeLocal_(Number(m[3]), Number(m[2]), Number(m[1]), Number(m[4] || 0), Number(m[5] || 0), Number(m[6] || 0), tz);
  }
  // yyyy-MM-dd[ HH:mm[:ss]] (không có múi giờ → theo múi giờ báo cáo)
  m = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?$/.exec(s);
  if (m) {
    return srMakeLocal_(Number(m[1]), Number(m[2]), Number(m[3]), Number(m[4] || 0), Number(m[5] || 0), Number(m[6] || 0), tz);
  }
  // ISO có múi giờ
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+\-]\d{2}:?\d{2})$/.test(s)) {
    var d = new Date(s);
    return isNaN(d.getTime()) ? null : d;
  }
  return null;
}

function srMakeLocal_(y, mo, d, h, mi, se, tz) {
  if (mo < 1 || mo > 12 || d < 1 || d > 31 || h > 23 || mi > 59 || se > 59) return null;
  var check = new Date(Date.UTC(y, mo - 1, d));
  if (check.getUTCMonth() !== mo - 1) return null; // ví dụ 30/02
  var str = y + '-' + srPad2_(mo) + '-' + srPad2_(d) + ' ' + srPad2_(h) + ':' + srPad2_(mi) + ':' + srPad2_(se);
  return Utilities.parseDate(str, tz || srTz_(), 'yyyy-MM-dd HH:mm:ss');
}

/** Tách danh sách câu sai: '3, 5, 12' / 'B01-MCQ-01, B01-FIB-02' / 'Không có' → mảng chuỗi. */
function srParseList_(v) {
  var s = String(v === null || v === undefined ? '' : v).trim();
  if (!s || /^(không có|khong co|none|-|–)$/i.test(s)) return [];
  return srUnique_(s.split(/[,;\n]+/).map(function (x) { return x.trim(); }).filter(String));
}

/** '8/10' → {correct: 8, total: 10}; không hợp lệ → null. */
function srParseFraction_(v) {
  var m = /^\s*(\d+)\s*\/\s*(\d+)\s*$/.exec(String(v === null || v === undefined ? '' : v));
  if (!m) return null;
  return { correct: Number(m[1]), total: Number(m[2]) };
}

/** Số nguyên không âm từ ô; trống/không hợp lệ → null (KHÔNG quy đổi trống thành 0). */
function srParseCount_(v) {
  if (v === null || v === undefined || v === '') return null;
  var n = typeof v === 'number' ? v : Number(String(v).trim());
  return isFinite(n) && n >= 0 && Math.floor(n) === n ? n : null;
}

/** Tỷ lệ đúng; tổng 0 hoặc thiếu → null (không chia cho 0). */
function srPct_(correct, total) {
  if (correct === null || total === null || correct === undefined || total === undefined) return null;
  if (!(total > 0) || correct < 0 || correct > total) return null;
  return correct / total * 100;
}

/** Đối tượng thời gian tính theo mili giây để đo giới hạn thực thi. */
function srDeadline_(seconds) {
  var end = Date.now() + seconds * 1000;
  return { left: function () { return end - Date.now(); }, expired: function () { return Date.now() >= end; } };
}
