/*
 * CẤU HÌNH IELTS LISTENING (độc lập với khóa ngữ pháp, 12 thì, TOEIC và IELTS Reading).
 *
 * STORAGE_PREFIX  Tiền tố mọi khóa localStorage của IELTS Listening. Không đụng tới khóa khác.
 * SYNC            Lớp gửi kết quả lên Google Sheets (chuẩn bị sẵn, MẶC ĐỊNH TẮT).
 *                 Khi có Apps Script RIÊNG cho IELTS Listening: đặt ENDPOINT = URL Web App
 *                 (https://script.google.com/macros/s/…/exec) và ENABLED = true.
 *                 Không dùng URL của khóa ngữ pháp, 12 thì hay TOEIC.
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
    ENDPOINT: '',
    TIMEOUT_MS: 20000,
  }),
});
