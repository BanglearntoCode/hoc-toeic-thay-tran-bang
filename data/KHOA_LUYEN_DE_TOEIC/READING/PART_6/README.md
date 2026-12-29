# Reading Part 6 – Text Completion (Hoàn thành đoạn văn)

- ID: `TOEIC_R_P6`
- Trang: `toeic-part.html?part=6`
- Trạng thái: `available` (khai báo trong `../../danh_sach_part.json`)
- Module: `assets/js/toeic/parts/part-6.js`

## Nội dung
- `index.json`: `tests[]` gồm `testId` (P6_T01..P6_T10), `version`, `title`, `totalQuestions` (12), `totalPassages` (4), đường dẫn `questions` và `answers`.
- `test_XX/questions.json`: `passages[]` (`id`, `position`, `genre`, `body`, `source` = `scan` hoặc `supplement`, `questionIds`) và `questions[]` (`id`, `passageId`, `number` 141–152, `options` A–D). Mỗi câu có đúng một dấu `{{<id câu>}}` trong `body` của đoạn. Trang làm bài chỉ tải tệp này.
- `test_XX/answers.json`: `status: "practice"`, `answers{id: {correctAnswer, explanation, vocabulary[], needsReview}}`, `passageNotes{mã đoạn: {translation[]}}` (bản dịch bài đọc). Chỉ tải khi nộp bài hoặc xem chữa.

Sao chép nguyên từ thư mục `TOEIC_READING/PART_6` của gói dữ liệu. Không đặt `teacher/`, Word, CSV, SQLite, `rebuild.py`, ZIP, prompt hay báo cáo vào đây. Không sửa tay các tệp JSON.

Test 06 câu 141–143 là đoạn biên soạn bổ sung (`source: "supplement"`, do bản gốc thiếu trang); web hiện nhãn "Đoạn bổ sung" khi làm và khi chữa.

## Cập nhật dữ liệu
Làm trong gói nguồn (ngoài repo):
1. Sửa `teacher/Part6_De.docx` (mỗi đoạn một bảng văn bản và ba bảng lựa chọn; giữ thứ tự 40 đoạn, dòng loại văn bản, dấu `(141) ____`, nhãn (A)–(D)) và/hoặc `teacher/Part6_Key.csv` (UTF-8, giữ `id`; sửa `correctAnswer`, `explanation`, `needsReview` 1/0).
2. `python -m pip install python-docx`, rồi `python rebuild.py`, rồi `node test.mjs` (Node 18+) phải in `PASS 120`.
3. Chép đè cả thư mục `TOEIC_READING/PART_6` vào đây. Đề nào đổi nội dung sẽ có `version` mới; bài làm dở của phiên bản cũ không được ghép vào đề mới.

## Đáp án
`status: "practice"`: đáp án luyện tập do AI giải, chưa đối chiếu đáp án chính thức. Hiện không còn câu nào `needsReview`; câu nào bật cờ này vẫn tính điểm và hiện cảnh báo khi chữa.

Lưu ý: repo và website là **công khai** (web tĩnh, không có máy chủ chấm), ai cũng có thể mở `answers.json` qua mạng. Tài liệu nguồn là Economy TOEIC: cần kiểm tra quyền sử dụng trước khi công khai. Xem `docs/HUONG-DAN-PHAT-TRIEN-TOEIC.md` mục 17.
