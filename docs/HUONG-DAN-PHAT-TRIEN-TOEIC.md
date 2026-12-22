# Hướng dẫn phát triển khóa LUYỆN ĐỀ TOEIC

Tài liệu ngữ cảnh cho các lần phát triển tiếp theo (kể cả bằng Claude Code). Đọc kỹ trước khi sửa khóa TOEIC.

**Trạng thái hiện tại:** Listening Part 1 đã mở (`available`, 10 đề × 10 câu, làm bài và chấm ngay trên trình duyệt – xem mục 12). Part 2–7 vẫn `updating`.

## 1. Kiến trúc

Website là HTML/CSS/JS thuần trên GitHub Pages (không build, không framework, đường dẫn tương đối).

| Thành phần | Vai trò |
|---|---|
| `assets/js/config.js` → `SITE_CONFIG.COURSES.toeic` | Đăng ký khóa (ID, TYPE, PAGE, PART_PAGE, DATA_ROOT, PART_LIST, thẻ trang chủ) |
| `assets/js/common.js` → `App.Courses.typeOf()`, `isLessonCourse()` | Phân biệt khóa theo buổi (`lessons`) và theo Part (`parts`) |
| `data/KHOA_LUYEN_DE_TOEIC/danh_sach_part.json` | **Nguồn metadata duy nhất** của 2 kỹ năng và 7 Part |
| `toeic.html` + `assets/js/toeic/toeic-home.js` | Trang tổng quan: Listening (4 thẻ) + Reading (3 thẻ) |
| `toeic-part.html` + `assets/js/toeic/toeic-part.js` | Trang riêng của Part: `toeic-part.html?part=1..7` |
| `assets/js/toeic/toeic-common.js` | `App.Toeic`: đọc/kiểm tra metadata, kiểm tra `?part=`, biểu tượng, breadcrumb, đăng ký module Part |
| `assets/css/toeic.css` | Giao diện TOEIC, mọi quy tắc nằm trong `.toeic-page` |

Hai loại khóa:
1. **Theo buổi** (`TYPE` không khai báo = `"lessons"`): 25 chuyên đề ngữ pháp, 12 thì. Dùng `danh_sach_buoi.json`, `de_bai.json`, `bai-tap.html`, `course.js`, `course-list.js`, `lesson.js`, Apps Script.
2. **Theo Part** (`TYPE: "parts"`): Luyện đề TOEIC. Không dùng các file trên. `course.js`/`course-list.js`/`lesson.js` có chặn khóa `parts` (hiện lời nhắn + nút sang `toeic.html`), nên không có request tới `danh_sach_buoi.json` của TOEIC.

Trang chủ (`index.html`): thẻ TOEIC viết sẵn trong `#courses` (`data-course="toeic"`), `home.js` cập nhật nhãn trạng thái từ `danh_sach_part.json` (có ít nhất một Part `available` → "Đang mở", còn lại "Đang cập nhật"). `assets/landing/js/integration.js` không còn hiện thẻ TOEIC "Coming soon" khi khóa `toeic` đã khai báo; `data/topics.js` đã bỏ mục "Luyện đề TOEIC" trong `OTHER_COURSES`.

Thanh điều hướng của các trang làm bài (`data-auto-nav`) tự có mục "Luyện đề TOEIC" vì `renderNav()` dựng từ `COURSES`.

## 2. Danh sách 7 Part

| Part | ID | Kỹ năng | Tên | Tên tiếng Việt | Thư mục dữ liệu | Trang |
|---|---|---|---|---|---|---|
| 1 | `TOEIC_L_P1` | listening | Photographs | Mô tả tranh | `LISTENING/PART_1/` | `toeic-part.html?part=1` |
| 2 | `TOEIC_L_P2` | listening | Question–Response | Hỏi đáp | `LISTENING/PART_2/` | `toeic-part.html?part=2` |
| 3 | `TOEIC_L_P3` | listening | Conversations | Đoạn hội thoại | `LISTENING/PART_3/` | `toeic-part.html?part=3` |
| 4 | `TOEIC_L_P4` | listening | Talks | Bài nói ngắn | `LISTENING/PART_4/` | `toeic-part.html?part=4` |
| 5 | `TOEIC_R_P5` | reading | Incomplete Sentences | Hoàn thành câu | `READING/PART_5/` | `toeic-part.html?part=5` |
| 6 | `TOEIC_R_P6` | reading | Text Completion | Hoàn thành đoạn văn | `READING/PART_6/` | `toeic-part.html?part=6` |
| 7 | `TOEIC_R_P7` | reading | Reading Comprehension | Đọc hiểu | `READING/PART_7/` | `toeic-part.html?part=7` |

## 3. Cấu trúc thư mục

```
toeic.html
toeic-part.html
assets/css/toeic.css
assets/js/toeic/
├── toeic-common.js
├── toeic-home.js
├── toeic-part.js
└── parts/                 (giai đoạn sau: module làm bài riêng của từng Part, ví dụ part-1.js)
data/KHOA_LUYEN_DE_TOEIC/
├── danh_sach_part.json
├── LISTENING/
│   ├── PART_1/README.md
│   ├── PART_2/README.md
│   ├── PART_3/README.md
│   └── PART_4/README.md
└── READING/
    ├── PART_5/README.md
    ├── PART_6/README.md
    └── PART_7/README.md
```
`README.md` trong mỗi thư mục Part giữ thư mục trên GitHub (Git không lưu thư mục rỗng).

## 4. Quy ước đặt tên và ID

- URL key khóa: `toeic`. Course ID: `KHOA_LUYEN_DE_TOEIC` (KHÔNG đổi sau khi có bài nộp/lưu tạm).
- ID Part: `TOEIC_<L|R>_P<số>` – `L` cho Part 1–4, `R` cho Part 5–7.
- Thư mục: `LISTENING/PART_<n>/`, `READING/PART_<n>/` – chữ HOA, phân biệt hoa/thường trên GitHub Pages.
- Tên file JS/CSS: chữ thường, gạch nối (`toeic-part.js`, `parts/part-1.js`).
- Biến toàn cục: chỉ dùng `window.App.Toeic`. Module Part không tạo biến toàn cục riêng.
- CSS: mọi quy tắc bắt đầu bằng `.toeic-page`; tên lớp có tiền tố `toeic-`.

## 5. Metadata `danh_sach_part.json`

```json
{
  "course": "KHOA_LUYEN_DE_TOEIC",
  "version": 1,
  "skills": [ { "id": "listening", "title": "TOEIC Listening", "folder": "LISTENING/", "description": "..." }, ... ],
  "parts": [
    { "id": "TOEIC_L_P1", "part": 1, "skill": "listening", "title": "Photographs", "titleVi": "Mô tả tranh",
      "description": "...", "icon": "photo", "status": "updating", "dataRoot": "LISTENING/PART_1/" }
  ]
}
```
`toeic-common.js` kiểm tra từng mục: `part` 1–7, `skill` đúng với số Part, `id` đúng quy ước, không trùng số Part. Mục sai bị bỏ qua (không làm lỗi các Part khác). `dataRoot` luôn được tính lại theo quy ước, không bao giờ lấy từ URL. Trường tùy chọn `module` (giai đoạn sau) chỉ nhận `assets/js/toeic/parts/<tên>.js`.

`icon` hợp lệ: `photo`, `qa`, `conversation`, `talk`, `sentence`, `text`, `reading` (định nghĩa trong `ICONS` của `toeic-common.js`).

## 6. Trạng thái `updating` / `available`

- `updating` → nhãn "Đang cập nhật". Trang Part hiện thông báo "Nội dung luyện tập đang được thầy Trần Bằng cập nhật…", không có nút làm bài.
- `available` → nhãn "Đang mở". Trang Part gọi module làm bài đã đăng ký của Part đó. Nếu chưa có module, vẫn hiện thông báo đang cập nhật (an toàn).
- Giá trị khác → coi như `updating`.

Mở một Part = sửa **chỉ** mục của Part đó trong `danh_sach_part.json` (`"status": "available"`, thêm `"module"` nếu có). Các Part khác giữ nguyên. Sau đó đổi `?v=` theo quy ước nếu có sửa file trong `assets/`.

## 7. Vị trí database của từng Part

Database công khai (đề, hình ảnh, audio) của Part N đặt trong thư mục `dataRoot` của Part đó, ví dụ Listening Part 1: `data/KHOA_LUYEN_DE_TOEIC/LISTENING/PART_1/`. Cấu trúc file bên trong **chưa được quyết định** – sẽ theo database thực tế giáo viên cung cấp.

Repo và website là CÔNG KHAI: **không** đặt đáp án, lời giải riêng, dữ liệu chấm điểm vào `data/`. `.gitignore` đã chặn `*.csv`, `*.xlsx`, `dap_an*.json`.

## 8. Tích hợp module làm bài cho một Part (giai đoạn sau)

1. Tạo `assets/js/toeic/parts/part-1.js` (IIFE, không tạo biến toàn cục):
   ```js
   (function () {
     "use strict";
     App.Toeic.registerPartModule("TOEIC_L_P1", {
       mount(container, part, ctx) {
         // container: khu "Danh sách đề luyện tập"; part: metadata đã kiểm tra;
         // ctx.dataRoot = "data/KHOA_LUYEN_DE_TOEIC/LISTENING/PART_1/"
         // Chỉ tải dữ liệu của Part này, khi học sinh thực sự mở Part.
       }
     });
   })();
   ```
2. Trong `danh_sach_part.json`, mục Part 1: `"status": "available"`, `"module": "assets/js/toeic/parts/part-1.js"`.
3. `toeic-part.js` tải module bằng `App.loadScript()` chỉ khi mở đúng Part đó; module lỗi chỉ hiện thông báo lỗi trong Part đó.
4. Lưu tạm bài làm (nếu có): dùng khóa localStorage riêng, ví dụ `tb-toeic-draft-v1-<ID Part>-<mã đề>`. **Không** dùng/đổi khóa `tb-lesson-draft-v1-...` của khóa cũ.
5. Nộp bài/chấm điểm TOEIC (nếu có) cần thiết kế riêng với Apps Script và sheet đáp án – chưa làm.

## 9. Chưa triển khai (giai đoạn 1)

Câu hỏi/đề/database mẫu, audio, hình ảnh, PDF, đáp án, transcript, bản dịch, lời giải, từ vựng; trình phát audio, trình đọc PDF, giao diện làm bài, đồng hồ, đảo câu, chấm điểm, bảng quy đổi điểm, nộp bài TOEIC, Google Sheets mới, sửa Apps Script, Full Test, đăng nhập, thanh toán.

## 10. Lưu ý để không ảnh hưởng khóa cũ

- Không đổi `ID`, `DATA_ROOT`, khóa localStorage, `CODE_PREFIX` của `grammar`, `tenses`; không đổi `DEFAULT_COURSE` (vẫn `grammar` – đường dẫn cũ `bai-tap.html#B03` phụ thuộc vào đó).
- Không đổi `APPS_SCRIPT_URL`, `CLASSES`, `EXAM_FORMATS`, `apps-script/Code.gs`, `tools/dong_bo_hoc_lieu.py` khi làm việc với TOEIC.
- Không ép khóa TOEIC vào `course.js`/`lesson.js`/`bai-tap.html`.
- CSS TOEIC chỉ trong `assets/css/toeic.css` dưới `.toeic-page`. Sửa `style.css` dùng chung phải tối thiểu (giai đoạn 1 chỉ thêm thu gọn menu ở 761–900px vì menu có thêm mục thứ tư).
- Mỗi lần sửa file trong `assets/` hoặc `data/topics.js`: đổi `?v=` trong mọi trang HTML (`index.html`, `grammar.html`, `tenses.html`, `bai-tap.html`, `topic.html`, `toeic.html`, `toeic-part.html`) cùng một giá trị.
- Kiểm thử bằng `python3 -m http.server 8000`; khi thử nộp bài phải giả lập Apps Script, không gửi vào Google Sheets thật.

## 12. Listening Part 1 (đã tích hợp)

- Dữ liệu: `data/KHOA_LUYEN_DE_TOEIC/LISTENING/PART_1/` (`index.json`, `test_01..10/{data.json, audio/, questions/, preview/}`), xem README trong thư mục.
- Module: `assets/js/toeic/parts/part-1.js` (đăng ký `TOEIC_L_P1`); giao diện trong `assets/css/toeic.css` (tiền tố `p1-`). `toeic-part.js` truyền thêm `ctx.section`, `ctx.setFocus(bool)` (body `.toeic-focus` ẩn phần giới thiệu khi làm bài).
- URL tài nguyên: `indexURL` = URL tuyệt đối của `index.json` (tính từ `document.baseURI`); `dataURL = new URL(test.data, indexURL)`; `audio = new URL(data.audio, dataURL)`; PDF `new URL(q.image, dataURL)`; ảnh WebP = `q.image` đổi `questions/` → `preview/`, `.pdf` → `.webp`. Mọi URL phải nằm trong thư mục Part 1.
- Màn hình theo hash: danh sách (trống), `#test-01`, `#test-01-ket-qua`, `#test-01-luyen-lai`, `#test-01-luyen-lai-ket-qua`.
- Audio: một `<audio controls preload="none">` cho cả đề, không tự phát; tốc độ 0.75–1.25×. Chuyển câu/chọn đáp án/phóng to không đụng tới audio; rời đề → dừng và gỡ audio.
- Lưu cục bộ (website không có tài khoản): bài dở `tb-toeic-draft-v1-TOEIC_L_P1-<ID đề>[-retry]` (kèm `DATA_VERSION`, danh sách ID câu, vị trí audio); lịch sử `tb-toeic-history-v1-TOEIC_L_P1` (tối đa 20 lần/đề, mỗi lần có `attemptId` để không ghi trùng). Không gửi Google Sheets.
- Chấm: so đáp án đã chọn với `correctAnswer`; điểm = số đúng / tổng câu và %, tách Sai và Bỏ trống. Không quy đổi thang 990.
- Luyện lại câu sai và bỏ trống: giữ số câu gốc, audio đầy đủ (học sinh tự tua); lưu `mode: "retry"`, không thay điểm bài gốc trên danh sách.
- Làm bài: ảnh bên trái, số câu, A–D, câu trước/sau và bảng số câu bên phải. Câu "Look at the picture marked number N in your test book." giống nhau ở mọi câu nên chỉ nêu trong menu Hướng dẫn; `question` có nội dung khác vẫn hiện.
- Chữa bài: `App.ToeicReview` (mục 12b). Part 1 chưa có mốc thời gian từng câu nên không có nút nghe riêng câu.

## 12b. Chữa bài từng câu, dùng chung Part 1 và Part 2 (`assets/js/toeic/toeic-review.js`)

- `App.ToeicReview.createReview({ kind, items, audio, media, canFlag })` dựng khu chữa bài (tiền tố CSS `rv-`); `createSummary({...})` dựng thanh kết quả. Cấu trúc `items` ghi ở đầu file. Nạp trong `toeic-part.html`, trước `toeic-part.js`.
- Bộ lọc: Tất cả, Câu sai, Bỏ trống, Sai và bỏ trống, Đã đánh dấu (chỉ Part 2). Nút trước/sau và tiến độ đi theo bộ lọc.
- `clip` chỉ lấy từ `startSec`/`endSec` của database. Không có mốc thì ẩn "Nghe lại câu"; học sinh nghe cả bài và tự đặt điểm đầu, điểm cuối để lặp. Bổ sung mốc cho Part 1: truyền `clip` trong `part-1.js` là nút nghe riêng câu tự hiện.
- "Thử nghe lại trước khi xem đáp án": transcript, đáp án, lời giải không có trong DOM cho tới khi bấm xem. Lượt thử chỉ ở bộ nhớ trang, không ghi lịch sử, không gửi Google Sheets.
- Lưu cục bộ duy nhất: `tb-toeic-review-v1` (bật/tắt dịch, từ vựng, tự phát).

## 12c. Chữa bài theo nhóm, dùng chung Part 3 và Part 4 (`assets/js/toeic/toeic-group-review.js`)

- `App.ToeicGroupReview.create({ kind, noun, audio, extra, data, att, graded })` trả về `{ el, nav, settings, guide, shortcuts, enter, destroy }`. Dùng lại bộ lọc, đoạn nghe, từ vựng của `toeic-review.js` (`App.ToeicReview.parts`). CSS tiền tố `gr-`. Chỉ đọc lượt đã nộp.
- Từ 760px: hai cột 47/53 vừa phần màn hình còn lại, mỗi cột cuộn riêng. Dưới 760px: tab Câu hỏi / Transcript / Giải thích, thanh nghe lại dính phía trên, danh sách câu mở từ thanh dưới.
- Database hiện chỉ có `startSec`/`endSec` theo nhóm. Ba trường tùy chọn dưới đây, khi được bổ sung vào `data.json`, sẽ tự bật tính năng tương ứng (không cần sửa mã, không được điền số ước lượng):
  - `conversations[].transcriptTimes` / `talks[].transcriptTimes`: `[[đầu, cuối], …]` (giây), cùng độ dài `transcript[]` → tô vàng lời đang phát, "Tự cuộn theo audio", "Về đoạn đang nghe".
  - `questions[].evidenceLines`: số thứ tự (từ 0) các phần tử `transcript[]` là dẫn chứng → tô xanh và cuộn tới.
  - `questions[].startSec`/`endSec` hẹp hơn mốc nhóm, kèm `evidenceLines` → nút "Nghe đoạn chứa đáp án".
- Hình đi kèm: `image` ở câu hoặc ở nhóm (đường dẫn tương đối so với `data.json`) hiện cả khi làm bài lẫn khi chữa. Hiện mọi câu đều `image: null`.

## 13. Listening Part 2 (đã tích hợp)

- Dữ liệu: `data/KHOA_LUYEN_DE_TOEIC/LISTENING/PART_2/` (`index.json`, `test_01..10/{data.json, audio/Test_XX.mp3}`). Chỉ sao chép thư mục `TOEIC_LISTENING/PART_2` của gói; **không** đưa `teacher/`, ZIP, file Word hay prompt vào repo.
- Module: `assets/js/toeic/parts/part-2.js` (đăng ký `TOEIC_L_P2`); giao diện trong `assets/css/toeic.css` (tiền tố `p2-`, dùng lại một số lớp `p1-`).
- URL: `indexURL` tuyệt đối từ `document.baseURI` (chạy được dưới `/hoc-toeic-thay-tran-bang/`); `dataURL = new URL(test.data, indexURL)`; `audio = new URL(data.audio, dataURL)`. Chỉ nạp `index.json` ở danh sách, `data.json` khi mở đề, MP3 khi học sinh bấm Bắt đầu (`preload="none"`). Lỗi HTTP/JSON có nút "Thử lại".
- Màn hình theo hash: danh sách (trống), `#test-01`, `#test-01-ket-qua` (lượt mới nhất), `#test-01-luot-N` (xem lại lượt N), `#test-01-luyen-lai` (chỉ khi được chấm).
- Phiếu trả lời: 3 cột (≤900px 2 cột, ≤620px 1 cột), số hàng tính từ số câu thực tế, thứ tự Tab theo số câu; câu đang phát có viền đậm (theo `startSec`/`endSec`). Hiển thị `q.number`; `q.position` chỉ để tính tiến độ; khóa lưu là `q.id`. Mỗi câu có nhóm radio A/B/C và nút ⚑ "đánh dấu nghe lại"; có bộ đếm và nút "Tới câu chưa làm" (phím N).
- Audio: một trình phát cho cả đề, tốc độ 0.75–1.25×, tiếp tục từ vị trí đã lưu sau khi học sinh bấm; đổi câu/chọn đáp án không đụng tới audio; rời đề → dừng và gỡ.
- Lưu cục bộ: nháp `tb-toeic-draft-v1-TOEIC_L_P2-<ID đề>[-retry]` (lựa chọn, đánh dấu, vị trí audio, `DATA_VERSION`); lịch sử `tb-toeic-history-v1-TOEIC_L_P2` (mỗi lượt có `attemptId` chống nộp đúp). Website không có tài khoản nên dữ liệu gắn với trình duyệt.
- **Điều kiện chấm** (đọc `answerStatus` ở cấp đề và cấp câu):
  - Đề `practice` hoặc `verified` mới chấm. `unverified`/thiếu khóa → chỉ lưu lựa chọn, hiện "Chưa có đáp án đã xác minh. Bài làm sẽ được lưu để xem lại.", điểm `null`.
  - Chỉ chấm câu có `scorable === true`, `answerStatus` cấp câu `practice`/`verified` và `correctAnswer` thuộc `options`. Câu `review` (scorable false) không vào tử số, mẫu số, sai hay bỏ trống; sau nộp chỉ hiện "Gợi ý".
  - Mẫu số 0 → điểm `null` (không tính 0). Đề `practice` ghi "Điểm luyện tập theo đáp án tham khảo từ audio"; `verified` ghi "Điểm theo đáp án đã xác minh".
  - Kết quả: số đúng / số câu được chấm, %, sai, trống, số câu không chấm. Không quy đổi 990.
- Chữa bài từng câu bằng `App.ToeicReview` (mục 12b; chỉ dựng vào DOM sau khi nộp, dùng textContent): `transcript.prompt` + `translation.prompt`, rồi A/B/C kèm dịch, đánh dấu "Em chọn" và "Đáp án đúng"/"Đáp án gợi ý", `explanation.summary`, `vocabulary[]` (word, meaning, example, exampleTranslation). Mục không có dữ liệu thì không hiện.
- Nghe lại từng câu: dùng chung audio của đề, tua tới `startSec`, dừng ở `endSec`; bấm câu khác, "Nghe cả bài", tự tua ra ngoài đoạn hoặc rời trang đều hủy đoạn đang phát.
- Luyện lại: chỉ câu được chấm mà sai hoặc bỏ trống, giữ số gốc, audio chung, lưu `mode: "retry"`.
- Lịch sử cũ giữ nguyên (cùng `DATA_VERSION` vì ID câu không đổi); lượt nộp khi đề còn `unverified` vẫn có `score: null`, không tính lại.
- Dữ liệu hiện tại: `practice` (đáp án suy từ audio, chưa có khóa chính thức). Test 03 câu 20, Test 08 câu 15, Test 09 câu 37 là `review`. Tổng 297 câu được chấm.
- Cập nhật đáp án: sao chép lại `PART_2` từ gói mới (so sánh trước, không ghi đè khóa đã `verified` bằng bản kém hơn). JSON công khai nên ai cũng đọc được đáp án qua DevTools; chỉ dùng để luyện tập.
- Không dùng `answer_key.csv`, Word hay `teacher/` trong website; không tự suy đáp án.

## 14. Listening Part 3 (đã tích hợp)

- Dữ liệu: `data/KHOA_LUYEN_DE_TOEIC/LISTENING/PART_3/` (`index.json`, `test_01..10/{data.json, audio/Test_XX.mp3}`). Chỉ sao chép thư mục `TOEIC_LISTENING/PART_3` của gói; **không** đưa `teacher/`, ZIP, Word, CSV, prompt hay báo cáo vào repo.
- Module: `assets/js/toeic/parts/part-3.js` (đăng ký `TOEIC_L_P3`); giao diện trong `assets/css/toeic.css` (tiền tố `p3-`, dùng lại `p1-`/`p2-`).
- URL: `indexURL` tuyệt đối (theo `document.baseURI`) → `new URL(test.data, indexURL)` → `new URL(data.audio, dataURL)` (= `test_XX/audio/Test_XX.mp3`). Kiểm tra `response.ok` và JSON; lỗi có nút "Tải lại".
- Kiểm tra cấu trúc khi tải đề (lỗi → báo "Dữ liệu đề không hợp lệ", không chấm): số `conversations`, `questions` khớp `totalConversations`, `totalQuestions` của file đề, mỗi nhóm có `questionIds`, mỗi câu tìm được qua Map theo `id` và `q.conversationId === group.id`, `options` là đối tượng đủ A–D. Thứ tự giữ nguyên theo nhóm; hiển thị `q.number` (41–70), `q.position` chỉ để tính tiến độ.
- Làm bài: một nhóm 3 câu mỗi màn ("Hội thoại 01 · Câu 41–43"), nút Trước/Sau, 10 nút nhóm, bảng 30 ô (ghi số câu + đáp án đã chọn/–/⚑), bộ đếm đã làm/còn trống/đánh dấu, "Tới câu chưa làm", "Bỏ chọn", "Nghe lại" (đánh dấu). Lời thoại, đáp án, dịch, giải thích, từ vựng không có trong DOM trước khi nộp.
- Audio: một `<audio>` cho cả đề, chỉ phát khi học sinh bấm; tốc độ 0.75–1.25×, thanh âm lượng. Chế độ "Nghe cả đề" (mặc định) phát liên tục; tùy chọn "Tự chuyển tới hội thoại đang phát" (mặc định tắt). Chế độ "Luyện từng đoạn" dùng `group.startSec`/`endSec`: đợi `loadedmetadata`, tua một lần, phát, dừng ở cuối nhóm; đổi chế độ/đề/rời trang thì dọn listener và dừng audio. Thiếu mốc → "tua thủ công". Máy chủ phải hỗ trợ HTTP Range để tua xa (GitHub Pages có; `python -m http.server` thì không).
- Lưu cục bộ (website chưa có tài khoản): nháp `tb-toeic-draft-v1-TOEIC_L_P3-<ID đề>[-retry]` (lựa chọn theo `q.id`, đánh dấu, nhóm đang xem, chế độ nghe, vị trí nghe, `DATA_VERSION`); lịch sử `tb-toeic-history-v1-TOEIC_L_P3` (`attemptId` chống ghi trùng).
- Chấm luyện tập: đề `practice`/`verified`; chỉ câu `scorable === true`, trạng thái câu `practice`/`verified`, `correctAnswer` thuộc A–D. Kết quả: đúng / tổng câu hợp lệ, %, sai, trống (+ không tính điểm). Mẫu số 0 hoặc `unverified` → điểm `null`. Ghi rõ "Đáp án tham khảo từ audio". Không quy đổi 990.
- Chữa bài: `App.ToeicGroupReview` (mục 12c). `transcript[i]` đi cặp với `translation[i]`, người nói A (chỉ số chẵn) / B (lẻ); database không có tên hay giới tính người nói. Mọi chữ qua textContent.
- Luyện lại: câu sai và bỏ trống theo nhóm gốc (số gốc, cùng audio), chỉ tính các câu đang luyện, lưu `mode: "retry"`, không thay kết quả bài đầy đủ.
- JSON công khai nên ai cũng đọc được đáp án; chỉ dùng luyện tập.

## 15. Listening Part 4 (đã tích hợp)

- Dữ liệu: `data/KHOA_LUYEN_DE_TOEIC/LISTENING/PART_4/` (`index.json`, `test_01..10/{data.json, audio/Test_XX.mp3}`), chỉ sao chép `TOEIC_LISTENING/PART_4` của gói (không `teacher/`, ZIP, Word, CSV, prompt, báo cáo).
- Module: `assets/js/toeic/parts/part-4.js` (đăng ký `TOEIC_L_P4`), cùng cấu trúc và hành vi với Part 3 (mục 14), dùng lại CSS `p3-` (+ `p4-para`). Khác Part 3:
  - Nhóm là `data.talks` (10 bài nói), liên kết `q.talkId === group.id`; số câu 71–100; tiêu đề "Bài nói 01 · Câu 71–73".
  - Lời bài nói: mỗi phần tử `transcript[i]` là một đoạn của một người nói, đi cặp với `translation[i]`; **không** gắn nhãn A/B.
  - `vocabulary[]` gồm word, meaning, example (không có exampleTranslation; nếu có thì vẫn hiện).
- Lưu cục bộ: `tb-toeic-draft-v1-TOEIC_L_P4-<ID đề>[-retry]`, `tb-toeic-history-v1-TOEIC_L_P4`.
- Chấm luyện tập, chữa bài, nghe lại từng bài nói, luyện lại câu sai/bỏ trống: như Part 3.

## 16. Reading Part 5 (đã tích hợp)

- Dữ liệu: `data/KHOA_LUYEN_DE_TOEIC/READING/PART_5/` (`index.json`, `test_01..10/{questions.json, answers.json}`), chỉ sao chép `TOEIC_READING/PART_5` của gói (không `teacher/`, Word, CSV, SQLite, `rebuild.py`, ZIP, prompt, báo cáo). Không sửa tay JSON.
- Module: `assets/js/toeic/parts/part-5.js` (đăng ký `TOEIC_R_P5`), CSS `p5-` trong `toeic.css` (dùng lại một số lớp `p1-`, `p2-`, `p3-`).
- Đường dẫn: `indexURL = new URL(dataRoot + "index.json", document.baseURI)`; đề và đáp án dùng `new URL(t.questions, indexURL)` và `new URL(t.answers, indexURL)`, và phải nằm trong thư mục PART_5. Chạy đúng ở `/hoc-toeic-thay-tran-bang/`.
- Kiểm tra dữ liệu khi tải: HTTP, JSON, `testId` (`P5_Txx`) và `version` khớp `index.json`, ID câu duy nhất, đúng 4 lựa chọn A–D, số câu bằng `totalQuestions`. Lỗi thì hiện thông báo có nút Tải lại, không cho làm/chấm.
- Luồng tải: danh sách chỉ tải `index.json`; mở đề chỉ tải `questions.json` (hủy request cũ bằng AbortController khi đổi đề); `answers.json` chỉ tải khi nộp bài hoặc xem chữa.
- Đảo: mặc định giữ thứ tự Word. Khi bắt đầu lượt mới có thể chọn đảo câu và/hoặc đảo phương án. Lượt lưu một lần `order` (thứ tự ID câu) và `optOrder[id]` (mảng mã gốc theo thứ tự hiển thị). Radio `name = q.id`, `value` = mã gốc; nhãn hiển thị A–D theo vị trí. Chữa bài hiện nhãn đã hiển thị cùng nguyên văn phương án.
- Chấm: hàm `score(paper, key, picks)` chuyển nguyên từ `score.mjs` của gói (cùng kiểm tra testId/version, cùng lỗi). Chấm theo `key.answers[q.id].correctAnswer`, tách đúng/sai/trống, hiện số đúng/tổng và %, không quy đổi 990. Câu `needsReview` vẫn tính điểm, hiện cảnh báo và `note` khi chữa. Luyện lại câu sai/bỏ trống truyền danh sách câu con vào `score` với cùng testId/version, lưu lịch sử `mode: "retry"` riêng.
- Nộp: hỏi xác nhận (liệt kê câu trống, câu đánh dấu), khóa lựa chọn trong lúc tải đáp án, lỗi mạng thì giữ bài, không ghi điểm. Chống ghi trùng theo `attemptId`.
- Lưu cục bộ (không có tài khoản, lưu theo trình duyệt): `tb-toeic-draft-v1-TOEIC_R_P5-<testId>[-retry]` (testId, version, attemptId, order, optOrder, picks, flags, pos, thời gian), `tb-toeic-history-v1-TOEIC_R_P5`. Nháp khác `version` bị bỏ và báo cho học sinh; lượt cũ khác phiên bản chỉ hiện điểm đã lưu.
- Cập nhật dữ liệu từ Word và CSV: sửa `teacher/Part5_De.docx`, `teacher/Part5_Key.csv` trong gói nguồn → `python rebuild.py` → `node test.mjs` (phải `PASS`) → chép đè `TOEIC_READING/PART_5` vào thư mục dữ liệu trên. Xem README của thư mục dữ liệu.
- Bảo mật: web tĩnh nên ai cũng xem được `answers.json` qua mạng. Muốn giấu đáp án cần máy chủ chấm điểm riêng.

## 17. Reading Part 6 (đã tích hợp)

- Dữ liệu: `data/KHOA_LUYEN_DE_TOEIC/READING/PART_6/` (`index.json`, `test_01..10/{questions.json, answers.json}`), chỉ sao chép `TOEIC_READING/PART_6` của gói (không `teacher/`, Word, CSV, SQLite, `rebuild.py`, ZIP, prompt). Không sửa tay JSON.
- Module: `assets/js/toeic/parts/part-6.js` (đăng ký `TOEIC_R_P6`), cùng khung với Part 5 (mục 16): đường dẫn `new URL(t.questions, indexURL)` / `new URL(t.answers, indexURL)`, chỉ tải `index.json` ở danh sách, `questions.json` khi mở đề (AbortController hủy request cũ), `answers.json` khi nộp/xem chữa. CSS `p6-` trong `toeic.css`.
- Kiểm tra khi tải: testId, version, số câu/số đoạn khớp `index.json`, ID câu và đoạn duy nhất, đủ 4 lựa chọn A–D, `q.passageId` trùng đoạn chứa nó, mỗi mã trong `questionIds` xuất hiện đúng một lần trong `body` dưới dạng `{{id}}`, không có dấu lạ, mọi câu thuộc một đoạn. Lỗi thì báo, giữ nháp, có nút Tải lại.
- Hiển thị: `Map` theo `q.id`; mỗi lần một đoạn. `body` được tách thành nút text và nút chỗ trống `(141)` (không dùng innerHTML; `white-space: pre-line` giữ xuống dòng). Máy tính: đoạn bên trái (dính khi cuộn), câu bên phải; ≤900px xếp dọc, bấm chỗ trống tới câu, nút "↑ Về đoạn văn" quay lại. Chọn phương án thì chữ được điền vào chỗ trống; "Xóa lựa chọn" trả về trống. Đoạn `source: "supplement"` có nhãn "Đoạn bổ sung" khi làm và khi chữa.
- Điều hướng: Trước/Sau, 4 nút đoạn (x/3), bảng 12 câu, đánh dấu, "Tới câu chưa làm", bộ đếm câu trống.
- Đảo phương án (tùy chọn khi bắt đầu lượt mới): `optOrder[id]` lưu một lần, radio `value` là mã gốc. Thứ tự đoạn và chỗ trống luôn như Word.
- Chấm: `score(paper, key, picks)` chuyển nguyên từ `score.mjs` (details gồm `correctAnswer`, `explanation`, `needsReview`, `answerText`). Hiện đúng/tổng, %, không quy đổi thang TOEIC; ghi "Đáp án luyện tập chưa đối chiếu đáp án chính thức".
- Chữa: mỗi đoạn được điền đáp án đúng; chỗ sai ghi "[em chọn: …]", chỗ trống ghi "[em bỏ trống]", có ✓/✗/– ngoài màu. Từng câu hiện phương án theo thứ tự học viên đã thấy, đáp án, giải thích tiếng Việt, cảnh báo `needsReview`. Lọc Sai/Bỏ trống/Đánh dấu/Cần rà soát.
- Luyện lại: chỉ các câu sai/bỏ trống, hiển thị trong đoạn gốc; các chỗ trống khác bị khóa và điền sẵn đáp án (`locked`). Chỉ các câu luyện được đưa vào `paper.questions` khi chấm; lịch sử `mode: "retry"` riêng.
- Lưu cục bộ: `tb-toeic-draft-v1-TOEIC_R_P6-<testId>[-retry]` (testId, version, attemptId, order, passages, locked, optOrder, picks, flags, pos = đoạn đang xem, cur, thời gian), `tb-toeic-history-v1-TOEIC_R_P6`. Nháp khác `version` bị bỏ và báo; lượt cũ khác phiên bản chỉ hiện điểm đã lưu.
- Cập nhật dữ liệu: sửa `teacher/Part6_De.docx`, `teacher/Part6_Key.csv` trong gói nguồn → `python rebuild.py` → `node test.mjs` (`PASS 120`) → chép đè `TOEIC_READING/PART_6`. Xem README của thư mục dữ liệu.

## 18. Reading Part 7 (đã tích hợp, bài đọc dạng văn bản)

- Dữ liệu: `data/KHOA_LUYEN_DE_TOEIC/READING/PART_7/` (`index.json`, `test_01..10/{questions.json, answers.json}`), chỉ sao chép `TOEIC_READING/PART_7` của gói văn bản (không `teacher/` gồm Word, CSV, SQLite; không `export.py`, `preview.html`, `render.mjs`, `score.mjs`, `test.mjs`, ZIP, prompt). Không sửa tay JSON. Không còn ảnh `media/*.jpg`, PDF hay `searchText`.
- Module: `assets/js/toeic/parts/part-7.js` (đăng ký `TOEIC_R_P7`), cùng khung với Part 5–6 (mục 16–17). CSS `p7-` trong `toeic.css`.
- Đường dẫn: `questionsURL = new URL(t.questions, indexURL)`, `answersURL = new URL(t.answers, indexURL)` (tuyệt đối, chạy dưới `/hoc-toeic-thay-tran-bang/`). Danh sách chỉ tải `index.json`; mở đề chỉ tải `questions.json` của đề đó; `answers.json` chỉ tải khi nộp/xem lại. JSON tải với `cache: "no-cache"` nên luôn kiểm tra bản mới; module được nạp kèm `?v=<thời gian>`.
- Kiểm tra khi tải: testId, version, số câu/số nhóm khớp `index.json`, ID câu/nhóm duy nhất, `kind` có giá trị (không giả định số tài liệu hay số câu mỗi nhóm), câu đủ nội dung và 4 lựa chọn A–D, `q.passageId` khớp nhóm, mọi câu thuộc đúng một nhóm, và `blocks` hợp lệ: `paragraph` có `text`, `table` có `rows` là mảng hàng, mỗi hàng là mảng ô chữ. Thiếu/sai `blocks` → báo "đề P7_Txx, nhóm P7_Txx_Gyy (câu …) thiếu nội dung bài đọc (blocks)" và nút Thử lại, **không** quay về ảnh/PDF. Nhóm sắp theo `position`.
- Hiển thị bài đọc (`renderBlocks`, tương đương `render.mjs` của gói): duyệt `blocks` theo thứ tự; `paragraph` → `<p class="p7-para">` (textContent, `white-space: pre-line`); `table` → `<div class="p7-tbl-wrap">` (cuộn ngang riêng) + `<table><tbody><tr><td>`; không coi hàng đầu là tiêu đề; không dùng innerHTML. Văn bản chọn, sao chép, tra từ được; trình duyệt vẫn zoom được.
- Giao diện: máy tính hai cột, bài đọc bên trái (dính khi cuộn, cuộn độc lập, nhớ vị trí đọc của từng nhóm), câu hỏi bên phải (fieldset/legend, radio trong label, phím mũi tên). Cỡ chữ A−/A+ 14–26 px (mặc định 17) cho cả đoạn văn và bảng, lưu ở `tb-toeic-p7-font-v1`, giữ khi đổi nhóm, đổi đề, tải lại và ở trang chữa bài. ≤900px xếp dọc: thanh công cụ bài đọc dính dưới đầu trang có "↓ Câu đang làm"; mỗi câu có "↑ Bài đọc" đưa về đúng chỗ đang đọc dở. `reviewStatus: "ocr_unverified"` → dòng nhỏ "Văn bản nhận dạng từ bản in, chưa được đối chiếu từng chữ."
- Điều hướng: Nhóm trước/sau, bản đồ nhóm (x/n), bản đồ 48 câu, đánh dấu xem lại, "Tới câu chưa làm", bộ đếm đã làm/chưa làm.
- Đảo (tùy chọn khi bắt đầu lượt mới): đảo nguyên nhóm (câu luôn đi cùng bài đọc) và/hoặc đảo phương án (`optOrder[id]` mã gốc, lưu một lần).
- Chấm: `score(paper, key, picks)` chuyển nguyên từ `score.mjs` (kiểm tra testId, version, đủ khóa; `picks[questionId]` là mã gốc A–D). Hiện đúng/sai/trống, % trên tổng số câu, kết quả từng nhóm, nhãn "Đáp án tham khảo", không quy đổi thang TOEIC, không tự tạo lời giải. Xem lại: bài đọc văn bản của từng nhóm (mục "Xem bài đọc", có A−/A+), lựa chọn theo thứ tự học viên đã thấy, đáp án tham khảo, "⚠ Cần rà soát" cho `needsReview`. Luyện lại câu sai/bỏ trống (kèm bài đọc của nhóm), lưu riêng `mode: "retry"`.
- Lưu cục bộ: `tb-toeic-draft-v1-TOEIC_R_P7-<testId>[-retry]` (testId, version, attemptId, order, passages, optOrder, picks, flags, pos = nhóm đang xem, cur, student, thời gian), `tb-toeic-history-v1-TOEIC_R_P7`. Website chưa có tài khoản nên "người dùng" là trình duyệt; mỗi đề một khóa riêng.
- Chuyển từ bản ảnh (12/2026): bảng `LEGACY` trong module ghi phiên bản ảnh cũ của từng đề và dấu vân tay nội dung (ID nhóm + danh sách câu, ID/số/nội dung câu, 4 phương án; khóa đáp án riêng). Đã đối chiếu: cả 10 đề giống hệt nhau, chỉ khác phần bài đọc. Khi mở đề, nháp phiên bản cũ được sao lưu vào `tb-toeic-draft-backup-v1-TOEIC_R_P7-<testId>[-retry]-<phiên bản cũ>`, rồi chỉ được chuyển sang phiên bản mới nếu dấu vân tay của đề vừa tải trùng khớp (giữ attemptId, lựa chọn, đánh dấu, thông tin học sinh; báo cho học sinh). Nháp khác phiên bản không có trong `LEGACY` vẫn được sao lưu rồi bỏ, học sinh bắt đầu lượt mới. Lịch sử không bị sửa: lượt nộp ở bản ảnh giữ `version` cũ và điểm đã lưu; nếu dấu vân tay đề và khóa khớp thì xem lại chi tiết bằng bài đọc văn bản. Không chấm lại, không gửi lại bài cũ.
- Gửi Google Sheets: như mục 19 (chỉ lượt `full`, `submissionId = attemptId`, chống gửi trùng). Kiểm thử phải chặn `script.google.com` bằng mock.
- Thay bộ đề: sửa `questions.json`/`answers.json` trong gói nguồn → `python export.py` → `node test.mjs` (`PASS 480`, `PASS 134`) → chép đè `TOEIC_READING/PART_7`. Đề nào đổi nội dung câu/phương án/khóa thì nháp cũ không được ghép (khác `version`, không có trong `LEGACY`). Xem README của thư mục dữ liệu.

## 18b. Giao diện Reading Part 5, 6, 7 (cập nhật 22/12/2026)

Phần hiển thị ở mục 16–18 đã thay bằng khung chung; dữ liệu, chấm điểm, nháp, lịch sử và bản gửi giữ nguyên.

- `assets/js/toeic/toeic-reading.js`: khung làm bài và chữa bài dùng chung cho 3 Part (hai cột, thẻ Bài đọc / Câu hỏi trên màn hình hẹp, nhớ vị trí đọc từng đoạn, cài đặt ⚙).
- `assets/js/review-nav.js` + `assets/css/review-nav.css` (`window.ReviewNav`): bộ lọc, bảng số câu, nút trước/sau khi chữa bài; dùng cả ở IELTS Reading, ngữ pháp và Luyện nghe.
- Part 5: 1, 5 câu mỗi trang hoặc tất cả. Tự sang câu sau mặc định tắt.
- Lượt nộp từ 22/12/2026 lưu thêm `student` (tên, lớp) trong lịch sử trên máy để trang Việc học của tôi tách đúng người. Bản gửi Google Sheets không đổi.
- Kiểm thử: `node tools/kiem-thu-giao-dien/p05-toeic-part5.cjs`, `p06-toeic-part67.cjs`, `p14-thao-tac.cjs`.

## 19. Thông tin học sinh và gửi kết quả về Google Sheets

- Module dùng chung: `assets/js/toeic/toeic-submission.js` (`App.ToeicSubmit`), nạp trong `toeic.html` và `toeic-part.html` sau `toeic-common.js`. CSS tiền tố `tsub-` trong `toeic.css`. Danh sách lớp: `SITE_CONFIG.TOEIC_CLASSES` (riêng, không dùng `CLASSES` của hai khóa cũ). Backend: `apps-script/Toeic.gs` + một dòng `submit_toeic` trong `doPost` của `Code.gs`. Cài đặt cho giáo viên: [HUONG-DAN-GOOGLE-SHEETS-TOEIC.md](HUONG-DAN-GOOGLE-SHEETS-TOEIC.md).
- Mỗi Part chỉ gắn ở hai điểm (đánh dấu bằng chú thích `[Gửi kết quả TOEIC]`):
  1. **Trước khi bắt đầu lượt làm cả đề**: Part 1–4 gọi `Sub.ask(...)` trong `showTest` trước khi tạo bản nháp (chưa dựng audio, chưa bấm giờ); Part 5–7 nhúng `Sub.fields(...)` vào màn hình bắt đầu, nút "Bắt đầu làm bài" chỉ tạo lượt khi `read()` hợp lệ. Thông tin lưu trong bản nháp (`draft.student`). Bản nháp cũ chưa có `student` → `Sub.ask(..., {resumed: true})` rồi làm tiếp đúng bản nháp đó.
  2. **Sau khi chấm và lưu lịch sử**: `Sub.submit({attemptId, part, testNumber, student, submittedAt, correct, total, wrong})` dùng đúng kết quả vừa chấm (không chấm lại), rồi `Sub.statusNode(attemptId)` hiện trạng thái dưới khối điểm.
- Chỉ lượt `mode === "full"` mới gửi (Part 2–4 thêm điều kiện `att.graded`). Lượt luyện câu sai, xem lại, tải lại trang không gửi. `submissionId` = `attemptId` của lượt.
- Câu sai = câu `wrong` + `blank` (bỏ trống tính là sai), theo **số câu gốc** (`q.number`), tăng dần, không trùng. Câu `unscored` (Part 2–4) không vào tổng và không vào danh sách câu sai. Luôn có `correctCount + wrongQuestions.length = totalQuestions`.
- Payload (text/plain, như hai khóa cũ): `{action:"submit_toeic", courseId, submissionId, studentName, className, part, testNumber, submittedAt, correctCount, totalQuestions, wrongQuestions}`. Thành công khi `ok === true` và `submissionId` khớp.
- localStorage: `tb-toeic-student-v1` (họ tên + lớp gần nhất, chỉ để điền sẵn), `tb-toeic-pending-submissions-v1` (hàng đợi, ghi TRƯỚC khi gửi, chỉ xóa khi máy chủ xác nhận), `tb-toeic-sent-submissions-v1` (300 mã gần nhất để hiện "Đã gửi"). Tự gửi lại khi mở trang TOEIC (giãn cách 1, 2, 4… phút, tối đa 6 giờ) và khi có sự kiện `online`; nút "Gửi lại kết quả" gửi ngay. Trình duyệt chặn localStorage: hàng đợi giữ trong bộ nhớ của trang.
- Máy chủ (`Toeic.gs`) kiểm tra lại toàn bộ, chống trùng theo `submissionId` (cột G ẩn) trong cùng một `LockService` lock, chặn công thức, không xóa dữ liệu, chỉ đụng 5 tab `TOEIC GEN`.
- Thêm lớp: thêm vào `TOEIC_CLASSES` (config.js) **và** `TOEIC.CLASSES` (Toeic.gs), chạy `setupToeicSheets`, cập nhật triển khai (Phiên bản mới, giữ URL).
