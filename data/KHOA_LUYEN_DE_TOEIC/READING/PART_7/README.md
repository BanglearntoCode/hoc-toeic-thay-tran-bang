# Reading Part 7 – Reading Comprehension (Đọc hiểu)

- ID: `TOEIC_R_P7`
- Trang: `toeic-part.html?part=7`
- Trạng thái: `available` (khai báo trong `../../danh_sach_part.json`)
- Module: `assets/js/toeic/parts/part-7.js`

## Nội dung
- `index.json`: `tests[]` gồm `testId` (P7_T01..P7_T10), `version`, `title`, `totalQuestions` (48), `totalPassages`, đường dẫn `questions` và `answers`.
- `test_XX/questions.json`: `passages[]` (`id`, `position`, `kind` = `single` hoặc `double`, `media[]` đường dẫn ảnh tương đối theo thư mục đề, `questionIds`) và `questions[]` (`id`, `passageId`, `number` 153–200, `question`, `options` A–D). Trang làm bài chỉ tải tệp này và ảnh của nhóm đang xem.
- `test_XX/media/*.jpg`: ảnh tài liệu (một ảnh có thể chứa hai văn bản).
- `test_XX/answers.json`: `status: "practice"`, `answers{id: {correctAnswer, needsReview}}`. Chỉ tải khi nộp bài hoặc xem lại.

Sao chép nguyên từ thư mục `TOEIC_READING/PART_7` của gói dữ liệu. Không đặt `teacher/` (Word, CSV, SQLite, groups.json, search.json), `rebuild.py`, ZIP hay prompt vào đây. Không sửa tay các tệp JSON.

## Cập nhật / thay bộ đề
Làm trong gói nguồn (ngoài repo):
1. Sửa `teacher/Part7_De.docx` (giữ thứ tự bảng, số câu, nhãn (A)–(D)) và/hoặc `teacher/Part7_Key.csv` (giữ `id`; sửa `correctAnswer`, `needsReview` 1/0). Thay ảnh: thay đúng tệp JPG ghi trong `teacher/groups.json` tại `TOEIC_READING/PART_7/test_XX/media`.
2. `python -m pip install python-docx`, rồi `python rebuild.py`, rồi `node test.mjs` (Node 18+) phải in `PASS 480`.
3. Chép đè cả thư mục `TOEIC_READING/PART_7` vào đây (giữ đúng chữ hoa/thường tên tệp ảnh). Đề nào đổi nội dung, ảnh hoặc khóa sẽ có `version` mới; bài làm dở của phiên bản cũ không được ghép vào đề mới.

## Đáp án
`status: "practice"`: đáp án tham khảo do tự giải, chưa đối chiếu khóa chính thức, không có lời giải. 24 câu `needsReview` vẫn tính điểm và hiện "⚠ Cần rà soát" khi xem lại.

Lưu ý: repo và website là **công khai** (web tĩnh, không có máy chủ chấm), ai cũng có thể mở `answers.json` qua mạng. Tài liệu nguồn là Economy TOEIC: cần kiểm tra quyền sử dụng trước khi công khai. Xem `docs/HUONG-DAN-PHAT-TRIEN-TOEIC.md` mục 18.
