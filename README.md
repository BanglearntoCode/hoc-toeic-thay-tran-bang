# HỌC TOEIC CÙNG THẦY TRẦN BẰNG – Website bài tập tiếng Anh

Website tĩnh (HTML/CSS/JavaScript thuần, không cần cài đặt hay build) để học sinh làm bài tập **Khóa 25 chuyên đề ngữ pháp** và nộp bài. Bài nộp được ghi vào Google Spreadsheet của giáo viên qua Google Apps Script.

## Chức năng
- **Trang chủ** (`index.html`): giới thiệu thương hiệu, nút vào 25 chuyên đề, các khóa luyện đề TOEIC/IELTS hiển thị "Sắp ra mắt".
- **Danh sách chuyên đề** (`grammar.html`): 25 chuyên đề với trạng thái Sắp mở / Đang mở / Đã hoàn thành.
- **Làm bài** (`topic.html?id=grammar-01`):
  - Giới thiệu chuyên đề → nhập Họ tên + chọn Lớp (có kiểm tra, báo lỗi tiếng Việt).
  - 3 phần A (trắc nghiệm ≤50), B (tự điền ≤50), C (dịch Việt–Anh ≤20); chuyển phần không mất bài.
  - Tiến độ "Đã trả lời x/N câu", bảng số câu, đánh dấu "Chưa chắc", nút "Lưu và tiếp tục".
  - Tự lưu tạm trên trình duyệt; mở lại trang có thể làm tiếp. Xóa toàn bộ dữ liệu lưu tạm (cả họ tên) sau khi nộp thành công.
  - Xác nhận trước khi nộp, báo số câu chưa trả lời.
  - Chỉ báo thành công khi Apps Script xác nhận đã ghi. Lỗi mạng → "Nộp lại" mà không bị trùng bài.
- **Backend** (`apps-script/Code.gs`): kiểm tra dữ liệu, chấm phần A/B theo sheet `DAP_AN`, ghi sheet `TONG_HOP` + một sheet chi tiết cho mỗi bài nộp.

> Đáp án **không** có trong website. Đáp án nằm trong sheet `DAP_AN` (chỉ giáo viên xem được).
> Chuyên đề `grammar-01` hiện là **DỮ LIỆU MẪU – CẦN THAY THẾ**, chỉ để thử giao diện.

## Cấu trúc thư mục
```
index.html                 Trang chủ
grammar.html               Danh sách 25 chuyên đề
topic.html                 Trang làm bài
assets/css/style.css       Giao diện (tông đỏ – trắng, responsive)
assets/js/config.js        Cấu hình: URL Apps Script, danh sách lớp, giới hạn độ dài
assets/js/common.js        Hàm dùng chung
assets/js/quiz.js          Luồng làm bài và nộp bài
assets/img/                Logo, ảnh giáo viên
data/topics.js             Danh sách 25 chuyên đề + trạng thái + các khóa "Sắp ra mắt"
data/topics/grammar-XX.js  Câu hỏi từng chuyên đề (không có đáp án)
apps-script/Code.gs        Backend Google Apps Script
apps-script/appsscript.json
docs/HUONG-DAN-GIAO-VIEN.md      Thêm chuyên đề, câu hỏi, đáp án
docs/HUONG-DAN-GOOGLE-SHEETS.md  Kết nối Google Spreadsheet
```

## Chạy trên máy tính
Cách nhanh nhất: nháy đúp `index.html` để mở bằng trình duyệt.

Hoặc chạy server cục bộ (giống môi trường thật hơn):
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
1. Tạo Google Spreadsheet và Apps Script theo [docs/HUONG-DAN-GOOGLE-SHEETS.md](docs/HUONG-DAN-GOOGLE-SHEETS.md).
2. Dán **Web App URL** vào `assets/js/config.js` → `APPS_SCRIPT_URL`.
3. Nhập đáp án vào sheet `DAP_AN`.

Chưa có URL thì website vẫn chạy, nhưng khi nộp bài sẽ báo "Hệ thống nộp bài chưa được cấu hình".
