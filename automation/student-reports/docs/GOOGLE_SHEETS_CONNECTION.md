# Kết nối spreadsheet kết quả học sinh (chỉ đọc)

Hệ thống chỉ **đọc** spreadsheet kết quả mà website đang ghi vào. Không ghi, không thêm cột, không đổi tên tab, không đụng project Apps Script của website, Web App URL hay trigger hiện có.

## 1. Lấy ID

URL dạng `https://docs.google.com/spreadsheets/d/<ID>/edit…` → chép `<ID>` vào CONFIG `SOURCE_SPREADSHEET_ID`.
ID chỉ nằm trong bảng tính quản trị của thầy, **không** nằm trong mã nguồn hay GitHub.

Tài khoản chạy script phải có quyền **xem** spreadsheet đó (thường là chính chủ).

## 2. Các tab nguồn đã cấu hình sẵn (tab SOURCE_MAPPING)

| mapping | Tab nguồn | Nội dung | Cột chính |
|---|---|---|---|
| `M_TONG_HOP` | `TONG_HOP` | Khóa 25 chuyên đề, khóa 12 thì | Thời gian nộp, Họ và tên học sinh, Lớp, Mã chuyên đề, Điểm tạm tính (câu chấm tự động) "c/t", Mã câu sai, Mã khóa học |
| `M_TOEIC` | `TOEIC GEN 1…5` | Luyện đề TOEIC | Thời điểm nộp bài, Họ và tên, Đề đã làm ("Part 3 - Test 05"), Số câu đúng "c/t", Các câu sai |
| `M_IELTS` | `K1…K5` | IELTS Reading/Listening + Writing | Thời điểm nộp, Học sinh, Kỹ năng, Mã đề/bài, Đúng, Tổng, Chế độ, Mã lần nộp; Writing: Task, Chủ đề, Bài viết… |
| `M_LISTENING` | `LISTENING A1-B2` | Luyện nghe | Thời điểm nộp, Học sinh, Lớp, Trình độ, Mã bài, Đúng, Tổng |

Tên cột lấy đúng theo mã website hiện tại (`apps-script/Code.gs`, `Toeic.gs`, `Ielts.gs`, `IeltsWriting.gs`, `ListeningA1B2.gs`).

## 3. Kiểm tra với sheet thật

1. Menu → **Kiểm tra kết nối**: mở được spreadsheet, số dòng mỗi tab (không in tên học sinh ra log).
2. Menu → **Kiểm tra cấu trúc sheet nguồn** (`inspectSourceSpreadsheet`): tạo tab `SCHEMA_INSPECTION` liệt kê mọi tab, tiêu đề cột, kiểu dữ liệu đoán được; đề xuất mapping mới dạng `P_<tab>` với `enabled = FALSE`.
3. `validateSourceMapping`: báo cột bắt buộc nào bị thiếu.

Nếu một cột bị đổi tên: sửa `field_map_json` của mapping tương ứng (chỉ đổi phần tên cột bên phải). Nếu thêm khóa học mới ở tab mới: dùng đề xuất `P_…`, đặt `profile = GENERIC`, khai báo `_course_id`, `_course_name`, `_skill` trong `field_map_json`, rồi `enabled = TRUE`.

## 4. Quy tắc an toàn khi đọc

- Tab thiếu → cảnh báo, các tab khác vẫn chạy.
- Thiếu cột bắt buộc hoặc lỗi đọc → **tác vụ báo cáo FAILED và thử lại**, không tạo PDF kết luận "cả lớp chưa nộp".
- Ô điểm "8/10" mà Google Sheets tự đổi thành ngày → khôi phục theo locale của spreadsheet.
- Ô trống không bị coi là 0 điểm; tổng số câu = 0 → "ĐÃ NỘP – CHƯA CHẤM".
- Bài nộp trùng (cùng mã lần nộp) chỉ tính một lần.
- Nội dung do học sinh nhập luôn được escape khi đưa vào PDF/email; khi ghi vào bảng tính quản trị, chuỗi bắt đầu bằng `= + - @` được chặn công thức.
