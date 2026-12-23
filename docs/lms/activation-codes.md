# Mã kích hoạt

Mã có dạng `TB-XXXX-XXXX-XXXX-XXXX`. Bốn nhóm ký tự ngẫu nhiên lấy từ bộ sinh số an toàn của Postgres, không dùng các ký tự dễ nhầm 0, O, 1, I.

- Database chỉ lưu dấu vân tay SHA-256. Mã đầy đủ **chỉ hiện một lần** lúc tạo. Mất thì cấp mã mới.
- Mỗi mã dùng một lần, gắn với một học sinh hoặc giáo viên, kèm lớp và thời hạn học.
- Có thể khóa mã theo một email.
- Sau khi kích hoạt, học sinh đăng nhập bằng cùng tài khoản trên bao nhiêu thiết bị cũng được, không cần nhập lại mã.
- Nhập sai quá nhiều lần thì phải chờ.

| Việc | Ở đâu |
|---|---|
| Tạo cho một học sinh | Học sinh, mở hồ sơ, Tạo mã |
| Tạo cho cả danh sách | Nhập danh sách, hoặc Mã kích hoạt |
| Chép tin nhắn gửi học sinh | Hộp thoại hiện ngay sau khi tạo |
| Thu hồi, cấp lại | Mã kích hoạt. Mã đã dùng thì không thu hồi được, hãy khóa học sinh |
| Chuyển sang Gmail khác | Hồ sơ học sinh, Đổi tài khoản đăng nhập. Điểm và bài cũ giữ nguyên |
