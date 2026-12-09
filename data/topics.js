/*
 * DANH SÁCH 25 CHUYÊN ĐỀ NGỮ PHÁP
 * ===============================
 * Giáo viên chỉ cần sửa file này và thêm file câu hỏi trong data/topics/.
 * Xem hướng dẫn chi tiết: docs/HUONG-DAN-GIAO-VIEN.md
 *
 * Các trường:
 *  id          Mã cố định, KHÔNG đổi sau khi đã mở cho học sinh (grammar-01 ... grammar-25)
 *  title       Tên chuyên đề
 *  description Mô tả ngắn
 *  status      "coming" = Sắp mở | "open" = Đang mở | "done" = Đã hoàn thành
 *  dataFile    Đường dẫn file câu hỏi (để "" nếu chưa có nội dung)
 *
 * Chỉ chuyên đề có status "open" VÀ có dataFile mới cho học sinh làm bài.
 *
 * Tên các chuyên đề dưới đây đang để trống ("Chuyên đề XX") vì chờ giáo viên gửi nội dung.
 */
window.GRAMMAR_TOPICS = [
  {
    id: "grammar-01",
    title: "Chuyên đề 01 (DỮ LIỆU MẪU – CẦN THAY THẾ)",
    description: "Chuyên đề mẫu để thử giao diện làm bài. DỮ LIỆU MẪU – CẦN THAY THẾ.",
    status: "open",
    dataFile: "data/topics/grammar-01.js"
  },
  { id: "grammar-02", title: "Chuyên đề 02", description: "", status: "coming", dataFile: "" },
  { id: "grammar-03", title: "Chuyên đề 03", description: "", status: "coming", dataFile: "" },
  { id: "grammar-04", title: "Chuyên đề 04", description: "", status: "coming", dataFile: "" },
  { id: "grammar-05", title: "Chuyên đề 05", description: "", status: "coming", dataFile: "" },
  { id: "grammar-06", title: "Chuyên đề 06", description: "", status: "coming", dataFile: "" },
  { id: "grammar-07", title: "Chuyên đề 07", description: "", status: "coming", dataFile: "" },
  { id: "grammar-08", title: "Chuyên đề 08", description: "", status: "coming", dataFile: "" },
  { id: "grammar-09", title: "Chuyên đề 09", description: "", status: "coming", dataFile: "" },
  { id: "grammar-10", title: "Chuyên đề 10", description: "", status: "coming", dataFile: "" },
  { id: "grammar-11", title: "Chuyên đề 11", description: "", status: "coming", dataFile: "" },
  { id: "grammar-12", title: "Chuyên đề 12", description: "", status: "coming", dataFile: "" },
  { id: "grammar-13", title: "Chuyên đề 13", description: "", status: "coming", dataFile: "" },
  { id: "grammar-14", title: "Chuyên đề 14", description: "", status: "coming", dataFile: "" },
  { id: "grammar-15", title: "Chuyên đề 15", description: "", status: "coming", dataFile: "" },
  { id: "grammar-16", title: "Chuyên đề 16", description: "", status: "coming", dataFile: "" },
  { id: "grammar-17", title: "Chuyên đề 17", description: "", status: "coming", dataFile: "" },
  { id: "grammar-18", title: "Chuyên đề 18", description: "", status: "coming", dataFile: "" },
  { id: "grammar-19", title: "Chuyên đề 19", description: "", status: "coming", dataFile: "" },
  { id: "grammar-20", title: "Chuyên đề 20", description: "", status: "coming", dataFile: "" },
  { id: "grammar-21", title: "Chuyên đề 21", description: "", status: "coming", dataFile: "" },
  { id: "grammar-22", title: "Chuyên đề 22", description: "", status: "coming", dataFile: "" },
  { id: "grammar-23", title: "Chuyên đề 23", description: "", status: "coming", dataFile: "" },
  { id: "grammar-24", title: "Chuyên đề 24", description: "", status: "coming", dataFile: "" },
  { id: "grammar-25", title: "Chuyên đề 25", description: "", status: "coming", dataFile: "" }
];

/* Các khóa khác – hiển thị "Sắp ra mắt" trên trang chủ */
window.OTHER_COURSES = [
  { title: "Luyện đề TOEIC", description: "Bộ đề luyện thi TOEIC Listening & Reading.", status: "Sắp ra mắt" },
  { title: "Luyện đề IELTS", description: "Bộ đề luyện thi IELTS theo từng kỹ năng.", status: "Sắp ra mắt" },
  { title: "Các khóa khác", description: "Các khóa học và tài liệu bổ trợ khác.", status: "Upcoming soon" }
];
