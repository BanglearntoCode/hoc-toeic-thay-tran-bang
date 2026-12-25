# Quay lại bản cũ

**Nhanh nhất, khoảng 2 phút.** Trên GitHub, mở `assets/js/lms/config.js`, bấm bút chì, đổi `ENABLED: true` thành `ENABLED: false`, commit. Website trở lại như trước, học sinh gõ tên và nộp thẳng vào Google Sheets. Trình duyệt có thể giữ bản cũ thêm khoảng 10 phút.

Bài đã nộp trong LMS vẫn an toàn trong Supabase. Bật lại là thấy đủ. Bài làm trong lúc tắt chỉ có ở Google Sheets, muốn đưa vào thì dùng Nhập điểm cũ.

**Gỡ hẳn mã nguồn.** Mở pull request trên GitHub, bấm Revert. Không xóa project Supabase cho tới khi đã sao lưu.

**Chỉ một phần gặp lỗi**

| Phần | Cách tắt |
|---|---|
| Google Sheets | Mục Google Sheets, Tắt. Bài vẫn được lưu |
| Claude chấm nháp | Mục Trợ lý AI, Tắt, hoặc thu hồi token |
| Khóa Ôn thi vào 10 | Xem [vao10.md](vao10.md#quay-lại-bản-cũ) |
| Email báo cáo | Mục Tự động hóa, Tắt, hoặc chạy `xoaLich` trong Apps Script |

Database chỉ sửa bằng migration mới. Không xóa bảng, không chạy lệnh reset trên project thật.
