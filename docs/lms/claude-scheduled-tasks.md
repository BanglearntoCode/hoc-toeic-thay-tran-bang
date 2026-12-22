# Claude chấm nháp theo lịch

Hướng dẫn từng bước: [SETUP_CLAUDE_AUTOMATION.md](../../SETUP_CLAUDE_AUTOMATION.md). Trang này nói cách nó hoạt động.

| Provider | Trạng thái | Chi phí |
|---|---|---|
| Giáo viên chấm tay | Dùng được, là mặc định | Không |
| Claude theo lịch (Routines) | Mã đã xong, chưa chạy trên tài khoản thật | Tính vào hạn mức gói Claude |
| Claude API | Mã đã xong, mới thử với máy chủ giả | Tính tiền riêng, gói Pro không bao gồm |
| Mock | Chỉ để kiểm thử, kết quả ghi rõ là dữ liệu giả | Không |

Vòng đời một bài: `pending`, `processing`, `draft_ready`, rồi giáo viên đưa sang `approved` và `returned`. Lỗi thì `retry_scheduled`, quá 3 lần thì `failed`.

- Nhận bài có khóa 30 phút. Hai lịch chạy cùng lúc không nhận trùng.
- Hết hạn mức giữa chừng: bài được trả lại hàng chờ, không tính là lỗi. Nếu tiến trình chết hẳn, khóa hết hạn và lần sau nhận lại.
- Bài làm được gửi đi không kèm tên, mã, lớp hay email.
- Token chỉ gọi được hàm nhận việc và lưu nháp. Thu hồi ở mục Tự động hóa có hiệu lực ngay.
- Gói Claude không trả về số token nên trang quản lý không hiện chi phí.
