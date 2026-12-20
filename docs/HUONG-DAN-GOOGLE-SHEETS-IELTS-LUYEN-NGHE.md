# Nhận kết quả IELTS (Reading, Listening) và Luyện nghe A1–B2 vào Google Sheets

Dùng **cùng** Spreadsheet, **cùng** dự án Apps Script và **cùng** URL Web App `/exec` đang phục vụ website (khóa ngữ pháp, 12 thì, TOEIC). Không tạo dự án mới, không tạo bảng tính mới, không đổi URL. Website không cần nhập lại ID hay đường dẫn: URL `/exec` được đọc từ `assets/js/config.js` (`SITE_CONFIG.APPS_SCRIPT_URL`).

## Kết quả đi vào đâu

| Hồ sơ học sinh / module | Tab trong Google Sheets |
|---|---|
| IELTS Reading hoặc IELTS Listening, lớp `IELTS K1` (hoặc `K1`) | `K1` |
| … `IELTS K2` … `IELTS K5` | `K2` … `K5` |
| Luyện nghe A1, A2, B1, B2 (module `luyen-nghe/`), **mọi lớp** | `LISTENING A1-B2` |

- Phân tuyến theo **action** của module, không đoán từ chữ "Listening" hay tên lớp: IELTS gửi `ielts_submit`, Luyện nghe gửi `listening_a1_b2_submit`. Học sinh lớp IELTS K3 làm IELTS Listening luôn vào `K3`; cùng học sinh đó làm Luyện nghe A1 luôn vào `LISTENING A1-B2` (giữ tên lớp học sinh tự nhập).
- Reading và Listening chung tab lớp, phân biệt bằng cột **Kỹ năng**.
- Mỗi lần nộp mới là **một dòng**. Luyện lại câu sai là một dòng riêng (cột **Chế độ** = "Luyện lại câu sai" / "Luyện câu sai", **Tổng** = số câu luyện lại), không ghi đè điểm toàn bài.
- Điểm là **điểm luyện tập** do website tự chấm, để giáo viên theo dõi; không quy đổi band, không phải điểm thi. Tab A1–B2 có cột **Loại điểm**: "Chính thức" chỉ khi bài đồng thời `officialScoring = true` và `mappingStatus = verified`, còn lại "Luyện tập" (hiện toàn bộ A1 V2 là Luyện tập).
- Không gửi: câu trả lời, đề, transcript, audio, ghi chú, highlight, flashcard, hoạt động từ vựng, bản nháp, lần mở lại kết quả, lịch sử cũ trước khi bật.
- Lớp IELTS chỉ nhận đúng K1–K5 (chuẩn hóa khoảng trắng, chữ hoa). `K6`, `K10`, lớp rỗng hoặc lạ bị từ chối, không tạo tab.

Cột tab `K1`…`K5`: Thời điểm nộp · Học sinh · Lớp · Kỹ năng · Tên đề/bài · Mã đề/bài · Book · Test · Section · Passage · Chế độ · Lần làm · Đúng · Tổng · Tỷ lệ % · Câu sai · Câu bỏ trống · Thời gian làm (giây) · Trạng thái · Mã lần nộp · Thời điểm máy chủ nhận.

Cột tab `LISTENING A1-B2`: Thời điểm nộp · Học sinh · Lớp · Trình độ · Unit · Tên bài · Mã bài · Chế độ · Lần làm · Đúng · Tổng · Điểm /10 · Tỷ lệ % · Câu sai · Câu bỏ trống · Thời gian làm (giây) · Lượt nghe · Loại điểm · Trạng thái đối chiếu · Phiên bản · Mã lần nộp · Thời điểm máy chủ nhận.

Ngày giờ ghi theo giờ Việt Nam `dd/MM/yyyy HH:mm:ss` (không đổi múi giờ chung của bảng). Tỷ lệ lưu dạng số, định dạng `%`. Số câu ghi theo đề (IELTS Listening Section 2 là 11–20…); bài A1–B2 nhiều phần ghi `G1-Q02`, `G2-Q03`.

## Thứ tự triển khai: backend trước, frontend sau

### Bước 0. Sao lưu
1. Mở dự án Apps Script đang chạy (Tiện ích mở rộng → Apps Script từ bảng tính, hoặc script.google.com).
2. Sao lưu: **Tổng quan (Overview) → Tạo bản sao (Make a copy)**, hoặc chép nội dung `Code.gs` hiện tại ra một file văn bản.
3. Ghi lại phiên bản deployment hiện hành: **Triển khai (Deploy) → Quản lý tùy chọn triển khai (Manage deployments)**, xem số "Version" đang dùng.

### Bước 1. Thêm hai nhánh vào `doPost` trong `Code.gs`
Trong hàm `doPost(e)` **duy nhất**, ngay sau dòng `submit_lesson` (và `submit_toeic` nếu có), thêm đúng hai dòng:

```js
  if (payload && payload.action === 'ielts_submit') return handleIeltsSubmit_(payload);
  if (payload && payload.action === 'listening_a1_b2_submit') return handleListeningA1B2Submit_(payload);
```

Kết quả phải trông như sau (giữ nguyên mọi thứ khác):

```js
  if (payload && payload.action === 'submit_lesson') return handleLessonSubmit_(payload);
  if (payload && payload.action === 'submit_toeic') return handleToeicSubmit_(payload);
  if (payload && payload.action === 'ielts_submit') return handleIeltsSubmit_(payload);
  if (payload && payload.action === 'listening_a1_b2_submit') return handleListeningA1B2Submit_(payload);

  var input;
  try {
    input = validate_(payload);
```

> **Nếu `Code.gs` đang chạy khác bản trong repo** (ví dụ thiếu dòng `submit_toeic`, hoặc đã sửa tay): **không** dán đè toàn bộ `apps-script/Code.gs` của repo. Chỉ ghép hai dòng trên vào `doPost` hiện hữu sau khi đã sao lưu. Không cần sửa `Toeic.gs`. Không thêm `doPost` thứ hai ở file khác.

`Ielts.gs` dùng `getSpreadsheet_()` và `json_()` sẵn có trong `Code.gs` (đã kiểm tra cả bản repo lẫn bản cũ trong thư mục bàn giao đều có hai hàm này).

### Bước 2. Tạo hai file Script trong cùng dự án
1. Bên trái, bấm **+ → Tập lệnh (Script)**, đặt tên `Ielts` (Apps Script tự thêm `.gs`). Dán toàn bộ `apps-script/Ielts.gs`.
2. Tương tự, tạo `ListeningA1B2` và dán toàn bộ `apps-script/ListeningA1B2.gs`.
3. Bấm **Lưu**. Cần **cả hai** file: `ListeningA1B2.gs` dùng hàm tiện ích trong `Ielts.gs`.

### Bước 3. Chạy `setupIeltsListeningTabs()` (chạy lại nhiều lần vẫn an toàn)
1. Chọn hàm `setupIeltsListeningTabs` trên thanh công cụ → **Chạy (Run)**. Cấp quyền nếu được hỏi (chỉ quyền Spreadsheet như trước).
2. Xem **Nhật ký thực thi**: mỗi tab báo "đã tạo mới", "đã ghi tiêu đề vào tab trống" hoặc "đã có đúng cấu trúc, giữ nguyên dữ liệu".
3. Nếu báo lỗi kiểu `Tab "K3" đã có dữ liệu nhưng tiêu đề không đúng cấu trúc`: bảng tính đã có tab trùng tên chứa dữ liệu khác. Hàm **không** xóa, đổi tên hay ghi đè tab đó. Thầy kiểm tra tab cũ, tự đổi tên (ví dụ `K3 (cũ)`), rồi chạy lại hàm. Các tab khác vẫn được tạo bình thường.

Hàm chỉ tạo 6 tab `K1`…`K5`, `LISTENING A1-B2` ở cuối danh sách; không sửa `TONG_HOP`, `DAP_AN`, `DAP_AN_12_THI`, `TOEIC GEN 1–5`. Không tạo sheet riêng cho từng lần nộp.

### Bước 4. Cập nhật deployment hiện hành (giữ nguyên URL)
**Triển khai (Deploy) → Quản lý tùy chọn triển khai (Manage deployments) → chọn deployment Web App đang dùng → biểu tượng bút (Edit) → Phiên bản (Version): Phiên bản mới (New version) → Triển khai (Deploy).**

Không bấm "Tùy chọn triển khai mới (New deployment)" vì sẽ sinh URL khác. URL `/exec` giữ nguyên nên website không phải sửa đường dẫn.

### Bước 5. Kiểm tra backend trên deployment thật (trước khi bật website)
Làm một lượt thử bằng chính website **sau khi bật cờ ở bước 6** trên một máy, tên học sinh "Kiểm tra", rồi xóa dòng thử trong tab. Hoặc để nguyên cờ tắt và chỉ xác nhận ở bước 6 trên một trình duyệt riêng.

### Bước 6. Bật frontend (ba cờ riêng)
Sửa các cờ sau thành `true` rồi đưa website lên (merge/push lên nhánh GitHub Pages):

| Module | File | Cờ |
|---|---|---|
| IELTS Reading | `ielts/js/config.js` | `SYNC_ENABLED: true` |
| IELTS Listening | `ielts/listening/js/config.js` | `SYNC: { ENABLED: true, … }` |
| Luyện nghe A1–B2 | `luyen-nghe/js/config.js` | `SYNC_ENABLED: true` |

Có thể bật từng module một. Nếu `SITE_CONFIG.APPS_SCRIPT_URL` trống thì cả ba tự tắt gửi. Khi sửa `luyen-nghe/js/config.js`, nếu muốn trình duyệt tải ngay bản mới thì đổi đồng loạt chuỗi `?v=20261220t` trong thư mục `luyen-nghe/` (mọi import phải cùng một giá trị).

## Học sinh thấy gì
- "Đã lưu trên thiết bị": cờ tắt, hoặc lần nộp trước khi bật.
- "Đang gửi cho giáo viên…": đang chờ phản hồi.
- "Giáo viên đã nhận kết quả": chỉ khi đọc được JSON `{ok:true}` kèm **đúng** mã lần nộp.
- "Chưa gửi được (…), sẽ tự thử lại": mất mạng, hết thời gian chờ, phản hồi HTML/sai mã. Tự thử lại tối đa 5 lần (15 giây, 30, 60, 120…), và khi có mạng trở lại; luôn cùng mã lần nộp nên máy chủ không ghi trùng.
- "Gửi kết quả thất bại (…)" kèm nút **Gửi lại**: hết lượt thử hoặc máy chủ từ chối dữ liệu (ví dụ lớp K10).
- IELTS Listening ở **chế độ khách** (chưa chọn hồ sơ): "Chế độ khách: kết quả chỉ lưu trên máy này, không gửi cho giáo viên." Khi cờ bật, học sinh chưa có hồ sơ được mời nhập họ tên + lớp IELTS trước khi làm; đã có hồ sơ thì không hỏi lại.
- Điểm luôn hiện ngay trên máy, kể cả khi mất mạng.

## Quay lui
1. **Nhanh nhất (website):** đặt lại ba cờ về `false` (bước 6) và đưa website lên. Không còn request mới; dữ liệu đã ghi giữ nguyên.
2. **Backend:** Deploy → Manage deployments → Edit → chọn lại **phiên bản cũ** đã ghi ở bước 0 → Deploy (URL không đổi). Hai nhánh mới không còn chạy; các luồng cũ như trước.
3. Không cần xóa tab hay file `.gs` nào. Nếu muốn, có thể gỡ hai dòng ở bước 1 và hai file mới sau khi đã chuyển về phiên bản cũ.

## Đã kiểm thử ở máy (mock) và cần xác nhận trên deployment thật

**Đã kiểm thử local** (Spreadsheet giả + fetch giả, không ghi lên file thật):
- Luồng cũ `submit`, `submit_lesson` (2 khóa), `submit_toeic`, `doGet`: phản hồi và dữ liệu Spreadsheet giống hệt trước/sau.
- `setupIeltsListeningTabs` chạy lại an toàn, tab trùng tên sai tiêu đề không bị sửa, tab trống được ghi tiêu đề.
- Reading và Listening cho K1–K5, A1 của học sinh IELTS K3, A2/B1/B2 bằng dữ liệu giả, bài bổ sung A1, luyện sai, 0 điểm, câu bỏ trống, K10, khách, bài chờ chấm, double click, reload, offline rồi online, phản hồi sai mã, phản hồi HTML, hết giờ sau khi máy chủ đã ghi, đổi hồ sơ trước khi gửi lại. Mỗi lượt nộp đúng một dòng.

**Cần xác nhận trên deployment thật** (không thể kiểm ở máy):
- Quyền và thời gian chạy thực tế của Web App sau khi cập nhật phiên bản.
- Trình duyệt đọc được phản hồi JSON của URL `/exec` thật (chuyển hướng `script.googleusercontent.com`, CORS) như các luồng ngữ pháp/TOEIC đang làm.
- Hiển thị ngày giờ, định dạng `%` và độ rộng cột trên Google Sheets thật.
- `LockService` dưới tải thật khi nhiều học sinh nộp cùng lúc.
