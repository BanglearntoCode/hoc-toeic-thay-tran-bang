# IELTS Writing: chữa bài và gửi file Word tự động

## 1. Luồng xử lý

1. Học sinh nộp bài trên web → dòng mới trong tab `K1…K5` (Kỹ năng = Writing).
2. `reportScheduler` quét mỗi `WRITING_SCAN_INTERVAL_MINUTES` phút → thêm vào `WRITING_QUEUE` (trạng thái `PENDING`).
   Thiếu bài viết / không tìm thấy đề / thời gian lỗi → `NEEDS_REVIEW` (không gửi chữa).
3. Xuất yêu cầu ẩn danh `REQ_WR-….json` (đề bài, bài viết, kiến thức khóa học – **không có tên, lớp**) → `PROCESSING`.
4. Claude (routine Claude Pro, xem `CLAUDE_PRO_SETUP.md`) tạo `RESULT_WR-…`.
5. Apps Script kiểm tra kết quả (bên dưới) → `VALIDATED` → tạo DOCX → `DOCX_GENERATED`.
6. 06:00 hằng ngày: **một email** gồm các file Word mới (chia nhiều email nếu quá 18 MB). Không có bài mới → không gửi email trống.

## 2. File Word (đúng 4 phần)

| Phần | Nội dung | Quy tắc |
|---|---|---|
| Thông tin | Họ tên, lớp, ngày nộp, lần nộp, chủ đề, task, mã đề, số từ, Overall | |
| **I. Bài gốc** | Chép nguyên văn 100% | Giữ lỗi chính tả, dấu câu, xuống dòng, dòng trống |
| **II. Bảng chữa từng câu** | Trang ngang, chia theo đoạn, mỗi bảng **3 cột 30% / 40% / 30%** | Cột 1 câu gốc (cụm sai tô đỏ đậm); cột 2 nhận xét tiếng Việt xưng "thầy – em" + nhãn [Lỗi cần sửa]/[Gợi ý cải thiện]/[Câu đúng]; cột 3 câu mẫu. **Mọi câu đều có một dòng**, kể cả câu đúng |
| **III. Bài tham khảo** | Ghép bằng code từ cột 3, đúng thứ tự, đúng đoạn | Không có bài mẫu viết riêng |
| **IV. Đánh giá 4 tiêu chí** | TR/TA, CC, LR, GRA: nhận xét, điểm mạnh, hạn chế, dẫn chứng **từ bài gốc**, lý do, cách cải thiện + bảng tổng hợp | Chấm trên **bài gốc** |

Định dạng: Times New Roman 13 (bảng 11), giãn dòng 1.3, tiêu đề xanh navy, header/footer có số trang, mở được bằng Word/Google Docs/LibreOffice.

Tên file: `<LỚP>_<Tên>_Writing_Task_2_<Chủ đề>_<yyyy-MM-dd>_Lan_01_<mã>.docx`, lưu ở `TRAN_BANG_REPORTS/WRITING/<năm>/<tháng>/<lớp>/<học sinh>/TASK_2/`.

## 3. Cách tính Overall

Overall = trung bình 4 tiêu chí, **làm tròn tới 0.5 gần nhất, trường hợp .25 và .75 làm tròn lên** (code tính, không lấy số do AI ghi):

| Trung bình | Overall |
|---|---|
| 6.125 | 6.0 |
| 6.25 | 6.5 |
| 6.5 | 6.5 |
| 6.75 | 7.0 |

Ghi chú trong file: điểm mang tính tham khảo, là điểm của bài Task đang xét, không phải điểm Writing chính thức.

## 4. Kiểm tra trước khi tạo file (tự động)

Kết quả của Claude bị **từ chối** nếu: thiếu câu, sai thứ tự, câu gốc bị sửa, thiếu nhận xét tiếng Việt, thiếu câu mẫu, quá 3 câu bổ sung, band không phải bước 0.5, thiếu tiêu chí/điểm mạnh/hạn chế/dẫn chứng, dẫn chứng không có trong bài gốc, `assessed_on` khác `ORIGINAL_ESSAY`, `quality_checks` chưa đạt, hoặc bài trong sheet đã đổi sau khi gửi chữa.
Sau khi tạo DOCX còn kiểm tra: đủ 4 phần (mỗi phần đúng một lần), mọi bảng mục II có đúng 3 cột, mục III khớp cột 3, bài gốc nguyên văn.

## 5. Kiến thức khóa học

`database/writing_knowledge_base.json` sinh từ `ielts/writing/data/` (catalog đề + mẫu câu) bằng `tools/build-knowledge-base.mjs`: 18 cấu trúc (mở bài, thân bài 1–2, kết bài) có ví dụ trích nguyên văn từ bài mẫu, 20 đề Task 2, từ vựng chủ đề cho 2 đề có hướng dẫn. Claude được yêu cầu ưu tiên các cấu trúc này và chỉ ghi mã cấu trúc có thật.
Task 1 hiện chưa có tài liệu trong website (`missing_materials`) → bài Task 1 vẫn được chữa theo tiêu chí chung.

## 6. Thao tác tay

- `showPendingWriting()` – xem bài đang chờ.
- Đánh dấu `regenerate = TRUE` ở dòng bài trong `WRITING_QUEUE` rồi chạy `regenerateWritingFeedback` – chữa lại bài đó (mã yêu cầu mới `-R1`; file Word cũ chuyển vào Thùng rác Drive, khôi phục được trong 30 ngày).
- `validateWritingFeedback()`, `generateWritingDocx()` – chạy riêng từng bước.
- `testWritingFeedback()`, `testDocxGeneration()` – thử bằng 3 bài giả (band 4/5/6).
