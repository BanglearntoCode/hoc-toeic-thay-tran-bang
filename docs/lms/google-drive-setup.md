# Google Drive

Apps Script `automation/lms-reports/` tạo cây thư mục sau trong Drive của tài khoản chạy script:

```
HỌC TIẾNG ANH CÙNG THẦY TRẦN BẰNG
  01. BÁO CÁO LỚP / <tên lớp>
  02. CHỮA WRITING / <tên lớp> / TASK 1, TASK 2
  03. CHẤM BÀI DỊCH
  04. BÁO CÁO CÁ NHÂN
  05. DANH SÁCH LỚP
  06. SAO LƯU VÀ ĐỐI SOÁT / XEM THỬ
```

- Thư mục lớp tự tạo khi có lớp mới, không tạo trùng.
- Script không chia sẻ thư mục cho ai. Học sinh tải Word qua website, nơi quyền được kiểm tra.
- Mỗi phiên bản đã duyệt của một bài Writing có một file Word. Mã tệp Drive được ghi lại, xem ở mục Tài liệu.
- Hiện chỉ thư mục 01, 02 và 06 có tệp tự động. Ba thư mục còn lại để thầy dùng tay.

Cài đặt: [daily-reports.md](daily-reports.md).
