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
  APPS_SCRIPT_URL: "https://script.google.com/macros/s/AKfycbyniTX7TAKR6Xleu8UKes846RzeywFzag-KTEDPBBacAvF4-QDNSiCrx4AwvP9lYG0V/exec",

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
  SUBMIT_TIMEOUT_MS: 45000,

  // ===== KHÓA NGỮ PHÁP – bài tập theo buổi =====
  // DATA_ROOT: thư mục học liệu CÔNG KHAI do tools/dong_bo_hoc_lieu.py tạo ra
  // (chỉ có danh_sach_buoi.json, de_bai.json và kiem_tra_du_lieu.json – không có đáp án).
  // Đổi sang khóa khác: chạy công cụ đồng bộ với thư mục khóa mới rồi sửa DATA_ROOT, ID, TITLE.
  COURSE: {
    ID: "KHOA_NGU_PHAP_25_BUOI",
    TITLE: "Khóa 25 chuyên đề ngữ pháp",
    DATA_ROOT: "data/KHOA_NGU_PHAP_25_BUOI"
  },

  // 3 dạng đề. Phải khớp với CONFIG.EXAM_FORMATS trong apps-script/Code.gs.
  EXAM_FORMATS: [
    { id: "de30", label: "Đề 30 câu", multiple_choice: 10, fill_blank: 10, translation: 10 },
    { id: "de50", label: "Đề 50 câu", multiple_choice: 20, fill_blank: 20, translation: 10 },
    { id: "full", label: "Đề full", multiple_choice: 50, fill_blank: 50, translation: 20 }
  ]
};
