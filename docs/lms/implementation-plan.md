# Thiết kế đã triển khai

```mermaid
flowchart LR
  HS[Trình duyệt trên GitHub Pages] -->|đăng nhập Google| Auth[Supabase Auth]
  HS -->|đọc dữ liệu, RLS kiểm tra quyền| DB[(Postgres)]
  HS -->|nộp bài| Fn[Edge Function submit]
  Fn -->|chấm và lưu| DB
  Fn -->|bản sao, khi được bật| GS[Apps Script cũ và Google Sheets]
  HS -->|đường dẫn ký tạm| St[Storage riêng tư]
  Claude[Tác vụ Claude theo lịch] -->|token chấm nháp| DB
  Rep[Apps Script báo cáo] -->|token báo cáo| DB
  Rep --> Drive[Google Drive và Gmail]
```

Những quyết định chính:

1. **Giữ nguyên giao diện làm bài.** Mỗi khóa chỉ thêm vài điểm nối, có điều kiện `window.LMS && window.LMS.on`. Tắt LMS là về bản cũ.
2. **Máy chủ chấm lại từ đầu.** Trình duyệt chỉ gửi câu trả lời. `supabase/functions/_shared/site/` là bản chép nguyên bộ chấm của website, đồng bộ bằng `tools/lms/sync-graders.mjs`.
3. **Đáp án chỉ ra khỏi máy chủ khi được phép.** Hàm `get_content` trả bản đã bỏ đáp án cho tới khi học sinh nộp và nhiệm vụ cho mở.
4. **Quyền nằm ở database.** Mọi bảng bật Row Level Security. Trình duyệt không bao giờ giữ vai trò hay điểm có giá trị.
5. **AI chỉ ghi nháp.** Token của Claude gọi được hai hàm: nhận việc và lưu nháp.
6. **Không gửi trùng email.** Email của LMS mặc định tắt vì trợ lý báo cáo cũ đang chạy.
