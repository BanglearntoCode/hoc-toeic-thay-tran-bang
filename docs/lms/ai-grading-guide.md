# Quy tắc chấm nháp bằng AI

Prompt ở `automation/prompts/`, khuôn kết quả ở `automation/schemas/`.

**Tiêu chí chấm** nằm trong database, sửa ở mục Trợ lý AI. Mỗi lần lưu tạo phiên bản mới, bản nháp ghi lại phiên bản đã dùng. Hệ thống có sẵn tiêu chí mặc định cho câu dịch, Task 1 và Task 2.

Kết quả bị từ chối nếu:

- Thiếu câu, thừa câu, hoặc điểm khác 0, 0.25, 0.5, 0.75, 1.
- Trích dẫn trong bài Writing không khớp nguyên văn bài gốc.
- Band không theo bước 0.5, hoặc band tổng không khớp bốn tiêu chí.

Điều AI không làm được: đổi điểm chính thức, trả bài, thêm vào kho đáp án, đọc tên học sinh, gửi email.

Bài làm được coi là dữ liệu không tin cậy. Prompt dặn không làm theo yêu cầu nằm trong bài. Dù mô hình bị lừa, kết quả vẫn chỉ là nháp chờ duyệt.

Câu trùng với kho đáp án đã duyệt được chấm bằng mã lệnh, không gọi AI. Duyệt càng nhiều câu đúng vào kho thì càng ít phải gọi.

Writing Task 1 cần đọc được hình của đề. Không có hình thì bài báo lỗi để thầy chữa tay. Hiện website mới mở Task 2.
