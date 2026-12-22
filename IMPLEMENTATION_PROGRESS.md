# Tiến độ nâng cấp giao diện (prompt 05 → 14)

Quy ước: thầy đã đồng ý mở pull request ngày 22/12/2026; không merge hay deploy khi thầy chưa duyệt. Mọi kiểm thử chặn Google Sheets, Apps Script và dịch vụ ngoài.
Chạy kiểm thử: `node tools/kiem-thu-giao-dien/<tên>.cjs`. Thêm `OLD=<thư mục mã cũ>` để so kết quả với mã gốc.

| Prompt | Trạng thái | Kiểm thử |
|---|---|---|
| 05 TOEIC Part 5 | Xong | `p05-toeic-part5.cjs`: 59/59 |
| 06 TOEIC Part 6–7 | Xong | `p06-toeic-part67.cjs`: 72/72 |
| 07 IELTS Reading | Xong | `p07-ielts-reading.cjs`: 95/95 |
| 08 IELTS Vocabulary | Xong | `p08-ielts-vocab.cjs`: 62/62 |
| 09 IELTS Writing Task 2 | Xong | `p09-ielts-writing.cjs`: 67/67 |
| 10 Listening A1–B2 | Xong | `p10-luyen-nghe.cjs`: 72/72 |
| 11 Ngữ pháp và 12 thì | Xong | `p11-ngu-phap.cjs`: 55/55 |
| 12 Trang học tập cá nhân | Xong | `p12-viec-hoc.cjs`: 67/67 |
| 13 Sổ tay câu sai | Xong | `p13-so-tay.cjs`: 174/174 |
| 14 Mobile QA | Xong | `p14-mobile.cjs`: 503/504 ô; `p14-thao-tac.cjs`: 74/74 |

## File đã sửa
- Dùng chung mới: `assets/js/review-nav.js`, `assets/css/review-nav.css`, `assets/js/toeic/toeic-reading.js`, `tools/kiem-thu-giao-dien/`
- 05, 06: `toeic-part.html`, `assets/css/toeic.css`, `assets/js/toeic/parts/part-{5,6,7}.js`

- 07: `ielts/js/view-tools.js` (mới, dùng chung), `ielts/js/page-lesson.js`, `ielts/css/ielts.css`, `ielts/reading-full/js/{rf-layout,page-exam,page-result}.js`, `ielts/reading-full/css/reading-full.css`, các trang HTML IELTS Reading (số phiên bản `?v=`)
- 08: `ielts/js/vocab/page-vocab.js`, `ielts/js/vocab/speech.js`, `ielts/css/vocab.css`, `ielts/vocab.html`
- 09: `ielts/writing/js/{app,sync,store}.js`, `ielts/writing/css/writing.css`, `ielts/writing/index.html`, `docs/HUONG-DAN-IELTS-WRITING.md`
- 10: `luyen-nghe/js/{app,lesson,player}.js`, `luyen-nghe/css/luyen-nghe.css`, `luyen-nghe/index.html`, `docs/HUONG-DAN-LUYEN-NGHE-A1-B2.md`
- 11: `assets/js/lesson.js`, `assets/js/course-list.js`, `assets/js/lesson-store.js` (mới), `assets/css/lesson.css` (mới), `assets/js/common.js` (hộp thoại dùng chung), `grammar.html`, `tenses.html`, `bai-tap.html`
- 12: `viec-hoc.html`, `assets/js/viec-hoc/{nguon,nguoi-hoc,trang-viec-hoc}.mjs`, `assets/css/viec-hoc.css` (đều mới), `index.html`, `assets/landing/css/integration.css`, `assets/js/toeic/toeic-submission.js` và `parts/part-1…7.js` (ghi thêm tên người làm vào lượt lưu trên máy)
- 13: `so-tay.html`, `assets/js/viec-hoc/{cau-sai,bai-luyen,trang-so-tay}.mjs` (đều mới), liên kết từ trang kết quả: `assets/js/lesson.js`, `assets/js/toeic/toeic-review.js`, `ielts/js/page-lesson.js`, `ielts/reading-full/js/page-result.js`, `ielts/listening/js/result-renderer.js`, `ielts/listening/js/full/page-full-result.js`, `luyen-nghe/js/lesson.js`
- 14: `assets/css/touch.css` (mới, nạp ở 25 trang), `assets/js/common.js`, `ielts/js/ui.js`, `luyen-nghe/js/dom.js` (hộp thoại), `ielts/js/page-lists.js`, `ielts/reading-full/js/page-list.js`, `ielts/css/{ielts,vocab}.css`, `ielts/writing/css/writing.css`, `luyen-nghe/css/luyen-nghe.css`, `assets/css/toeic.css`, `assets/landing/css/styles.css`, `tools/kiem-thu-giao-dien/{p14-mobile,p14-thao-tac,mau}.cjs`
- Tài liệu: `README.md`, `docs/HUONG-DAN-PHAT-TRIEN-TOEIC.md` (mục 18b)

## Lỗi đã khắc phục
- 05: bảng câu không hiện ở màn hình từ 960px trở xuống.
- 06: quay lại đoạn cũ ở Part 6 bị lệch vị trí đọc, vì vị trí được khôi phục trước khi điền chỗ trống.

- 07: thanh số câu trên điện thoại bị cắt mất nửa dưới; hai nút chữa trùng cho câu chọn hai ở Full Test; tổng câu ghi cứng 40; liên kết Ôn từ hiện cả khi bài không có bộ từ.
- 08: quay lại hoặc tải lại trang làm mất phương án vừa chọn; bấm Câu tiếp hai lần nhảy hai câu; giữ phím Space làm thẻ lật liên tục; máy không có giọng đọc thì không báo gì.
- 09: nút của đồng hồ mất focus mỗi giây; thông báo sau khi nộp đứng yên ở "Đang gửi" dù đã gửi xong hoặc lỗi; mở lại bản mới nhất khi trùng tab còn sót bộ đếm cũ.
- 10: phím Enter trong ô nhập nộp luôn cả bài; audio lỗi giữa chừng làm nút Nghe lại đoạn kẹt ở trạng thái đang phát; không lưu được nháp chỉ báo bằng chữ xám ở cuối trang; lần làm cũ chỉ xem được điểm, không mở lại được bài.
- 11: không lưu được nháp mà không báo; điện thoại ẩn trang thì mất phần vừa gõ; đóng thẻ là mất kết quả; bảng số câu không có nhãn cho trình đọc màn hình; nhấp đúp nút Nộp làm hộp thoại vừa mở đã đóng; đóng hộp thoại mất focus.
- 12: lượt TOEIC lưu trên máy không ghi ai làm, nên máy dùng chung không tách được. Từ nay lượt mới có tên và lớp; lượt cũ không đoán.

## Prompt 14: ma trận màn hình
56 trạng thái trang × 9 kích thước (360×800, 390×844, 412×915, 768×1024, 844×390, 1280×720, 1366×768, và 390, 1366 ở zoom 125%) = 504 ô, đo bằng cùng một kịch bản và dữ liệu giả. Đây là Chromium mô phỏng, không phải máy thật.

| | Ô đạt | Ô có lỗi | Không áp dụng |
|---|---|---|---|
| Trước (mã gốc) | 410 | 67 | 27 (Việc học, Sổ tay chưa có) |
| Sau | 503 | 1 | 0 |

"Đạt" nghĩa là không cuộn ngang, không cắt chữ, không chữ rác, focus không bị che, không lỗi JS. Nút nhỏ được đếm riêng: 660 loại nút × ô trước, 36 sau.

| Ưu tiên | Lỗi | Tái hiện | Kết quả |
|---|---|---|---|
| Cao | Chạm đúp nút xác nhận Nộp bài thì lần chạm thứ hai bấm xuyên xuống trang (mở ảnh phóng to che kết quả ở Part 1) | Part 1, 390×844, chạm nhanh hai lần nút Nộp bài trong hộp xác nhận | Đã sửa ở cả ba loại hộp thoại |
| Cao | Thanh nghe che ô hoặc nút đang focus | Luyện nghe A1, dùng phím Tab | Đã sửa |
| Cao | Xoay ngang khi chữa Part 3, 4: bảng câu chiếm gần hết màn hình | 844×390, trang chữa Part 3 | Đã sửa, bảng câu thu vào một nút |
| Vừa | Cuộn ngang | Luyện nghe ở 412px, IELTS Listening ở 312px, Part 7 ở 312px | Đã sửa |
| Vừa | Chữ "null" hiện trên trang | IELTS Reading Passage 2, danh sách Reading Full Test | Đã sửa |
| Vừa | Phím Tab vào thanh tô màu đang ẩn | IELTS Reading, mọi kích thước | Đã sửa |
| Vừa | Chữ trong ô nhập dưới 16px làm iPhone tự phóng to | Ô chọn tốc độ, ô tìm từ | Đã sửa bằng CSS, chưa thử iPhone thật |
| Thấp | Nút dưới 40px | 660 trường hợp | Còn 36: số câu trong hàng 10 nút hẹp (26 đến 30px ngang, cao từ 40px), hai ô nhập trong bài IELTS Listening cao 35px, một liên kết |
| Thấp | Trang chữa IELTS Reading 844×390: một ô nằm lệch mép dưới 1px khi Tab tới | Tab qua khung câu hỏi | Chưa sửa, vẫn cuộn tới được |

Cần máy thật: bàn phím ảo che ô nhập, Safari trên iPhone, gõ tiếng Việt bằng bộ gõ của máy, khóa màn hình khi đang nghe.

## Prompt 15: trang chủ và điều hướng dùng chung
- Một cấu hình khóa học (`assets/js/course-registry.js`) và một bộ điều hướng (`assets/js/shared-navigation.js`, `assets/css/shared-navigation.css`) cho trang chủ và mọi trang danh sách. Đã bỏ `header.js`, `home.js`, `home.css`.
- Trang chủ: hero hai cột thấp hơn, khu Bắt đầu học 5 thẻ, bảng chọn khóa học, danh mục 4 nhóm, Tiếp tục học.
- Chỉ đổi giao diện và đường đi. Không đổi đề, đáp án, audio, chấm điểm, payload, khóa localStorage, Apps Script. `sessionStorage` có thêm khóa `tn-list:…` (vị trí cuộn, bộ lọc).
- Học tiếp: chỉ đọc bản nháp có sẵn trên máy đang dùng. Chưa xác nhận đúng người thì không nêu tên hay bài. Không thấy bài làm ở máy khác.
- Kiểm thử: `node tools/kiem-tra-dieu-huong.cjs` và `node tools/kiem-thu-giao-dien/p15-dieu-huong.cjs [luong|menu|chon|tiep|danhsach|tinh|manhinh]`.
- Cần máy thật: Safari iPhone, bàn phím ảo, bản đồ Google ở trang chủ.

## Nguồn dữ liệu của Việc học của tôi và Sổ tay
| Khóa | Bài đang làm | Lịch sử | Tách người học | Sổ tay câu sai |
|---|---|---|---|---|
| 25 chuyên đề, 12 thì | có | có, 3 lượt gần nhất mỗi buổi còn chi tiết từng câu | mã hồ sơ | đầy đủ với trắc nghiệm, tự điền; không gồm câu dịch |
| TOEIC Part 1 | có | có | tên + lớp | một phần: audio cả đề, chưa có mốc từng tranh |
| TOEIC Part 2, 3, 4 | có | có | tên + lớp | đầy đủ; đáp án tham khảo từ audio |
| TOEIC Part 5, 7 | có | có | tên + lớp | một phần: chưa có lời giải |
| TOEIC Part 6 | có | có | tên + lớp | đầy đủ |
| IELTS Reading, Reading Full Test | có | có | mã hồ sơ | đầy đủ |
| IELTS Listening, Listening Full Test | có | có | mã hồ sơ | một phần: audio cả Section; lời nghe xem ở trang kết quả |
| IELTS Writing | có | có | mã hồ sơ | không áp dụng (bài viết) |
| Từ vựng IELTS | số từ đến hạn | không liệt kê từng phiên | mã hồ sơ | không áp dụng (đã có ôn từ riêng) |
| Luyện nghe A1 | có | có | mã hồ sơ | đầy đủ; mốc đoạn phần lớn do máy tìm |

- Tên và lớp do học sinh tự khai, không phải xác thực. Hai bạn cùng tên, cùng lớp trên một máy vẫn chung hồ sơ.
- Xem liên thiết bị và điểm giáo viên chấm cần phần máy chủ có đăng nhập; website hiện chưa có.

## Dữ liệu còn thiếu (không tự tạo)
- Part 5: 400 câu, chưa có lời giải và bản dịch; 7 câu cần rà soát.
- Part 6: 120 câu đều có giải thích, chưa có dẫn chứng; 3 câu cần rà soát.
- Part 7: 480 câu, chưa có lời giải và dẫn chứng; 24 câu cần rà soát. Chưa có mã tài liệu, nên nút chuyển nhanh giữa các văn bản đang ẩn.
- Writing: 20 đề, chỉ đề 14 và 15 có gợi ý từ vựng nên chỉ hai đề này có tab Từ vựng. Chưa có nguồn nhận xét và điểm của giáo viên trên web nên không hiển thị.
- Luyện nghe A1 (118 bài, 673 câu): câu nào cũng có mốc nhưng 116 bài là mốc máy tìm, chưa ai nghe duyệt; 49 bài có lời nghe dạng chữ, còn lại chỉ có ảnh transcript.

## Đề xuất riêng (chưa làm, cần thầy quyết)
- Writing: chế độ thi thử 40 phút tách riêng, ẩn dàn ý, cấu trúc, bài mẫu. Hiện chỉ có đồng hồ 40 phút tùy chọn, hết giờ chỉ nhắc.
- Luyện nghe, chép chính tả: mới có 2 bài đủ điều kiện (chữ và mốc chính xác): `a1-u07-l07` (8 đoạn), `a1-u15-l06` (9 đoạn). Thêm 47 bài có một trích đoạn chữ với mốc máy tìm, cần nghe duyệt trước khi dùng.

## Việc còn lại
- Thầy xem và duyệt pull request.
- Thử trên điện thoại thật các mục ghi ở phần Prompt 14.
