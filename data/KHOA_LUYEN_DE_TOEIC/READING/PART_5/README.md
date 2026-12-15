# Reading Part 5 – Incomplete Sentences (Hoàn thành câu)

- ID: `TOEIC_R_P5`
- Trang: `toeic-part.html?part=5`
- Trạng thái: `available` (khai báo trong `../../danh_sach_part.json`)
- Module: `assets/js/toeic/parts/part-5.js`

## Nội dung
- `index.json`: `skills` (mã nhóm kiến thức → tên tiếng Việt) và `tests[]` gồm `testId` (P5_T01..P5_T10), `version`, `title`, `totalQuestions`, đường dẫn `questions` và `answers`.
- `test_XX/questions.json`: `testId`, `version`, `questions[]` gồm `id`, `number` (101–140), `question` (chỗ trống là `____`), `options` A–D. Trang làm bài chỉ tải tệp này.
- `test_XX/answers.json`: `testId`, `version`, `status: "practice"`, `answers{id: {correctAnswer, skill, needsReview, note}}`. Chỉ tải khi nộp bài hoặc xem chữa.

Sao chép nguyên từ thư mục `TOEIC_READING/PART_5` của gói dữ liệu. Không đặt `teacher/`, Word, CSV, SQLite, `rebuild.py`, ZIP, prompt hay báo cáo vào đây. Không sửa tay các tệp JSON.

## Cập nhật dữ liệu
Làm trong gói nguồn (ngoài repo):
1. Sửa `teacher/Part5_De.docx` (giữ thứ tự, số câu, `____`, (A)–(D)) và/hoặc `teacher/Part5_Key.csv` (UTF-8, `needsReview` 1/0, không đổi `id`).
2. `python -m pip install python-docx`, rồi `python rebuild.py`, rồi `node test.mjs` (Node 18+) phải in `PASS`.
3. Chép đè cả thư mục `TOEIC_READING/PART_5` vào đây. Đề nào đổi nội dung sẽ có `version` mới; bài làm dở của phiên bản cũ không được ghép vào đề mới.

## Đáp án
`status: "practice"`: đáp án luyện tập, chưa đối chiếu đáp án chính thức. 7 câu `needsReview` vẫn tính điểm và hiện cảnh báo, ghi chú khi chữa.

Lưu ý: repo và website là **công khai** (web tĩnh, không có máy chủ chấm), ai cũng có thể mở `answers.json` qua mạng. Gói nguồn ghi cần kiểm tra quyền sử dụng tài liệu trước khi công khai. Xem `docs/HUONG-DAN-PHAT-TRIEN-TOEIC.md` mục 16.
