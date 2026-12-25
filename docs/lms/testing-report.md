# Kết quả kiểm thử

Ngày 22/12/2026. Mọi kiểm thử dùng dữ liệu giả, trên Postgres, Supabase Auth và PostgREST chạy tại máy thử. Trên Supabase thật mới kiểm tra cài đặt và phân quyền cơ bản, chưa có ai đăng nhập. Google, Gmail và Claude thật chưa kiểm thử.

- **PASS**: đã chạy và đúng.
- **MOCK VERIFIED**: đúng với dịch vụ giả lập, chưa chạy với dịch vụ thật.
- **BLOCKED**: chưa chạy được vì thiếu cấu hình.
- **NOT TESTED**: chưa kiểm thử.

## Tổng hợp

| Bộ kiểm thử | Kết quả |
|---|---|
| Máy chủ, phân quyền, chấm bài (`api.test.mjs`) | 69 PASS |
| Giao diện khi bật LMS, Chromium (`ui.test.mjs`) | 31 PASS |
| Claude, báo cáo, Drive, Gmail, Word (`automation.test.mjs`) | 12 đạt. Phần gọi dịch vụ ngoài là MOCK VERIFIED |
| Giao diện khi tắt LMS (`tools/kiem-thu-giao-dien`) | 2.170 lượt kiểm tra PASS, 2 FAIL |
| Kiểm tra dữ liệu có sẵn | 6 công cụ PASS |
| `kiem-tra-dieu-huong.cjs` | 1 FAIL |

Ba lỗi FAIL đã có từ trước nhánh này, chạy lại trên bản gốc cho kết quả y hệt: sổ tay và trang kết quả Reading bị tràn khi điện thoại xoay ngang (844×390), và `reading-full.css` được gọi bằng hai số phiên bản.

Chạy lại: `npm run lms:test` và `npm run lms:test:ui`.

## Theo danh sách yêu cầu

| Mục | Nội dung | Kết quả |
|---|---|---|
| 01 đến 03 | Khách, mở link bài trực tiếp, chưa kích hoạt | PASS |
| 04, 06 | Đăng nhập Google, quay lại từ Google | BLOCKED, chờ OAuth client. Bước xử lý sau đăng nhập PASS |
| 05 | Facebook | BLOCKED, chưa cấu hình |
| 07, 08 | Đăng xuất, khôi phục phiên | PASS |
| 09 đến 16 | Mã kích hoạt, dùng đồng thời, nhiều thiết bị | PASS |
| 17 đến 20 | Khóa tài khoản, gia hạn, đổi Gmail, chặn người chưa kích hoạt | PASS |
| 21 đến 27 | Phân quyền | PASS |
| 28 | Audio, hình riêng tư | PASS ở phần cấp quyền. Storage là bản giả lập nên việc tải tệp là MOCK VERIFIED |
| 29, 30 | Đáp án trước thời điểm công bố, quyền kiểm tra ở máy chủ | PASS |
| 31 đến 34 | Lượt làm, bài nháp, tiếp tục, khôi phục | PASS |
| 35 đến 39 | Mất mạng, gửi lại, nhấp đúp, không trùng, hai thiết bị | PASS |
| 40 | Hết giờ tự động nộp | NOT TESTED khi bật LMS. Giới hạn phút của nhiệm vụ chỉ đánh dấu nộp muộn, không tự nộp |
| 41, 42, 43 | Nộp muộn, hết số lần làm, điểm đúng | PASS |
| 44 đến 46 | Sheets lỗi, gửi lại, không mất bài | MOCK VERIFIED |
| 47, 48 | Xem lại, làm lại | PASS |

## Các khóa học

| Khóa | Khi bật LMS |
|---|---|
| Ngữ pháp 25 chuyên đề và 12 thì | PASS, một buổi đại diện trên giao diện. Bộ chấm kiểm tra ở máy chủ |
| TOEIC Part 1 đến 7 | PASS, mỗi Part một đề |
| IELTS Listening Section và Full Test | PASS. Điểm khớp bộ chấm cũ trên 80 bài |
| IELTS Reading Passage và Full Test | PASS. Điểm khớp bộ chấm cũ trên 48 bài |
| IELTS Writing Task 2 | PASS |
| IELTS Writing Task 1 | NOT TESTED, website chưa có bài |
| IELTS Vocabulary | PASS khi tắt LMS. NOT TESTED trên giao diện khi bật |
| Luyện nghe A1 | PASS. A2 đến B2 NOT TESTED trên giao diện khi bật |

Audio không bị ngắt, highlight, ghi chú và đồng hồ được kiểm tra trong bộ giao diện khi tắt LMS.

## Dịch vụ ngoài

| Dịch vụ | Kết quả |
|---|---|
| Supabase thật: cài đặt | PASS. Đủ 6 migration, 433 bài, 1.208 tệp đúng dung lượng, mọi bảng bật RLS, kho tệp riêng tư |
| Supabase thật: phân quyền | PASS. Khách và tài khoản chưa kích hoạt không đọc được đề, đáp án, tệp, bài nộp, không tự cấp Admin |
| Supabase thật: đăng nhập, làm và nộp bài | BLOCKED, chờ Google Login |
| Google Sheets, Drive, Gmail | MOCK VERIFIED |
| PDF trong Apps Script | NOT TESTED. Bản in PDF từ Chromium đã xem và đúng |
| Word | Mở được bằng LibreOffice. NOT TESTED trên Microsoft Word |
| Claude theo lịch | MOCK VERIFIED |
| Khôi phục từ bản sao lưu | NOT TESTED |
| iPhone, Android thật | NOT TESTED, mới thử kích thước 390 px |

## Trạng thái đăng nhập toàn website (25/12/2026)

`bash supabase/tests/run-ui.sh` chạy thêm `supabase/tests/auth-ui.test.mjs`: 29 kịch bản trên Chromium với Supabase Auth cục bộ, tài khoản giả.

| Nhóm | Kết quả |
|---|---|
| Trang chủ, tải lại, tab mới, logo, chuyển khóa, Back và Forward | PASS |
| Gia hạn token, phiên hết hạn, mất mạng, đăng xuất và đăng nhập ở tab khác | PASS |
| Đổi tài khoản khi tab cũ đang làm bài: không lẫn, không mất bản nháp | PASS |
| Menu theo vai trò Admin, giáo viên, học sinh, chưa kích hoạt, bị khóa | PASS |
| Bố cục 320, 390, 820, 1000, 1240, 1366 px, bàn phím | PASS |
| Đăng nhập Google thật sau khi triển khai; iPhone, Android thật | NOT TESTED |
