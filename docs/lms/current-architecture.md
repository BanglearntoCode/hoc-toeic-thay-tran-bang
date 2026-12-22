# Kiến trúc trước khi có LMS

- Website tĩnh trên GitHub Pages, HTML/CSS/JavaScript thuần, không có bước build.
- Không có tài khoản. Học sinh gõ tên và chọn lớp trước khi làm bài. Ai biết đường dẫn đều mở được mọi bài.
- Bài nộp gửi tới một Apps Script Web App rồi ghi vào Google Sheets. Hai khóa ngữ pháp do Apps Script chấm. TOEIC, IELTS và luyện nghe chấm ngay trong trình duyệt.
- Bản nháp, lịch sử và sổ tay câu sai nằm trong localStorage và IndexedDB của từng máy, đổi máy là mất.
- Đáp án TOEIC, IELTS, luyện nghe là tệp JSON công khai trong repository. Đáp án hai khóa ngữ pháp chỉ có trong Google Sheets.
- Trợ lý báo cáo cũ ở `automation/student-reports/` là một dự án Apps Script riêng, đọc Google Sheets và gửi email 6 giờ sáng.

Dữ liệu và lối chạy này vẫn còn nguyên. Khi `ENABLED: false` trong `assets/js/lms/config.js`, website chạy đúng như mô tả ở trên.
