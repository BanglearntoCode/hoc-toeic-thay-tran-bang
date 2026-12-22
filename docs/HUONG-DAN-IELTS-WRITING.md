# IELTS Writing Task 2: hướng dẫn triển khai và vận hành

Trang học sinh: `ielts/writing/index.html` (IELTS → Writing → Writing Task 2). 20 đề `wt2-01` … `wt2-20` mở sẵn, ngang hàng, cùng giao diện và cùng trọng số tiến độ (mỗi đề 5%).

## 1. Cấu trúc

| Phần | File |
|---|---|
| Học liệu (nguồn chính, giữ nguyên gói Starter) | `ielts/writing/data/catalog.json`, `ielts/writing/data/structures.json` |
| Trang | `ielts/writing/index.html`, `ielts/writing/css/writing.css` |
| Mã | `ielts/writing/js/app.js` (danh sách + trang viết), `data.js` (đọc, kiểm tra), `store.js` (lưu máy), `sync.js` (gửi giáo viên), `words.mjs` (đếm từ), `config.js` (cờ bật/tắt) |
| Máy chủ | `apps-script/IeltsWriting.gs` (mới) + 1 dòng trong `apps-script/Code.gs` |
| Kiểm tra dữ liệu | `node tools/kiem_tra_writing.mjs` |

Dữ liệu cá nhân chỉ nằm trên trình duyệt (khóa `ielts:writing:v1:…`) và trên Google Sheets của giáo viên. Không có bài viết học sinh nào trong repo. Không có API đọc bài.

## 2. Thứ tự triển khai (backend trước, website sau)

Website mặc định **chưa gửi** bài Writing (`SYNC_ENABLED: false`). Học sinh vẫn viết, lưu, nộp, xem lịch sử, viết lại; giao diện ghi rõ "Đã lưu trên thiết bị, chưa gửi tới giáo viên". Có thể merge website trước, bật gửi sau.

### Bước 1. Cập nhật Apps Script đang chạy (KHÔNG tạo dự án/URL mới)
1. Mở Google Sheets của giáo viên → Tiện ích mở rộng → Apps Script (đúng dự án đang có Code.gs, Ielts.gs…).
2. Bấm **+ → Tập lệnh**, đặt tên `IeltsWriting`, dán toàn bộ nội dung `apps-script/IeltsWriting.gs`.
3. Mở `Code.gs`, trong `function doPost(e)` thêm **một dòng** ngay dưới dòng `ielts_submit`:
   ```js
   if (payload && payload.action === 'ielts_writing_submit') return handleIeltsWritingSubmit_(payload);
   ```
   (Hoặc dán đè cả `Code.gs` từ repo, nếu bản đang chạy giống bản trên nhánh main: hai bản chỉ khác đúng dòng này và một dòng chú thích.)
4. Lưu. Tùy chọn: chọn hàm `setupIeltsWritingColumns` → Chạy. Hàm thêm 11 cột Writing vào **cuối** các tab K1–K5 (Task, Chủ đề, Dạng đề, Số từ, Bài viết, Mã lần nộp gốc, Nhận xét của giáo viên, Task Response, Coherence and Cohesion, Lexical Resource, Grammatical Range and Accuracy). Không chạy cũng được: bài nộp đầu tiên của mỗi lớp sẽ tự thêm. Hàm không xóa, không đổi 21 cột đang dùng của Reading/Listening. Nếu tab có cột 22 trở đi đã dùng cho việc khác, hàm dừng và báo lỗi, không ghi đè.
5. **Triển khai → Quản lý các bản triển khai → chọn bản Web App hiện có → biểu tượng bút (Chỉnh sửa) → Phiên bản: "Phiên bản mới" → Triển khai.** URL `/exec` giữ nguyên, không cần sửa `assets/js/config.js`.

### Bước 2. Bật gửi bài trên website
Sửa `ielts/writing/js/config.js`: `SYNC_ENABLED: true`, đổi số phiên bản trong `ielts/writing/index.html` (`js/app.js?v=…`) để trình duyệt tải bản mới, commit và đưa lên GitHub Pages.

Kiểm tra: dùng một hồ sơ thử (ví dụ "Giáo viên thử", lớp IELTS K1), nộp một bài ngắn. Trong tab "Đã nộp" phải hiện "Đã gửi · Giáo viên đã nhận bài" và tab K1 có đúng một dòng mới, Kỹ năng = Writing, Trạng thái = Chờ chấm. Xóa dòng thử bằng tay nếu muốn.

## 3. Dữ liệu trên Google Sheets
- Lớp: chỉ nhận "IELTS K1" … "IELTS K5" (hoặc "K1" … "K5") → tab K1 … K5. Lớp khác (K6, TOEIC, rỗng) bị từ chối. Không ghi vào TOEIC hay LISTENING A1-B2.
- Mỗi lần nộp = một dòng: thời điểm nộp (giờ Việt Nam), học sinh, lớp, Writing, tên đề, mã đề, chế độ "Luyện viết", lần làm, thời gian làm (giây), "Chờ chấm", mã lần nộp, thời điểm nhận, rồi Task 2, chủ đề, dạng đề, số từ (máy chủ tự đếm lại), toàn văn bài (giữ xuống dòng), mã lần nộp gốc nếu là bài viết lại.
- Các cột trắc nghiệm (Đúng, Tổng, Tỷ lệ %, Câu sai, Câu bỏ trống) **để trống**. Không ghi 0.
- Nhận xét và 4 tiêu chí để trống cho giáo viên điền. Website không quy đổi số từ thành band và chưa hiển thị nhận xét (chưa có kênh trả bài riêng tư).
- Chống ghi trùng theo mã lần nộp (LockService). Gửi lại cùng mã → máy chủ trả "đã có từ trước", không thêm dòng.
- Bài dài quá 20.000 ký tự bị từ chối rõ ràng (không cắt bài). Website báo học sinh tải .txt gửi giáo viên.
- Ô bắt đầu bằng `=`, `+`, `-`, `@` được ghi như văn bản (chặn công thức).

## 4. Bật/tắt riêng Writing
- **Tạm dừng nhận ở máy chủ, không cần triển khai lại:** Apps Script → Cài đặt dự án → Thuộc tính tập lệnh → thêm `IELTS_WRITING_ENABLED` = `false`. Website giữ bài trong hàng đợi, tự thử lại vài lần, học sinh bấm "Gửi lại" sau. Xóa thuộc tính để nhận lại. Reading/Listening không bị ảnh hưởng.
- **Tắt gửi ở website:** `SYNC_ENABLED: false` trong `ielts/writing/js/config.js`. Bài nộp lúc tắt chỉ lưu trên máy và không tự gửi bù khi bật lại.

## 5. Chạy thử trên máy
```bash
node tools/kiem_tra_writing.mjs                 # kiểm tra 20 đề, 80 đoạn mẫu, 180 mục cấu trúc
python3 -m http.server 8000                     # từ thư mục cha của repo
# mở http://localhost:8000/hoc-toeic-thay-tran-bang/ielts/writing/index.html#task-2
```
Đường dẫn trong trang đều tương đối nên chạy được dưới `/hoc-toeic-thay-tran-bang/` trên GitHub Pages.

## 6. Quay lui (rollback)
- Website: revert commit/PR Writing (trang IELTS trở về "Writing: Coming soon"). Bài học sinh đã lưu trên trình duyệt vẫn nằm trong localStorage `ielts:writing:v1:…`, không ảnh hưởng khóa khác.
- Apps Script: xóa file `IeltsWriting` và dòng `ielts_writing_submit` trong `doPost`, tạo phiên bản mới cho deployment hiện có. Các cột Writing đã thêm ở cuối tab K1–K5 có thể giữ nguyên (Reading/Listening chỉ đọc 21 cột đầu).

## 7. Việc cần giáo viên rà soát học liệu
- Bài 10 (`wt2-10`, Job satisfaction and security): ghi chú nội bộ "Cần rà lại cách nêu đối tượng so sánh lợi và hại trong câu hỏi". Đề vẫn mở và nộp được như mọi bài; ghi chú không hiện cho học sinh.
- Bài 14 (`wt2-14`): dòng cuối của gợi ý "Other methods (Chính phủ)" là `Naidasdif`, có vẻ gõ nhầm. Trang hiện nguyên văn dữ liệu; sửa trong `catalog.json` nếu cần.
- Bài mẫu (bản 21/12/2026, đã bổ sung 3 câu Besides / When / Although mỗi đề) dài 275–319 từ; không còn bài dưới 250 từ.
- `structures.json` là ghi chú thô dùng chung (một số ô trống). Trang chỉ hiện các ô có nội dung, trong mục phụ "Bảng cấu trúc câu chung (mọi đề)".

## 8. Khung "Cấu trúc tham khảo · 9 mẫu" và bài mẫu theo từng đề
- Mỗi đề trong `catalog.json` có `structures`: đúng 9 mục `{section, formula, purpose, example}`, `section` là `intro`, `body1`, `body2`, `conclusion` (ứng với `model.paragraphs[0..3]`). `example` phải nằm nguyên văn trong đoạn tương ứng.
- Trang viết hiện khung ngay dưới đề (mặc định mở, thu gọn được), nhóm theo 4 đoạn, giữ thứ tự trong JSON. Dữ liệu lỗi thì báo ngắn "đang được cập nhật", không lấy bảng chung hay đề khác thay thế.
- "Bài mẫu tham khảo" nằm dưới vùng viết, mặc định đóng, có số từ; các câu Besides / When / Although ở thân bài được tô màu theo `structures` của chính đề.
- Khung và bài mẫu chỉ để xem: không điền vào ô viết, không tính vào số từ, không gửi lên Apps Script.
- Sửa dữ liệu xong chạy `node tools/kiem_tra_writing.mjs` (kiểm 180 mục, 80 đoạn, example nằm trong đúng đoạn, số từ tách khoảng trắng bằng `model.words`).
