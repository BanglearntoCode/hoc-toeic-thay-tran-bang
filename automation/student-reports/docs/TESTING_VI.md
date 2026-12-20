# Kiểm thử

Mọi test dùng **dữ liệu giả** (tên do hệ thống đặt, bài viết tự soạn). Không đọc/ghi sheet nguồn, không gửi email.

## 1. Đã chạy thật (ngoài Google, 20/12/2026)

Môi trường: Node 22, dịch vụ Google **giả lập** (`tests/run-tests.mjs`), Chromium (Playwright) để in HTML ra PDF, LibreOffice 7 + python-docx để mở file Word.

```bash
node automation/student-reports/tools/build.mjs
node automation/student-reports/tests/run-tests.mjs --files
```

Kết quả: **52/52 đạt** – 40 tình huống của Phần 33, tình huống 41 (ô bị Sheets tự đổi kiểu – lỗi "ymd.split" ở lần chạy thật đầu tiên), mô phỏng đọc REPORT_QUEUE/CONFIG đã bị đổi kiểu, + 10 kiểm tra thêm (mặc định an toàn, không gửi email trong test, hết quota email, chống gửi trùng, email gián đoạn, một người nhận, chống chèn HTML/công thức, ẩn danh dữ liệu gửi AI, quét repo không có dữ liệu thật/khóa bí mật). Chi tiết: `tests/expected-results/last-node-run.json`.

| # | Tình huống | Cách kiểm |
|---|---|---|
| 1–4 | Lớp đủ học sinh / có người chưa nộp / không ai nộp / TOEIC GEN 1 | Dựng báo cáo từ dữ liệu giả, kiểm nhãn trong HTML |
| 5–7 | Trùng tên, sai tên (alias), học nhiều lớp | Bộ ghép tên |
| 8–11 | Làm nhiều lần (FIRST/LAST/BEST), 0 điểm, 100%, tổng câu = 0 | Thống kê học sinh |
| 12–14 | Thiếu nguồn, sai cột, nhiều định dạng thời gian, "8/10" thành ngày | Bộ đọc/chuẩn hóa |
| 15–18 | Chuyển tháng, chuyển năm, 29/02, ngày 1 là Chủ nhật | Kỳ báo cáo + lịch |
| 19–25 | Trigger trùng/muộn, quota email, hạn mức AI, lỗi Drive, file lớn, tác vụ gián đoạn | Hàm thuần + giả lập |
| 26–39 | Writing: chỉ Writing, nhiều bài, nộp lại, thiếu đề, thiếu bài, lỗi chính tả, câu chưa hoàn chỉnh, nhiều câu đúng, xuống dòng phức tạp, mục III = cột 3, chấm trên bài gốc, 4 phần, 3 cột, không vào PDF lớp | 3 bài mẫu + trường hợp biên |
| 40 | Không có dữ liệu thật trong GitHub | Quét file trong `automation/student-reports` |

File mẫu đã tạo và mở kiểm tra:

- PDF (in bằng Chromium từ đúng HTML mà Apps Script dùng): báo cáo ngày TOEIC GEN 2 có học sinh chưa nộp, báo cáo ngày TOEIC GEN 1, báo cáo tuần TOEIC GEN 2, báo cáo tháng lớp, báo cáo tháng cá nhân.
- DOCX: band 4.0 / 5.0 / 6.0 – mở bằng python-docx (3 section: dọc–ngang–dọc, 6 bảng) và LibreOffice (chuyển PDF 8–9 trang, bảng không bị cắt ngang hàng).

## 2. CHƯA chạy (cần làm trên tài khoản Google của thầy)

| Việc | Hàm | Vì sao chưa |
|---|---|---|
| 40 tình huống trên Apps Script thật | `runAllTests` | Không có quyền truy cập tài khoản Google |
| Chuyển HTML → PDF bằng Google | `testPdfGeneration` | Bộ chuyển PDF của Google khác Chromium (CSS hạn chế hơn) – cần mở file xem |
| `Utilities.zip` tạo DOCX | `testDocxGeneration` | Node dùng bộ zip giả lập |
| Đọc sheet nguồn thật | `testSourceConnection`, `inspectSourceSpreadsheet` | Không có ID/quyền |
| Import danh sách | `importStudents` | Không có file xlsx |
| Trigger, Drive, Gmail thật | `installReportTriggers`, `testEmailDelivery` | Cần tài khoản thật |
| Routine Claude Pro + connector Drive | "Run now" (xem `CLAUDE_PRO_SETUP.md`) | Cần tài khoản Claude của thầy |

## 3. Trên Apps Script

1. `runAllTests` → Nhật ký thực thi phải hiện `runAllTests: 41/41 đạt.` (tình huống 21 và 40 chỉ kiểm phần làm được trên GAS, có ghi chú).
2. `testPdfGeneration` → mở 5 PDF trong `TRAN_BANG_REPORTS/TEMP/TEST`: tiếng Việt có dấu, bảng không vỡ, nhãn đỏ "CHƯA NỘP BÀI", ghi chú GEN 1.
3. `testDocxGeneration` → mở 3 file Word bằng Word và Google Docs: 4 phần, bảng 3 cột trang ngang, cụm lỗi tô đỏ.
4. `testWritingFeedback` → 3 dòng "Overall 4.0 / 5.0 / 6.0".
5. `testDailyReport`, `testWeeklyReport`, `testMonthlyReport` – tạo riêng từng loại.
