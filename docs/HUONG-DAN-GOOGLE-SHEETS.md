# Hướng dẫn kết nối Google Spreadsheet (Google Apps Script)

Website gửi bài nộp đến một **Google Apps Script Web App**. Web App chạy dưới tài khoản Google của giáo viên, chấm phần trắc nghiệm/tự điền theo sheet đáp án **của đúng khóa học** (`DAP_AN` cho khóa 25 chuyên đề, `DAP_AN_12_THI` cho khóa 12 thì) và ghi kết quả vào spreadsheet. Mọi khóa dùng chung một spreadsheet, một Web App URL và sheet `TONG_HOP`. Học sinh **không cần đăng nhập Google** và **không đọc được** dữ liệu trong spreadsheet.

```
Trình duyệt học sinh ──POST bài làm (mã câu + câu trả lời)──▶ Apps Script Web App ──đọc DAP_AN, chấm, ghi──▶ Google Spreadsheet (riêng của giáo viên)
                     ◀── "đã ghi nhận" + kết quả chấm của CHÍNH bài vừa nộp ──
```

Đáp án chỉ nằm trong sheet `DAP_AN`. Trình duyệt chỉ nhận đáp án/giải thích của bài vừa nộp, **sau khi** bài đã được ghi vào spreadsheet.

## Bước 1. Tạo Spreadsheet
1. Vào https://sheets.google.com, tạo bảng tính mới, đặt tên ví dụ `Bài nộp – Học TOEIC cùng Thầy Trần Bằng`.
2. **Không chia sẻ** bảng tính này cho học sinh. Giữ ở chế độ "Bị hạn chế".

## Bước 2. Tạo Apps Script
1. Trong bảng tính vừa tạo: **Tiện ích mở rộng → Apps Script**.
2. Xóa nội dung mặc định trong `Code.gs`, dán toàn bộ nội dung file [`apps-script/Code.gs`](../apps-script/Code.gs).
3. (Không bắt buộc) Bật **Project Settings → Show "appsscript.json"** và dán nội dung [`apps-script/appsscript.json`](../apps-script/appsscript.json).
4. Bấm 💾 Lưu.

> Vì script được tạo từ chính bảng tính nên **không cần** Spreadsheet ID.
> Nếu bạn tạo script riêng (script.google.com), vào **Project Settings → Script Properties → Add property**: `SPREADSHEET_ID` = phần ID trong URL bảng tính (`https://docs.google.com/spreadsheets/d/<ID>/edit`). ID chỉ nằm trong Apps Script, **không** dán vào code website.

## Bước 3. Tạo sheet và cấp quyền
1. Ở thanh trên cùng, chọn hàm `setup` → bấm **Run**.
2. Google hỏi quyền: chọn tài khoản của bạn → *Advanced* → *Go to … (unsafe)* → **Allow**. (Đây là script của chính bạn.)
3. Bảng tính sẽ có các sheet: `TONG_HOP` (tổng hợp bài nộp), `DAP_AN` (đáp án khóa 25 chuyên đề) và `DAP_AN_12_THI` (đáp án khóa 12 thì). Sheet nào đã có thì được giữ nguyên.
4. Nhập file CSV đáp án vào sheet `DAP_AN` theo [HUONG-DAN-GIAO-VIEN.md – mục 2](HUONG-DAN-GIAO-VIEN.md#2-nhập-đáp-án-vào-sheet-dap_an). Chạy hàm `kiemTraDapAn` để xem số câu theo từng buổi (B03–B25 mỗi buổi 120 câu).
5. (Tùy chọn) Chạy hàm `testSubmitLesson` để thử ghi một bài nộp giả của Buổi 3. Kiểm tra `TONG_HOP` có thêm 1 dòng. Xóa dòng thử sau đó.

> Đã từng chạy bản cũ? Sheet `TONG_HOP` cũ được giữ nguyên, Apps Script tự thêm các cột mới vào cuối (Dạng đề, Mã đề, ..., **Mã khóa học**, **Tên khóa học**) khi chạy `setup` hoặc ở lần nộp đầu tiên.

## Nâng cấp lên bản nhiều khóa học (khóa 12 thì) – làm một lần
Không cần tạo spreadsheet mới, không mất dữ liệu cũ:
1. Mở spreadsheet đang dùng → **Tiện ích mở rộng → Apps Script**. (Nên sao lưu trước: **Tệp → Tạo bản sao** cho spreadsheet, và copy nội dung `Code.gs` cũ ra một file.)
2. Xóa nội dung `Code.gs` cũ, dán toàn bộ `apps-script/Code.gs` mới, bấm 💾 Lưu.
3. Chọn hàm `setup` → **Run**. Hàm này chạy lại bao nhiêu lần cũng an toàn: không xóa sheet, không xóa dòng, không đổi thứ tự cột, chỉ thêm 2 cột `Mã khóa học`, `Tên khóa học` vào cuối `TONG_HOP` (nếu chưa có) và tạo sheet `DAP_AN_12_THI` trống (nếu chưa có). Sheet `DAP_AN` giữ nguyên.
4. **Deploy → Manage deployments → ✏ Edit → Version: New version → Deploy** để URL Web App **giữ nguyên** (không chọn "New deployment").
5. Chạy `kiemTraDapAn`: phải thấy thống kê của `DAP_AN` như trước và dòng "Sheet DAP_AN_12_THI chưa có dữ liệu".
6. Thử trên website: nộp một bài khóa 25 chuyên đề → dòng mới trong `TONG_HOP` có `Mã khóa học = KHOA_NGU_PHAP_25_BUOI`. Xóa dòng thử nếu muốn.
7. Khi có đáp án khóa 12 thì: nhập CSV vào `DAP_AN_12_THI` (xem HUONG-DAN-GIAO-VIEN.md mục 7), chạy `kiemTraDapAn` và (tùy chọn) `testSubmitLesson12Thi`.

Cách Apps Script xử lý khóa học:
- Khóa được xác định bằng `courseId` website gửi lên và **phải** có trong `CONFIG.COURSES`; tên sheet đáp án lấy từ cấu hình phía Google, không nhận từ trình duyệt. `courseId` lạ → từ chối "Khóa học không hợp lệ".
- Bài nộp không có `courseId` (website phiên bản cũ còn mở trên máy học sinh) → coi là khóa 25 chuyên đề.
- Khóa 12 thì khi **chưa có** sheet `DAP_AN_12_THI` → từ chối với thông báo rõ ràng (bài vẫn giữ trên máy học sinh), không tra sang `DAP_AN`. Có sheet nhưng buổi chưa có đáp án → bài vẫn được lưu, các câu "Chờ giáo viên chấm", không bị chấm sai.

## Bước 4. Triển khai Web App
1. Bấm **Deploy → New deployment** → biểu tượng ⚙ → chọn **Web app**.
2. Cấu hình:
   - *Execute as*: **Me** (tài khoản giáo viên)
   - *Who has access*: **Anyone** (ai cũng gửi được bài, không cần đăng nhập)
3. Bấm **Deploy**, copy **Web app URL** (dạng `https://script.google.com/macros/s/AKfy.../exec`).
4. Mở URL đó trên trình duyệt: thấy `"ok":true ... "Chỉ nhận bài nộp qua POST"` là Web App đã chạy. URL này không trả về dữ liệu bài làm nào.

## Bước 5. Gắn URL vào website
Mở `assets/js/config.js`, dán URL vào:

```js
APPS_SCRIPT_URL: "https://script.google.com/macros/s/AKfy.../exec",
```

Lưu, đưa lại file lên hosting. Xong.

> **Về bảo mật:** URL Web App bắt buộc phải nằm trong trình duyệt thì học sinh mới gửi được bài, nên nó không phải bí mật. Web App chỉ có chức năng *nhận* bài, không có chức năng đọc. Spreadsheet ID, quyền truy cập và đáp án đều nằm phía Google, không nằm trong website.

## Khi sửa code Apps Script
Sau khi sửa `Code.gs`, phải **Deploy → Manage deployments → ✏ Edit → Version: New version → Deploy** thì Web App mới dùng code mới. Làm cách này URL **giữ nguyên**, không cần sửa website. (Nếu chọn "New deployment" sẽ ra URL mới.)

## Cấu trúc dữ liệu được ghi

### Sheet `TONG_HOP`
Mỗi bài nộp = **một dòng** (bài mới luôn thêm dòng mới, không ghi đè; không tạo sheet riêng cho từng bài): Mã bài nộp · Thời gian nộp · Họ và tên · Lớp · Mã chuyên đề (mã buổi, ví dụ `B03`) · Tên chuyên đề (tên buổi, ví dụ `Buổi 01 – Thì hiện tại tiếp diễn`) · Tổng số câu đã trả lời · Điểm trắc nghiệm · Điểm phần tự điền · Trạng thái chấm phần dịch · Tên sheet chi tiết (để trống, chỉ dùng cho trang cũ) · Trạng thái ghi nhận · Mã kỹ thuật (chống nộp trùng, đừng sửa) · Dạng đề · Mã đề · Điểm tạm tính (câu chấm tự động) · Số câu chờ giáo viên chấm · Số câu chưa trả lời · **Mã câu sai** (gồm câu bỏ trống bị tính sai) · **Bài dịch / câu chờ giáo viên chấm** (mỗi dòng `mã câu: câu trả lời`) · **Danh sách câu đã bốc** (theo thứ tự học sinh thấy) · **Mã khóa học** (`KHOA_NGU_PHAP_25_BUOI` / `KHOA_LUYEN_12_THI`) · **Tên khóa học** (lấy từ cấu hình Apps Script).

- Xem kết quả theo từng khóa: chọn dòng tiêu đề → **Dữ liệu → Tạo bộ lọc** → lọc cột `Tên khóa học`. Bài nộp cũ (trước khi nâng cấp) để trống hai cột này, đều thuộc khóa 25 chuyên đề.

- Điểm dạng `số câu đúng / số câu chấm tự động`. Câu chờ giáo viên chấm không tính vào điểm tạm tính.
- Xem nội dung câu hỏi và đáp án của một mã câu: tìm mã đó trong sheet đáp án **của khóa tương ứng** (`DAP_AN` hoặc `DAP_AN_12_THI`), vì hai khóa có thể dùng cùng mã câu.

## Cơ chế an toàn đã có
- Kiểm tra dữ liệu ở cả website và Apps Script (tên, lớp trong danh sách, mã chuyên đề, mã câu, độ dài câu trả lời).
- Chống chèn công thức vào spreadsheet (giá trị bắt đầu bằng `=`, `+`, `-`, `@`).
- Apps Script kiểm tra đề nộp lên: đúng số câu theo dạng đề, không trùng câu, mọi mã câu thuộc buổi đã chọn và có trong `DAP_AN`.
- Không có chức năng đọc bài: học sinh chỉ nhận kết quả của chính bài mình vừa nộp, không xem được danh sách hay bài làm của người khác.
- Mỗi bài làm có mã duy nhất. Nếu mạng lỗi và học sinh bấm "Nộp lại", Apps Script nhận ra mã cũ và không ghi trùng.
- Dùng khóa (LockService) để nhiều học sinh nộp cùng lúc không ghi đè nhau.
- Website chỉ báo "Nộp bài thành công" khi Apps Script trả về xác nhận đã ghi.

## Lưu ý dung lượng
Google Sheets giới hạn 10 triệu ô mỗi bảng tính. Mỗi bài nộp tạo một sheet (~1.000 ô cho 120 câu), tức khoảng vài nghìn bài nộp mỗi bảng tính, nhưng bảng tính có nhiều sheet sẽ mở chậm dần. Nên tạo bảng tính mới theo từng khóa/học kỳ: tạo bảng tính mới, làm lại Bước 2–4 (hoặc chỉ đổi `SPREADSHEET_ID`).
