# IELTS Listening Full Test – kiến trúc, cấu hình và Google Sheets

## 1. Học sinh dùng thế nào
- Trang IELTS Listening (`ielts/listening/index.html`) có thẻ **IELTS LISTENING FULL TEST** nổi bật phía trên 4 thẻ Section → **Vào luyện đề** → `ielts/listening/full-test.html`.
- Danh sách 20 đề (Cambridge 15, 16, 18, 19, 20 × Test 1–4), chia 5 nhóm; mỗi đề hiện trạng thái (Chưa làm / Đang làm / Đã hoàn thành / Đang cập nhật), điểm và band gần nhất, điểm cao nhất.
- Mở đề → chọn **Practice** (nghe tự do, không tự nộp) hoặc **Mock Test** (audio 1.0x phát liên tục S1→S4, không dừng / tua / nghe lại, sau audio có **2 phút** kiểm tra, hết giờ tự nộp).
- Kết quả: tổng /40, band theo bảng của khóa học, điểm từng Section, chữa bài từng câu với audio + lời thoại của đúng Section, luyện lại câu sai.

## 2. Kiến trúc dữ liệu (không có database nội dung mới)
- Full Test **được tổng hợp lúc chạy** từ `index.json` của 4 Section (`ielts/data/ielts-listening/section-N/index.json`) theo trường `fullTestId` (thiếu thì suy từ `book` + `test`). Không sao chép câu hỏi, đáp án, audio, transcript hay hình ảnh.
- Đăng ký bật/tắt: `ielts/data/index.json` → `skills[listening].fullTest` (`status: "available"`).
- Đề chỉ "sẵn sàng" khi đủ 4 Section cùng book + test, mỗi Section `status: "ready"`, đúng `questionRange` 1–10 / 11–20 / 21–30 / 31–40, có thời lượng audio. Thiếu bất kỳ thứ gì → thẻ **Đang cập nhật** (không lấy Section của đề khác bù vào).
- Thêm Cambridge 17, 21…: chỉ cần thêm bài vào database 4 Section như hiện nay; đề Full Test tự xuất hiện đúng thứ tự.
- Chấm: từng Section chấm bằng chính `tools/score.mjs` của database (qua `scoring.js`), rồi cộng thành /40. Đáp án lỗi / chưa xác minh → lượt "chưa chấm được", **không** ghi 0, không có band.
- Chữa bài: dùng nguyên `ielts/listening/review-sync/` (transcript + cue của từng Section; mốc thời gian tính trong file audio của Section đó).
- Khung chữa bài hai cột (dùng chung Section 1–4 và Full Test) nằm trong `ielts/listening/js/review/`:
  `review-model.js` (nhóm câu, bộ lọc, đoạn trích transcript), `review-audio.js` (một thẻ audio cho mọi Section, nghe theo mốc),
  `review-workspace.js` (giao diện hai cột), `result-shell.js` (trang kết quả gọn, bảng đáp án, địa chỉ `#cau-27`). CSS: `css/review-workspace.css`.
  Khung này chỉ đọc lượt đã nộp: không ghi lịch sử, không đổi điểm, không gửi Google Sheets. Lượt thử lại chỉ nằm trong bộ nhớ trang.
- Bộ lọc Chưa làm / Đánh dấu khi làm bài: `js/answer-filter.js`.

## 3. Kiểm tra dữ liệu
```
node tools/kiem_tra_listening_full_test.mjs [--out bao-cao.json]   # 20 đề, 800 câu, 80 audio (ffprobe), ảnh, đáp án chấm thử 10/10
node --test tools/test_ielts_full_test.mjs                          # Band Score 0–40, tổng hợp đề, gộp điểm, partial credit
```

## 4. Band Score
`ielts/js/full-test/band-score.mjs` – bảng do giáo viên quy định (39–40 = 9.0 … 3–4 = 2.5, 0–2 = Below 2.5), chỉ quy đổi từ tổng số câu đúng /40. Module dùng chung cho Reading Full Test sau này.

## 5. Gửi kết quả lên Google Sheets (MẶC ĐỊNH TẮT)
Mỗi lượt Full Test đã chấm gửi **một** dòng tổng hợp, action `ielts_full_test_submit`, định danh `IELTS_LISTENING_FULL_TEST`, vào tab **FULL TEST K1 … FULL TEST K5** theo lớp (tab K1–K5 hiện có không bị đụng tới). Cột: thời điểm nộp, học sinh, lớp, kỹ năng, định danh, tên đề, mã đề, Cambridge, Test, chế độ, lần làm, bắt đầu, thời gian làm, điểm Section 1–4, đúng, tổng, Band Score, Band Label, tỷ lệ %, câu sai, câu bỏ trống, nhóm nhiều lựa chọn, câu trả lời, mã lần nộp, thời điểm máy chủ nhận.

Các bước (giữ nguyên URL Web App, không tạo deployment mới):
1. Mở dự án Apps Script đang chạy → **thêm file** `IeltsFullTest.gs` (chép nội dung `apps-script/IeltsFullTest.gs`). Dự án phải có sẵn `Ielts.gs`.
2. Trong `Code.gs`, hàm `doPost`, thêm **một dòng** cạnh `ielts_writing_submit` (hoặc chép lại `Code.gs` mới):
   `if (payload && payload.action === 'ielts_full_test_submit') return handleIeltsFullTestSubmit_(payload);`
3. (Tùy chọn) Chạy hàm `setupIeltsFullTestTabs` một lần để tạo sẵn 5 tab. Nếu không chạy, tab được tạo khi có lượt nộp đầu tiên.
4. **Deploy → Manage deployments → Edit (bút chì) → Version: New version → Deploy** (giữ nguyên URL /exec).
5. Bật phía website: `ielts/listening/js/full/full-config.js` → `SYNC.ENABLED: true`.
- Tạm dừng nhận mà không deploy lại: Script Properties `IELTS_FULL_TEST_ENABLED = false` (website giữ kết quả và gửi lại sau).
- Quay lui: đặt lại `ENABLED: false`. Kết quả vẫn lưu trên máy học sinh.
- Máy chủ kiểm tra lại: lớp chỉ IELTS K1–K5, tổng 40, điểm các Section cộng đúng, band khớp bảng của khóa học, đúng + sai + trống = 40; cùng `attemptId` gửi lại không ghi thêm dòng.

## 6. Lưu trên máy
Namespace riêng `ieltsListeningFull:v1:` (bản nháp từng đề theo học sinh, lịch sử lượt nộp, lượt luyện lại câu sai, hàng đợi gửi). Không đọc / ghi lịch sử của 4 Section riêng lẻ.

## 7. Giới hạn
- Website tĩnh trên GitHub Pages: `answers.json` công khai, ai biết đường dẫn đều mở được. Điểm tự chấm trên trình duyệt chỉ để luyện tập, không phải cơ chế chống gian lận.
- Mock Test giữ đúng vị trí audio khi tải lại trang và giữ thời hạn 2 phút kiểm tra, nhưng học sinh vẫn có thể rời trang để "tạm dừng" (thời gian thi tính theo vị trí audio để không trừ oan khi mất mạng / trình duyệt chặn phát).
- Lịch sử chỉ lưu trên trình duyệt; đổi máy / xóa dữ liệu trình duyệt sẽ mất lịch sử (bản tổng hợp trên Google Sheets vẫn còn nếu đã bật gửi).
