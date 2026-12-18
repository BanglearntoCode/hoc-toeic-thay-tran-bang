/*
 * CẤU HÌNH GỬI BÁO CÁO TỪ VỰNG (độc lập với ielts/js/config.js của Reading và với các khóa cũ).
 *
 * VOCAB_SYNC_ENABLED  true để gửi BÁO CÁO TỔNG HỢP khi học sinh hoàn thành một phiên (không gửi mỗi lượt lật thẻ).
 * VOCAB_SYNC_ENDPOINT URL Web App Apps Script RIÊNG cho từ vựng IELTS do chủ dự án tạo mới
 *                     (https://script.google.com/macros/s/…/exec) hoặc đường dẫn proxy cùng nguồn (/…).
 *                     Ghi vào tab Vocabulary_Progress. Không dùng lại URL của khóa ngữ pháp/TOEIC.
 * Mặc định: TẮT, endpoint trống → tiến độ chỉ lưu trên thiết bị.
 * Không đặt Spreadsheet ID, mật khẩu hay token ở đây: file này công khai.
 */
export const VOCAB_CONFIG = Object.freeze({
  VOCAB_SYNC_ENABLED: false,
  VOCAB_SYNC_ENDPOINT: '',
  SYNC_TIMEOUT_MS: 20000,
  SYNC_MAX_TRIES: 4,
  SYNC_BACKOFF_MS: 15000,
});
export const vocabSyncConfigured = () => VOCAB_CONFIG.VOCAB_SYNC_ENABLED === true && (
  /^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(VOCAB_CONFIG.VOCAB_SYNC_ENDPOINT)
  || /^\/[\w./-]+$/.test(VOCAB_CONFIG.VOCAB_SYNC_ENDPOINT));
