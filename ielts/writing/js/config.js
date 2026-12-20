/*
 * CẤU HÌNH IELTS WRITING (độc lập với IELTS Reading, IELTS Listening, Luyện nghe A1–B2 và các khóa ngữ pháp/TOEIC).
 *
 * SYNC_ENABLED  true để gửi bài Writing đã nộp tới Google Sheets (tab lớp K1–K5) bằng action riêng
 *               ielts_writing_submit, qua CÙNG Web App /exec của website (URL đọc từ SITE_CONFIG.APPS_SCRIPT_URL
 *               trong assets/js/config.js; không đặt URL riêng ở đây).
 *               MẶC ĐỊNH TẮT: chỉ bật SAU KHI đã cập nhật Apps Script (IeltsWriting.gs + 1 dòng trong doPost)
 *               và tạo phiên bản mới cho deployment hiện có. Xem docs/HUONG-DAN-IELTS-WRITING.md.
 *               Tắt: bài vẫn được nộp và lưu trên thiết bị, giao diện ghi "Đã lưu trên thiết bị, chưa gửi tới giáo viên".
 *               Bài nộp lúc cờ tắt KHÔNG tự gửi bù khi bật lại (không gửi lịch sử cũ).
 *
 * File này công khai: không đặt Spreadsheet ID, mật khẩu hay token ở đây.
 */
export const WRITING_CONFIG = Object.freeze({
  SYNC_ENABLED: false,
  SYNC_TIMEOUT_MS: 25000,
  SYNC_MAX_TRIES: 5,          // số lần gửi tối đa cho một lần nộp (kể cả lần đầu), sau đó học sinh bấm "Gửi lại"
  SYNC_BACKOFF_MS: 15000,     // khoảng nghỉ cơ sở, nhân đôi sau mỗi lần lỗi
  STORAGE_NS: 'ielts:writing:v1:',
  AUTOSAVE_MS: 800,           // tự lưu sau khi ngừng gõ
  TARGET_WORDS: 250,          // mục tiêu tối thiểu khi luyện (cảnh báo, không chặn nộp)
  SUGGESTED_MINUTES: 40,      // gợi ý thời gian; đồng hồ đếm ngược là tùy chọn, hết giờ chỉ nhắc
  ESSAY_MAX_CHARS: 20000,     // giới hạn gửi (khớp IeltsWriting.gs); vượt quá thì không gửi, KHÔNG cắt bài
});
export const writingSyncOn = () => WRITING_CONFIG.SYNC_ENABLED === true;
