# Nhập học liệu vào Supabase

`supabase/seed/catalog.json` liệt kê 1.208 tệp kèm SHA-256. Công cụ nhập chỉ đọc tệp gốc, không xóa hay sửa. Tệp đã nhập đúng thì bỏ qua, nên chạy lại bao nhiêu lần cũng được.

| Phần | Số tệp | Dung lượng | Cách nhập |
|---|---|---|---|
| Đề, đáp án, từ vựng (JSON) | 702 | 23 MB | Edge Function `import-content`, hoặc `npm run lms:import:json` |
| Audio, hình | 506 | 760 MB | Edge Function `import-content`, hoặc `npm run lms:import:media` |
| Đáp án hai khóa ngữ pháp | 4.440 câu | 1,4 MB | Trang quản lý, Trạng thái hệ thống, Nhập đáp án |

Đáp án ngữ pháp không có trong repository. Thầy chọn hai tệp `DAP_AN_KHOA_….csv` trên máy và nhập ngay trong trình duyệt.

Chạy từ máy của thầy: `npm run lms:setup`, điền `SUPABASE_SECRET_KEY` vào `.env`, rồi:

```bash
npm run lms:import:dry-run
npm run lms:import:json
npm run lms:import:media
npm run lms:verify
```

Khi thêm hoặc sửa đề: chạy `npm run lms:catalog`, commit, rồi nhập lại. Audio có thể nhập từng phần bằng `node tools/lms/import-content.mjs --run --only media --module nghe-a1`.
