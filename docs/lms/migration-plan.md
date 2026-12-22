# Kế hoạch chuyển đổi

| Bước | Việc | Ảnh hưởng tới học sinh | Quay lại |
|---|---|---|---|
| 1 | Cài database, Edge Function vào project mới | Không | Không cần, website chưa dùng tới |
| 2 | Nhập đề, đáp án, audio vào Supabase | Không, tệp gốc giữ nguyên | Xóa bản ghi trong Supabase |
| 3 | Thầy đăng nhập ở chế độ thử (`?lms=thu`), tạo lớp và một học sinh thử | Không, chỉ trình duyệt của thầy thay đổi | Mở `?lms=tat` |
| 4 | Một lớp nhỏ dùng thử bằng cùng đường dẫn `?lms=thu` | Chỉ lớp thử | Gửi `?lms=tat` cho lớp |
| 5 | Phát mã cho mọi lớp | Chưa | Thu hồi mã |
| 6 | Đổi `ENABLED: true` | Tất cả phải đăng nhập | Đổi lại `false` |
| 7 | Gỡ đề và đáp án khỏi bản công khai | Không | Khôi phục từ Git |

Bước 7 chỉ làm sau khi bước 6 chạy ổn định, `npm run lms:verify` báo khớp hoàn toàn và thầy đồng ý. Cho tới lúc đó, người biết đường dẫn trực tiếp vẫn tải được tệp đề trên GitHub Pages. Gỡ tệp cũng không xóa được những gì đã công khai trong lịch sử Git trước đây.

Lịch sử trên máy của học sinh (localStorage) không tự nhập vào hệ thống vì không xác minh được là của ai. Điểm cũ lấy từ Google Sheets, xem [legacy-scores-import.md](legacy-scores-import.md).
