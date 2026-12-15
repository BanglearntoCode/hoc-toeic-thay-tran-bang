# Listening Part 2 – Question–Response (Hỏi – Đáp)

- ID: `TOEIC_L_P2`
- Trang: `toeic-part.html?part=2`
- Trạng thái: `available` (khai báo trong `../../danh_sach_part.json`)
- Module: `assets/js/toeic/parts/part-2.js`

## Nội dung
- `index.json`: 10 đề (đường dẫn `data`, số câu, thời lượng, `scorableCount`).
- `test_01..test_10/data.json`: 30 câu (số 11–40), phương án A/B/C, hướng dẫn tiếng Việt, `answerStatus` cấp đề và cấp câu, `scorable`, lời thoại, bản dịch, giải thích, từ vựng, `startSec`/`endSec`.
- `test_XX/audio/Test_XX.mp3`: một file audio cho cả đề.

Sao chép nguyên từ thư mục `TOEIC_LISTENING/PART_2` của gói dữ liệu. Không đặt `teacher/`, ZIP, file Word, CSV hay prompt vào đây.

## Đáp án
Bản hiện tại là `practice`: đáp án suy luận từ audio, chưa có khóa chính thức, chỉ dùng luyện tập.
Test 03 câu 20, Test 08 câu 15, Test 09 câu 37 có `scorable: false` (`review`): chỉ hiện gợi ý sau nộp, không tính điểm. Tổng 297 câu được chấm.

Lưu ý: repo và website là **công khai**, ai cũng đọc được đáp án trong JSON. Xem `docs/HUONG-DAN-PHAT-TRIEN-TOEIC.md` mục 13.
