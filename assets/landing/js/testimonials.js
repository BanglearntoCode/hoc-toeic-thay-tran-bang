/*
 * PHẢN HỒI HỌC VIÊN
 *
 * Chỉ những phản hồi có  verified: true  mới hiện công khai trên website.
 * Nếu không có phản hồi nào verified, cả mục "Phản hồi học viên" sẽ tự ẩn.
 *
 * Thêm phản hồi mới: sao chép một khối { ... } bên dưới và sửa nội dung.
 *   - photo: đường dẫn ảnh trong assets/img/ (để "" nếu không có ảnh, trang sẽ hiện chữ cái đầu của tên)
 *   - verified: false để ẩn tạm một phản hồi; xem trước phản hồi bị ẩn bằng đuôi ?xem-mau=1
 */
window.TESTIMONIALS = [
  {
    verified: true,
    name: "Nguyễn Hải Đăng",
    school: "ĐH Hàng hải Việt Nam",
    result: "TOEIC 720",
    goal: "",
    photo: "",
    quote:
      "Trước đây em khá ngại phần nghe. Sau khóa học, em biết cách nhận diện từ khóa và phân bổ thời gian làm bài tốt hơn.",
  },
  {
    verified: true,
    name: "Phạm Ngọc Linh",
    school: "ĐH Y Dược Hải Phòng",
    result: "IELTS 6.5",
    goal: "",
    photo: "",
    quote:
      "Lộ trình học giúp em biết mình cần cải thiện kỹ năng nào. Thầy chữa bài khá kỹ nên em hiểu lỗi và tự sửa được tốt hơn.",
  },
  {
    verified: true,
    name: "Trần Minh Quân",
    school: "ĐH Hàng hải Việt Nam",
    result: "TOEIC 750",
    goal: "",
    photo: "",
    quote:
      "Các buổi học có hệ thống, bài tập bám sát mục tiêu. Em tiến bộ rõ ở phần đọc và tự tin hơn khi làm đề.",
  },
  {
    verified: true,
    name: "Đỗ Thu Hà",
    school: "ĐH Y Dược Hải Phòng",
    result: "IELTS 6.5",
    goal: "",
    photo: "",
    quote:
      "Em thích cách thầy giải thích dễ hiểu và có ví dụ cụ thể. Nhờ luyện tập đều, em đỡ lúng túng hơn khi làm bài.",
  },
  {
    verified: true,
    name: "Vũ Hoàng Nam",
    school: "ĐH Hàng hải Việt Nam",
    result: "TOEIC 705",
    goal: "",
    photo: "",
    quote:
      "Khóa học giúp em xây lại cách học từ vựng và luyện đề có kế hoạch. Em biết cách xem lại câu sai thay vì chỉ làm thật nhiều đề.",
  },
];
