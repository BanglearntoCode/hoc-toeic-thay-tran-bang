/*
 * CẤU HÌNH IELTS LISTENING (độc lập với khóa ngữ pháp, 12 thì, TOEIC và IELTS Reading).
 *
 * STORAGE_PREFIX  Tiền tố mọi khóa localStorage của IELTS Listening. Không đụng tới khóa khác.
 * SYNC            Gửi kết quả IELTS Listening lên Google Sheets (MẶC ĐỊNH TẮT). Bật: ENABLED = true.
 *                 Gửi bằng action ielts_submit (skill listening) tới CÙNG Web App /exec của website: URL được ĐỌC
 *                 từ SITE_CONFIG.APPS_SCRIPT_URL trong assets/js/config.js, không đặt URL riêng ở đây.
 *                 Kết quả vào tab lớp K1–K5 (chung với IELTS Reading, phân biệt bằng cột Kỹ năng).
 *                 Cờ này độc lập với IELTS Reading và Luyện nghe A1–B2. Quay lui: đặt lại false.
 *
 * File này công khai: không đặt Spreadsheet ID, mật khẩu hay token ở đây.
 */
export const LISTENING_CONFIG = Object.freeze({
  STORAGE_PREFIX: 'ieltsListening:v1:',
  STORAGE_SCHEMA: 1,              // phiên bản cấu trúc bản nháp / lịch sử trong localStorage
  HISTORY_MAX_PER_TEST: 30,       // giữ tối đa 30 lần nộp gần nhất mỗi bài trên một máy
  SAVE_DEBOUNCE_MS: 400,
  AUDIO_SEEK_STEP: 5,
  AUDIO_RATES: Object.freeze([0.75, 0.85, 1, 1.15, 1.25, 1.5]),
  SUPPORTED_DB_MAJOR: 1,          // schemaVersion "1.x.x" của database Listening
  SYNC: Object.freeze({
    ENABLED: false,
    TIMEOUT_MS: 20000,
    MAX_TRIES: 5,                 // số lần gửi tối đa cho một lần nộp (kể cả lần đầu)
    BACKOFF_MS: 15000,            // khoảng nghỉ cơ sở, nhân đôi sau mỗi lần lỗi
  }),
});
