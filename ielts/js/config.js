/*
 * CẤU HÌNH KHÓA IELTS (độc lập với assets/js/config.js của các khóa cũ).
 *
 * CLASSES  Danh sách lớp IELTS hiển thị trong ô chọn lớp. Phải khớp với CLASS_TABS trong Apps Script IELTS
 *          (mỗi lớp = một tab trong Google Sheets). Không dùng danh sách TOEIC.
 *          Căn cứ hiện có: "IELTS K1" … "IELTS K5" đang được khai báo là lớp hợp lệ trong
 *          assets/js/config.js (CLASSES) và apps-script/Code.gs (ALLOWED_CLASSES) của website.
 *          Để trống [] thì học sinh tự nhập mã lớp (chữ, số, khoảng trắng, dấu - _ .; tối đa 40 ký tự).
 *
 * SYNC_ENABLED   true để gửi kết quả IELTS (Reading + Listening dùng chung tab lớp K1–K5) lên Google Sheets.
 *          Gửi qua CÙNG Web App /exec của website: URL được ĐỌC từ SITE_CONFIG.APPS_SCRIPT_URL trong
 *          assets/js/config.js (assets/js/shared-endpoint.mjs). Không đặt URL riêng ở đây, không đoán URL mới.
 *          URL dùng chung trống → tắt gửi (chỉ lưu trên thiết bị). Cờ này CHỈ điều khiển IELTS Reading;
 *          IELTS Listening có cờ riêng LISTENING_CONFIG.SYNC.ENABLED, Luyện nghe A1–B2 có LN_CONFIG.SYNC_ENABLED.
 *          Lịch sử đã lưu trước khi bật KHÔNG được tự gửi. Muốn quay lui: đặt lại false.
 *
 * Không đặt Spreadsheet ID, mật khẩu hay token ở đây: file này công khai.
 */
export const IELTS_CONFIG = Object.freeze({
  CLASSES: Object.freeze(['IELTS K1', 'IELTS K2', 'IELTS K3', 'IELTS K4', 'IELTS K5']),
  SYNC_ENABLED: false,
  SYNC_TIMEOUT_MS: 20000,
  SYNC_MAX_TRIES: 5,          // số lần gửi tối đa cho một lần nộp (kể cả lần đầu)
  SYNC_BACKOFF_MS: 15000,     // khoảng nghỉ cơ sở, nhân đôi sau mỗi lần lỗi
  NAME_MAX: 60,
  CLASS_MAX: 40,
});

/** Cờ bật/tắt của IELTS Reading (đồng bộ). Có gửi thật hay không còn phụ thuộc URL dùng chung (xem sync.js). */
export const syncFlagOn = () => IELTS_CONFIG.SYNC_ENABLED === true;
