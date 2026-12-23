# Học TIẾNG ANH cùng thầy Trần Bằng – Website bài tập tiếng Anh

Website tĩnh (HTML/CSS/JavaScript thuần, không cần cài đặt hay build) để học sinh làm bài tập và nộp bài. Hiện có hai khóa độc lập dùng chung một hệ thống làm bài:

| Khóa | Mã URL | Mã khóa (`courseId`) | Trang danh sách | Dữ liệu công khai | Sheet đáp án |
|---|---|---|---|---|---|
| Khóa 25 chuyên đề ngữ pháp | `grammar` | `KHOA_NGU_PHAP_25_BUOI` | `grammar.html` | `data/KHOA_NGU_PHAP_25_BUOI/` | `DAP_AN` |
| Luyện tập 12 thì trong tiếng Anh | `tenses` | `KHOA_LUYEN_12_THI` | `tenses.html` | `data/KHOA_LUYEN_12_THI/` | `DAP_AN_12_THI` |
| Luyện đề TOEIC (theo Part) | `toeic` | `KHOA_LUYEN_DE_TOEIC` | `toeic.html` | `data/KHOA_LUYEN_DE_TOEIC/` | Không có trên Sheets (website tự chấm); kết quả tóm tắt ghi vào tab `TOEIC GEN 1…5` |
| Luyện nghe A1–B2 | (module riêng) | `listening-a1-b2` | `luyen-nghe/index.html` | `data/listening-a1-b2/` | Không có (website tự chấm bằng `grade.mjs`); kết quả luyện tập ghi vào tab `LISTENING A1-B2` khi bật `SYNC_ENABLED` |

Khóa **Luyện đề TOEIC** tổ chức theo 7 Part (không theo buổi), có trang riêng `toeic.html` và `toeic-part.html?part=1..7`. Listening Part 1 đã mở: 10 đề, làm bài với audio chung, chấm và chữa ngay trên trình duyệt (lưu trên máy học sinh, không gửi Google Sheets). Listening Part 2 (Hỏi – Đáp) đã mở: 10 đề × 30 câu (số 11–40), phiếu trả lời A/B/C với audio chung, chấm điểm luyện tập theo đáp án tham khảo từ audio (Test 03, 08, 09 tính trên 29 câu), chữa bài song ngữ và nghe lại từng câu. Listening Part 3 (Hội thoại) đã mở: 10 đề × 10 hội thoại × 3 câu (số 41–70), làm theo từng nhóm, nghe cả đề hoặc từng đoạn, chấm điểm luyện tập theo đáp án tham khảo từ audio và chữa bài có lời thoại A/B. Listening Part 4 (Bài nói) đã mở theo cùng cách làm với Part 3: 10 đề × 10 bài nói × 3 câu (số 71–100). Reading Part 5 (Hoàn thành câu) đã mở: 10 đề × 40 câu (số 101–140), làm bài không audio, có thể đảo câu hoặc đảo phương án, chấm điểm luyện tập khi nộp, chữa bài theo nhóm kiến thức và làm lại câu sai. Reading Part 6 (Hoàn thành đoạn văn) đã mở: 10 đề × 4 đoạn × 3 chỗ trống (số 141–152), làm từng đoạn với chỗ trống đánh số, có thể đảo phương án, chấm điểm luyện tập khi nộp, chữa bài có giải thích tiếng Việt và luyện lại câu sai trong đoạn gốc. Reading Part 7 (Đọc hiểu) đã mở: 10 đề × 48 câu (số 153–200), tài liệu dạng ảnh bên trái (phóng to, toàn màn hình), câu hỏi bên phải, chấm điểm luyện tập theo đáp án tham khảo và kết quả từng nhóm. Cả 7 Part đã mở. Trước khi làm cả đề, học sinh nhập họ tên và chọn lớp (TOEIC GEN 1–5); sau khi nộp, website gửi bản tóm tắt kết quả (đề, số câu đúng, các câu sai) vào tab của lớp trong Google Sheets hiện có – cách cài đặt: [docs/HUONG-DAN-GOOGLE-SHEETS-TOEIC.md](docs/HUONG-DAN-GOOGLE-SHEETS-TOEIC.md). Chi tiết: [docs/HUONG-DAN-PHAT-TRIEN-TOEIC.md](docs/HUONG-DAN-PHAT-TRIEN-TOEIC.md).

Hai khóa ngữ pháp dùng chung một Google Spreadsheet, một Apps Script Web App và sheet `TONG_HOP`. Bài nộp được ghi vào Google Spreadsheet của giáo viên qua Google Apps Script.

## Hệ thống LMS (đang tắt)

Đăng nhập, mã kích hoạt, phân quyền, giao bài và chấm bài trên Supabase nằm sau cờ `ENABLED` trong `assets/js/lms/config.js`. Khi cờ là `false`, website chạy như mô tả bên dưới. Bắt đầu từ [START_HERE_ADMIN.md](START_HERE_ADMIN.md), chi tiết ở [docs/lms](docs/lms/README.md).

## Chức năng
- **Trang chủ** (`index.html`): giới thiệu thương hiệu, khu "Bắt đầu học" vào thẳng 5 khóa, bảng "Bạn muốn học gì hôm nay?", mục Tiếp tục học (chỉ hiện khi máy có bài dở), danh mục khóa theo kỹ năng, giáo viên, phản hồi, liên hệ. Khóa chưa mở hiện "Sắp ra mắt".
- **Khóa Luyện nghe A1–B2** (`luyen-nghe/index.html`): module riêng (ES module, CSS `.ln-`), đọc `data/listening-a1-b2/manifest.json`. 4 cấp độ A1, A2, B1, B2; A1 mở luyện thử, cấp còn lại "Sắp ra mắt". Học từ theo chủ đề, thanh audio (tốc độ, ±5 giây, lặp A–B), làm bài, chấm và chữa ngay, luyện câu sai. Trang đối chiếu audio cho giáo viên: `luyen-nghe/xem-truoc-giao-vien.html`. Chi tiết: [docs/HUONG-DAN-LUYEN-NGHE-A1-B2.md](docs/HUONG-DAN-LUYEN-NGHE-A1-B2.md).
- **Khóa Luyện đề TOEIC** (`toeic.html`): 2 nhóm Listening (Part 1–4) và Reading (Part 5–7), đọc từ `data/KHOA_LUYEN_DE_TOEIC/danh_sach_part.json`; mỗi Part có trang riêng `toeic-part.html?part=N` (cả 7 Part đã mở; Part nào chuyển về `updating` sẽ hiển thị "Đang cập nhật").
- **Danh sách buổi** (`grammar.html`, `tenses.html`): đọc `danh_sach_buoi.json` của khóa, hiện các buổi theo thứ tự trong file; buổi chưa có dữ liệu hiện "Đang cập nhật" và không bấm vào làm bài được.
- **Bài tập theo buổi** (`bai-tap.html?course=grammar#B03`, `bai-tap.html?course=tenses#B01`; đường dẫn cũ `bai-tap.html#B03`, `bai-tap.html?buoi=B03` vẫn mở khóa 25 chuyên đề):
  - Thông tin buổi + số câu trong ngân hàng, 3 lựa chọn đề: **Đề 30 câu** (10 trắc nghiệm, 10 tự điền, 10 dịch), **Đề 50 câu** (20/20/10), **Đề full** (50/50/20). Lựa chọn không đủ câu bị khóa và ghi rõ số câu hiện có.
  - Nhập Họ tên + chọn Lớp (danh sách lớp có sẵn) → bốc ngẫu nhiên, không lặp, đúng số lượng, xáo trộn thứ tự trong từng phần, có **mã đề** riêng.
  - Tiến độ "Đã trả lời x/N câu", bảng số câu, đánh dấu "Chưa chắc", tự lưu tạm (tải lại trang vẫn giữ đúng đề đã bốc).
  - Xác nhận trước khi nộp, báo số câu bỏ trống. Chỉ báo thành công khi Apps Script đã ghi; lỗi mạng → "Nộp lại" không bị trùng.
  - **Trang kết quả**: học sinh, lớp, buổi, dạng đề, thời gian nộp, điểm tạm tính, số câu chờ chấm; từng câu có trạng thái Đúng/Sai/Chờ giáo viên chấm, đáp án đúng/được chấp nhận hoặc đáp án tham khảo, và giải thích.
- **Việc học của tôi** (`viec-hoc.html`): bài đang làm, bài nên ôn và lịch sử của mọi khóa, đọc từ dữ liệu đã lưu trên máy sau khi học sinh xác nhận đúng tên. Không có dữ liệu từ máy khác.
- **Sổ tay câu sai** (`so-tay.html`): gom câu sai và bỏ trống từ các lượt đã nộp, cho làm lại từng câu. Không gửi Google Sheets, không đổi điểm hay lịch sử cũ. Trạng thái ôn lưu ở `tb-so-tay-v1-<nguồn>-<hồ sơ>`.
- **Backend** (`apps-script/Code.gs`): kiểm tra mã khóa và đề nộp lên, chấm theo sheet đáp án của đúng khóa (`DAP_AN` hoặc `DAP_AN_12_THI`), ghi mỗi bài nộp thành một dòng trong sheet `TONG_HOP` (có Mã khóa học, Tên khóa học, mã câu sai, bài dịch chờ chấm), trả kết quả của chính bài vừa nộp.
- **Công cụ đồng bộ học liệu** (`tools/dong_bo_hoc_lieu.py`): chọn khóa (`--khoa grammar|tenses`), kiểm tra JSON, chép đề công khai vào `data/<MÃ KHÓA>/`, xuất CSV đáp án ra ngoài repo; hỗ trợ cập nhật từng buổi (`--chi-buoi`).

> Repo và website là **công khai**: đáp án **không** có trong website/repo. Đáp án nằm trong sheet `DAP_AN` (chỉ giáo viên xem được).
> Khóa 25 chuyên đề: đủ 25 buổi (mỗi buổi 120 câu). Khóa 12 thì: đã có danh sách 12 buổi, tất cả đang ở trạng thái "Đang cập nhật" chờ database.

## Cấu trúc thư mục
```
index.html                 Trang chủ
grammar.html               Danh sách buổi khóa 25 chuyên đề (<body data-course="grammar">)
tenses.html                Danh sách buổi khóa 12 thì (<body data-course="tenses">)
bai-tap.html               Trang bài tập dùng chung mọi khóa: ?course=<mã>#<buổi>
assets/css/style.css       Giao diện (tông đỏ – trắng, responsive)
assets/js/config.js        Cấu hình: URL Apps Script, danh sách lớp, CÁC KHÓA HỌC (COURSES), 3 dạng đề
assets/js/common.js        Hàm dùng chung + App.Courses (xác định khóa hiện tại, đường dẫn, thanh điều hướng)
assets/js/course-registry.js  Tên, đường dẫn, trạng thái mọi khóa và mục con: nguồn duy nhất cho menu, trang chủ, breadcrumb
assets/js/shared-navigation.js  Header, mega menu, menu điện thoại, breadcrumb, thanh chuyển mục, bảng chọn khóa, thanh dưới cùng
assets/css/shared-navigation.css  Biến màu, kích thước dùng chung và giao diện điều hướng (.tn-)
assets/js/hoc-tiep.mjs     Mục "Tiếp tục học" ở trang chủ (chỉ đọc bản nháp đã có)
assets/landing/js/landing-courses.js  Khu "Bắt đầu học" và danh mục khóa ở trang chủ
assets/js/course-list.js   Vẽ danh sách buổi cho mọi trang danh sách khóa
assets/js/lesson-store.js  Hồ sơ và lịch sử 3 lượt gần nhất của khóa theo buổi (`tb-lesson-profiles-v1`, `tb-lesson-history-v1-*`)
assets/js/review-nav.js    Bộ lọc, bảng số câu, nút trước/sau dùng chung khi chữa bài
assets/js/viec-hoc/        Module của viec-hoc.html và so-tay.html
assets/css/touch.css       Vùng bấm và cỡ chữ ô nhập trên màn hình cảm ứng, nạp ở mọi trang trừ trang chủ
tools/kiem-thu-giao-dien/  Kiểm thử giao diện bằng Playwright, chặn mọi request ra ngoài (xem IMPLEMENTATION_PROGRESS.md)
assets/js/course.js        Đọc/kiểm tra ngân hàng câu hỏi, bốc đề ngẫu nhiên
assets/js/lesson.js        Luồng làm bài, nộp bài, trang kết quả
data/KHOA_NGU_PHAP_25_BUOI/  Bản công khai do công cụ đồng bộ tạo (KHÔNG sửa tay):
    danh_sach_buoi.json, kiem_tra_du_lieu.json, Buoi_XX_.../de_bai.json
data/KHOA_LUYEN_12_THI/      Khóa 12 thì: hiện chỉ có danh_sach_buoi.json (12 buổi "updating");
    sau khi đồng bộ sẽ có thêm kiem_tra_du_lieu.json và Buoi_XX_.../de_bai.json
toeic.html                 Trang tổng quan khóa Luyện đề TOEIC (<body data-course="toeic">)
toeic-part.html            Trang riêng từng Part: toeic-part.html?part=1..7
assets/css/toeic.css       Giao diện riêng khóa TOEIC (mọi quy tắc nằm trong .toeic-page)
assets/js/toeic/           toeic-common.js (App.Toeic), toeic-home.js, toeic-part.js, toeic-review.js (chữa bài Part 1–2), toeic-group-review.js (chữa bài Part 3–4), parts/part-1.js, part-2.js, part-3.js, part-4.js (Listening Part 1–4), part-5.js, part-6.js, part-7.js (Reading Part 5–7)
data/KHOA_LUYEN_DE_TOEIC/    danh_sach_part.json (metadata 7 Part) + LISTENING/PART_1..4, READING/PART_5..7
                           (PART_1 có index.json + test_01..10: data.json, audio MP3, ảnh WebP, PDF;
                            PART_2, PART_3, PART_4 có index.json + test_01..10: data.json, audio MP3;
                            READING/PART_5, PART_6, PART_7 có index.json + test_01..10: questions.json, answers.json;
                            PART_7 thêm media/*.jpg)
docs/HUONG-DAN-PHAT-TRIEN-TOEIC.md  Kiến trúc và quy ước phát triển khóa TOEIC
data/topics.js             Các khóa "Sắp ra mắt" ở trang chủ (+ dữ liệu trang cũ)
tools/dong_bo_hoc_lieu.py  Đồng bộ học liệu + xuất CSV đáp án
apps-script/Code.gs        Backend Google Apps Script
apps-script/Toeic.gs       Nhận kết quả TOEIC (tab TOEIC GEN 1–5), gọi từ doPost khi action = submit_toeic
apps-script/Ielts.gs       Nhận kết quả IELTS Reading + Listening (tab K1–K5), doPost action = ielts_submit; setupIeltsListeningTabs()
apps-script/IeltsWriting.gs  Nhận bài IELTS Writing Task 2 (tab K1–K5, cột Writing ở cuối), action = ielts_writing_submit; setupIeltsWritingColumns()
ielts/writing/             IELTS Writing Task 2: 20 đề (data/catalog.json), tự lưu, nộp, lịch sử, viết lại; kiểm tra dữ liệu: node tools/kiem_tra_writing.mjs
ielts/reading-p2/data/, ielts/reading-p3/data/  IELTS Reading Passage 2 và 3 (20 + 20 bài, Cam 15/16/18/19/20), cùng giao diện văn bản
                           với Passage 1 (lesson.html): bài đọc trái, câu hỏi phải, điện thoại chuyển thẻ; Luyện tập hoặc Thi thử 20 phút.
                           Mỗi gói một thư mục riêng (reading/ + vocabulary/), đường dẫn tính từ index.json của chính gói.
                           Chấm bằng ielts/js/grading-p23.mjs (bản chép nguyên của tools/grading.mjs trong gói, xử lý cặp chọn hai).
                           ielts/reading-pdf.html chỉ còn chuyển hướng liên kết cũ sang lesson.html.
ielts/listening/full-test*.html, ielts/listening/js/full/  IELTS Listening Full Test (20 đề tổng hợp từ 4 Section, Practice / Mock Test, band theo bảng khóa học);
                           module dùng chung Full Test ở ielts/js/full-test/; kiểm tra: node tools/kiem_tra_listening_full_test.mjs,
                           node --test tools/test_ielts_full_test.mjs; Sheets: apps-script/IeltsFullTest.gs (docs/HUONG-DAN-IELTS-LISTENING-FULL-TEST.md)
ielts/reading-full/        IELTS Academic Reading Full Test (đề Cambridge ghép lúc chạy từ database Passage 1/2/3 theo book + test, chia đôi màn hình,
                           Practice / Mock 60 phút, band theo bảng khóa học); kiểm tra: node tools/kiem_tra_reading_full_test.mjs,
                           node --test tools/test_ielts_reading_full_test.mjs; Sheets: tab READING FULL K1–K5 (docs/HUONG-DAN-IELTS-READING-FULL-TEST.md)
ielts/data/reading/full-test/index.json  Danh mục 20 đề (3 phần tường minh mỗi đề), dùng để đối chiếu khi ghép đề
ielts/data/reading/passage-1/cam-*.json  20 bài Passage 1 Cambridge 15–20 (8 bài lesson-0X.json cũ giữ nguyên); nhập bằng
                           node tools/nhap_ielts_reading_p1_cambridge.mjs <gói>; chấm bằng ielts/js/grading-p1c.mjs (chọn qua ielts/js/scoring-select.mjs)
ielts/data/vocabulary-p1c/ Từ vựng 20 bài P1 Cambridge (50 thẻ mỗi bài, đọc thẳng từ file bài); dựng lại: node tools/tao_tu_vung_p1_cambridge.mjs
apps-script/ListeningA1B2.gs  Nhận kết quả Luyện nghe A1–B2 (tab LISTENING A1-B2), doPost action = listening_a1_b2_submit
assets/js/shared-endpoint.mjs, result-queue.mjs  URL /exec dùng chung (chỉ đọc) và hàng đợi gửi kết quả của IELTS / Luyện nghe
docs/HUONG-DAN-GOOGLE-SHEETS-IELTS-LUYEN-NGHE.md  Triển khai nhận kết quả IELTS và Luyện nghe (cùng Web App, giữ URL)
docs/HUONG-DAN-IELTS-WRITING.md  Triển khai IELTS Writing (Apps Script, bật/tắt gửi bài, rollback)
docs/HUONG-DAN-GIAO-VIEN.md      Cập nhật học liệu, nhập đáp án, quy tắc chấm
docs/HUONG-DAN-GOOGLE-SHEETS.md  Kết nối Google Spreadsheet
docs/HUONG-DAN-GOOGLE-SHEETS-TOEIC.md  Nhận kết quả TOEIC vào tab TOEIC GEN 1–5 (thêm Toeic.gs, giữ URL)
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
3. Chạy `tools/dong_bo_hoc_lieu.py` cho từng khóa và nhập file CSV đáp án vào sheet đáp án của khóa đó (`DAP_AN`, `DAP_AN_12_THI`) ([hướng dẫn](docs/HUONG-DAN-GIAO-VIEN.md)).

Chưa có URL thì website vẫn chạy và học sinh làm bài được, nhưng khi nộp sẽ báo "Hệ thống nộp bài chưa được cấu hình" và bài **không** được lưu (vẫn giữ tạm trên máy học sinh).

## Kiến trúc nhiều khóa học
- **Một nơi cấu hình**: `SITE_CONFIG.COURSES` trong `assets/js/config.js` (mã URL → `ID`, `TITLE`, `DATA_ROOT`, `PAGE`, thẻ trang chủ...). `SITE_CONFIG.COURSE` vẫn còn (trỏ tới khóa mặc định) để tương thích.
- **Xác định khóa**: `App.Courses.resolve()` đọc `?course=` trên URL, nếu không có thì dùng `data-course` của trang, cuối cùng là khóa mặc định `grammar`. Mã khóa trên URL chỉ dùng để **tra** trong cấu hình, không bao giờ ghép thành đường dẫn. Mã không khai báo → báo "Không tìm thấy khóa học", không tự chuyển khóa.
- **Tách dữ liệu theo mã khóa + mã buổi + mã câu**: thư mục dữ liệu riêng; bài làm lưu tạm theo khóa `tb-lesson-draft-v1-<ID khóa>-<buổi>` (khóa 25 chuyên đề giữ nguyên khóa cũ); bài nộp gửi `courseId`; Apps Script chấm theo sheet đáp án riêng của khóa; `TONG_HOP` có cột Mã khóa học / Tên khóa học. Mã đề khóa 12 thì có tiền tố `T12-`.
- **Loại khóa** (`TYPE` trong `COURSES`): thiếu `TYPE` = `"lessons"` (theo buổi: grammar, tenses); `"parts"` = theo Part (toeic). `course.js`, `course-list.js`, `lesson.js` chỉ phục vụ khóa `"lessons"`: mở `bai-tap.html?course=toeic` hay `grammar.html?course=toeic` chỉ hiện lời nhắn và nút sang `toeic.html`, không tìm `danh_sach_buoi.json` của TOEIC. Trang chủ đọc trạng thái khóa TOEIC từ `danh_sach_part.json`.
- **Thêm khóa theo buổi mới**: xem [docs/HUONG-DAN-GIAO-VIEN.md – mục 8](docs/HUONG-DAN-GIAO-VIEN.md#8-bổ-sung-khóa-học-thứ-ba-trong-tương-lai).

## Sửa gợi ý trong ngoặc mà không đụng đề gốc

`data/goi_y_ghi_de/<MÃ KHÓA>.json` ghi đè đề bài (prompt) theo ID câu khi hiển thị, dùng cho các gợi ý lộ đáp án như "(Dùng where.)". Mỗi dòng có `goc` (đề cũ) và `moi` (đề hiển thị). Web chỉ dùng `moi` khi đề trong `de_bai.json` còn đúng bằng `goc`, nên đề gốc có đổi thì dòng đó tự bỏ qua. Xóa một dòng để trả lại đề gốc; bỏ `HINT_OVERRIDES` trong `config.js` để tắt hẳn. Thư mục này nằm ngoài `data/KHOA_...` nên `tools/dong_bo_hoc_lieu.py` không xóa nó. Trang xem lại sau khi nộp vẫn hiện đề lấy từ sheet DAP_AN (đề gốc).

## Khi sửa file JS/CSS: đổi số phiên bản
Các trang HTML gắn số phiên bản vào file JS/CSS (ví dụ `assets/js/lesson.js?v=20261215a`) để trình duyệt của học sinh tải bản mới ngay, không dùng bản cũ trong bộ nhớ đệm (GitHub Pages cho phép giữ bản cũ tới 10 phút). Mỗi lần sửa file trong `assets/` hoặc `data/topics.js`, hãy đổi số `?v=...` trong **tất cả** các file `index.html`, `grammar.html`, `tenses.html`, `bai-tap.html`, `topic.html`, `toeic.html`, `toeic-part.html` thành cùng một giá trị mới (ví dụ ngày sửa).

Tệp dùng chung như `shared-navigation.js` được gắn ở mọi trang có header, kể cả trong `ielts/` và `luyen-nghe/`. Sửa xong chạy `node tools/kiem-tra-dieu-huong.cjs`: công cụ báo tệp nào còn lệch phiên bản giữa các trang.

## Thêm hoặc mở một khóa trong menu
1. Mở khóa bằng trạng thái trong dữ liệu của khóa đó như trước.
2. Sửa mục tương ứng trong `assets/js/course-registry.js`: bỏ `soon: true`, thêm `path` tính từ gốc website, không có "/" ở đầu. Trang mới thì thêm một dòng trong `resolve()` để menu và breadcrumb nhận đúng mục.
3. Chạy `node tools/kiem-tra-dieu-huong.cjs`: đối chiếu trạng thái với dữ liệu, tìm đường dẫn hỏng và id trùng.
4. Sửa liên kết dự phòng trong `<header>` của các trang HTML nếu đổi trang chính của khóa (dùng khi trình duyệt tắt JavaScript).
