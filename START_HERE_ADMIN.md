# Bắt đầu từ đây

Tài liệu cho thầy Bằng. Website hiện vẫn chạy như cũ. Hệ thống mới chỉ mở cho học sinh khi thầy làm xong mục 13.

## 1. Đã hoàn thành

- Mã nguồn: đăng nhập, mã kích hoạt, phân quyền, trang Admin, giáo viên, học sinh, giao bài, chấm trên máy chủ, chấm câu dịch, chữa Writing, xuất Word và PDF, đồng bộ Sheets, báo cáo, nhập danh sách và nhập điểm cũ.
- Kiểm thử với dữ liệu giả trên máy thử. Kết quả ở [testing-report.md](docs/lms/testing-report.md).

## 2. Dịch vụ đã kết nối

- GitHub: mã nguồn nằm trên nhánh `claude/project-thread-87722d`.
- Supabase: project `tranbang-english-lms` (Singapore, gói miễn phí) đã được tạo. **Database chưa được cài**, project đang trống.

## 3. Dịch vụ chưa kết nối

Google Login, Google Sheets, Google Drive, Gmail và lịch chấm của Claude. Facebook Login chưa cấu hình và không bắt buộc.

## 4. Các bước cần làm, theo thứ tự

| # | Việc | Hướng dẫn |
|---|---|---|
| 1 | Cài database và hàm máy chủ. Trả lời "tiếp tục" trong cuộc trò chuyện để Claude làm, hoặc tự chạy lệnh | [supabase-setup.md](docs/lms/supabase-setup.md) |
| 2 | Tạo Google OAuth client, dán vào Supabase | [google-oauth-setup.md](docs/lms/google-oauth-setup.md) |
| 3 | Đặt Site URL, Redirect URL, tắt nhà cung cấp Email | [supabase-setup.md](docs/lms/supabase-setup.md) |
| 4 | Xem và merge pull request. Website vẫn chạy như cũ sau khi merge | Mục 13 |
| 5 | Đăng nhập, nhận quyền Admin, bật xác thực hai lớp | Mục 7 |
| 6 | Nhập đề, audio và đáp án ngữ pháp | [course-migration.md](docs/lms/course-migration.md) |
| 7 | Tạo lớp, thêm học sinh thử, tạo mã | Mục 8 và 9 |
| 8 | Bật Sheets, Claude, báo cáo khi cần | Mục 10, 11, 12 |
| 9 | Mở cho học sinh | Mục 13 |

## 5. Link cấu hình

- [Project Supabase](https://supabase.com/dashboard/project/doxlfaagtwpewdifkcas)
- [Bật đăng nhập Google trong Supabase](https://supabase.com/dashboard/project/doxlfaagtwpewdifkcas/auth/providers)
- [Địa chỉ quay lại sau đăng nhập](https://supabase.com/dashboard/project/doxlfaagtwpewdifkcas/auth/url-configuration)
- [Google OAuth client](https://console.cloud.google.com/auth/clients)
- [Apps Script](https://script.google.com/home)
- [Lịch chạy của Claude](https://claude.ai/code)

## 6. Biến môi trường

Danh sách đầy đủ ở [environment-setup.md](docs/lms/environment-setup.md). Không dán secret key, Client Secret hay token vào khung chat hoặc GitHub.

## 7. Xác định Admin

Đăng nhập một lần bằng Gmail của thầy ở `dang-nhap.html?lms=thu`, rồi chạy hai câu SQL trong [admin-bootstrap.md](docs/lms/admin-bootstrap.md). Hệ thống chỉ cho phép một Admin.

## 8. Chạy thử

Sau khi merge, mở website với `?lms=thu` ở cuối địa chỉ, ví dụ:

`https://banglearntocode.github.io/hoc-toeic-thay-tran-bang/dang-nhap.html?lms=thu`

Chỉ trình duyệt đó dùng hệ thống mới. Học sinh khác không thấy gì thay đổi. Mở `?lms=tat` để trở lại bình thường.

## 9. Kiểm tra tài khoản học sinh

1. Trong trang quản lý, tạo một lớp thử, một học sinh thử và một mã kích hoạt.
2. Dùng Gmail khác, trong cửa sổ ẩn danh, mở `dang-nhap.html?lms=thu`, đăng nhập rồi nhập mã.
3. Làm và nộp một bài. Trang quản lý phải hiện bài nộp và điểm.
4. Khóa tài khoản thử. Học sinh đó phải mất quyền vào bài.

## 10. Kiểm tra Google Sheets

Làm theo [google-sheets-setup.md](docs/lms/google-sheets-setup.md). Một bài thử phải tạo đúng một dòng mới.

## 11. Bật Claude chấm nháp

Làm theo [SETUP_CLAUDE_AUTOMATION.md](SETUP_CLAUDE_AUTOMATION.md). Claude chỉ tạo bản nháp, thầy duyệt mới thành điểm.

## 12. Bật báo cáo

Làm theo [daily-reports.md](docs/lms/daily-reports.md). Phải tắt trợ lý báo cáo cũ trước, nếu không thầy sẽ nhận hai email mỗi sáng.

## 13. Mở cho học sinh

1. Xem xong [production-checklist.md](docs/lms/production-checklist.md).
2. Trên GitHub, mở `assets/js/lms/config.js`, đổi `ENABLED: false` thành `ENABLED: true`, commit vào `main`.
3. Gửi mã kích hoạt cho học sinh.

**Đề và đáp án hiện vẫn công khai.** GitHub Pages còn phục vụ các tệp gốc, và lịch sử Git vẫn giữ chúng. Hệ thống mới không tự che được phần này. Khi đã chạy ổn, thầy quyết định có gỡ khỏi bản công khai hay không. Những gì đã công khai thì coi như đã lộ.

## 14. Quay lại bản cũ

Đổi `ENABLED` về `false`. Bài đã nộp vẫn còn trong Supabase. Chi tiết ở [rollback-plan.md](docs/lms/rollback-plan.md).
