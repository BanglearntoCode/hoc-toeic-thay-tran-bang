# Khuôn kết quả

- `translation_draft.schema.json`: một bài dịch, đủ một mục cho mỗi câu.
- `writing_draft.schema.json`: một bài Writing.

`grade.mjs` kiểm tra theo khuôn này trước khi gửi, rồi database kiểm tra lại lần nữa. Đổi khuôn thì phải đổi cả hàm `automation_draft` và trang chữa bài.
