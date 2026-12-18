# Khóa Luyện nghe A1–B2: hướng dẫn giáo viên và phát triển

Khóa nằm trong một module riêng, không dùng chung tệp với khóa ngữ pháp, TOEIC hay IELTS:

| Phần | Vị trí |
|---|---|
| Trang học sinh | `luyen-nghe/index.html` (một trang, định tuyến bằng `#/…`) |
| Trang xem trước cho giáo viên | `luyen-nghe/xem-truoc-giao-vien.html` (không có liên kết từ trang học sinh, `noindex`) |
| JS (ES module) | `luyen-nghe/js/`: `app.js` định tuyến, `data.js` đọc dữ liệu, `lesson.js` làm/chấm/chữa bài, `player.js` thanh audio, `vocab.js` học từ, `store.js` lưu cục bộ, `profile.js` hồ sơ, `sync.js` gửi điểm, `config.js` cấu hình |
| CSS | `luyen-nghe/css/luyen-nghe.css` (mọi lớp có tiền tố `.ln-`) |
| Dữ liệu | `data/listening-a1-b2/`: `manifest.json`, `grade.mjs`, `a1/` (`course.json`, `lessons/`, `audio/`, `pages/`) |
| Thẻ trang chủ | `index.html`, thẻ `<article data-course="listening-a1-b2">` trong `#courses` |

Không có bước build, không có backend. Website chấm điểm ngay trên trình duyệt bằng `grade.mjs` của gói dữ liệu.

## Xem trên máy

Audio cần máy chủ hỗ trợ tải từng đoạn (HTTP Range) để tua và tiếp tục đúng vị trí. GitHub Pages có hỗ trợ.

```bash
# Cách 1 (đơn giản): python3 -m http.server 8000  → http://localhost:8000/luyen-nghe/
#   Lưu ý: http.server của Python không hỗ trợ Range nên nút ±5 giây / khôi phục vị trí audio có thể về 00:00.
# Cách 2 (đủ tính năng audio):
npx --yes http-server -p 8000 .   # → http://localhost:8000/luyen-nghe/
```

Đường dẫn hữu ích:
- `luyen-nghe/#/` 4 cấp độ · `#/a1` danh sách Unit · `#/a1/bai/a1-u01-l04` mở thẳng một bài
- `#/a1/bai/<id>/ket-qua` kết quả lần nộp gần nhất · `#/a1/bai/<id>/luyen-sai` luyện câu sai
- `#/a1/tu-vung/<topicId>` học từ theo chủ đề
- `luyen-nghe/xem-truoc-giao-vien.html` đối chiếu audio

## Trạng thái bài (mappingStatus)

| Giá trị | Học sinh thấy | Tính tiến độ | Gửi điểm |
|---|---|---|---|
| `verified` | Học bình thường | Có | Có (nếu đã bật) |
| `provisional` | Luyện thử, nhãn "Audio đang đối chiếu" | Có | Không |
| `review` | Khóa, ghi chú "chờ giáo viên nghe kiểm tra" | Không | Không |
| `unassigned` hoặc `audio: null` | Khóa | Không | Không |

Đối chiếu bằng trang xem trước: chọn bài (lọc sẵn các bài `review`), chọn track nguồn bất kỳ, nghe với ảnh đề, transcript và khóa in, bảng đáp án. Trang này **không sửa dữ liệu**. Khi đã nghe khớp:

1. Sửa `mappingStatus` thành `"verified"` ở **cả** `data/listening-a1-b2/a1/course.json` (mục của bài) và `data/listening-a1-b2/a1/lessons/<id>.json`. Nếu đổi track thì sửa `audio` và `durationSec` ở cả hai nơi.
2. Đồng bộ `mapping.csv` (giữ ngoài repo, không đưa lên web).
3. Chạy lại kiểm tra gói: `cd data/listening-a1-b2 && node <đường dẫn>/verify.mjs` (lấy `verify.mjs` từ gói ZIP; tệp này không nằm trong web).
4. Đổi `?v=` của `luyen-nghe/index.html` nếu có sửa JS/CSS.

Nếu đổi câu hỏi hay đáp án, tăng `version` trong `course.json` để nháp cũ không bị chấm nhầm (khóa lưu cục bộ có version).

## Bổ sung A2, B1, B2

1. Chuẩn bị gói cùng cấu trúc với A1: `a2/course.json`, `a2/lessons/*.json`, `a2/audio/`, `a2/pages/`. Mọi đường dẫn trong course và JSON bài tương đối với thư mục chứa `course.json` (không bắt đầu bằng `/`, không ghép `lessons/`).
2. Chép thư mục `a2/` vào `data/listening-a1-b2/`.
3. Trong `data/listening-a1-b2/manifest.json`, sửa cấp độ đó: `"course": "a2/course.json"` và `"status": "preview"` (luyện thử) hoặc trạng thái mở khác `coming_soon`.
4. Chạy `verify.mjs` của gói mới. Website tự đọc số Unit, số bài, số câu từ dữ liệu; không cần sửa code.
5. Màu nhận diện cấp độ nằm trong `luyen-nghe/css/luyen-nghe.css` (`--ln-a1`, `--ln-a2`, `--ln-b1`, `--ln-b2`).

Nếu `grade.mjs` của cấp mới khác cấp cũ, cần tách theo cấp (hiện tại dùng chung `data/listening-a1-b2/grade.mjs`).

## Gửi điểm cho giáo viên (mặc định tắt)

Chấm điểm và gửi điểm tách rời: học sinh luôn xem được điểm, kể cả khi mất mạng. Khi chưa cấu hình, kết quả chỉ lưu trên máy học sinh và **không gọi endpoint của khóa khác**.

Bật gửi điểm:
1. Tạo một Google Apps Script Web App **riêng** cho khóa này (không dùng lại URL của khóa ngữ pháp, TOEIC hay IELTS). Không sửa Apps Script đang chạy.
2. Trong `luyen-nghe/js/config.js`: `SYNC_ENDPOINT: 'https://script.google.com/macros/s/…/exec'`, `SYNC_ENABLED: true`. Đổi `?v=` trong `luyen-nghe/index.html`.
3. Chỉ bài `verified` mới được gửi. Bài luyện thử (`provisional`) không vào báo cáo chính thức.

Website gửi `POST` (Content-Type `text/plain`, thân là JSON) mỗi lần nộp:

```json
{
  "action": "listening_a1_b2_submit",
  "submissionId": "ln-…", "submittedAt": "2026-12-18T09:00:00.000Z",
  "name": "Nguyễn Văn A", "classCode": "6A",
  "level": "a1", "unitId": "a1-u01", "lessonId": "a1-u01-l04", "version": "1.0.0",
  "attempt": 1, "correct": 8, "total": 8, "score": 10,
  "wrongIds": [], "durationSec": 312, "playCount": 2, "mode": "full"
}
```

`mode` là `full` (cả bài) hoặc `wrong` (luyện câu sai, chỉ chấm tập con). Máy chủ cần trả JSON `{"ok": true, "submissionId": "<đúng id vừa nhận>"}` (thêm `"duplicate": true` nếu đã có) và chống trùng theo `submissionId`. Trả `{"ok": false, "retry": false, "error": "…"}` để báo lỗi dữ liệu không cần gửi lại. Website tự thử lại tối đa 5 lần khi lỗi mạng, cùng `submissionId`.

Không đặt Spreadsheet ID, mật khẩu hay token trong `config.js` (tệp công khai). Không công bố bảng điểm của học sinh.

## Lưu trữ trên máy học sinh

Mọi khóa bắt đầu bằng `listening-a1-b2:` (không đụng khóa của các khóa học khác, không bao giờ xóa toàn bộ localStorage):

- `listening-a1-b2:profiles`, `listening-a1-b2:active-profile`: hồ sơ tên + lớp tự nhập
- `listening-a1-b2:<version>:<studentId>:<lessonId>`: bản nháp (câu trả lời, vị trí audio, số lượt nghe, thời gian)
- `listening-a1-b2:<version>:<studentId>:<lessonId>:wrong`: nháp khi luyện câu sai
- `listening-a1-b2:<version>:<studentId>:<lessonId>:history`: lịch sử nộp (điểm đầu, cao nhất, gần nhất)
- `listening-a1-b2:<version>:<studentId>:vocab:<topicId>`: từ khó theo chủ đề
- `listening-a1-b2:syncq:<submissionId>`: hàng đợi gửi điểm (chỉ khi bật)

Trạng thái giao diện (Unit đang mở, bộ lọc, vị trí cuộn) để trong `sessionStorage` khóa `ln-ui:<level>`.

## Lưu ý nội dung

- Dữ liệu là bài luyện: JSON bài (kể cả `answers`) là tệp tĩnh, đọc được từ trình duyệt. Không dùng làm đề thi bảo mật.
- Trước khi nộp, màn hình không hiện đáp án, transcript hay khóa in; chỉ hiện ảnh trang sách cho bài `requiresBookPage`.
- `segments` đang rỗng nên website không có mốc thời gian từng câu, bản dịch hay lời giải; học sinh tự đặt đoạn lặp A–B để nghe lại.
- Phát âm từ vựng dùng giọng `en-US` của trình duyệt (speechSynthesis) nếu có; không hiển thị phiên âm IPA.
