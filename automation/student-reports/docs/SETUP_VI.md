# Cài đặt từng bước (tài khoản Google của thầy)

Thời gian: khoảng 30–45 phút. Không cần sửa project Apps Script đang chạy website.

## A. Tạo project

1. Mở Google Sheets → tạo bảng tính trống, đặt tên **TRẦN BẰNG – STUDENT REPORT MANAGEMENT**.
2. Trong bảng tính đó: **Tiện ích mở rộng → Apps Script**. (Gắn project vào bảng tính này để có menu. Google chỉ cho script gắn với file tạo menu.)
3. Đặt tên project: `TRAN_BANG_STUDENT_REPORTS`.
4. Xóa nội dung `Code.gs`, dán toàn bộ `dist/StudentReports_AllInOne.gs`, bấm **Lưu**.
5. **Cài đặt dự án** (bánh răng) → bật *Hiển thị tệp kê khai "appsscript.json"*. Mở `appsscript.json`, thay bằng nội dung `dist/appsscript.json`, Lưu.
   (Múi giờ phải là `Asia/Ho_Chi_Minh`.)

> Muốn dùng project độc lập (không gắn bảng tính) cũng được: `setupReportingSystem()` sẽ tự tạo bảng tính quản trị, nhưng **không có menu** – các hàm chạy trong trình soạn thảo.

## B. Khởi tạo

6. Trong trình soạn thảo chọn hàm `setupReportingSystem` → **Chạy**.
7. Google hỏi quyền → chọn tài khoản của thầy → *Advanced* → *Go to TRAN_BANG_STUDENT_REPORTS* → **Allow**.
   Quyền cần: đọc/ghi Sheets (đọc sheet nguồn, ghi bảng tính quản trị), Drive (lưu PDF/DOCX), gửi email, trigger, gọi URL (đọc danh sách đề công khai, đọc kết quả Claude).
8. Kết quả: 18 tab trong bảng tính quản trị, thư mục `TRAN_BANG_REPORTS` trong Drive (riêng tư), CONFIG đã có giá trị mặc định an toàn.
9. Tải lại bảng tính → menu **TRẦN BẰNG – REPORTS** xuất hiện.

## C. Kết nối dữ liệu

10. Tab **CONFIG** → `SOURCE_SPREADSHEET_ID` = ID spreadsheet kết quả học sinh (chuỗi giữa `/d/` và `/edit` trong URL).
11. `REPORT_EMAIL` = email nhận báo cáo (đã tự điền email tài khoản đang chạy; chỉ một địa chỉ).
12. Menu → **Kiểm tra kết nối** (`testSourceConnection`).
13. Menu → **Kiểm tra cấu trúc sheet nguồn** (`inspectSourceSpreadsheet`): xem tab `SCHEMA_INSPECTION`, đối chiếu tab `SOURCE_MAPPING`. Chi tiết: `GOOGLE_SHEETS_CONNECTION.md`.

## D. Danh sách học sinh

14. Upload `Danh sách học sinh (1).xlsx` lên Drive → mở → **Tệp → Lưu dưới dạng Google Trang tính**.
15. Dán ID bản Google Sheets đó vào `ROSTER_SPREADSHEET_ID`.
16. Menu → **Cập nhật danh sách lớp (import)**. Xem `IMPORT_STUDENTS.md`.
17. Kiểm tra tab **STUDENTS**, **STUDENT_REVIEW**. Sửa tay nếu cần.
18. Tab **CLASSES**: kiểm tra từng lớp, đặt `roster_confirmed = TRUE` khi danh sách đã đúng. TOEIC GEN 1 giữ `SUBMISSIONS_ONLY`.
19. (Tùy chọn) Tab **ASSIGNMENTS**: nhập bài bắt buộc (lớp, khóa, mã đề, hạn nộp) để có trạng thái "CHƯA HOÀN THÀNH".

## E. Chạy thử (không gửi email)

20. Chạy `runAllTests` → xem *Nhật ký thực thi*: phải là `40/40 đạt`.
21. Chạy `testPdfGeneration` và `testDocxGeneration` → mở thư mục `TRAN_BANG_REPORTS/TEMP/TEST`, xem các PDF/DOCX giả.
22. Menu → **Tạo báo cáo ngày** (với `DRY_RUN = TRUE` file vào `TEMP/DRY_RUN`). Mở PDF, đối chiếu với sheet nguồn.
23. Làm tương tự với báo cáo tuần, tháng (điền `MANUAL_REPORT_DATE` nếu muốn chạy cho ngày khác).

## F. Bật tự động

24. Chạy `installReportTriggers` (tạo **một** trigger mỗi phút `reportScheduler`; không đụng trigger khác).
25. Theo dõi 1–2 ngày với `DRY_RUN = TRUE`: tab `REPORT_QUEUE`, `REPORT_LOG`, `ERROR_LOG`.
26. Chạy `testEmailDelivery` (gửi một email thử tới `REPORT_EMAIL`, chỉ khi `EMAIL_ENABLED = TRUE`).
27. Khi đã ổn: `DRY_RUN = FALSE`, `EMAIL_ENABLED = TRUE`.

## G. Claude (tùy chọn)

28. Writing và nhận xét tuần/tháng bằng Claude: làm theo `CLAUDE_PRO_SETUP.md`, sau đó `AI_ENABLED = TRUE`, `AI_MODE = DRIVE_EXCHANGE`.
29. Khi Claude không chạy, báo cáo vẫn gửi đúng giờ với nhận xét theo quy tắc; bài Writing ở trạng thái chờ, không bị bịa nhận xét.

## H. Dừng hệ thống

30. Chạy `removeReportTriggers` (chỉ xóa trigger `reportScheduler` của project này) hoặc đặt `EMAIL_ENABLED = FALSE`.

## Lưu ý

- Sửa CONFIG có hiệu lực tối đa sau 10 phút (bộ nhớ đệm), hoặc ngay khi chạy một hàm từ menu.
- Không chia sẻ thư mục `TRAN_BANG_REPORTS` công khai. Hệ thống không tạo Web App, không có `doGet/doPost`.
- Giờ chạy là gần đúng: trigger mỗi phút của Apps Script có thể chậm vài phút; email không bao giờ gửi **sớm** hơn giờ đặt.
