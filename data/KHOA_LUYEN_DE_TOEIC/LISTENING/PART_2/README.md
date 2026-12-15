# Listening Part 2 – Question–Response (Hỏi – Đáp)

- ID: `TOEIC_L_P2`
- Trang: `toeic-part.html?part=2`
- Trạng thái: `available` (khai báo trong `../../danh_sach_part.json`)
- Module: `assets/js/toeic/parts/part-2.js`

## Nội dung
- `index.json`: danh sách 10 đề (đường dẫn `data`, số câu, thời lượng).
- `test_01..test_10/data.json`: 30 câu (số 11–40), phương án A/B/C, hướng dẫn tiếng Việt, trạng thái đáp án.
- `test_XX/audio/Test_XX.mp3`: một file audio cho cả đề.

Sao chép nguyên từ thư mục `TOEIC_LISTENING/PART_2` của gói dữ liệu. Không đặt thư mục `teacher/`, ZIP, file Word hay prompt vào đây.

## Đáp án
Hiện `answerStatus` là `unverified` và `correctAnswer` là `null`, nên website chỉ lưu bài để xem lại, không chấm điểm.
Khi giáo viên đã duyệt đáp án (bằng công cụ của gói giáo viên, ngoài repo), sao chép lại thư mục này. Website chỉ chấm khi `answerStatus === "verified"` và cả 30 câu có `correctAnswer` thuộc A/B/C.

Lưu ý: repo và website là **công khai**, ai cũng đọc được đáp án trong JSON. Xem `docs/HUONG-DAN-PHAT-TRIEN-TOEIC.md` mục 13.
