# Hướng dẫn giáo viên: học liệu, đáp án và chấm bài

## Tổng quan
| Việc | Ở đâu | Ai thấy |
|---|---|---|
| Học liệu gốc (đề + đáp án + Word/Markdown) | Thư mục khóa học trên máy/Drive của giáo viên, **ngoài repo** | Chỉ giáo viên |
| Đề bài cho học sinh (`danh_sach_buoi.json`, `de_bai.json`) | `data/KHOA_NGU_PHAP_25_BUOI/` trong website (do công cụ đồng bộ tạo) | Công khai |
| Đáp án, cách chấm, giải thích | Sheet `DAP_AN` trong Google Spreadsheet | Chỉ giáo viên |
| Bài nộp và kết quả chấm | Sheet `TONG_HOP` + một sheet chi tiết cho mỗi bài | Chỉ giáo viên |

Repo GitHub và website là **công khai**: không đưa `dap_an.json`, `Dap_an.md`, file Word hay file CSV đáp án vào repo. File `.gitignore` đã chặn sẵn các tên này.

## 1. Cập nhật học liệu (khi thêm/sửa buổi)
Thư mục học liệu giữ nguyên cấu trúc:

```
KHOA_NGU_PHAP_25_BUOI/
  README.md
  danh_sach_buoi.json          danh sách, thứ tự, mã buổi, folder, status
  Buoi_03_Tong_hop_12_thi/
    de_bai.json                câu hỏi (không có đáp án)
    dap_an.json                đáp án, cách chấm, giải thích
    Bai_tap.md, Dap_an.md, Ly_thuyet.md, README.md ...
```

Chạy công cụ đồng bộ (cần Python 3, không cài thêm gì), từ thư mục website:

```bash
python3 tools/dong_bo_hoc_lieu.py \
  --nguon "/duong/dan/KHOA_NGU_PHAP_25_BUOI" \
  --dap-an-ra "/duong/dan/NGOAI_REPO/DAP_AN_KHOA_NGU_PHAP_25_BUOI.csv"
```

Công cụ sẽ:
1. Kiểm tra từng buổi: có `de_bai.json`/`dap_an.json`, JSON đúng cú pháp, `lesson_id` khớp, mỗi câu có `id`/`type`/`prompt`, câu trắc nghiệm có `options`, không trùng `id`, mọi câu trong đề đều có đáp án, `correct_option` nằm trong `options`, `de_bai.json` không chứa trường đáp án.
2. Chép **nguyên văn** `danh_sach_buoi.json` và `de_bai.json` của các buổi hợp lệ vào `data/KHOA_NGU_PHAP_25_BUOI/`, và ghi `kiem_tra_du_lieu.json` (buổi nào mở được, lý do buổi nào chưa mở, ID câu lỗi).
3. Xuất file CSV đáp án ra **ngoài** website (công cụ từ chối ghi vào trong repo).
4. In ra màn hình các buổi `[CHƯA MỞ]` và `[CẢNH BÁO]`.

Không sửa, đổi tên hay xóa file nào trong thư mục học liệu gốc. Sau đó commit thư mục `data/KHOA_NGU_PHAP_25_BUOI/` và nhập lại CSV vào `DAP_AN` (mục 2).

Một buổi chỉ mở cho học sinh khi: `status` là `"ready"` trong `danh_sach_buoi.json` **và** không có lỗi trong báo cáo kiểm tra. Buổi chưa mở vẫn hiện trong danh sách kèm lý do (bấm "Chi tiết cho giáo viên/quản trị viên" trên trang buổi).

Đổi sang khóa khác (ví dụ thư mục khóa 35 buổi): chạy công cụ với thư mục khóa mới, rồi sửa `SITE_CONFIG.COURSE` (`ID`, `TITLE`, `DATA_ROOT`) trong `assets/js/config.js`. Không cần sửa giao diện.

## 2. Nhập đáp án vào sheet `DAP_AN`
1. Mở Google Spreadsheet → sheet `DAP_AN`.
2. **Tệp → Nhập → Tải lên** → chọn file CSV vừa tạo.
3. Vị trí nhập: **Thay thế trang tính hiện tại**. Loại dấu phân cách: **Dấu phẩy**.
4. **BỎ CHỌN** "Chuyển đổi văn bản thành số, ngày và công thức" (để đáp án như `0`, `1990` không bị đổi).
5. Bấm Nhập dữ liệu. (Tùy chọn) Trong Apps Script chạy hàm `kiemTraDapAn` để xem số câu theo từng buổi.

Các cột: `Mã chuyên đề` (mã buổi, ví dụ `B03`) · `Mã câu` (ví dụ `B03-FILL-01`) · `Đáp án` (trắc nghiệm: chữ cái; tự điền: các đáp án được chấp nhận ngăn bằng ` | `; dịch: đáp án tham khảo) · `Ghi chú` (chủ điểm ngữ pháp) · `Loại câu` · `Cách chấm` (`auto`, `normalized_match_with_review`, `teacher_review`) · `Giải thích` · `Đáp án (nội dung)` · `Nội dung câu hỏi`.

Có thể sửa trực tiếp trong sheet (ví dụ thêm một đáp án được chấp nhận, hoặc đổi `Cách chấm` của một câu thành `teacher_review`); bài nộp sau đó dùng ngay giá trị mới, không cần triển khai lại Apps Script. Nhớ sửa cả trong `dap_an.json` gốc để lần nhập sau không bị mất.

## 3. Quy tắc chấm
- **Trắc nghiệm:** so lựa chọn với đáp án. Bỏ trống tính sai.
- **Tự điền:** so với từng đáp án được chấp nhận sau khi bỏ khoảng trắng đầu/cuối, gộp khoảng trắng liên tiếp, không phân biệt hoa/thường, coi dấu nháy cong `’` như `'`. Không bỏ từ hay dấu câu. Câu `teacher_review` hoặc không có đáp án → "Chờ giáo viên chấm". Câu `normalized_match_with_review` không khớp → "Sai" kèm ghi chú để giáo viên xem lại.
- **Dịch Việt–Anh:** luôn "Chờ giáo viên chấm", không bao giờ tự chấm sai. Học sinh thấy đáp án tham khảo sau khi nộp.
- **Điểm tạm tính** = số câu đúng / số câu đã chấm tự động. Câu chờ giáo viên không tính vào điểm tạm thời và không bị tính 0.

## 4. Chấm phần dịch và câu chờ giáo viên
Mở sheet chi tiết của bài nộp (tên ở cột "Tên sheet chi tiết" trong `TONG_HOP`). Các câu có "Kết quả chấm tự động" là **Chờ giáo viên chấm** chưa được tính vào điểm tạm tính. Xem "Câu trả lời của học sinh" và "Đáp án đúng / được chấp nhận" (với câu dịch là đáp án tham khảo), ghi điểm vào cột "Điểm", nhận xét vào "Ghi chú chấm bài", rồi sửa cột "Trạng thái chấm phần dịch" trong `TONG_HOP` (ví dụ `Đã chấm – 8/10`).

Câu tự điền chấm "Sai" nhưng có ghi chú "giáo viên có thể xem lại" là câu có thể có cách viết khác cũng đúng: nếu thấy hợp lý, sửa "Điểm" thành 1.

## 5. Đổi danh sách lớp
Sửa ở **cả hai** nơi cho khớp nhau:
- `assets/js/config.js` → `CLASSES`
- `apps-script/Code.gs` → `ALLOWED_CLASSES` (sau đó Deploy → Manage deployments → New version)

## 6. Thay logo / ảnh giáo viên
- Đặt ảnh vào `assets/img/` (ví dụ `thay-tran-bang.jpg`).
- Trong `index.html`, thay `<div class="hero-photo" aria-hidden="true">TB</div>` bằng
  `<div class="hero-photo"><img src="assets/img/thay-tran-bang.jpg" alt="Thầy Trần Bằng" /></div>`.
- Logo: thay `<span class="logo-mark">TB</span>` trong phần đầu mỗi trang bằng `<img class="logo-mark" src="assets/img/logo.png" alt="Logo" />`.
- Màu chủ đạo: sửa `--red` và `--red-dark` ở đầu `assets/css/style.css`.

## Trang cũ `topic.html#grammar-XX`
Trang làm bài cũ (dữ liệu mẫu `data/topics/grammar-01.js`) vẫn còn trong repo và Apps Script vẫn nhận bài của nó, nhưng danh sách buổi học không còn trỏ tới. Có thể xóa `topic.html`, `assets/js/quiz.js`, `data/topics/` khi không cần nữa.
