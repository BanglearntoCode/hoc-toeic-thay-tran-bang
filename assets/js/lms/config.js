/*
 * CẤU HÌNH CÔNG KHAI CỦA LMS. Tệp này ai cũng đọc được: KHÔNG BAO GIỜ đặt secret key, service_role, mật khẩu ở đây.
 *   ENABLED        false: website chạy y như trước, không cần đăng nhập. true: phải đăng nhập và kích hoạt mới học được.
 *   SUPABASE_KEY   khóa publishable (sb_publishable_…), được thiết kế để công khai; quyền do Row Level Security quyết định.
 *   FACEBOOK       chỉ bật sau khi cấu hình xong docs/lms/facebook-oauth-setup.md.
 * Chỉ bật ENABLED theo đúng thứ tự trong START_HERE_ADMIN.md.
 */
window.LMS_CONFIG = {
  ENABLED: false,
  SUPABASE_URL: "https://doxlfaagtwpewdifkcas.supabase.co",
  SUPABASE_KEY: "sb_publishable_9COsR2ujxT39DnShobdy5g_SBjfCmMu",
  FACEBOOK: false
};
