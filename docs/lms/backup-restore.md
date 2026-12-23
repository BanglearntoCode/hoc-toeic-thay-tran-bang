# Sao lưu và khôi phục

Gói miễn phí của Supabase **không có sao lưu tự động**. Nên sao lưu mỗi tuần và trước mỗi lần thay đổi lớn.

```bash
npx supabase login
npx supabase link --project-ref doxlfaagtwpewdifkcas
npx supabase db dump -f sao-luu-cau-truc.sql
npx supabase db dump -f sao-luu-du-lieu.sql --data-only --use-copy
```

Hai tệp này chứa dữ liệu học sinh. Cất ở nơi riêng tư, không đưa vào thư mục dự án. Lệnh cần Docker trên máy.

Cách không cần dòng lệnh: trang quản lý, Bảng điểm và Học sinh, Xuất Excel.

**Khôi phục**: tạo project mới, chạy hai tệp theo thứ tự cấu trúc rồi dữ liệu bằng `psql`, triển khai Edge Function, đặt lại Providers và URL, rồi đổi `SUPABASE_URL` và `SUPABASE_KEY` trong `config.js`. Không khôi phục đè lên project đang chạy. Quy trình này chưa được chạy thử trên project thật.

Audio và đề không cần sao lưu riêng vì bản gốc còn trong Git.
