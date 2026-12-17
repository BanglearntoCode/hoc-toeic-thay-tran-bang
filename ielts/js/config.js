/*
 * CẤU HÌNH KHÓA IELTS (độc lập với assets/js/config.js của các khóa cũ).
 *
 * CLASSES  Danh sách lớp IELTS hiển thị trong ô chọn lớp. Phải khớp với CLASS_TABS trong Apps Script IELTS
 *          (mỗi lớp = một tab trong Google Sheets). Không dùng danh sách TOEIC.
 *          Căn cứ hiện có: "IELTS K1" … "IELTS K5" đang được khai báo là lớp hợp lệ trong
 *          assets/js/config.js (CLASSES) và apps-script/Code.gs (ALLOWED_CLASSES) của website.
 *          Để trống [] thì học sinh tự nhập mã lớp (chữ, số, khoảng trắng, dấu - _ .; tối đa 40 ký tự).
 *
 * SYNC_ENDPOINT  URL Web App Apps Script RIÊNG cho IELTS (https://script.google.com/macros/s/…/exec).
 *          Không dùng lại URL của khóa ngữ pháp/TOEIC. Để trống = chỉ lưu trên thiết bị.
 * SYNC_ENABLED   true để gửi kết quả mới lên Google Sheets. Cần cả hai: SYNC_ENABLED = true và SYNC_ENDPOINT.
 *          Lịch sử đã lưu trước khi bật KHÔNG được tự gửi.
 *
 * Không đặt Spreadsheet ID, mật khẩu hay token ở đây: file này công khai.
 */
export const IELTS_CONFIG = Object.freeze({
  CLASSES: Object.freeze(['IELTS K1', 'IELTS K2', 'IELTS K3', 'IELTS K4', 'IELTS K5']),
  SYNC_ENDPOINT: '',
  SYNC_ENABLED: false,
  SYNC_TIMEOUT_MS: 20000,
  SYNC_MAX_TRIES: 5,          // số lần gửi tối đa cho một lần nộp (kể cả lần đầu)
  SYNC_BACKOFF_MS: 15000,     // khoảng nghỉ cơ sở, nhân đôi sau mỗi lần lỗi
  NAME_MAX: 60,
  CLASS_MAX: 40,
});

export const syncConfigured = () =>
  IELTS_CONFIG.SYNC_ENABLED === true && /^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(IELTS_CONFIG.SYNC_ENDPOINT)
  || (IELTS_CONFIG.SYNC_ENABLED === true && /^\/[\w./-]+$/.test(IELTS_CONFIG.SYNC_ENDPOINT)); // proxy cùng nguồn (đường dẫn tuyệt đối trên cùng tên miền)
