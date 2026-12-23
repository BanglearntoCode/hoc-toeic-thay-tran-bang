# Google Sheets

Bài nộp chính thức nằm trong Supabase. Sheets là bản sao để các báo cáo cũ tiếp tục chạy. Hệ thống gửi **đúng định dạng cũ** tới Apps Script đang dùng, nên không phải sửa gì trong Apps Script hay trong Sheet.

## Bật đồng bộ

Địa chỉ Apps Script đã có sẵn trong hàm `submit`. Chỉ cần đặt `SHEET_ENDPOINT` trong [bí mật của Edge Function](https://supabase.com/dashboard/project/doxlfaagtwpewdifkcas/functions/secrets) khi đổi sang địa chỉ khác.

1. Trang quản lý, mở lớp và điền "Tên lớp trong Google Sheets" đúng tên trong Sheet, ví dụ `IELTS K1`.
2. Mục **Đồng bộ Google Sheets**, bấm Bật.
3. Nộp một bài thử bằng học sinh thử. Bảng phải hiện "Đã gửi" và Sheet có đúng một dòng mới. Dòng này là dữ liệu thử, thầy tự xóa trong Sheet.

## Khi có lỗi

- Mỗi bài thử gửi tối đa 6 lần, cách nhau lâu dần. Lần thử lại chạy khi có người nộp bài tiếp theo hoặc khi thầy bấm Gửi lại.
- Mã bài nộp giữ nguyên ở mọi lần gửi nên Apps Script nhận ra bài trùng.
- Bài nộp lúc đồng bộ đang tắt có trạng thái "Chưa gửi" và chỉ gửi khi thầy bấm.
- Lỗi "lớp không hợp lệ": tên lớp không nằm trong danh sách của Apps Script. Điền tên đúng ở ô "Tên lớp trong Google Sheets" của lớp rồi bấm Gửi lại. Mỗi lần gửi đều lấy tên lớp mới nhất.
- Lỗi "Yêu cầu không hợp lệ" ở bài Full Test: Apps Script đang chạy là bản cũ, chưa có phần nhận Full Test. Cập nhật theo [hướng dẫn Full Test](../HUONG-DAN-IELTS-READING-FULL-TEST.md).

Phần này mới kiểm thử với Apps Script giả lập, chưa ghi vào Sheet thật.
