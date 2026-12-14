# Hướng dẫn giáo viên: học liệu, đáp án và chấm bài

## Tổng quan
| Việc | Ở đâu | Ai thấy |
|---|---|---|
| Học liệu gốc (đề + đáp án + Word/Markdown) | Thư mục khóa học trên máy/Drive của giáo viên, **ngoài repo** | Chỉ giáo viên |
| Đề bài cho học sinh (`danh_sach_buoi.json`, `de_bai.json`) | `data/KHOA_NGU_PHAP_25_BUOI/`, `data/KHOA_LUYEN_12_THI/` trong website (do công cụ đồng bộ tạo) | Công khai |
| Đáp án, cách chấm, giải thích | Sheet `DAP_AN` (khóa 25 chuyên đề), `DAP_AN_12_THI` (khóa 12 thì) trong Google Spreadsheet | Chỉ giáo viên |
| Bài nộp và kết quả chấm | Sheet `TONG_HOP` (mỗi bài một dòng) | Chỉ giáo viên |

Repo GitHub và website là **công khai**: không đưa `dap_an.json`, `Dap_an.md`, file Word hay file CSV đáp án vào repo. File `.gitignore` đã chặn sẵn các tên này (mọi file `.csv`, `.xlsx`, `.doc`, `.docx`, `dap_an*.json`, `Dap_an*.md`).

### Các khóa học hiện có
| Khóa | Mã dùng với công cụ (`--khoa`) | Thư mục website | Sheet đáp án |
|---|---|---|---|
| Khóa 25 chuyên đề ngữ pháp | `grammar` | `data/KHOA_NGU_PHAP_25_BUOI/` | `DAP_AN` |
| Luyện tập 12 thì trong tiếng Anh | `tenses` | `data/KHOA_LUYEN_12_THI/` | `DAP_AN_12_THI` |

Hai khóa có thể dùng chung mã buổi (`B01`) và mã câu (`B01-MCQ-01`) mà không bị lẫn: mỗi khóa có thư mục đề riêng, sheet đáp án riêng, bài làm lưu tạm riêng.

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
# Khóa 25 chuyên đề ngữ pháp
python3 tools/dong_bo_hoc_lieu.py --khoa grammar \
  --nguon "/duong/dan/KHOA_NGU_PHAP_25_BUOI" \
  --dap-an-ra "/duong/dan/NGOAI_REPO/DAP_AN_KHOA_NGU_PHAP.csv"
```

(Cách gọi cũ không có `--khoa` vẫn chạy như trước: thư mục đích lấy theo tên thư mục nguồn.) Lệnh cho khóa 12 thì: xem mục 7.

Công cụ sẽ:
1. Kiểm tra từng buổi: có `de_bai.json`/`dap_an.json`, JSON đúng cú pháp, `lesson_id` khớp, mỗi câu có `id`/`type`/`prompt`, câu trắc nghiệm có `options`, không trùng `id`, mọi câu trong đề đều có đáp án, `correct_option` nằm trong `options`, `de_bai.json` không chứa trường đáp án.
2. Chép **nguyên văn** `danh_sach_buoi.json` và `de_bai.json` của các buổi hợp lệ vào `data/KHOA_NGU_PHAP_25_BUOI/`, và ghi `kiem_tra_du_lieu.json` (buổi nào mở được, lý do buổi nào chưa mở, ID câu lỗi).
3. Xuất file CSV đáp án ra **ngoài** website (công cụ từ chối ghi vào trong repo).
4. In ra màn hình các buổi `[CHƯA MỞ]` và `[CẢNH BÁO]`.

Không sửa, đổi tên hay xóa file nào trong thư mục học liệu gốc. Sau đó commit thư mục `data/KHOA_NGU_PHAP_25_BUOI/` và nhập lại CSV vào `DAP_AN` (mục 2).

Một buổi chỉ mở cho học sinh khi: `status` là `"ready"` trong `danh_sach_buoi.json` **và** không có lỗi trong báo cáo kiểm tra. Buổi chưa mở vẫn hiện trong danh sách kèm lý do (bấm "Chi tiết cho giáo viên/quản trị viên" trên trang buổi).

Công cụ chỉ ghi vào thư mục của khóa được chọn, không bao giờ ghi/xóa thư mục của khóa khác. Nếu lần đồng bộ toàn bộ làm một buổi **đang mở** bị đóng hoặc biến mất (ví dụ thư mục nguồn thiếu buổi đó), công cụ **dừng lại, không thay đổi gì** và báo tên buổi.

## 2. Nhập đáp án vào sheet `DAP_AN` (khóa 25 chuyên đề)
Khóa 12 thì làm y hệt nhưng với sheet `DAP_AN_12_THI` (xem mục 7). **Không** nhập đáp án khóa này vào sheet của khóa kia.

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
Mỗi bài nộp là một dòng trong `TONG_HOP`. Cột "Bài dịch / câu chờ giáo viên chấm" ghi từng câu `mã câu: câu trả lời của học sinh`; đáp án tham khảo của mã câu đó nằm trong sheet `DAP_AN`. Các câu này chưa được tính vào điểm tạm tính. Chấm xong, sửa cột "Trạng thái chấm phần dịch" (ví dụ `Đã chấm – 8/10`).

Cột "Mã câu sai" liệt kê các câu trắc nghiệm/tự điền bị chấm sai hoặc bỏ trống. Câu tự điền có thể có cách viết khác cũng đúng: nếu thấy hợp lý, thầy tự điều chỉnh điểm.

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

## 7. Khóa LUYỆN TẬP 12 THÌ TRONG TIẾNG ANH

### 7.1. Chương trình chính thức (12 buổi, giữ đúng thứ tự)
| Buổi | Mã | Tên tiếng Việt | Tên tiếng Anh | Thư mục dự kiến |
|---|---|---|---|---|
| 01 | B01 | Thì hiện tại tiếp diễn | Present Continuous | `Buoi_01_Hien_tai_tiep_dien` |
| 02 | B02 | Thì hiện tại đơn | Present Simple | `Buoi_02_Hien_tai_don` |
| 03 | B03 | Thì quá khứ đơn | Past Simple | `Buoi_03_Qua_khu_don` |
| 04 | B04 | Thì hiện tại hoàn thành | Present Perfect | `Buoi_04_Hien_tai_hoan_thanh` |
| 05 | B05 | Phân biệt thì quá khứ đơn và hiện tại hoàn thành | Past Simple vs. Present Perfect | `Buoi_05_Phan_biet_QKD_HTHT` |
| 06 | B06 | Thì tương lai đơn | Future Simple | `Buoi_06_Tuong_lai_don` |
| 07 | B07 | Thì quá khứ tiếp diễn | Past Continuous | `Buoi_07_Qua_khu_tiep_dien` |
| 08 | B08 | Thì quá khứ hoàn thành | Past Perfect | `Buoi_08_Qua_khu_hoan_thanh` |
| 09 | B09 | Thì tương lai tiếp diễn | Future Continuous | `Buoi_09_Tuong_lai_tiep_dien` |
| 10 | B10 | Thì tương lai hoàn thành | Future Perfect | `Buoi_10_Tuong_lai_hoan_thanh` |
| 11 | B11 | Thì hiện tại hoàn thành tiếp diễn – Quá khứ hoàn thành tiếp diễn – Tương lai hoàn thành tiếp diễn | Present Perfect Continuous – Past Perfect Continuous – Future Perfect Continuous | `Buoi_11_Ba_thi_hoan_thanh_tiep_dien` |
| 12 | B12 | Kiểm tra tổng hợp 12 thì trong tiếng Anh | Comprehensive Test on the 12 English Tenses | `Buoi_12_Kiem_tra_12_thi` |

Danh sách này nằm trong `data/KHOA_LUYEN_12_THI/danh_sach_buoi.json` (không viết cứng trong HTML). Hiện cả 12 buổi có `"status": "updating"` nên website hiện "Đang cập nhật" và không cho bấm làm bài. Buổi 12 dùng ngân hàng câu hỏi **riêng** của Buổi 12 (không tự lấy câu từ 11 buổi trước), cùng 3 dạng đề và cách chấm như các buổi khác, không giới hạn thời gian hay số lần làm.

### 7.2. Cấu trúc thư mục học liệu cần chuẩn bị (ngoài repo)
Giống hệt khóa 25 chuyên đề:
```
KHOA_LUYEN_12_THI/
  danh_sach_buoi.json
  Buoi_01_Hien_tai_tiep_dien/
    de_bai.json      câu hỏi (không có đáp án)
    dap_an.json      đáp án, cách chấm, giải thích
  Buoi_02_Hien_tai_don/
    ...
```
- `danh_sach_buoi.json`: mỗi buổi có `lesson_id` (`B01`...), `number`, `title`, `folder`, `status`, `question_count`; có thể thêm `title_en` (tên tiếng Anh), `label` (nhãn nhỏ, ví dụ "Phân biệt"), `kind: "test"` (buổi kiểm tra). Nếu file của thầy **không có** `title_en`/`label`, công cụ giữ lại giá trị đang có trên website (và website còn có bản dự phòng trong `config.js`), nên tên tiếng Anh không bị mất.
- Buổi đã có học liệu: đặt `"status": "ready"`. Buổi chưa có: để `"status": "updating"` (không cần thư mục).
- Tên thư mục lấy theo trường `folder`, không bắt buộc đúng như bảng trên.
- Mã câu nên theo mẫu `B01-MCQ-01`, `B01-FILL-01`, `B01-TRANS-01` (bắt buộc bắt đầu bằng mã buổi và dấu `-`). Trùng mã với khóa 25 chuyên đề không sao.
- Mỗi buổi nên có ít nhất 50 trắc nghiệm, 50 tự điền, 20 dịch để mở cả 3 dạng đề; ít hơn thì dạng đề không đủ câu tự bị khóa.

### 7.3. Cập nhật TOÀN BỘ khóa (khuyên dùng)
Giữ **một** thư mục nguồn chứa mọi buổi đã có; mỗi lần có buổi mới thì thêm thư mục buổi đó và đổi `status` thành `ready`, rồi chạy:
```bash
python3 tools/dong_bo_hoc_lieu.py --khoa tenses \
  --nguon "/duong/dan/KHOA_LUYEN_12_THI" \
  --dap-an-ra "/duong/dan/NGOAI_REPO/DAP_AN_KHOA_LUYEN_12_THI.csv"
```
File CSV chứa đáp án của **tất cả** buổi đang mở → nhập vào sheet `DAP_AN_12_THI` với chế độ **Thay thế trang tính hiện tại** (các bước như mục 2). Không mất đáp án của buổi cũ vì CSV luôn có đủ.

### 7.4. Cập nhật TỪNG BUỔI (không cần chờ đủ 12 buổi)
Ví dụ mới có Buổi 01 và 02: đặt `ready` cho B01, B02 rồi chạy mục 7.3 → website mở B01, B02; B03–B12 vẫn "Đang cập nhật".

Muốn chỉ bổ sung Buổi 03 mà không đụng các buổi đã mở (ví dụ thư mục nguồn hiện chỉ có B03):
```bash
python3 tools/dong_bo_hoc_lieu.py --khoa tenses --chi-buoi B03 \
  --nguon "/duong/dan/KHOA_LUYEN_12_THI" \
  --dap-an-ra "/duong/dan/NGOAI_REPO/DAP_AN_KHOA_LUYEN_12_THI_B03.csv"
```
- Website: chỉ thêm/cập nhật B03, giữ nguyên B01, B02 và các buổi khác. Buổi B03 phải hợp lệ, nếu không công cụ dừng và không thay đổi gì.
- CSV chỉ có đáp án B03. Nhập vào `DAP_AN_12_THI` với chế độ **Nối vào trang tính hiện tại** (KHÔNG chọn "Thay thế", vì sẽ xóa đáp án B01, B02). Nếu B03 đã từng có đáp án, trước khi nhập hãy lọc cột `Mã chuyên đề` = `B03` và xóa các dòng cũ đó. Sau đó chạy `kiemTraDapAn` để kiểm tra (hàm này báo nếu có mã câu bị lặp).

### 7.5. Sau khi đồng bộ
1. Mở website trên máy (`python3 -m http.server 8000`) → `http://localhost:8000/tenses.html`, kiểm tra buổi mới hiện "Đang mở" và số câu.
2. Commit thư mục `data/KHOA_LUYEN_12_THI/` (chỉ có file công khai) và đưa lên GitHub.
3. Nhập CSV vào `DAP_AN_12_THI`, chạy `kiemTraDapAn`, có thể chạy `testSubmitLesson12Thi` để thử (xóa dòng thử trong `TONG_HOP` sau đó).

## 8. Bổ sung khóa học thứ ba trong tương lai
Ví dụ khóa "Luyện tập câu bị động", mã URL `passive`, mã khóa `KHOA_CAU_BI_DONG`:
1. `assets/js/config.js` → thêm một mục trong `COURSES` (sao chép mục `tenses`, đổi `ID`, `TITLE`, `NAV_LABEL`, `DATA_ROOT: "data/KHOA_CAU_BI_DONG"`, `PAGE: "passive.html"`, `CODE_PREFIX`, `HOME`). Trang chủ và thanh điều hướng tự có khóa mới.
2. Sao chép `tenses.html` thành `passive.html`, đổi `data-course="passive"`, tiêu đề và mô tả.
3. `tools/dong_bo_hoc_lieu.py` → thêm `"passive": "KHOA_CAU_BI_DONG"` vào `KNOWN_COURSES` (hoặc chạy với `--khoa KHOA_CAU_BI_DONG`).
4. `apps-script/Code.gs` → thêm `KHOA_CAU_BI_DONG: { title: '...', answerSheet: 'DAP_AN_CAU_BI_DONG' }` vào `CONFIG.COURSES`, chạy `setup`, triển khai phiên bản mới (giữ URL).
5. Đồng bộ học liệu và nhập CSV vào sheet đáp án mới.
Không cần sửa `bai-tap.html`, `lesson.js`, `course.js`. `ID` trên website và mã trong `Code.gs` phải giống nhau.

## Trang cũ `topic.html#grammar-XX`
Trang làm bài cũ (dữ liệu mẫu `data/topics/grammar-01.js`) vẫn còn trong repo và Apps Script vẫn nhận bài của nó, nhưng danh sách buổi học không còn trỏ tới. Có thể xóa `topic.html`, `assets/js/quiz.js`, `data/topics/` khi không cần nữa.
