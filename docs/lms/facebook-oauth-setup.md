# Đăng nhập Facebook

Đang tắt. Nút Facebook chỉ hiện khi `FACEBOOK: true` trong `assets/js/lms/config.js`. Phần này chưa được thử với Facebook thật.

1. Tạo ứng dụng ở [Meta for Developers](https://developers.facebook.com/apps), thêm Facebook Login.
2. Valid OAuth Redirect URIs: `https://doxlfaagtwpewdifkcas.supabase.co/auth/v1/callback`.
3. Quyền cần: `public_profile` và `email`. Meta có thể yêu cầu xét duyệt ứng dụng trước khi người ngoài đăng nhập được.
4. Dán App ID và App Secret vào mục Facebook ở [Providers của Supabase](https://supabase.com/dashboard/project/doxlfaagtwpewdifkcas/auth/providers).
5. Thử bằng tài khoản của thầy, sau đó mới đổi `FACEBOOK: true`.

Tài khoản Facebook có thể không có email. Khi đó học sinh vẫn kích hoạt được bằng mã, trừ mã đã khóa theo một email cụ thể. Tài khoản Facebook không thể trở thành Admin.
