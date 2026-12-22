/*
 * CẤU HÌNH IELTS ACADEMIC READING FULL TEST (độc lập với 3 Passage riêng lẻ, IELTS Listening Full Test, Writing, TOEIC…).
 *
 * STORAGE_PREFIX   Namespace localStorage RIÊNG của Reading Full Test (bản nháp, lịch sử, luyện lại câu sai, hàng đợi gửi,
 *                  tùy chọn giao diện). Không đọc/ghi khóa của Listening Full Test ("ieltsListeningFull:v1:") hay của
 *                  bài luyện từng Passage ("ttb:ielts:v2:").
 * KIND             Định danh gửi Google Sheets.
 * DURATION_SECONDS Mock Test: đúng 60 phút cho cả 3 Passage (một đồng hồ duy nhất, không cộng thời gian chuyển đáp án).
 * WARN_MINUTES     Các mốc nhắc nhẹ (toast, không lấy focus).
 * SYNC.ENABLED     Gửi kết quả lên Google Sheets (action ielts_full_test_submit, tab READING FULL K1…K5).
 *                  MẶC ĐỊNH TẮT cho tới khi giáo viên cập nhật apps-script/IeltsFullTest.gs và triển khai lại CÙNG Web App
 *                  (xem docs/HUONG-DAN-IELTS-READING-FULL-TEST.md). Bật: true. Quay lui: false.
 *
 * File này công khai: không đặt Spreadsheet ID, mật khẩu hay token ở đây.
 */
export const RF_CONFIG = Object.freeze({
  STORAGE_PREFIX: 'ieltsReadingFull:v1:',
  STORAGE_SCHEMA: 1,
  KIND: 'IELTS_READING_FULL_TEST',
  SKILL: 'reading',
  DURATION_SECONDS: 3600,
  WARN_MINUTES: Object.freeze([15, 10, 5, 1]),
  URGENT_SECONDS: 300,
  SPLIT: Object.freeze({ DEFAULT: 50, MIN: 30, MAX: 70, PRESETS: Object.freeze([40, 50, 60]), MIN_PX: 300 }),
  FONT: Object.freeze({ DEFAULT: 18, MIN: 15, MAX: 23 }),
  SYNC: Object.freeze({
    ENABLED: false,
    TIMEOUT_MS: 20000,
    MAX_TRIES: 5,
    BACKOFF_MS: 15000,
  }),
});
