# Listening Part 3 – Conversations (Hội thoại)

- ID: `TOEIC_L_P3`
- Trang: `toeic-part.html?part=3`
- Trạng thái: `available` (khai báo trong `../../danh_sach_part.json`)
- Module: `assets/js/toeic/parts/part-3.js`

## Nội dung
- `index.json`: 10 đề (đường dẫn `data`, `audio`, số câu, số hội thoại, thời lượng).
- `test_01..test_10/data.json`: 10 hội thoại (`conversations[]`, mỗi nhóm 3 `questionIds`, `startSec`/`endSec`, `transcript[]`/`translation[]` theo lượt A, B, A, B…) và 30 câu (số 41–70; `options` là đối tượng A–D; `correctAnswer`, `scorable`, `translation` của câu hỏi, `explanation.summary`, `vocabulary[]`).
- `test_XX/audio/Test_XX.mp3`: một file audio cho cả đề.

Sao chép nguyên từ thư mục `TOEIC_LISTENING/PART_3` của gói dữ liệu. Không đặt `teacher/`, ZIP, Word, CSV, prompt hay báo cáo vào đây.

## Đáp án
`answerStatus: "practice"`, `answerSource: "audio_inference"`: đáp án suy luận từ audio, chưa đối chiếu đáp án chính thức, chỉ dùng luyện tập. Lời chép do nhận dạng và chuẩn hóa, có thể sai tên riêng.

Lưu ý: repo và website là **công khai**, ai cũng đọc được đáp án trong JSON. Gói nguồn ghi cần kiểm tra quyền sử dụng tài liệu trước khi công khai. Xem `docs/HUONG-DAN-PHAT-TRIEN-TOEIC.md` mục 14.
