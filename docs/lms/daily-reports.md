# Báo cáo ngày, tuần, file Word và email

Mã nằm ở `automation/lms-reports/`. Không cần AI và không cần bật máy tính. Mới kiểm thử với Drive và Gmail giả lập.

## Cài đặt

1. Trang quản lý, mục **Tự động hóa**: đặt email nhận báo cáo, tạo token "Báo cáo".
2. Mở [script.google.com](https://script.google.com/home/projects/create), tạo dự án **mới** tên `LMS Báo cáo`. Không dán vào dự án đang nhận điểm.
3. Project Settings, bật hiện `appsscript.json`. Dán nội dung ba tệp `appsscript.json`, `LmsReports.gs`, `LmsDocx.gs`.
4. Project Settings, Script Properties:

| Tên | Giá trị |
|---|---|
| `LMS_URL` | `https://doxlfaagtwpewdifkcas.supabase.co` |
| `LMS_KEY` | publishable key, có sẵn trong `assets/js/lms/config.js` |
| `LMS_TOKEN` | token vừa tạo |
| `LMS_SITE` | `https://banglearntocode.github.io/hoc-toeic-thay-tran-bang/` |

5. Chạy lần lượt: `kiemTraKetNoi`, `chayThu` (PDF vào thư mục XEM THỬ), `guiEmailThu` (gửi cho chính tài khoản đang chạy).
6. Xem PDF. Ổn thì chạy `taoLich`.
7. **Tắt trợ lý báo cáo cũ** trước: mở dự án cũ, chạy `removeReportTriggers`. Rồi về mục Tự động hóa, bật email. Bỏ bước này thì mỗi sáng thầy nhận hai email.

## Lịch và khoảng thời gian

- Báo cáo ngày khoảng 6 giờ 15: tính từ 06:00 hôm trước đến trước 06:00 hôm nay.
- Báo cáo tuần khoảng 8 giờ 15 Chủ nhật: 7 ngày, kết thúc lúc 06:00 Chủ nhật.
- File Word: mỗi giờ, cho bài đã duyệt.

Google có thể chạy lệch khoảng 15 phút. Lịch bắt đầu sau 6 giờ để không sót bài nộp sát giờ.

Mỗi lớp một PDF, liệt kê cả người chưa nộp. Bài chưa chấm ghi "Chờ chấm". Writing không nằm trong PDF. Mỗi kỳ chỉ chạy một lần, lỗi thì kỳ đó được phép chạy lại. PDF gửi kèm khi tổng dưới 15 MB, nhiều hơn thì chỉ có liên kết Drive.

Số trang ở chân PDF phụ thuộc bộ chuyển đổi của Google, cần xem ở bước 6. Muốn PDF chắc chắn có số trang thì dùng nút In hoặc lưu PDF ở mục Báo cáo lớp.
