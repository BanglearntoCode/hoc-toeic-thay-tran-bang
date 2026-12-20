# Import danh sách học sinh

Nguồn: file `Danh sách học sinh (1).xlsx` của thầy. File này **không** có trong repository và không được đưa lên GitHub.

## 1. Chuẩn bị

1. Upload file lên Google Drive → mở → **Tệp → Lưu dưới dạng Google Trang tính**.
2. Chép ID bản Google Sheets vào CONFIG `ROSTER_SPREADSHEET_ID`.
3. Menu → **Cập nhật danh sách lớp (import)** (`importStudents`).

## 2. Hệ thống đọc gì

| Tên sheet | Cách xử lý |
|---|---|
| `K1`, `K2`, … hoặc `Lớp K3` | Lớp IELTS → `IELTS_K1`, … |
| `TOEIC GEN 2`, … | Lớp TOEIC → `TOEIC_GEN_2`, … |
| `IELTS` (tổng hợp) | Chỉ dùng để **đối chiếu** với từng sheet lớp; chênh lệch → `STUDENT_REVIEW`, không tự quyết |
| `1-1`, `Kèm riêng`, `IELTS <tên>` | Tạo lớp mới ở trạng thái `active = FALSE`, chờ thầy duyệt |
| `Đang tư vấn` | **Bỏ qua** (chưa nhập học) |
| Sheet khác | Bỏ qua, ghi lý do |

Cột được đọc (nhận diện theo tiêu đề): họ tên, mã học sinh, trạng thái học, ngày vào học, lớp.
Cột **không bao giờ đọc**: học phí, số điện thoại, phụ huynh, người giới thiệu, Zalo/Facebook, email, địa chỉ, CCCD, ngày sinh, ghi chú, trao đổi, thanh toán.

## 3. Kết quả

- Tab `STUDENTS`: thêm học sinh mới (mã `HS-<mã>` nếu file có mã, nếu không `<lớp>-001`…), giữ thứ tự trong file. Chạy lại không tạo trùng.
- Tab `STUDENT_REVIEW`: tên trùng trong lớp, tên lệch giữa sheet tổng hợp và sheet lớp, sheet không nhận diện được.
- Trạng thái không rõ ràng → vẫn `active = TRUE` nhưng ghi vào review.

## 4. Sau khi import

1. Xem `STUDENT_REVIEW`, sửa trực tiếp `STUDENTS` nếu cần (đổi tên, `active`, `end_date` khi học sinh nghỉ).
2. Tên học sinh gõ trên web khác tên trong danh sách (viết tắt, thiếu chữ…): thêm dòng vào `STUDENT_ALIASES` (`student_id`, tên đã gõ) và đặt `verified = TRUE`. Chỉ alias đã xác minh mới được dùng.
3. `CLASSES`: đặt `roster_confirmed = TRUE` cho lớp đã kiểm tra. Lớp chưa xác nhận vẫn có báo cáo nhưng PDF ghi cảnh báo.
4. **TOEIC GEN 1** giữ `roster_mode = SUBMISSIONS_ONLY` cho tới khi có danh sách chính thức; báo cáo dựa trên học sinh đã nộp, không có mục "chưa nộp".
5. Menu → **Đồng bộ dữ liệu (đối chiếu tên học sinh)** (`reviewStudentMappings`): liệt kê tên đã nộp bài nhưng không ghép được, kèm gợi ý tên gần giống.
