# Xử lý sự cố

Xem trước: menu → **Trạng thái hệ thống** (`getSystemStatus`), tab `ERROR_LOG`, `REPORT_QUEUE`, `WRITING_QUEUE`.

| Hiện tượng | Nguyên nhân thường gặp | Cách xử lý |
|---|---|---|
| Không thấy menu | Project không gắn với bảng tính quản trị | Mở Apps Script từ **Tiện ích mở rộng** của chính bảng tính quản trị, hoặc chạy hàm trong trình soạn thảo |
| `NOT_SETUP` | Chưa chạy setup | Chạy `setupReportingSystem` |
| `SOURCE_INCOMPLETE` | Sai `SOURCE_SPREADSHEET_ID`, mất quyền, thiếu cột | `testSourceConnection`, `validateSourceMapping`; sửa `field_map_json`. Tác vụ tự thử lại (tối đa `MAX_RETRY`) |
| Cả lớp "CHƯA NỘP BÀI" bất thường | Tên lớp trong sheet nguồn không khớp `CLASSES.source_labels`; học sinh gõ tên khác | Thêm nhãn vào `source_labels` (phân cách `\|`); thêm alias đã xác minh |
| Học sinh ở mục "NGOÀI DANH SÁCH CẦN XÁC MINH" | Tên gõ sai/khác | `reviewStudentMappings` → thêm `STUDENT_ALIASES` với `verified = TRUE` |
| Không nhận email | `DRY_RUN = TRUE` hoặc `EMAIL_ENABLED = FALSE` (mặc định) | Đổi sau khi đã kiểm tra; `testEmailDelivery` |
| `EMAIL_QUOTA` | Hết quota Gmail trong ngày | Tự gửi ở lần sau; giảm số file/email |
| `EMAIL_NEEDS_REVIEW` | Lần gửi trước bị gián đoạn giữa chừng | Kiểm tra hộp thư. Đã nhận: chạy `markStuckEmailsAsSent`. Chưa nhận: chạy `allowResendStuckEmails` rồi `sendPendingReports` (hệ thống không tự gửi lại để tránh gửi trùng) |
| Báo cáo trễ | Trigger chậm, hàng đợi lớn | Email cảnh báo khi trễ quá `DELAY_ALERT_MINUTES`. Chạy tay `processReportQueue`, `sendPendingReports` |
| Tác vụ `FAILED` | Lỗi tạm thời Drive/Sheets | `retryFailedReports` |
| Cần tạo lại báo cáo | Sửa dữ liệu nguồn/danh sách | Đặt `MANUAL_REPORT_DATE` rồi chạy `regenerateDailyReport` / `regenerateWeeklyReport` / `regenerateMonthlyReport` (email mới có hậu tố `_R1`) |
| Writing đứng ở `PROCESSING` | Routine chưa chạy/lỗi/hết hạn mức | Xem `CLAUDE_PRO_SETUP.md` mục 4–5; dùng `MANUAL` |
| Writing `NEEDS_REVIEW` | Thiếu bài, không tìm thấy đề, kết quả AI không đạt kiểm tra, bài bị sửa sau khi gửi | Đọc `error_message`; đánh dấu cột `regenerate = TRUE` ở dòng đó rồi chạy `regenerateWritingFeedback` |
| PDF thiếu nhận xét Claude | Chưa có `RESULT_…` lúc tạo PDF | Bình thường: dùng nhận xét theo quy tắc. Có thể `regenerateWeeklyReport` sau khi có kết quả |
| `Exceeded maximum execution time` | Quá 6 phút | Hệ thống chia lô (`BATCH_SIZE`, `BATCH_TIME_LIMIT_SECONDS`); lượt sau tự chạy tiếp |
| "Lỗi chưa xử lý" còn đếm lỗi cũ đã khắc phục | Cột `resolved` của ERROR_LOG chưa đánh dấu | Menu → **Đánh dấu mọi lỗi cũ là đã xử lý** (`markAllErrorsResolved`) hoặc gõ TRUE vào cột `resolved` |
| Muốn dừng toàn bộ | | `removeReportTriggers` |

Giới hạn Google cần biết: thời gian chạy tối đa 6 phút/lần; tổng thời gian trigger/ngày và quota email/ngày theo loại tài khoản; trigger mỗi phút có thể chậm vài phút. Hệ thống không bao giờ gửi **trước** giờ đặt.
