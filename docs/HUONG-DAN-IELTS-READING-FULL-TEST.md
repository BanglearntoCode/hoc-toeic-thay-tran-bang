# IELTS Academic Reading Full Test – kiến trúc, cấu hình và Google Sheets

## 1. Học sinh dùng thế nào
- Trang IELTS Reading (`ielts/reading.html`) có thẻ đỏ **IELTS ACADEMIC READING FULL TEST** phía trên 3 thẻ Passage → **Vào luyện đề** → `ielts/reading-full/index.html`.
- Danh sách 20 đề (Cambridge 15, 16, 18, 19, 20 × Test 1–4), chia nhóm theo sách. Mỗi đề hiện trạng thái (Chưa làm / Đang làm / Đã hoàn thành / Đang cập nhật), điểm và band gần nhất, điểm cao nhất, số câu từng Passage, các nút Bắt đầu / Tiếp tục / Làm lại / Xem kết quả.
- Mở đề → chọn **Practice** (đếm xuôi, tạm dừng được, không tự nộp, có nút học từ vựng trước) hoặc **Mock Test** (một đồng hồ 60:00 cho cả đề, cảnh báo 15/10/5/1 phút, đỏ 5 phút cuối, hết giờ tự nộp).
- Màn làm bài chia đôi: bài đọc bên trái, câu hỏi bên phải, mỗi cột cuộn riêng; kéo thanh giữa hoặc chọn 40/60 · 50/50 · 60/40; chữ A− A A+; tô màu vàng / xanh nhạt / hồng; ghi chú; Answer Sheet 40 câu ở cuối màn hình; đánh dấu câu phân vân. Điện thoại: tab Bài đọc / Câu hỏi, Answer Sheet thu gọn.
- Kết quả: tổng /40, band theo bảng của khóa học, điểm từng Passage, dạng câu, thời gian mở từng Passage, chữa bài chia đôi màn hình (dẫn chứng tô xanh lá khi database có), luyện lại câu sai (không đổi điểm), ôn từ vựng của đề.

## 2. Kiến trúc dữ liệu (không có database nội dung mới)
- Full Test **được tổng hợp lúc chạy** từ `index.json` của 3 Passage:
  - Passage 1: `ielts/data/reading/passage-1/index.json`
  - Passage 2: `ielts/reading-p2/data/reading/passage-2/index.json`
  - Passage 3: `ielts/reading-p3/data/reading/passage-3/index.json`
  Ghép theo `book` + `test` của từng bài. Không sao chép bài đọc, câu hỏi, đáp án, giải thích, dẫn chứng, từ vựng hay hình ảnh.
- Đăng ký bật/tắt: `ielts/data/index.json` → `skills[reading].passages[id="full-test"]` (`status: "available"`, `page: "../reading-full/index.html"`).
- Đề chỉ "sẵn sàng" khi có đủ 3 Passage cùng `book` + `test`, mỗi bài `status: "published"`, tổng số câu đúng 40 (số câu từng Passage lấy theo dữ liệu, không cố định 13/13/14), số câu liên tục 1–40, không trùng, câu nào cũng có đáp án. Thiếu / trùng / lệch → thẻ **Đang cập nhật** kèm lý do (không lấy Passage của đề khác bù vào).
- Ánh xạ số câu: `sourceQuestionId`, `sourceQuestionNumber`, `fullTestQuestionNumber`, `passageId` (`ielts/reading-full/js/rf-aggregate.mjs`). Dữ liệu gốc đã đánh số 1–13 / 14–26 / 27–40 nên số hiển thị giữ nguyên; nếu sau này có bài đánh số khác, lớp ánh xạ tự đổi số khi hiển thị, không sửa file gốc.
- Danh mục đề tường minh `ielts/data/reading/full-test/index.json` (do công cụ nhập sinh ra): mỗi đề ghi rõ 3 `parts` (`lessonId`, `file`, phạm vi câu). Trang Full Test vẫn ghép theo `book` + `test`, rồi **đối chiếu** với danh mục này: `file` được giải bằng `new URL(file, địa chỉ index)` và phải trùng đúng file bài đã ghép, `lessonId`, `passageNumber`, phạm vi 1–13 / 14–26 / 27–40 phải khớp. Lệch bất kỳ điểm nào → đề đó "Đang cập nhật", không ghép theo vị trí mảng, không lấy 8 bài luyện cũ vào đề Cambridge.
- Chấm: chọn bộ chấm theo bài (`ielts/js/scoring-select.mjs`): Passage 1 Cambridge (có `book`/`test`) dùng `ielts/js/grading-p1c.mjs` (bộ chấm đi kèm gói dữ liệu: câu 2 ô `splitFields`, nhóm chọn hai không lặp điểm, chuẩn hóa dấu nháy); 8 bài Passage 1 cũ vẫn dùng `ielts/js/grading.mjs`; Passage 2–3 dùng `ielts/js/grading-p23.mjs`. Trang luyện từng Passage và Full Test dùng cùng một bộ chọn, rồi cộng thành /40. Đáp án thiếu / lỗi → lượt "chưa chấm được", **không** ghi 0, không có band, bài làm vẫn được giữ.

### Hiện trạng dữ liệu (22/12/2026)
- Passage 1: 28 bài = 8 bài luyện cũ (giữ nguyên, nhóm "Bài luyện hiện có") + 20 bài Cambridge 15, 16, 18, 19, 20 (`cam-XX-test-Y.json`, nhóm "Cambridge 15, 16, 18, 19, 20").
- Passage 2 và Passage 3: 20 bài mỗi phần như trước; riêng Cam 20 Test 4 Passage 2 được bổ sung phần cuối bị cắt của đoạn C (lấy từ gói dữ liệu).
- Full Test: **20/20 đề sẵn sàng**, 800 câu, đúng hết = 40/40, trống hết = 0/40 cho từng đề.
- Từ vựng: 20 bài mới × 50 thẻ = 1.000 thẻ, nhánh riêng `ielts/data/vocabulary-p1c/` (từ điển cũ không bị ghi đè).

### Nhập / cập nhật gói Passage 1
```
node tools/nhap_ielts_reading_p1_cambridge.mjs <thư mục IELTS của gói> --dry   # chỉ báo cáo, không ghi
node tools/nhap_ielts_reading_p1_cambridge.mjs <thư mục IELTS của gói>         # ghi thật
node tools/tao_tu_vung_p1_cambridge.mjs                                       # dựng lại nhánh từ vựng P1 Cambridge
```
- Chạy lại nhiều lần không tạo bản sao: gộp mục lục theo `id`, đồng thời kiểm `book` + `test` + `passageNumber`.
- File cùng tên nhưng khác nội dung → bản của gói được lưu riêng `*.goi-<mã>.json` để giáo viên so sánh, file đang dùng không bị thay.
- Passage 2/3: chỉ vá đoạn văn mà bản trong repo kết thúc bằng "[…]" và bản của gói là phần nối tiếp; mọi khác biệt khác chỉ được báo cáo, giữ bản đang dùng.
- `answers.csv`, README, prompt và script kiểm tra của gói **không** được chép lên website.

### Thêm một quyển Cambridge mới (ví dụ Cambridge 21)
1. Thêm 4 bài Passage 1 `cam-21-test-Y.json` (có `book: 21`, `test: Y`, `passageNumber: 1`) và một dòng cho mỗi bài trong `ielts/data/reading/passage-1/index.json`; làm tương tự cho Passage 2 và 3 trong thư mục của chúng. Cách nhanh nhất là đưa vào gói cùng cấu trúc rồi chạy công cụ nhập ở trên.
2. Thêm 4 đề vào `ielts/data/reading/full-test/index.json` (công cụ nhập tự làm). Danh sách đề và nhóm sách được dựng từ dữ liệu, không cần sửa code.
3. Chạy `node tools/tao_tu_vung_p1_cambridge.mjs`, rồi `node tools/kiem_tra_reading_full_test.mjs`: đề mới phải hiện "Sẵn sàng", đúng hết 40/40.

## Từ vựng Passage 1 Cambridge
- Thẻ từ nằm sẵn trong từng bài (`vocabulary` của `cam-XX-test-Y.json`, 50 thẻ, set 1–5). `ielts/data/vocabulary-p1c/index.json` trỏ thẳng vào các file bài đó (`format: "reading-embedded"`), `dictionary.json` là từ điển gọn theo mã thẻ. Trang `vocab.html` chuyển đổi thẻ sang định dạng v3 lúc chạy, nên câu ví dụ không bị chép hai lần.
- Có Học nhanh 20 (set 1–2), Học đủ 50, Flashcard, Quiz 20 câu (dựng trong trình duyệt từ chính 50 thẻ của bài), điền từ. Tiến độ lưu theo học sinh + mã thẻ, như từ vựng cũ.
- Trong lúc làm Full Test không hiện từ vựng; chỉ mở sau khi nộp (nút "Ôn tập từ vựng của đề").

## 3. Kiểm tra dữ liệu
```
node tools/kiem_tra_reading_full_test.mjs [--out bao-cao.json]   # bảng 20 đề: số câu P1/P2/P3, đáp án, dẫn chứng, lý do "Đang cập nhật"
node --test tools/test_ielts_reading_full_test.mjs                # band 0–40, ghép đề, đối chiếu danh mục, chấm /40, choose_two đảo/lặp, câu 2 ô, YES≠TRUE…
```

## 4. Band Score
Dùng chung `ielts/js/full-test/band-score.mjs` (bảng Academic của giáo viên: 39–40 = 9.0 … 3–4 = 2.5, 0–2 = Below 2.5). Hiển thị một chữ số thập phân và ghi chú "Band Score được quy đổi theo bảng tham khảo của khóa học."

## 5. Gửi kết quả lên Google Sheets (MẶC ĐỊNH TẮT)
Mỗi lượt đã chấm gửi **một** dòng tổng hợp, action `ielts_full_test_submit` (cùng action với Listening Full Test), định danh `IELTS_READING_FULL_TEST`, vào tab **READING FULL K1 … READING FULL K5** theo lớp. Tab Listening `FULL TEST K1–K5` và các tab K1–K5 cũ không bị đổi.
Cột: thời điểm nộp, học sinh, lớp, kỹ năng, định danh, tên đề, mã đề, Cambridge, Test, chế độ, lần làm, bắt đầu, thời gian làm, P1 đúng, P1 tổng, P2 đúng, P2 tổng, P3 đúng, P3 tổng, đúng, tổng, Band Score, Band Label, tỷ lệ %, câu sai, câu bỏ trống, thống kê dạng câu, nhóm chọn hai, câu trả lời, mã lần nộp, thời điểm máy chủ nhận.
Không gửi highlight hay ghi chú cá nhân.

Các bước (giữ nguyên URL Web App, không tạo deployment mới):
1. Mở dự án Apps Script đang chạy → thay nội dung file `IeltsFullTest.gs` bằng `apps-script/IeltsFullTest.gs` mới (bản này nhận cả Listening và Reading; phần Listening giữ nguyên). Nếu dự án chưa có file này, làm theo `docs/HUONG-DAN-IELTS-LISTENING-FULL-TEST.md` mục 5 (thêm file + một dòng trong `doPost`).
2. (Tùy chọn) Chạy hàm `setupIeltsReadingFullTestTabs` một lần để tạo sẵn 5 tab READING FULL. Không chạy thì tab được tạo khi có lượt nộp đầu tiên.
3. **Deploy → Manage deployments → Edit (bút chì) → Version: New version → Deploy** (giữ nguyên URL /exec).
4. Bật phía website: `ielts/reading-full/js/rf-config.js` → `SYNC.ENABLED: true`.
- Tạm dừng nhận mà không deploy lại: Script Properties `IELTS_FULL_TEST_ENABLED = false` (dừng cả Listening và Reading Full Test; website giữ kết quả và gửi lại sau).
- Máy chủ kiểm tra lại: lớp chỉ IELTS K1–K5, tổng 40, điểm 3 Passage cộng đúng, số câu từng Passage 1–38, band khớp bảng; cùng `attemptId` gửi lại không ghi thêm dòng.

## 6. Lưu trên máy
Namespace riêng `ieltsReadingFull:v1:` (bản nháp từng đề theo học sinh: đáp án, câu đánh dấu, highlight, ghi chú, vị trí cuộn, Passage đang mở, deadline Mock; lịch sử lượt nộp; lượt luyện lại; hàng đợi gửi; tùy chọn cỡ chữ / tỉ lệ cột). Không đọc / ghi lịch sử của Reading Passage 1–3 hay Listening Full Test.
Bản nháp ghi `dataVersion` (băm id, revision, schemaVersion, mã và số thứ tự câu của 3 bài): khi dữ liệu đề đổi, bản nháp cũ bị bỏ kèm thông báo, không ghép đáp án sai câu.

## 7. Giới hạn
- Website tĩnh trên GitHub Pages: đáp án nằm trong file JSON công khai (ai mở được website đều tải được file bài). Giao diện học sinh không hiện đáp án trước khi nộp và không chép `answers.csv` lên website, nhưng không thể giấu hẳn đáp án nếu không có máy chủ chấm riêng. Điểm tự chấm chỉ để luyện tập, không phải cơ chế chống gian lận.
- Mock Test tính giờ theo `deadline = startedAt + 60 phút` lưu trên máy: tải lại / đổi tab / đóng trình duyệt không dừng đồng hồ; đổi giờ hệ thống của máy có thể làm sai giờ.
- Lịch sử chỉ lưu trên trình duyệt; đổi máy / xóa dữ liệu trình duyệt sẽ mất lịch sử (bản tổng hợp trên Google Sheets vẫn còn nếu đã bật gửi).
