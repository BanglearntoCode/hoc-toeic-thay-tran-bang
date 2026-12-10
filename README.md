# HỌC TOEIC CÙNG THẦY TRẦN BẰNG – Website bài tập tiếng Anh

Website tĩnh (HTML/CSS/JavaScript thuần, không cần cài đặt hay build) để học sinh làm bài tập **Khóa 25 chuyên đề ngữ pháp** và nộp bài. Bài nộp được ghi vào Google Spreadsheet của giáo viên qua Google Apps Script.

## Chức năng
- **Trang chủ** (`index.html`): giới thiệu thương hiệu, nút vào khóa ngữ pháp, các khóa luyện đề TOEIC/IELTS hiển thị "Sắp ra mắt".
- **Danh sách buổi** (`grammar.html`): đọc `danh_sach_buoi.json`, hiện 25 buổi theo thứ tự; buổi chưa khả dụng hiện lý do.
- **Bài tập theo buổi** (`bai-tap.html#B03`):
  - Thông tin buổi + số câu trong ngân hàng, 3 lựa chọn đề: **Đề 30 câu** (10 trắc nghiệm, 10 tự điền, 10 dịch), **Đề 50 câu** (20/20/10), **Đề full** (50/50/20). Lựa chọn không đủ câu bị khóa và ghi rõ số câu hiện có.
  - Nhập Họ tên + chọn Lớp (danh sách lớp có sẵn) → bốc ngẫu nhiên, không lặp, đúng số lượng, xáo trộn thứ tự trong từng phần, có **mã đề** riêng.
  - Tiến độ "Đã trả lời x/N câu", bảng số câu, đánh dấu "Chưa chắc", tự lưu tạm (tải lại trang vẫn giữ đúng đề đã bốc).
  - Xác nhận trước khi nộp, báo số câu bỏ trống. Chỉ báo thành công khi Apps Script đã ghi; lỗi mạng → "Nộp lại" không bị trùng.
  - **Trang kết quả**: học sinh, lớp, buổi, dạng đề, thời gian nộp, điểm tạm tính, số câu chờ chấm; từng câu có trạng thái Đúng/Sai/Chờ giáo viên chấm, đáp án đúng/được chấp nhận hoặc đáp án tham khảo, và giải thích.
- **Backend** (`apps-script/Code.gs`): kiểm tra đề nộp lên, chấm theo sheet `DAP_AN`, ghi sheet `TONG_HOP` + một sheet chi tiết cho mỗi bài nộp, trả kết quả của chính bài vừa nộp.
- **Công cụ đồng bộ học liệu** (`tools/dong_bo_hoc_lieu.py`): kiểm tra JSON, chép đề công khai vào `data/`, xuất CSV đáp án ra ngoài repo để nhập vào `DAP_AN`.

> Repo và website là **công khai**: đáp án **không** có trong website/repo. Đáp án nằm trong sheet `DAP_AN` (chỉ giáo viên xem được).
> Hiện có học liệu Buổi 3–25 (mỗi buổi 120 câu). Buổi 1–2 mới có tài liệu gốc (Word), chưa có JSON nên chưa mở.

## Cấu trúc thư mục
```
index.html                 Trang chủ
grammar.html               Danh sách buổi học (đọc từ danh_sach_buoi.json)
bai-tap.html               Trang bài tập theo buổi: chọn đề, làm bài, kết quả
assets/css/style.css       Giao diện (tông đỏ – trắng, responsive)
assets/js/config.js        Cấu hình: URL Apps Script, danh sách lớp, khóa học, 3 dạng đề
assets/js/common.js        Hàm dùng chung
assets/js/course.js        Đọc/kiểm tra ngân hàng câu hỏi, bốc đề ngẫu nhiên
assets/js/lesson.js        Luồng làm bài, nộp bài, trang kết quả
data/KHOA_NGU_PHAP_25_BUOI/  Bản công khai do công cụ đồng bộ tạo (KHÔNG sửa tay):
    danh_sach_buoi.json, kiem_tra_du_lieu.json, Buoi_XX_.../de_bai.json
data/topics.js             Các khóa "Sắp ra mắt" ở trang chủ (+ dữ liệu trang cũ)
tools/dong_bo_hoc_lieu.py  Đồng bộ học liệu + xuất CSV đáp án
apps-script/Code.gs        Backend Google Apps Script
docs/HUONG-DAN-GIAO-VIEN.md      Cập nhật học liệu, nhập đáp án, quy tắc chấm
docs/HUONG-DAN-GOOGLE-SHEETS.md  Kết nối Google Spreadsheet
topic.html, assets/js/quiz.js, data/topics/   Trang làm bài cũ (dữ liệu mẫu), không còn được liên kết
```

## Chạy trên máy tính
Trang bài tập tải dữ liệu JSON nên cần chạy qua web server (mở file trực tiếp bằng nháy đúp sẽ không tải được danh sách buổi):
```bash
python3 -m http.server 8000
# mở http://localhost:8000
```

## Đưa lên hosting
Website chỉ gồm file tĩnh, upload **toàn bộ thư mục** (trừ `apps-script/` và `docs/` nếu muốn) lên bất kỳ hosting nào:
- **GitHub Pages**: repo → Settings → Pages → *Deploy from a branch* → `main` / `(root)` → Save. Lưu ý: GitHub Pages của repo Private cần gói GitHub trả phí; repo Public thì miễn phí.
- **Netlify / Vercel / Cloudflare Pages**: kéo thả thư mục hoặc kết nối repo, không cần lệnh build.
- **Hosting cPanel**: upload các file vào `public_html`.

## Cấu hình cần cung cấp để ghi bài thật
1. Tạo Google Spreadsheet và Apps Script theo [docs/HUONG-DAN-GOOGLE-SHEETS.md](docs/HUONG-DAN-GOOGLE-SHEETS.md) (dán bản `Code.gs` mới, Deploy).
2. Dán **Web App URL** vào `assets/js/config.js` → `APPS_SCRIPT_URL`.
3. Chạy `tools/dong_bo_hoc_lieu.py` và nhập file CSV đáp án vào sheet `DAP_AN` ([hướng dẫn](docs/HUONG-DAN-GIAO-VIEN.md)).

Chưa có URL thì website vẫn chạy và học sinh làm bài được, nhưng khi nộp sẽ báo "Hệ thống nộp bài chưa được cấu hình" và bài **không** được lưu (vẫn giữ tạm trên máy học sinh).
