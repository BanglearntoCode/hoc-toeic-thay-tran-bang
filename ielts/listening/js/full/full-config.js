/*
 * CẤU HÌNH IELTS LISTENING FULL TEST (độc lập với 4 Section riêng lẻ, IELTS Reading/Writing, TOEIC và các khóa ngữ pháp).
 *
 * STORAGE_PREFIX   Namespace localStorage riêng của Full Test (bản nháp, lịch sử, luyện lại câu sai, hàng đợi gửi).
 * REVIEW_SECONDS   Thời gian kiểm tra đáp án SAU KHI audio Section 4 kết thúc (Mock Test): tổng cộng 2 phút.
 *                  Không cộng 10 phút chuyển đáp án của bài thi giấy; khoảng nghỉ / kiểm tra giữa các Section đã có sẵn trong audio.
 * SYNC.ENABLED     Gửi kết quả Full Test lên Google Sheets (action ielts_full_test_submit). MẶC ĐỊNH TẮT cho tới khi giáo viên
 *                  đã thêm apps-script/IeltsFullTest.gs + một dòng trong doPost (xem docs/HUONG-DAN-IELTS-LISTENING-FULL-TEST.md)
 *                  và triển khai lại CÙNG Web App (giữ nguyên URL). Bật: ENABLED = true. Quay lui: false.
 *
 * File này công khai: không đặt Spreadsheet ID, mật khẩu hay token ở đây.
 */
export const FULL_CONFIG = Object.freeze({
  STORAGE_PREFIX: 'ieltsListeningFull:v1:',
  STORAGE_SCHEMA: 1,
  KIND: 'IELTS_LISTENING_FULL_TEST',
  REVIEW_SECONDS: 120,
  SAVE_THROTTLE_MS: 1500,          // lưu vị trí audio khi đang phát (Mock Test khôi phục không lùi quá ~1,5 giây)
  PRACTICE_RATES: Object.freeze([0.75, 0.85, 1, 1.15, 1.25]),
  REVIEW_RATES: Object.freeze([0.5, 0.75, 1, 1.25]),
  SEEK_STEP: 5,
  REVIEW_SEEK_STEP: 3,
  SYNC: Object.freeze({
    ENABLED: false,
    TIMEOUT_MS: 20000,
    MAX_TRIES: 5,
    BACKOFF_MS: 15000,
  }),
});
