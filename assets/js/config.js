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

  // Danh sách lớp RIÊNG cho khóa Luyện đề TOEIC (form "Thông tin học sinh" trước khi làm bài TOEIC).
  // Không dùng chung với CLASSES ở trên (CLASSES chỉ dành cho hai khóa ngữ pháp và 12 thì).
  // Phải khớp với TOEIC.CLASSES trong apps-script/Toeic.gs; mỗi lớp là một tab cùng tên trong Google Sheets.
  // Thêm lớp mới: xem mục "Thêm TOEIC GEN 6, GEN 7" trong docs/HUONG-DAN-GOOGLE-SHEETS-TOEIC.md.
  TOEIC_CLASSES: [
    "TOEIC GEN 1",
    "TOEIC GEN 2",
    "TOEIC GEN 3",
    "TOEIC GEN 4",
    "TOEIC GEN 5"
  ],

  // Giới hạn độ dài câu trả lời (ký tự). Phải khớp với Code.gs.
  MAX_FILL_LENGTH: 200,
  MAX_TRANSLATION_LENGTH: 1000,

  // Thời gian chờ phản hồi khi nộp bài (mili giây)
  SUBMIT_TIMEOUT_MS: 45000,

  // ===== CÁC KHÓA HỌC (bài tập theo buổi) =====
  // Mỗi khóa = một mục trong COURSES. Khóa của mục (grammar, tenses) là mã dùng trên URL:
  //   bai-tap.html?course=tenses#B01
  // Chỉ những khóa khai báo ở đây mới được dùng; giá trị trên URL KHÔNG bao giờ được dùng làm đường dẫn.
  //   ID          Mã khóa gửi lên Apps Script. PHẢI khớp với CONFIG.COURSES trong apps-script/Code.gs.
  //               KHÔNG đổi ID của khóa đang chạy (bài làm lưu tạm của học sinh gắn với ID này).
  //   TITLE       Tên khóa hiển thị.
  //   NAV_LABEL   Chữ trên thanh điều hướng (ngắn).
  //   DATA_ROOT   Thư mục học liệu CÔNG KHAI do tools/dong_bo_hoc_lieu.py tạo
  //               (chỉ có danh_sach_buoi.json, de_bai.json và kiem_tra_du_lieu.json – không có đáp án).
  //   PAGE        Trang danh sách buổi của khóa.
  //   CODE_PREFIX Tiền tố mã đề (để trống = giữ mã đề cũ, ví dụ B01-D30-XXXXXX).
  //   HOME        Thẻ khóa học ở trang chủ: TITLE (tên trên thẻ), DESCRIPTION, FEATURES (2–3 điểm nổi bật),
  //               IMAGE (hình minh họa trong assets/images/), THEME ("red" | "blue" – màu nền minh họa).
  //               Trạng thái "Đang mở"/"Đang cập nhật" trên thẻ đọc từ danh_sach_buoi.json, không khai báo ở đây.
  //   LESSON_DISPLAY  (tùy chọn) Thông tin hiển thị bổ sung theo mã buổi, dùng khi danh_sach_buoi.json
  //               chưa có: title_en (tên tiếng Anh), label (nhãn nhỏ), kind ("test" = buổi kiểm tra).
  // Thêm khóa mới: thêm một mục ở đây + thư mục data/<ID>/ + một trang danh sách (sao chép tenses.html)
  // + một dòng trong CONFIG.COURSES của Code.gs. Không cần sửa hệ thống làm bài.
  DEFAULT_COURSE: "grammar", // khóa dùng khi URL không có ?course= (đường dẫn cũ bai-tap.html#B01)
  COURSES: {
    grammar: {
      ID: "KHOA_NGU_PHAP_25_BUOI",
      TITLE: "Khóa 25 chuyên đề ngữ pháp",
      NAV_LABEL: "25 chuyên đề ngữ pháp",
      DATA_ROOT: "data/KHOA_NGU_PHAP_25_BUOI",
      // Sửa đề bài (gợi ý trong ngoặc) theo ID câu mà không đụng de_bai.json gốc. Bỏ dòng này để tắt.
      HINT_OVERRIDES: "data/goi_y_ghi_de/KHOA_NGU_PHAP_25_BUOI.json",
      PAGE: "grammar.html",
      CODE_PREFIX: "",
      HOME: {
        TITLE: "25 chuyên đề ngữ pháp",
        DESCRIPTION: "Hệ thống kiến thức ngữ pháp từ cơ bản đến nâng cao thông qua các bài tập trắc nghiệm, tự điền và dịch câu.",
        FEATURES: ["25 buổi học", "3.000 câu hỏi", "3 dạng bài tập"],
        IMAGE: "assets/images/course-grammar.svg",
        THEME: "red"
      }
    },
    tenses: {
      ID: "KHOA_LUYEN_12_THI",
      TITLE: "Luyện tập 12 thì trong tiếng Anh",
      NAV_LABEL: "Luyện tập 12 thì",
      DATA_ROOT: "data/KHOA_LUYEN_12_THI",
      // Sửa đề bài (gợi ý trong ngoặc) theo ID câu mà không đụng de_bai.json gốc. Bỏ dòng này để tắt.
      HINT_OVERRIDES: "data/goi_y_ghi_de/KHOA_LUYEN_12_THI.json",
      PAGE: "tenses.html",
      CODE_PREFIX: "T12",
      HOME: {
        TITLE: "Luyện tập 12 thì trong tiếng Anh",
        DESCRIPTION: "Nắm vững cấu trúc, cách sử dụng và dấu hiệu nhận biết các thì thông qua bài tập thực hành và kiểm tra tổng hợp.",
        FEATURES: ["12 buổi học", "12 thì tiếng Anh", "Kiểm tra tổng hợp"],
        IMAGE: "assets/images/course-tenses.svg",
        THEME: "blue"
      },
      LESSON_DISPLAY: {
        B01: { title_en: "Present Continuous" },
        B02: { title_en: "Present Simple" },
        B03: { title_en: "Past Simple" },
        B04: { title_en: "Present Perfect" },
        B05: { title_en: "Past Simple vs. Present Perfect", label: "Phân biệt" },
        B06: { title_en: "Future Simple" },
        B07: { title_en: "Past Continuous" },
        B08: { title_en: "Past Perfect" },
        B09: { title_en: "Future Continuous" },
        B10: { title_en: "Future Perfect" },
        B11: { title_en: "Present Perfect Continuous – Past Perfect Continuous – Future Perfect Continuous" },
        B12: { title_en: "Comprehensive Test on the 12 English Tenses", label: "Kiểm tra tổng hợp", kind: "test" }
      }
    },
    // Khóa tổ chức THEO PART (TYPE: "parts"), không theo buổi. Hệ thống bài tập theo buổi
    // (course.js, course-list.js, lesson.js, bai-tap.html) KHÔNG phục vụ khóa này và không tìm
    // danh_sach_buoi.json / de_bai.json của nó. Metadata 7 Part: DATA_ROOT/danh_sach_part.json.
    // Trang và module riêng: toeic.html, toeic-part.html, assets/js/toeic/. Xem docs/HUONG-DAN-PHAT-TRIEN-TOEIC.md.
    toeic: {
      ID: "KHOA_LUYEN_DE_TOEIC",
      TYPE: "parts",               // thiếu TYPE = "lessons" (khóa theo buổi như grammar, tenses)
      TITLE: "Luyện đề TOEIC",
      NAV_LABEL: "Luyện đề TOEIC",
      DATA_ROOT: "data/KHOA_LUYEN_DE_TOEIC",
      PAGE: "toeic.html",
      PART_PAGE: "toeic-part.html",
      PART_LIST: "danh_sach_part.json",
      HOME: {
        TITLE: "Luyện đề TOEIC",
        DESCRIPTION: "Luyện tập đầy đủ 7 Part của bài thi TOEIC Listening & Reading theo từng dạng câu hỏi.",
        FEATURES: ["4 phần Listening", "3 phần Reading", "7 phần luyện tập riêng biệt"],
        BUTTON: "Vào khóa học",
        THEME: "red"
      }
    }
  },

  // 3 dạng đề. Phải khớp với CONFIG.EXAM_FORMATS trong apps-script/Code.gs.
  EXAM_FORMATS: [
    { id: "de30", label: "Đề 30 câu", multiple_choice: 10, fill_blank: 10, translation: 10 },
    { id: "de50", label: "Đề 50 câu", multiple_choice: 20, fill_blank: 20, translation: 10 },
    { id: "full", label: "Đề full", multiple_choice: 50, fill_blank: 50, translation: 20 }
  ]
};

// Tương thích ngược: các thành phần cũ vẫn đọc SITE_CONFIG.COURSE = khóa mặc định (25 chuyên đề).
window.SITE_CONFIG.COURSE = window.SITE_CONFIG.COURSES[window.SITE_CONFIG.DEFAULT_COURSE];
