/**
 * TRẦN BẰNG – AI TEACHING ASSISTANT
 * Hệ thống báo cáo học tập tự động (Google Apps Script project ĐỘC LẬP).
 *
 * - CHỈ ĐỌC spreadsheet kết quả học sinh hiện có (không ghi, không đổi tên, không sắp xếp tab nguồn).
 * - Mọi dữ liệu quản trị nằm trong spreadsheet riêng "TRẦN BẰNG – STUDENT REPORT MANAGEMENT".
 * - Không có doGet/doPost: không có endpoint cho người ngoài đọc dữ liệu.
 *
 * File: Config.gs – hằng số, giá trị mặc định của CONFIG và cách đọc cấu hình.
 */

var SR = {
  SYSTEM_NAME: 'TRẦN BẰNG – AI TEACHING ASSISTANT',
  BRAND: 'HỌC TIẾNG ANH CÙNG THẦY TRẦN BẰNG',
  ADMIN_SS_NAME: 'TRẦN BẰNG – STUDENT REPORT MANAGEMENT',
  ROOT_FOLDER_NAME: 'TRAN_BANG_REPORTS',
  MENU_NAME: 'TRẦN BẰNG – REPORTS',
  VERSION: '1.0.0',
  PROP: {
    ADMIN_SS_ID: 'SR_ADMIN_SPREADSHEET_ID',
    ROOT_FOLDER_ID: 'SR_ROOT_FOLDER_ID',
    FOLDER_PREFIX: 'SR_FOLDER_',
    SLOT_DONE_PREFIX: 'SR_SLOT_',
    EMAIL_PREFIX: 'SR_EMAIL_',
    QUEUE_ACTIVE: 'SR_QUEUE_ACTIVE',
    WRITING_ACTIVE: 'SR_WRITING_ACTIVE',
    LAST_SCHEDULER_RUN: 'SR_LAST_SCHEDULER_RUN',
    ANTHROPIC_API_KEY: 'ANTHROPIC_API_KEY'
  },
  SHEETS: {
    CONFIG: 'CONFIG',
    CLASSES: 'CLASSES',
    STUDENTS: 'STUDENTS',
    STUDENT_ALIASES: 'STUDENT_ALIASES',
    STUDENT_REVIEW: 'STUDENT_REVIEW',
    ASSIGNMENTS: 'ASSIGNMENTS',
    SOURCE_MAPPING: 'SOURCE_MAPPING',
    KNOWLEDGE_MAP: 'KNOWLEDGE_MAP',
    DAILY_SUMMARY: 'DAILY_SUMMARY',
    WEEKLY_SUMMARY: 'WEEKLY_SUMMARY',
    MONTHLY_SUMMARY: 'MONTHLY_SUMMARY',
    REPORT_QUEUE: 'REPORT_QUEUE',
    REPORT_LOG: 'REPORT_LOG',
    WRITING_QUEUE: 'WRITING_QUEUE',
    WRITING_LOG: 'WRITING_LOG',
    AI_ANALYSIS_QUEUE: 'AI_ANALYSIS_QUEUE',
    ERROR_LOG: 'ERROR_LOG',
    HUONG_DAN: 'HUONG_DAN'
  },
  ROSTER_MODE: { OFFICIAL: 'OFFICIAL_ROSTER', SUBMISSIONS_ONLY: 'SUBMISSIONS_ONLY' },
  STATUS: {
    PENDING: 'PENDING', PROCESSING: 'PROCESSING', GENERATED: 'GENERATED', VALIDATED: 'VALIDATED',
    SENDING: 'SENDING', SENT: 'SENT', FAILED: 'FAILED', DELAYED: 'DELAYED', NEEDS_REVIEW: 'NEEDS_REVIEW',
    SKIPPED: 'SKIPPED'
  },
  WRITING_STATUS: {
    PENDING: 'PENDING', PROCESSING: 'PROCESSING', CORRECTED: 'CORRECTED', VALIDATED: 'VALIDATED',
    DOCX_GENERATED: 'DOCX_GENERATED', SENT: 'SENT', FAILED: 'FAILED', NEEDS_REVIEW: 'NEEDS_REVIEW'
  },
  // Nhãn trạng thái học sinh trong PDF (luôn có chữ, không chỉ dựa vào màu).
  LABEL: {
    NOT_SUBMITTED: 'CHƯA NỘP BÀI',
    INCOMPLETE: 'CHƯA HOÀN THÀNH',
    UNGRADED: 'ĐÃ NỘP – CHƯA CHẤM',
    WRITING_ONLY: 'CHƯA NỘP BÀI THUỘC PHẠM VI BÁO CÁO PDF',
    SUBMITTED: 'ĐÃ NỘP',
    COMPLETED: 'HOÀN THÀNH',
    OUTSIDE: 'HỌC SINH NGOÀI DANH SÁCH CẦN XÁC MINH',
    NOT_ENOUGH_DATA: 'Chưa đủ dữ liệu để đánh giá sự tiến bộ.'
  },
  PROGRESS: {
    STRONG_UP: 'TIẾN BỘ RÕ RỆT', UP: 'CÓ TIẾN BỘ', STABLE: 'TƯƠNG ĐỐI ỔN ĐỊNH',
    WATCH: 'CẦN THEO DÕI', SUPPORT: 'CẦN HỖ TRỢ THÊM'
  },
  GEN1_NOTE: 'Lớp TOEIC GEN 1 hiện chưa có danh sách học sinh chính thức. Báo cáo được tổng hợp dựa trên những học sinh đã nộp bài trong kỳ.',
  NO_ROSTER_WARNING: 'CẢNH BÁO: Danh sách học sinh của lớp này CHƯA được giáo viên xác nhận. Sĩ số và danh sách chưa nộp có thể chưa chính xác.',
  WRITING_SCORE_NOTE: 'Điểm số mang tính tham khảo, được đánh giá dựa trên các tiêu chí IELTS Writing.',
  COLORS: { NAVY: '#1F3864', BLUE: '#2E75B6', LIGHT: '#EAF1FB', WHITE: '#FFFFFF' }
};

/**
 * Giá trị mặc định của tab CONFIG. setupReportingSystem() chỉ THÊM khóa còn thiếu,
 * không ghi đè giá trị giáo viên đã sửa.
 * Không lưu khóa API trong CONFIG (khóa API, nếu dùng, đặt trong Script Properties).
 */
var SR_CONFIG_DEFAULTS = [
  ['TIMEZONE', 'Asia/Ho_Chi_Minh', 'Múi giờ báo cáo (bắt buộc Asia/Ho_Chi_Minh).'],
  ['REPORT_EMAIL', '', 'Email DUY NHẤT nhận báo cáo. Setup tự điền email tài khoản đang chạy script. Không CC/BCC.'],
  ['SOURCE_SPREADSHEET_ID', '', 'ID spreadsheet kết quả học sinh (chỉ đọc). Lấy trong URL: /spreadsheets/d/<ID>/edit'],
  ['ROSTER_SPREADSHEET_ID', '', 'ID bản Google Sheets của file "Danh sách học sinh (1).xlsx" (chỉ đọc).'],
  ['REPORT_FOLDER_ID', '', 'ID thư mục TRAN_BANG_REPORTS (setup tự tạo và điền).'],
  ['DAILY_START_TIME', '18:00', 'Báo cáo ngày: thống kê từ giờ này của NGÀY HÔM TRƯỚC.'],
  ['DAILY_CUTOFF_TIME', '05:40', 'Báo cáo ngày: thống kê đến TRƯỚC giờ này của hôm nay.'],
  ['DAILY_PREPARE_TIME', '05:40', 'Giờ bắt đầu chuẩn bị báo cáo ngày.'],
  ['DAILY_SEND_TIME', '06:00', 'Giờ gửi báo cáo ngày (không gửi sớm hơn).'],
  ['WEEKLY_DAY', 'SUNDAY', 'Ngày gửi báo cáo tuần.'],
  ['WEEKLY_AI_EXPORT_TIME', '06:30', 'Giờ xuất dữ liệu ẩn danh cho Claude phân tích tuần (trước giờ Claude chạy).'],
  ['WEEKLY_AI_START_TIME', '07:00', 'Giờ scheduled task Claude được hẹn chạy (chỉ để hiển thị/đối chiếu).'],
  ['WEEKLY_PREPARE_TIME', '07:30', 'Giờ chuẩn bị PDF tuần.'],
  ['WEEKLY_SEND_TIME', '08:00', 'Giờ gửi báo cáo tuần.'],
  ['MONTHLY_AI_EXPORT_TIME', '06:30', 'Ngày 1: giờ xuất dữ liệu ẩn danh cho Claude phân tích tháng.'],
  ['MONTHLY_AI_START_TIME', '07:00', 'Ngày 1: giờ scheduled task Claude được hẹn chạy (hiển thị).'],
  ['MONTHLY_PREPARE_TIME', '08:00', 'Ngày 1: giờ chuẩn bị PDF tháng.'],
  ['MONTHLY_SEND_TIME', '09:00', 'Ngày 1: giờ gửi báo cáo tháng.'],
  ['WRITING_SEND_TIME', '06:00', 'Giờ gửi email IELTS Writing hằng ngày.'],
  ['WRITING_SCAN_INTERVAL_MINUTES', '30', 'Bao lâu quét bài Writing mới một lần.'],
  ['WRITING_ENABLED', 'TRUE', 'Bật module IELTS Writing.'],
  ['EMAIL_ENABLED', 'FALSE', 'Bật gửi email thật. Cần cả DRY_RUN = FALSE.'],
  ['AI_ENABLED', 'FALSE', 'Bật trao đổi dữ liệu với Claude.'],
  ['AI_MODE', 'OFF', 'OFF | DRIVE_EXCHANGE (Claude Pro scheduled task qua Google Drive) | MANUAL | ANTHROPIC_API (mặc định tắt, có phí).'],
  ['DRY_RUN', 'TRUE', 'TRUE: tạo file thử trong TEMP, KHÔNG gửi email.'],
  ['MAX_RETRY', '3', 'Số lần thử lại tối đa cho một tác vụ lỗi.'],
  ['BATCH_SIZE', '20', 'Số tác vụ tối đa mỗi lượt xử lý hàng đợi.'],
  ['BATCH_TIME_LIMIT_SECONDS', '240', 'Thời gian tối đa mỗi lượt (giây). Apps Script giới hạn 6 phút.'],
  ['SCORE_CALCULATION_MODE', 'FIRST', 'Điểm dùng để phân tích mỗi bài: FIRST (lần đầu) | LAST | BEST.'],
  ['MIN_COMPARABLE_TESTS', '3', 'Số bài có thể so sánh tối thiểu mỗi kỳ để đánh giá tiến bộ.'],
  ['DELAY_ALERT_MINUTES', '10', 'Chậm quá số phút này thì ghi lỗi và báo giáo viên.'],
  ['MAX_ATTACHMENT_MB', '18', 'Tổng dung lượng đính kèm tối đa mỗi email.'],
  ['WRITING_MAX_PER_EXPORT', '10', 'Số bài Writing tối đa xuất cho Claude mỗi lượt (bảo vệ hạn mức Claude Pro).'],
  ['MONTHLY_STUDENT_PDF', 'TRUE', 'Tạo PDF cá nhân từng học sinh trong báo cáo tháng.'],
  ['MANUAL_REPORT_DATE', '', 'Ngày dùng cho các hàm regenerate…/generate… chạy tay (yyyy-MM-dd). Trống = hôm nay.'],
  ['ANTHROPIC_MODEL', 'claude-sonnet-5-5', 'Chỉ dùng khi AI_MODE = ANTHROPIC_API (mặc định tắt).'],
  ['WRITING_CATALOG_URL', 'https://banglearntocode.github.io/hoc-toeic-thay-tran-bang/ielts/writing/data/catalog.json', 'Nguồn đề Writing công khai (dự phòng: bản sao trong mã nguồn).']
];

var SR_CONFIG_CACHE_ = null;

/** Đọc toàn bộ CONFIG (có cache trong một lần chạy). */
function srConfig_() {
  if (SR_CONFIG_CACHE_) return SR_CONFIG_CACHE_;
  var cfg = {};
  SR_CONFIG_DEFAULTS.forEach(function (r) { cfg[r[0]] = r[1]; });
  // Cache 10 phút để trigger mỗi phút không đọc spreadsheet liên tục (sửa CONFIG có hiệu lực tối đa sau 10 phút,
  // hoặc ngay khi chạy một hàm quản trị bất kỳ từ menu).
  try {
    var cached = CacheService.getScriptCache().get('SR_CONFIG_V2');
    if (cached) { SR_CONFIG_CACHE_ = JSON.parse(cached); return SR_CONFIG_CACHE_; }
  } catch (e) {}
  try {
    var sheet = srAdminSheet_(SR.SHEETS.CONFIG);
    if (sheet && sheet.getLastRow() > 1) {
      var rng = sheet.getRange(2, 1, sheet.getLastRow() - 1, 2);
      var shown = rng.getDisplayValues(), raw = rng.getValues();
      shown.forEach(function (r, i) {
        var k = String(r[0]).trim();
        if (k) cfg[k] = srNormConfigValue_(k, r[1], raw[i][1], cfg.TIMEZONE || 'Asia/Ho_Chi_Minh');
      });
    }
  } catch (e) {
    // Chưa setup: dùng mặc định (DRY_RUN = TRUE, EMAIL_ENABLED = FALSE, AI_ENABLED = FALSE).
  }
  SR_CONFIG_CACHE_ = cfg;
  try { CacheService.getScriptCache().put('SR_CONFIG_V2', JSON.stringify(cfg), 600); } catch (e) {}
  return cfg;
}

function srResetConfigCache_() {
  SR_CONFIG_CACHE_ = null;
  try { CacheService.getScriptCache().remove('SR_CONFIG_V2'); } catch (e) {}
}

function srCfgBool_(key) {
  var v = String(srConfig_()[key] || '').trim().toUpperCase();
  return v === 'TRUE' || v === '1' || v === 'YES' || v === 'CÓ';
}

function srCfgInt_(key, fallback) {
  var n = parseInt(srConfig_()[key], 10);
  return isFinite(n) ? n : fallback;
}

/**
 * Chuẩn hóa giá trị CONFIG (hàm thuần). Sheets có thể đã đổi "05:40" thành giờ, "2026-12-20" thành ngày:
 * các khóa *_TIME luôn trả "HH:mm", MANUAL_REPORT_DATE luôn trả "yyyy-MM-dd" (hoặc '' nếu không hiểu).
 */
function srNormConfigValue_(key, display, raw, tz) {
  if (/_TIME$/.test(key)) {
    var hm = srNormHm_(display, raw, tz);
    return hm || String(display).trim();
  }
  if (key === 'MANUAL_REPORT_DATE') return srNormYmd_(display, raw, tz);
  return String(display === null || display === undefined ? '' : display).trim();
}

function srCfgStr_(key) { return String(srConfig_()[key] || '').trim(); }

function srTz_() { return srCfgStr_('TIMEZONE') || 'Asia/Ho_Chi_Minh'; }

/** Email chỉ được gửi thật khi EMAIL_ENABLED = TRUE và DRY_RUN = FALSE. */
function srEmailLive_() { return srCfgBool_('EMAIL_ENABLED') && !srCfgBool_('DRY_RUN'); }

function srAiMode_() {
  if (!srCfgBool_('AI_ENABLED')) return 'OFF';
  var m = srCfgStr_('AI_MODE').toUpperCase();
  return ['DRIVE_EXCHANGE', 'MANUAL', 'ANTHROPIC_API'].indexOf(m) >= 0 ? m : 'OFF';
}
