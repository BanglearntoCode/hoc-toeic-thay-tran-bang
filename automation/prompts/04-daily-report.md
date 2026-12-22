# Nhận xét cho báo cáo ngày

Số liệu, bảng và file PDF do Apps Script tạo bằng mã lệnh, không cần AI. Chỉ dùng prompt này khi thầy muốn có thêm vài dòng nhận định.

Đầu vào là số liệu tổng hợp của từng lớp: sĩ số, số lượt nộp, số lượt chưa nộp, số câu sai nhiều, loại lỗi trong câu dịch. Đầu vào không có tên học sinh.

Viết tối đa 5 câu tiếng Việt cho mỗi lớp:

1. Tình hình nộp bài so với số bài được giao.
2. Một hoặc hai điểm kiến thức lớp đang yếu, kèm số liệu làm căn cứ.
3. Một việc nên làm ở buổi học tới.

Chỉ dùng số có trong đầu vào. Lớp không có đủ dữ liệu thì nói là chưa đủ dữ liệu. Còn bài chờ chấm thì ghi rõ bao nhiêu bài và không suy đoán kết quả của chúng.
