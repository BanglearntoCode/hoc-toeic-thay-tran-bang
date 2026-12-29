# Reading Part 7 – Reading Comprehension (Đọc hiểu)

- ID: `TOEIC_R_P7`
- Trang: `toeic-part.html?part=7`
- Trạng thái: `available` (khai báo trong `../../danh_sach_part.json`)
- Module: `assets/js/toeic/parts/part-7.js`

## Nội dung (bản văn bản)
- `index.json`: `tests[]` gồm `testId` (P7_T01..P7_T10), `version`, `title`, `totalQuestions` (48), `totalPassages`, đường dẫn `questions` và `answers` (tương đối theo `index.json`).
- `test_XX/questions.json`: `passages[]` (`id`, `position`, `kind`, `questionIds`, `reviewStatus`, `blocks[]`) và `questions[]` (`id`, `passageId`, `number` 153–200, `question`, `options` A–D).
  - `blocks[]` theo đúng thứ tự đọc: `{ "type": "paragraph", "text": "..." }` (giữ ký tự xuống dòng) hoặc `{ "type": "table", "rows": [["ô", "ô"], ...] }` (mỗi hàng là mảng ô văn bản, hàng đầu không mặc định là tiêu đề).
  - `reviewStatus: "ocr_unverified"`: văn bản nhận dạng từ bản quét, chưa đối chiếu từng chữ.
- `test_XX/answers.json`: `status: "practice"`, `answers{id: {correctAnswer, explanation, translation, vocabulary[], needsReview}}`, `passageNotes{mã nhóm: {translation[]}}` (bản dịch bài đọc). Test 07–10 hiện chỉ có `correctAnswer`, `needsReview`. Chỉ tải khi nộp bài hoặc xem lại.

Tổng: 10 đề, 134 nhóm, 480 câu, 21 bảng. Không còn ảnh, PDF hay `searchText`.

Sao chép nguyên từ thư mục `TOEIC_READING/PART_7` của gói dữ liệu. Không đặt `teacher/` (Word, CSV, SQLite), `export.py`, `preview.html`, `render.mjs`, `score.mjs`, `test.mjs`, ZIP hay prompt vào đây. Không sửa tay các tệp JSON trong repo.

## Cập nhật / thay bộ đề
Làm trong gói nguồn (ngoài repo):
1. Sửa `blocks`, `question`, `options` trong `TOEIC_READING/PART_7/test_XX/questions.json`; sửa khóa trong `answers.json`. Ưu tiên rà soát tên riêng, số liệu, dấu câu, ngắt dòng và hàng/cột bảng.
2. `python -m pip install python-docx`, rồi `python export.py` (đồng bộ `version`, xuất lại Word/SQLite), rồi `node test.mjs` (Node 18+) phải in `PASS 480` và `PASS 134`.
3. Chép đè cả thư mục `TOEIC_READING/PART_7` vào đây. Đề nào đổi nội dung sẽ có `version` mới; bài làm dở của phiên bản cũ không được ghép vào đề mới nếu câu hỏi/phương án/khóa đã đổi.
4. Mở thử `toeic-part.html?part=7#test-XX`. Nếu một nhóm thiếu `blocks`, trang sẽ báo mã đề và mã nhóm để sửa.

## Đáp án
`status: "practice"`: đáp án tham khảo, chưa đối chiếu khóa chính thức. Test 01–06 đã có lời giải, từ vựng và bản dịch; Test 07–10 chưa có. 13 câu `needsReview` (Test 07–10) vẫn tính điểm và hiện "⚠ Cần rà soát" khi xem lại.

Lưu ý: repo và website là **công khai** (web tĩnh, không có máy chủ chấm), ai cũng có thể mở `answers.json` qua mạng. Tài liệu nguồn là Economy TOEIC: cần kiểm tra quyền sử dụng trước khi công khai. Xem `docs/HUONG-DAN-PHAT-TRIEN-TOEIC.md` mục 18.
