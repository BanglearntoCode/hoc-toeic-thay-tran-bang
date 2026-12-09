# Hướng dẫn giáo viên: thêm chuyên đề và câu hỏi

Mỗi chuyên đề cần sửa **3 chỗ**:

| Việc | File / nơi sửa | Ai thấy |
|---|---|---|
| 1. Bật chuyên đề, đặt tên, mô tả | `data/topics.js` | Công khai |
| 2. Nhập câu hỏi (KHÔNG có đáp án) | `data/topics/grammar-XX.js` | Công khai |
| 3. Nhập đáp án | Sheet `DAP_AN` trong Google Spreadsheet | Chỉ giáo viên |

Đáp án **không** để trong website, nên học sinh không thể mở mã nguồn trang để xem đáp án.

---

## 1. Sửa `data/topics.js`
Tìm dòng của chuyên đề, ví dụ `grammar-02`, và sửa:

```js
{
  id: "grammar-02",                       // KHÔNG đổi mã này
  title: "Chuyên đề 02: Tên chuyên đề",
  description: "Mô tả ngắn cho học sinh.",
  status: "open",                         // "coming" = Sắp mở, "open" = Đang mở, "done" = Đã hoàn thành
  dataFile: "data/topics/grammar-02.js"   // để "" nếu chưa có câu hỏi
},
```

- Chỉ chuyên đề `status: "open"` **và** có `dataFile` mới cho học sinh làm.
- `"done"`: chuyên đề vẫn hiện trong danh sách nhưng không nhận bài nữa.
- Chưa có nội dung: trang chuyên đề hiện "Nội dung đang được cập nhật".

## 2. Tạo file câu hỏi `data/topics/grammar-XX.js`
Copy `data/topics/grammar-01.js` thành file mới (ví dụ `grammar-02.js`), rồi sửa:

```js
window.TOPIC_DATA = window.TOPIC_DATA || {};
window.TOPIC_DATA["grammar-02"] = {        // phải trùng mã chuyên đề
  id: "grammar-02",
  isSample: false,                          // true sẽ hiện nhãn "DỮ LIỆU MẪU – CẦN THAY THẾ"
  instructions: {
    A: "Chọn một đáp án đúng nhất A, B, C hoặc D.",
    B: "Điền đáp án vào ô trống.",
    C: "Dịch các câu sau sang tiếng Anh."
  },
  partA: [   // tối đa 50 câu
    { id: "A01", question: "Nội dung câu 1 ___ .", options: { A: "...", B: "...", C: "...", D: "..." } },
    { id: "A02", question: "...", options: { A: "...", B: "...", C: "...", D: "..." } }
  ],
  partB: [   // tối đa 50 câu
    { id: "B01", question: "Nội dung câu tự điền ___ ." }
  ],
  partC: [   // tối đa 20 câu
    { id: "C01", question: "Câu tiếng Việt cần dịch." }
  ]
};
```

Quy tắc:
- Mã câu cố định: `A01`–`A50`, `B01`–`B50`, `C01`–`C20`. Không đổi mã câu sau khi đã có học sinh nộp bài.
- Phần nào chưa có câu hỏi thì để mảng rỗng `[]`, phần đó sẽ tự ẩn.
- Trong chuỗi, nếu có dấu ngoặc kép `"` thì viết `\"`. Dấu nháy đơn `'` (ví dụ `don't`) dùng bình thường.
- **Không** ghi đáp án vào file này.

Mẹo: nếu câu hỏi đang ở Word/Excel, có thể gửi cho Claude để chuyển sang đúng định dạng trên.

## 3. Nhập đáp án vào sheet `DAP_AN`
Mỗi dòng một câu:

| Mã chuyên đề | Mã câu | Đáp án | Ghi chú |
|---|---|---|---|
| grammar-02 | A01 | B | |
| grammar-02 | B01 | watches | |
| grammar-02 | B02 | don't have \| do not have | nhiều đáp án được chấp nhận, ngăn bằng dấu \| |
| grammar-02 | C01 | I go to school every day. | đáp án tham khảo, phần C không chấm tự động |

- Phần A: chỉ ghi chữ cái `A`, `B`, `C` hoặc `D`.
- Phần B: chấm không phân biệt chữ hoa/thường và bỏ qua khoảng trắng thừa. Nhiều đáp án đúng thì ngăn bằng `|`.
- Phần C: không chấm tự động. Có thể ghi đáp án tham khảo để hiện trong sheet chi tiết khi chấm.
- Câu chưa có đáp án: hệ thống ghi "Chưa có đáp án" và không tính vào điểm.
- Đáp án mới có hiệu lực ngay với các bài nộp sau, không cần triển khai lại Apps Script.
- Xóa các dòng `grammar-01` ghi "DỮ LIỆU MẪU – CẦN THAY THẾ" khi có đáp án thật.

## 4. Chấm phần dịch
Mở sheet chi tiết của bài nộp (tên ở cột "Tên sheet chi tiết" trong `TONG_HOP`), xem cột "Câu trả lời của học sinh", ghi nhận xét vào cột "Ghi chú chấm bài", sau đó sửa cột "Trạng thái chấm phần dịch" trong `TONG_HOP` (ví dụ `Đã chấm – 8/10`).

## 5. Đổi danh sách lớp
Sửa ở **cả hai** nơi cho khớp nhau:
- `assets/js/config.js` → `CLASSES`
- `apps-script/Code.gs` → `ALLOWED_CLASSES` (sau đó Deploy → Manage deployments → New version)

## 6. Thay logo / ảnh giáo viên
- Đặt ảnh vào `assets/img/` (ví dụ `thay-tran-bang.jpg`).
- Trong `index.html`, thay `<div class="hero-photo" aria-hidden="true">TB</div>` bằng
  `<div class="hero-photo"><img src="assets/img/thay-tran-bang.jpg" alt="Thầy Trần Bằng" /></div>`.
- Logo: thay `<span class="logo-mark">TB</span>` trong phần đầu mỗi trang bằng `<img class="logo-mark" src="assets/img/logo.png" alt="Logo" />`.
- Màu chủ đạo: sửa `--red` và `--red-dark` ở đầu `assets/css/style.css`.
