# Listening Part 1 – Photographs (Mô tả tranh)

- ID: `TOEIC_L_P1` · Trang: `toeic-part.html?part=1` · Trạng thái: `available` (trong `../../danh_sach_part.json`)
- Module làm bài: `assets/js/toeic/parts/part-1.js`

## Dữ liệu (giữ nguyên tên, chữ hoa/thường và nội dung của gói TOEIC_LISTENING_PART_1_FULL.zip)
```
index.json                 10 đề (P1_T01 … P1_T10), đường dẫn tương đối tới data.json
test_XX/data.json          10 câu (P1_TXX_Q01 … Q10): image, question, options A–D, correctAnswer,
                           transcript/translation/explanation (A–D, summary), vocabulary
test_XX/audio/test_XX.mp3  một file nghe chung cho cả đề
test_XX/questions/qNN.pdf  tranh từng câu (PDF một trang)
test_XX/preview/qNN.webp   tranh từng câu (WebP, hiển thị chính)
```
Không đưa vào website: `PROMPT_CLAUDE_CODE_PART_1.md`, `validation_report.json` (tài liệu nội bộ, có bảng đáp án và mã băm), README gốc của gói.

## Lưu ý
- Website tải: `index.json` khi vào danh sách; `data.json` chỉ của đề được chọn; MP3 chỉ khi học sinh bấm phát; ảnh từng câu khi xem câu đó.
- `data.json` có đáp án, lời chép, bản dịch, giải thích. Giao diện chỉ hiện sau khi nộp, nhưng ai mở trực tiếp file JSON vẫn xem được (repo công khai).
- Thay database: chép đè đúng cấu trúc trên rồi đổi `DATA_VERSION` trong `part-1.js` (bài làm dở của bản cũ sẽ không bị khôi phục nhầm).
