# Supabase

Project: `tranbang-english-lms`, mã `doxlfaagtwpewdifkcas`, vùng Singapore, gói miễn phí.

Database, danh mục và hai Edge Function đã được cài ngày 22/12/2026. Phần còn lại là mục Cấu hình trong bảng điều khiển.

Hai hàm trên project lấy mã dùng chung từ commit `2547fd2`. Khi sửa mã trong `supabase/functions`, phải deploy lại thì thay đổi mới có hiệu lực. Hàm `lms-bootstrap` là công cụ cài đặt đã tắt, có thể xóa.

- [Bảng điều khiển](https://supabase.com/dashboard/project/doxlfaagtwpewdifkcas)
- [SQL Editor](https://supabase.com/dashboard/project/doxlfaagtwpewdifkcas/sql/new)
- [Đăng nhập, nhà cung cấp](https://supabase.com/dashboard/project/doxlfaagtwpewdifkcas/auth/providers)
- [Địa chỉ quay lại](https://supabase.com/dashboard/project/doxlfaagtwpewdifkcas/auth/url-configuration)
- [Bí mật của Edge Function](https://supabase.com/dashboard/project/doxlfaagtwpewdifkcas/functions/secrets)
- [API Keys](https://supabase.com/dashboard/project/doxlfaagtwpewdifkcas/settings/api-keys)

## Cài database bằng dòng lệnh

Chỉ cần khi dựng lại từ đầu. Cần Node.js 20 trở lên.

```bash
npx supabase login
npx supabase link --project-ref doxlfaagtwpewdifkcas
npm run lms:migrate:dry-run     # xem trước, không ghi
npm run lms:migrate
npx supabase functions deploy submit
npx supabase functions deploy import-content
```

Sau đó dán nội dung `supabase/seed/catalog.sql` vào SQL Editor và chạy. Tệp này tạo danh mục khóa và bài, chạy lại được.

## Cấu hình trong bảng điều khiển

1. **URL Configuration.** Site URL: `https://banglearntocode.github.io/hoc-toeic-thay-tran-bang/`. Redirect URLs, thêm: `https://banglearntocode.github.io/hoc-toeic-thay-tran-bang/dang-nhap.html`.
2. **Providers.** Bật Google theo [google-oauth-setup.md](google-oauth-setup.md). Tắt Email, vì website không có form đăng ký bằng email.
3. **Bí mật của Edge Function** (khi muốn đồng bộ Sheets): xem [google-sheets-setup.md](google-sheets-setup.md).

## Giới hạn của gói miễn phí

Theo [bảng giá Supabase](https://supabase.com/pricing): database 500 MB, Storage 1 GB, tải ra 5 GB mỗi tháng cộng 5 GB từ bộ nhớ đệm, 500.000 lượt gọi Edge Function. Project tạm dừng sau 1 tuần không hoạt động và không có sao lưu tự động.

Audio và hình hiện nặng 767 MB, vừa đủ trong 1 GB. Điểm nghẽn là lượng tải ra: một đề IELTS Listening theo Section nặng khoảng 7,5 MB, nên 5 GB chỉ đủ khoảng 650 lượt nghe mỗi tháng. Một lớp 20 học sinh làm 8 bài nghe mỗi tuần đã gần chạm mức này. Theo dõi ở trang Usage trước khi mở cho mọi lớp. Hệ thống không tự nâng gói.
