# Khóa Ôn thi vào 10 Hải Phòng (90 đề)

Học sinh vào `vao10.html`, có đúng hai mục: **Luyện theo chuyên đề** (8 dạng) và **Luyện đề** (Đề 01–40 là bộ A, Đề 41–90 là bộ B). Admin và giáo viên dùng mục **Ôn thi vào 10** trong trang quản lý.

Toàn bộ dữ liệu nằm ở Supabase. Khóa này không gửi gì tới Google Sheets hay Apps Script: trigger `hp10_no_sheet` chặn ngay ở hàng đợi, và báo cáo tự động gửi email cũng bỏ qua khóa này.

## Trạng thái hệ thống thật (25/12/2026)

Đã chạy 2 migration, nhập 90 đề, áp tệp hiệu đính và tạo lớp `VAO10_HP`. Không cần làm lại các bước bên dưới, chúng dành cho lần cài mới. Bản sao lưu trước khi chạy nằm ở schema `backup_20261225` (trình duyệt không đọc được); xóa khi không cần nữa. Hàm Edge `hp10-setup` đã gỡ nội dung, có thể xóa trong Dashboard.

## Cài đặt trên hệ thống thật

Làm đúng thứ tự. Bước 1 đến 3 làm trước khi gộp pull request để trang mới có sẵn dữ liệu.

1. **Sao lưu** database, xem [backup-restore.md](backup-restore.md).
2. **Migration.** `npm run lms:migrate:dry-run` phải liệt kê đúng hai tệp `20261225140000_hp10_schema` và `20261225140100_hp10_rpc`, rồi chạy `npm run lms:migrate`. Hoặc dán từng tệp trong `supabase/migrations/` vào SQL Editor, đúng thứ tự.
3. **Nhập đề.** Giải nén gói đề ra ngoài thư mục website (ví dụ `~/hp10`, bên trong có `A/`, `B/`, `topics.json`). Khai báo trong `.env`, lấy khóa ở Supabase, Project Settings, API Keys:

   ```
   SUPABASE_URL=https://doxlfaagtwpewdifkcas.supabase.co
   SUPABASE_SECRET_KEY=            # chỉ để trên máy của Admin, không commit, không đưa ra trình duyệt
   ```
   ```
   npm run vao10:check -- ~/hp10            # chỉ kiểm tra trên máy
   npm run vao10:import:dry-run -- ~/hp10   # chạy thử trên máy chủ rồi hủy giao dịch
   npm run vao10:import -- ~/hp10           # ghi thật
   ```
4. **Gộp pull request** để GitHub Pages cập nhật website.
5. **Mở khóa cho lớp.** Khóa học và quyền, chọn "Mở hết" ở dòng Ôn thi Tiếng Anh vào 10 Hải Phòng cho mọi lớp cần học. Không giới hạn số lớp.
6. **Giáo viên, học sinh.** Phân công giáo viên ở mục Giáo viên. Thêm từng em trong lớp hoặc nhập Excel/CSV ở Nhập danh sách học sinh. Mỗi em nhận một mã riêng dùng một lần, đã gắn sẵn lớp.

Nhập lại nhiều lần không nhân đôi. Đề không đổi thì bỏ qua, đề có nguồn mới thì thành phiên bản mới, đề Admin đã sửa thì không bị ghi đè trừ khi thêm `--force`. Cả lô nằm trong một giao dịch, lỗi giữa chừng thì không ghi gì.

## Quyền theo lớp

Từ migration `20261228040000_quyen_theo_lop.sql` (đã chạy trên hệ thống thật ngày 28/12/2026), khóa này mở theo quyền của lớp như mọi khóa khác. Trước đó khóa chỉ mở cho một "lớp chung" (`classes.code = 'VAO10_HP'`), nên lớp khác chọn "Mở hết" vẫn bị chặn.

- Học sinh vào được khi lớp đang học có quyền, khi có quyền riêng, hoặc khi được giao một đề. Lớp đóng khóa thì hết quyền làm bài, vẫn xem lại được bài cũ nếu còn ở lớp đó.
- Bài làm và báo cáo ghi theo lớp của từng em. Em ở cả lớp riêng và lớp chung cũ thì ghi vào lớp riêng. Trang Ôn thi vào 10, Báo cáo có ô chọn lớp; giáo viên chỉ thấy lớp mình phụ trách.
- Migration này cũng sửa việc nhập mã: lớp được thêm hoặc chuyển trước khi nhập mã sẽ mở ngay, không kẹt ở "Chờ kích hoạt". Lớp đang "Tạm khóa" giữ nguyên.
- Gỡ: [`rollback-quyen-theo-lop.sql`](../../supabase/rollback-quyen-theo-lop.sql). Bài đã làm và điểm giữ nguyên.

## Hiệu đính theo tệp

Khi sửa nhiều đề một lúc, đặt các sửa đổi trong một tệp JSON ngoài kho mã (tệp có nội dung đề, không commit):

```
npm run vao10:review -- ~/hieu-dinh.json          # chạy thử rồi hủy giao dịch
npm run vao10:review -- ~/hieu-dinh.json --run    # ghi thật
```

Mỗi đề thành một phiên bản mới, nhãn "Hiệu đính theo tệp" trong lịch sử. Đề đã được sửa sau lần nhập thì bỏ qua, và lần nhập gói sau cũng không ghi đè. Câu biên soạn thêm có trường `source` (hiện trên màn hình duyệt và khi chữa bài) cùng một cảnh báo chờ duyệt, nên đề vẫn khóa tới khi Admin duyệt.

## Duyệt đề

Đề chỉ thi được khi đủ 40 câu hợp lệ và không còn cảnh báo. Đề khác hiện "Đang rà soát" và không thi, không giao được. Trong phần luyện, câu có cảnh báo bị loại; với ba dạng có văn bản, một câu lỗi thì cả văn bản bị loại.

1. Mở Ôn thi vào 10, Duyệt đề, chọn đề. Bấm vào từng cảnh báo để tới đúng câu.
2. Cột trái là bản nhập từ nguồn, cột phải là bản đang dùng. Sửa câu dẫn, phương án, đáp án, lời giải; câu thiếu có sẵn ô Thêm câu.
3. Đánh dấu "Đã xử lý cảnh báo", ghi chú rồi Lưu phiên bản mới. Hệ thống lưu người duyệt và thời điểm.
4. Bấm Mở đề cho học sinh thi.

Bài đã nộp và bài đang làm luôn chấm theo phiên bản lúc bắt đầu. Nhãn "Trùng" chỉ cho biết câu dẫn và phương án giống nhau sau chuẩn hóa; bấm "So với…" để xem cả văn bản trước khi kết luận. Câu trùng vẫn nằm trong đề gốc, chỉ được xếp vào các lượt luyện khác nhau.

## Quy tắc làm bài

- Thi 60 phút theo giờ máy chủ, 0,25 điểm mỗi câu đúng. Câu trả lời lưu từng câu; mất mạng thì giữ trên máy rồi gửi lại. Hết giờ thì chốt theo bản đã lưu trên máy chủ, có 10 giây dung sai cho đường truyền.
- Mỗi học sinh chỉ có một bài thi đang mở. Trong lúc thi, không hàm nào trả đáp án: luyện chuyên đề và xem lại bài cũ đều bị khóa tới khi nộp.
- Điểm tự luyện chuyên đề lưu riêng, không vào bảng điểm. Bài chuyên đề thầy giao thì có điểm trong bảng điểm.
- Bài giao có lịch mở đáp án thì học sinh chỉ thấy điểm cho tới lịch đó. Ô "Giới hạn phút" của nhiệm vụ không đổi 60 phút của đề thi.

## Giao bài theo chuyên đề

Trang Ôn thi vào 10, Báo cáo có nút **Giao chuyên đề**. Hộp thoại Giao bài tập thường cũng có mục "Chuyên đề Vào 10", nên một nhiệm vụ có thể gồm cả chuyên đề lẫn đề thi.

1. Tích một hoặc nhiều chuyên đề trong 8 dạng. Tích chuyên đề chỉ mở danh sách bài bên trong, không tự chọn hết.
2. Tích từng bài. Dạng có văn bản thì mỗi bài là một văn bản, dạng khác mỗi bài là một lượt 10 hoặc 20 câu. Bấm "Xem câu hỏi" để xem câu, đáp án, lời giải trước khi giao. Bài đã giao cho lớp đang chọn có nhãn "Đã giao".
3. Đặt tên, hạn nộp, số lần làm, lúc mở đáp án rồi bấm Giao bài. Tối đa 60 bài mỗi nhiệm vụ.

Theo dõi ở Giao bài tập (bấm tên nhiệm vụ), hoặc báo cáo "Bài đã giao" của khóa. Điểm nằm ở phần "Chuyên đề vào 10" của bảng điểm, tách khỏi đề 40 câu.

- Học sinh thấy bài ở Bài tập và ở đầu trang Vào 10, kể cả khi lớp chưa mở khóa. Bài không giới hạn giờ. Học sinh lớp khác không thấy bài này.
- Danh sách câu được chốt lúc giao. Admin duyệt thêm đề làm các lượt xếp lại thì bài đã giao không đổi câu; câu được sửa lỗi thì em nào bắt đầu sau sẽ thấy bản đúng.
- Chọn mở đáp án "Sau hạn nộp" hoặc "Khi thầy bấm mở" thì tự luyện trúng các câu đó cũng chưa xem được đáp án. Riêng đề thi 40 câu có chứa các câu này vẫn mở đáp án theo lịch của đề.

Cần migration `20261229020000_hp10_giao_chuyen_de.sql`, **đã chạy trên hệ thống thật ngày 29/12/2026**. Với lần cài mới: chạy trước hay sau khi gộp pull request đều được: thiếu migration thì phần tích chuyên đề báo "chưa bật trên máy chủ", phần khác chạy như cũ. Sao lưu rồi `npm run lms:migrate`, hoặc dán cả tệp vào SQL Editor. Tắt: [`rollback-giao-chuyen-de.sql`](../../supabase/rollback-giao-chuyen-de.sql), bài đã nộp và điểm giữ nguyên. Nếu từng chạy `rollback-quyen-theo-lop.sql` rồi chạy lại migration đó, hãy chạy lại cả tệp này.

## Làm thử cho Admin và giáo viên

Admin và mọi giáo viên đang hoạt động thấy nút **Làm thử** ở từng lượt luyện và từng đề đang mở trong `vao10.html`, không cần phụ trách lớp nào có khóa này. Bài được chấm trên máy chủ rồi trả thẳng về trình duyệt: không tạo học sinh, không ghi điểm, tiến độ, báo cáo hay hàng đợi đồng bộ. Đề đang rà soát không làm thử được, Admin xem ở mục Duyệt đề. Báo cáo và bài làm của học sinh vẫn chỉ mở cho giáo viên phụ trách lớp đó.

Phần này cần hai migration `20261225160000_hp10_try.sql` và `20261227030000_staff_answers.sql`. Migration thứ hai cũng mở lời giải Ngữ pháp 25 buổi và 12 thì cho giáo viên. **Đã chạy cả hai trên hệ thống thật ngày 27/12/2026**, các bước dưới dành cho lần cài mới. Website chạy bình thường khi chưa có chúng: trang vào 10 thiếu nút Làm thử, còn bài ngữ pháp báo phần xem lời giải chưa bật. Các bước:

1. Sao lưu database, xem [backup-restore.md](backup-restore.md).
2. `npm run lms:migrate:dry-run` phải liệt kê đúng hai tệp trên, rồi `npm run lms:migrate`. Hoặc dán từng tệp vào SQL Editor, đúng thứ tự.
3. Đăng nhập một giáo viên không phụ trách lớp chung, mở `vao10.html`, bấm Làm thử một lượt và một đề, rồi nộp thử một bài ngữ pháp: đều thấy lời giải. Trang Báo cáo không có thêm dòng nào.
4. Đăng nhập một học sinh: không thấy nút Làm thử, bài ngữ pháp nộp như cũ.

Gỡ riêng phần này, chạy trong SQL Editor theo thứ tự: [`rollback-giao-vien-xem-loi-giai.sql`](../../supabase/rollback-giao-vien-xem-loi-giai.sql) rồi [`rollback-vao10-lam-thu.sql`](../../supabase/rollback-vao10-lam-thu.sql). Chỉ chạy tệp đầu thì Làm thử vào 10 trở lại dành riêng cho Admin và giáo viên phụ trách lớp chung. Không cần revert website.

## Kiểm tra sau khi đưa lên

- [ ] Tài khoản học sinh trong lớp thấy đúng hai mục và 90 đề, đề chưa duyệt ghi "Đang rà soát".
- [ ] Làm thử một đề, tải lại trang giữa chừng, nộp, xem lời giải.
- [ ] Tài khoản ở lớp chưa được mở khóa mở `vao10.html` thấy "Chưa mở được".
- [ ] Giáo viên không phụ trách lớp này không mở được báo cáo.
- [ ] Thu hồi quyền một em, em đó mất quyền ngay, em khác vẫn học bình thường.
- [ ] Bảng `sync_jobs` không có dòng nào của khóa này:
      `select count(*) from sync_jobs j join submissions s on s.id = j.submission_id join exercises x on x.id = s.exercise_id where x.kind = 'hp10';`
- [ ] Mở thử một bài ngữ pháp, TOEIC, IELTS, luyện nghe.

## Quay lại bản cũ

- **Tạm dừng khóa:** Khóa học và quyền, chọn "Đóng" ở dòng Ôn thi vào 10 cho từng lớp. Không mất dữ liệu.
- **Gỡ hẳn:** Revert pull request trước, rồi chạy [`supabase/rollback-vao10.sql`](../../supabase/rollback-vao10.sql) trong SQL Editor. Tệp này trả ba hàm dùng chung về bản cũ và bỏ các hàm của khóa. Lớp, học sinh, bài đã nộp và đề vẫn còn nguyên.

## Dành cho người phát triển

- Đề, đáp án, phiên bản: `private.hp10_exams`, `hp10_versions`, `hp10_questions`, `hp10_matches`. Bài làm: `private.hp10_sessions`, `hp10_progress`; bài thi đã nộp ghi vào `public.submissions` như mọi khóa khác.
- Bài chuyên đề được giao: `private.hp10_sets`, mỗi bộ câu là một dòng `exercises` có mã `HP10T_…` ở phần `vao10_cd`. Lượt làm là `hp10_sessions` có `set_id`.
- Schema `private` không mở qua API. Trình duyệt chỉ gọi các hàm `hp10_*`, mỗi hàm tự kiểm tra quyền.
- Kiểm thử dùng đề giả trong `supabase/tests/hp10-fixture.mjs`: `npm run lms:test`, `npm run lms:test:ui`. Không đưa gói đề thật vào repo.
