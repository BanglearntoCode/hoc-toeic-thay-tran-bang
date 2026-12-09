/*
 * CẤU HÌNH WEBSITE
 * ----------------
 * APPS_SCRIPT_URL: dán URL Web App của Google Apps Script vào đây sau khi triển khai
 * (dạng https://script.google.com/macros/s/XXXX/exec). Xem docs/HUONG-DAN-GOOGLE-SHEETS.md.
 *
 * Lưu ý bảo mật:
 *  - URL Web App bắt buộc phải nằm ở trình duyệt thì học sinh mới nộp bài được, nên nó
 *    không phải là bí mật. Web App này CHỈ NHẬN bài nộp, không có chức năng đọc dữ liệu.
 *  - KHÔNG dán Spreadsheet ID, mật khẩu hay token vào file này. Spreadsheet ID được cấu hình
 *    trong Script Properties của Apps Script (phía máy chủ Google).
 *
 * Để trống APPS_SCRIPT_URL thì website vẫn chạy, nhưng khi nộp bài sẽ báo
 * "hệ thống nộp bài chưa được cấu hình".
 */
window.SITE_CONFIG = {
  APPS_SCRIPT_URL: "",

  // Danh sách lớp hiển thị trong ô chọn lớp. Phải khớp với ALLOWED_CLASSES trong apps-script/Code.gs.
  CLASSES: [
    "TOEIC GEN 1",
    "TOEIC GEN 2",
    "IELTS K1",
    "IELTS K2",
    "IELTS K3",
    "IELTS K4",
    "IELTS K5",
    "FOUNDATION"
  ],

  // Giới hạn độ dài câu trả lời (ký tự). Phải khớp với Code.gs.
  MAX_FILL_LENGTH: 200,
  MAX_TRANSLATION_LENGTH: 1000,

  // Thời gian chờ phản hồi khi nộp bài (mili giây)
  SUBMIT_TIMEOUT_MS: 45000
};
