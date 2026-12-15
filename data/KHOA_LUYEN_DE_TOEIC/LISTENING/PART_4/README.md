# Listening Part 4 – Talks (Bài nói)

- ID: `TOEIC_L_P4`
- Trang: `toeic-part.html?part=4`
- Trạng thái: `available` (khai báo trong `../../danh_sach_part.json`)
- Module: `assets/js/toeic/parts/part-4.js`

## Nội dung
- `index.json`: 10 đề (đường dẫn `data`, `audio`, số câu, số bài nói, thời lượng).
- `test_01..test_10/data.json`: 10 bài nói (`talks[]`: 3 `questionIds`, `startSec`/`endSec`, `transcript[]`/`translation[]` mỗi phần tử một đoạn của một người nói) và 30 câu (số 71–100; `talkId`; `options` là đối tượng A–D; `correctAnswer`, `scorable`, `translation` của câu hỏi, `explanation.summary`, `vocabulary[]` gồm word, meaning, example).
- `test_XX/audio/Test_XX.mp3`: một file audio cho cả đề.

Sao chép nguyên từ thư mục `TOEIC_LISTENING/PART_4` của gói dữ liệu. Không đặt `teacher/`, ZIP, Word, CSV, prompt hay báo cáo vào đây.

## Đáp án
`answerStatus: "practice"`, `answerSource: "audio_inference"`: đáp án suy luận từ audio, chưa đối chiếu đáp án chính thức, chỉ dùng luyện tập.

Lưu ý: repo và website là **công khai**, ai cũng đọc được đáp án trong JSON. Gói nguồn ghi cần kiểm tra quyền sử dụng tài liệu trước khi công khai. Xem `docs/HUONG-DAN-PHAT-TRIEN-TOEIC.md` mục 15.
