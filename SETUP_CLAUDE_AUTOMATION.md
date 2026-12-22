# Cho Claude chấm nháp theo lịch

Làm phần này sau khi website đã chạy ổn với học sinh thử. Không bắt buộc: không có Claude thì thầy và giáo viên vẫn chấm bình thường.

Claude chỉ ghi bản nháp. Thầy duyệt thì mới thành điểm.

## Cần biết trước

- Dùng tính năng Routines của Claude Code, có trong gói Pro và đang ở giai đoạn thử nghiệm, xem [tài liệu của Anthropic](https://code.claude.com/docs/en/routines). Mỗi lần chạy tính vào hạn mức sử dụng của gói.
- Gói Pro không bao gồm Claude API. Hướng dẫn này không dùng API.
- Bài viết của học sinh được gửi tới Claude, không kèm tên, lớp hay email. Học sinh vẫn có thể tự viết tên mình trong bài.

## Các bước

1. **Tạo token.** Trang quản lý, mục Tự động hóa, Tạo token, chọn "Chấm nháp (Claude)". Token chỉ hiện một lần.
2. **Tạo môi trường.** Mở [claude.ai/code](https://claude.ai/code), tạo môi trường mới tên `LMS chấm bài`.
   - Mạng: cho phép thêm `doxlfaagtwpewdifkcas.supabase.co`.
   - Biến môi trường:

   ```
   LMS_URL=https://doxlfaagtwpewdifkcas.supabase.co
   LMS_KEY=sb_publishable_9COsR2ujxT39DnShobdy5g_SBjfCmMu
   LMS_TOKEN=token vừa tạo
   ```

   Nếu môi trường có mục riêng cho giá trị bí mật thì đặt `LMS_TOKEN` ở đó. Không dán token vào khung chat.
3. **Bật chấm nháp.** Trang quản lý, mục Trợ lý AI, bấm Bật. Đọc qua tiêu chí chấm và sửa nếu cần.
4. **Tạo routine.** Mục Routines, New routine.
   - Repository: `hoc-toeic-thay-tran-bang`. Môi trường: `LMS chấm bài`.
   - Hướng dẫn: dán phần dưới đường kẻ trong `automation/prompts/MASTER_DAILY_AUTOMATION.md`.
   - Lịch: hằng ngày lúc 4 giờ 40 sáng giờ Việt Nam. Nếu ô lịch dùng cron theo UTC thì là `40 21 * * *`.
5. **Chạy thử.** Nộp một bài dịch và một bài Writing bằng học sinh thử, rồi bấm Run now. Xem mục Bài chờ duyệt: bản nháp phải có đủ câu và nhận xét hợp lý.
6. Đọc kỹ từng bản nháp trong tuần đầu. Chưa ưng thì sửa tiêu chí ở mục Trợ lý AI.

## Khi có trục trặc

| Hiện tượng | Cách xử lý |
|---|---|
| "Chấm nháp tự động đang tắt" | Bật ở bước 3 |
| Không kết nối được Supabase | Thiếu tên miền trong phần Mạng ở bước 2 |
| Token không hợp lệ | Token hết hạn hoặc bị thu hồi, tạo token mới |
| Bài ở trạng thái Lỗi | Mục Trợ lý AI, bấm Thử lại, hoặc chấm tay |
| Hết hạn mức | Bài tự về hàng chờ, lần chạy sau làm tiếp |

Dừng hẳn: tắt routine, tắt ở mục Trợ lý AI và thu hồi token.

Phần này mới được kiểm thử với dữ liệu giả, chưa chạy trên tài khoản Claude của thầy.
