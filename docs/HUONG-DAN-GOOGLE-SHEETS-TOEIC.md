# Hướng dẫn: nhận kết quả Luyện đề TOEIC trên Google Sheets

Tài liệu dành cho giáo viên. Làm một lần, mất khoảng 10–15 phút. Không cần biết lập trình.

**Sau khi làm xong:** mỗi khi học sinh nộp một đề TOEIC (Part 1–7, làm cả đề), một dòng kết quả sẽ tự động xuất hiện trong tab của lớp học sinh đã chọn (`TOEIC GEN 1` … `TOEIC GEN 5`) trong **chính file Google Sheets thầy đang dùng**.

Những điều KHÔNG thay đổi:

- Không tạo dự án Apps Script mới, không tạo file Google Sheets mới.
- **URL Web App giữ nguyên** (website không cần sửa URL).
- Các tab cũ (`TONG_HOP`, `DAP_AN`, `DAP_AN_12_THI` và các tab bài làm) không bị sửa hay xóa.
- Khóa 25 chuyên đề ngữ pháp và khóa 12 thì nộp bài như cũ.
- Điểm TOEIC vẫn do website chấm. Google Sheets chỉ nhận bản tóm tắt: họ tên, lớp, đề, số câu đúng, các câu sai. Không có câu hỏi hay đáp án TOEIC nào được gửi lên Sheets.

---

## Mỗi tab lớp trông như thế nào

| Cột | Tiêu đề | Ví dụ |
|---|---|---|
| A | Thời điểm nộp bài | 16/12/2026 10:04:05 (giờ Việt Nam, GMT+7) |
| B | Họ và tên | Nguyễn Thị Hoa |
| C | Lớp | TOEIC GEN 3 |
| D | Đề đã làm | Part 2 - Test 03 |
| E | Số câu đúng | 25/29 |
| F | Các câu sai | 12, 15, 22, 30 (hoặc `Không có`) |
| G | submissionId | *(cột ẩn, mã chống ghi trùng; không sửa, không xóa)* |

Một số quy ước:

- **Câu bỏ trống được tính là câu sai.** Câu bỏ trống có trong cột F, giống như cách website tính điểm (bỏ trống thì không được điểm).
- **Câu "không tính điểm"** (một số câu Part 2–4 chỉ có đáp án gợi ý) không được tính vào tổng số câu và không nằm trong cột F. Ví dụ Part 2 Test 03 có 30 câu, trong đó câu 20 không tính điểm, nên tổng là 29.
- Số câu trong cột F là **số câu in trong đề** (101, 102, …), kể cả khi học sinh chọn đảo thứ tự câu.
- Website **chỉ gửi lượt làm cả đề**. Lượt "Luyện câu sai và bỏ trống", việc xem lại kết quả hay tải lại trang đều không gửi.
- Học sinh làm lại cả đề thì có thêm một dòng mới, dòng cũ vẫn giữ nguyên.
- Một lượt nộp chỉ có một dòng, kể cả khi mạng chập chờn khiến website gửi lại nhiều lần.

---

## Các bước cài đặt

### Bước 1. Mở đúng file Google Sheets đang nhận bài

Mở file Google Sheets đang nhận bài của hai khóa cũ (file có tab `TONG_HOP` và `DAP_AN`).

### Bước 2. Sao lưu file Google Sheets

Vào **Tệp → Tạo bản sao**. Đặt tên, ví dụ `SAO LƯU trước TOEIC 16-12-2026`, rồi bấm **Tạo bản sao**.
Bản sao này chỉ để phòng hờ, không dùng để nhận bài.

> Bản sao có kèm một bản sao của code Apps Script, nhưng bản đó không được triển khai nên không ảnh hưởng gì tới website. Không chỉnh sửa trong bản sao.

### Bước 3. Mở Apps Script của file đó

Trong file **gốc** (không phải bản sao), vào **Tiện ích mở rộng → Apps Script**.
Phải là dự án đang có file `Code.gs` với hàm `doPost`. Không tạo dự án mới.

### Bước 4. Ghi lại phiên bản đang chạy (để khôi phục khi cần)

Bấm **Triển khai → Quản lý các lần triển khai**, rồi chọn lần triển khai **Ứng dụng web** đang dùng. Ghi lại hai thông tin:

- **URL ứng dụng web.** URL này phải trùng với `APPS_SCRIPT_URL` trong `assets/js/config.js` của website, dạng `https://script.google.com/macros/s/AKfycby…/exec`.
- **Số phiên bản** đang chạy, ví dụ *Phiên bản 7*.

Đóng hộp thoại.

### Bước 5. Sao lưu nội dung Code.gs

Mở `Code.gs`, bấm **Ctrl+A** rồi **Ctrl+C**, dán vào một file văn bản (Notepad hoặc Google Docs) và lưu lại.
Nếu cần quay lại, thầy dán lại nội dung này vào `Code.gs`.

### Bước 6. Tìm dòng `submit_lesson` trong hàm `doPost`

Trong `Code.gs`, bấm **Ctrl+F** và tìm `submit_lesson`. Thầy sẽ thấy dòng:

```javascript
  if (payload && payload.action === 'submit_lesson') return handleLessonSubmit_(payload);
```

### Bước 7. Thêm đúng MỘT dòng ngay bên dưới

Đặt con trỏ ở cuối dòng vừa tìm thấy, bấm **Enter**, rồi dán dòng sau:

```javascript
  if (payload && payload.action === 'submit_toeic') return handleToeicSubmit_(payload);
```

Sau khi thêm, đoạn đầu hàm `doPost` sẽ như sau. Chỉ có dòng thứ hai trong hai dòng `if` là mới:

```javascript
function doPost(e) {
  var payload;
  try {
    payload = JSON.parse((e && e.postData && e.postData.contents) || '');
  } catch (err) {
    return fail_('BAD_JSON', 'Dữ liệu gửi lên không hợp lệ.');
  }
  if (payload && payload.action === 'submit_lesson') return handleLessonSubmit_(payload);
  if (payload && payload.action === 'submit_toeic') return handleToeicSubmit_(payload);
  ...
```

Không sửa hay xóa dòng nào khác trong `Code.gs`.

### Bước 8. Tạo file mới tên `Toeic`

Ở cột bên trái, cạnh mục **Tệp**, bấm dấu **+** và chọn **Tập lệnh**. Gõ tên `Toeic` rồi bấm Enter. Apps Script tự thêm đuôi `.gs`, thành `Toeic.gs`.

### Bước 9. Dán nội dung Toeic.gs

Xóa đoạn mẫu `function myFunction() {}` trong file mới.
Mở file [`apps-script/Toeic.gs`](../apps-script/Toeic.gs) trong mã nguồn website, sao chép **toàn bộ** nội dung và dán vào.

### Bước 10. Lưu

Bấm biểu tượng 💾 hoặc **Ctrl+S**. Nếu không thấy dòng báo lỗi màu đỏ là được.

### Bước 11. Chạy `setupToeicSheets` một lần

Trên thanh công cụ, ở ô chọn hàm (cạnh nút **Gỡ lỗi**), chọn `setupToeicSheets` rồi bấm **Chạy**.

- Nếu Google hỏi quyền, bấm **Xem xét quyền**, chọn tài khoản của thầy rồi bấm **Cho phép**. Đây là quyền mà dự án đã dùng từ trước.
- Hàm này tạo 5 tab `TOEIC GEN 1` … `TOEIC GEN 5` ở cuối file, kèm tiêu đề màu đỏ chữ trắng, dòng tiêu đề cố định, bộ lọc, độ rộng cột hợp lý, cột F tự xuống dòng và cột G ẩn.
- Chạy lại nhiều lần vẫn an toàn: tab đã có thì được giữ nguyên dữ liệu.
- Nếu đã có tab trùng tên (ví dụ `TOEIC GEN 1`) nhưng khác tiêu đề, hàm **không sửa tab đó** và báo lỗi tên tab. Khi đó thầy đổi tên tab cũ (ví dụ `TOEIC GEN 1 (cũ)`) rồi chạy lại.

### Bước 12. Kiểm tra file Google Sheets

Quay lại file Google Sheets và kiểm tra hai điều:

- Có đủ 5 tab mới, mỗi tab có tiêu đề A–F.
- Các tab cũ (`TONG_HOP`, `DAP_AN`, `DAP_AN_12_THI`…) vẫn nguyên vẹn.

Trong Apps Script, mục **Nhật ký thực thi** liệt kê kết quả của từng tab.

### Bước 13. Cập nhật triển khai, GIỮ NGUYÊN URL (bước quan trọng nhất)

1. Bấm **Triển khai → Quản lý các lần triển khai**.
2. Chọn lần triển khai **Ứng dụng web** đang dùng (lần đã ghi ở Bước 4), rồi bấm biểu tượng **bút chì (Chỉnh sửa)**.
3. Ở mục **Phiên bản**, chọn **Phiên bản mới**. Mô tả có thể ghi `Thêm nhận kết quả TOEIC`.
4. Giữ nguyên các mục *Thực thi với tư cách* và *Người có quyền truy cập*.
5. Bấm **Triển khai**.

> ⚠️ **KHÔNG bấm "Triển khai mới" (New deployment).** Nút đó tạo ra một URL khác, website sẽ không gửi được bài.
> Chỉ **chỉnh sửa** lần triển khai cũ và chọn **Phiên bản mới**.

### Bước 14. Kiểm tra URL không đổi

Sau khi triển khai, URL ứng dụng web hiển thị phải **giống hệt** URL đã ghi ở Bước 4. Nếu khác, xem Bước 16.

### Bước 15. Thử bằng một bài thật

1. Mở website, vào **Luyện đề TOEIC → Part 1 → Test 01**.
2. Nhập họ tên `THỬ - Giáo viên`, chọn lớp `TOEIC GEN 1`, bấm **Bắt đầu làm bài**, chọn vài đáp án rồi **Nộp bài**.
3. Màn hình kết quả hiện **"Đã gửi kết quả cho giáo viên."**
4. Trong tab `TOEIC GEN 1` có một dòng mới với đúng họ tên, đề `Part 1 - Test 01`, số câu đúng và các câu sai.
5. Thử nộp một bài của **khóa ngữ pháp** hoặc **khóa 12 thì** để chắc chắn hai khóa cũ vẫn nộp bình thường.

Dòng thử có thể để lại, hoặc thầy tự xóa bằng tay (chuột phải vào số dòng → Xóa hàng). Website và Apps Script không bao giờ tự xóa dòng nào.

### Bước 16. Nếu có sự cố: khôi phục

1. **Triển khai → Quản lý các lần triển khai** → chọn lần triển khai đang dùng → bút chì → mục **Phiên bản**, chọn lại **số phiên bản đã ghi ở Bước 4** → **Triển khai**. URL vẫn giữ nguyên, hai khóa cũ chạy như trước.
2. Nếu đã lỡ sửa nhầm `Code.gs`, dán lại nội dung đã lưu ở Bước 5.
3. Không cần xóa file `Toeic.gs` hay 5 tab TOEIC. Chúng không ảnh hưởng gì khi phiên bản cũ đang chạy.

Trong thời gian Apps Script chưa nhận được kết quả TOEIC (chưa cập nhật hoặc đang khôi phục), học sinh vẫn làm bài và xem điểm bình thường. Website chỉ báo *"Chưa gửi được kết quả…"* và **giữ kết quả trên máy học sinh**. Khi học sinh mở lại trang TOEIC hoặc bấm **"Gửi lại kết quả"** sau khi Apps Script đã sẵn sàng, kết quả sẽ được gửi.

---

## Học sinh thấy gì

- **Trước khi làm bài:** form **THÔNG TIN HỌC SINH** gồm họ và tên (tối đa 100 ký tự, gõ có dấu được) và lớp (chọn 1 trong 5 lớp TOEIC GEN). Audio, đồng hồ và lượt làm chỉ bắt đầu sau khi thông tin hợp lệ. Lần sau website điền sẵn thông tin, học sinh chỉ cần bấm xác nhận.
- **Sau khi nộp:** điểm và phần chữa bài hiện ngay như trước. Bên dưới điểm có thêm một dòng trạng thái:
  - "Đang gửi kết quả..."
  - "Đã gửi kết quả cho giáo viên."
  - "Chưa gửi được kết quả. Bài làm của em vẫn được lưu trên thiết bị." kèm nút **"Gửi lại kết quả"**.
- Kết quả chưa gửi được nằm trong hàng đợi trên máy học sinh. Website tự thử lại khi học sinh mở trang TOEIC hoặc khi có mạng trở lại, và thưa dần (1, 2, 4… phút, tối đa 6 giờ) để không gửi dồn.

---

## Thêm lớp TOEIC GEN 6, GEN 7…

Cần sửa **hai chỗ**, và phải giống nhau từng ký tự:

1. **Website**: trong `assets/js/config.js`, thêm tên lớp vào `TOEIC_CLASSES`:
   ```javascript
   TOEIC_CLASSES: [
     "TOEIC GEN 1",
     "TOEIC GEN 2",
     "TOEIC GEN 3",
     "TOEIC GEN 4",
     "TOEIC GEN 5",
     "TOEIC GEN 6"
   ],
   ```
   Không sửa `CLASSES` (danh sách lớp của hai khóa cũ).
2. **Apps Script**: trong `Toeic.gs`, thêm cùng tên vào `TOEIC.CLASSES`:
   ```javascript
   CLASSES: ['TOEIC GEN 1', 'TOEIC GEN 2', 'TOEIC GEN 3', 'TOEIC GEN 4', 'TOEIC GEN 5', 'TOEIC GEN 6'],
   ```

Sau đó làm lại ba việc:

- Lưu, rồi chạy lại `setupToeicSheets` (Bước 11). Hàm tạo tab mới và giữ nguyên các tab cũ.
- **Cập nhật triển khai → Phiên bản mới** (Bước 13).
- Đưa thay đổi `config.js` lên website.

Nên cập nhật Apps Script **trước**, website **sau**. Nếu website có lớp mới mà Apps Script chưa có, bài của lớp đó sẽ nằm chờ trong hàng đợi cho tới khi Apps Script được cập nhật.

---

## Lỗi thường gặp

| Hiện tượng | Nguyên nhân / cách xử lý |
|---|---|
| Học sinh luôn thấy "Chưa gửi được kết quả" | Chưa làm Bước 13, hoặc đã bấm nhầm "Triển khai mới" làm URL đổi. Làm lại Bước 13–14 trên **lần triển khai cũ**. |
| `setupToeicSheets` báo tab không tương thích | Đã có tab trùng tên nhưng khác tiêu đề. Đổi tên tab cũ rồi chạy lại. |
| Cột E hiện ngày tháng thay vì `8/10` | Có người đổi định dạng cột E. Chọn cột E → **Định dạng → Số → Văn bản thuần túy**. |
| Giờ ở cột A lệch | Cột A luôn được ghi theo giờ Việt Nam. Nếu có người đổi định dạng, chọn cột A → **Định dạng → Số → Định dạng tùy chỉnh**, nhập `dd/MM/yyyy HH:mm:ss`. |
| Muốn xem cột G | Chuột phải lên tiêu đề cột F hoặc H → **Hiện cột**. Không sửa nội dung cột G, vì website dùng nó để chống ghi trùng. |

---

## Bảo mật

- Web App **chỉ nhận** kết quả, không có chức năng đọc dữ liệu. File `Toeic.gs` không thêm `doGet` và không có API đọc.
- Máy chủ kiểm tra lại mọi thông tin gửi lên: lớp nằm trong danh sách, Part từ 1 đến 7, số đề, số câu, danh sách câu sai khớp với số câu đúng, mã bài nộp và thời điểm nộp. Thông tin sai thì không ghi.
- Họ tên bắt đầu bằng `=`, `+`, `-`, `@` được ghi như văn bản, không thành công thức.
- Nhật ký Apps Script không ghi họ tên học sinh.
- `Toeic.gs` không dùng các lệnh xóa (`clear`, `clearContents`, `deleteSheet`, `deleteRows`) và chỉ làm việc với 5 tab TOEIC GEN.
