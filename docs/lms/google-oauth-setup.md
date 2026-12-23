# Đăng nhập Google

Làm một lần, khoảng 15 phút, bằng tài khoản Google của thầy. Không gửi Client Secret cho ai, kể cả Claude.

1. Mở [Google Cloud Console](https://console.cloud.google.com/projectcreate), tạo project `Tran Bang English LMS`.
2. Vào [Google Auth Platform](https://console.cloud.google.com/auth/overview), bấm Get started.
   - App name: `Học tiếng Anh cùng thầy Trần Bằng`
   - User support email và Contact: email của thầy
   - Audience: **External**
3. Vào [Clients](https://console.cloud.google.com/auth/clients), Create client, loại **Web application**.
   - Authorized JavaScript origins: `https://banglearntocode.github.io`
   - Authorized redirect URIs: `https://doxlfaagtwpewdifkcas.supabase.co/auth/v1/callback`
4. Giữ cửa sổ có Client ID và Client Secret. Mở [Providers của Supabase](https://supabase.com/dashboard/project/doxlfaagtwpewdifkcas/auth/providers), chọn Google, bật lên, dán hai giá trị vào đó và lưu.
5. Vào [Audience](https://console.cloud.google.com/auth/audience), bấm **Publish app**. Nếu để Testing thì chỉ email trong danh sách thử mới đăng nhập được. Hệ thống chỉ xin tên, email và ảnh đại diện, là các quyền cơ bản.
6. Đặt Site URL và Redirect URL theo [supabase-setup.md](supabase-setup.md).

Kiểm tra: mở `https://banglearntocode.github.io/hoc-toeic-thay-tran-bang/dang-nhap.html?lms=thu` và đăng nhập.

| Báo lỗi | Cách xử lý |
|---|---|
| redirect_uri_mismatch | Địa chỉ ở bước 3 chưa đúng từng ký tự |
| access_blocked | App còn ở chế độ Testing, làm bước 5 |
| Đăng nhập xong về trang chủ | Thiếu `dang-nhap.html` trong Redirect URLs |
| disallowed_useragent | Mở trong Zalo hoặc Facebook. Mở bằng Chrome hoặc Safari |
