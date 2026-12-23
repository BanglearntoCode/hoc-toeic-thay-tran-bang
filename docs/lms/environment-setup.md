# Biến môi trường và bí mật

| Tên | Đặt ở đâu | Bí mật | Dùng để |
|---|---|---|---|
| `SUPABASE_URL`, `SUPABASE_KEY` | `assets/js/lms/config.js` | Không, publishable key được phép công khai | Website |
| Google Client ID, Client Secret | Supabase, Providers | Có | Đăng nhập |
| `SHEET_ENDPOINT` | Supabase, Edge Function secrets | Không hẳn, đã có trong `config.js` | Chỉ khi đổi địa chỉ Apps Script, mặc định đã có trong hàm `submit` |
| `ALLOWED_ORIGINS` | Supabase, Edge Function secrets | Không | Chỉ khi đổi tên miền |
| `LMS_TOKEN` (chấm nháp) | Môi trường của tác vụ Claude | Có | Claude chấm nháp |
| `LMS_TOKEN` (báo cáo) | Script Properties của Apps Script | Có | Báo cáo |
| `SUPABASE_SECRET_KEY` | `.env` trên máy của thầy | Có, toàn quyền | Chỉ khi nhập học liệu từ máy |
| `ANTHROPIC_API_KEY` | `.env` hoặc nơi chạy | Có, tính tiền | Chỉ provider claude-api |

`.env` nằm trong `.gitignore`. `npm run lms:doctor` kiểm tra cấu hình và không in giá trị bí mật. Lỡ để lộ khóa nào thì tạo khóa mới và thu hồi khóa cũ ngay ở nơi đã cấp.
