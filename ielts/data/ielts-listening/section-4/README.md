# IELTS Listening · Section 4 · 1.0.0

Giải nén cạnh các thư mục section-1, section-2 và section-3. Không cần sửa ba phần trước. Đọc tests trong index.json theo book và test. Tính các đường dẫn *Path theo URL index.json, còn audio trong questions.json theo URL questions.json. Dùng fullTestId để ghép bốn phần, id riêng để lưu lượt làm. null nghĩa là không áp dụng hoặc chưa có dữ liệu. Không kèm transcript.

## Hiển thị

20 bài, mỗi bài 10 câu 31–40. Giữ nguyên instruction và thứ tự blocks. Heading đầu là tên bài. Dựng paragraph, bullet theo level 1–2. Tìm mọi {{n}} trong từng khối và đặt ô text tại chỗ. Một dòng có thể có hai ô. Lấy ID bằng cách tìm bản ghi có number tương ứng. Không tạo thêm ô từ questions[].text. Dùng textContent cho văn bản. Chỉ tải audio của bài đang mở.

## Chấm

Import { scoreTest } từ ./tools/score.mjs. Gọi scoreTest(questions, answers, responses), chẳng hạn responses = {"CAM15-T01-S04-Q31":"example"}. Chỉ nhận một từ có trong acceptedAnswers sau chuẩn hóa NFC, khoảng trắng và hoa thường. Mỗi câu một điểm. Chỉ hiển thị điểm trên 10 và phần trăm khi status là scored. Tách wrongQuestions khỏi unansweredQuestions. needs_review có điểm null, invalid yêu cầu kiểm tra lại dữ liệu nhập. Không lưu thông tin học sinh trong thư mục đề.

## Kiểm tra

Dùng Node.js 18 trở lên từ thư mục section-4, không cần cài thêm gói.

    node tools/validate.mjs
    node tools/score.test.mjs

Xem validation/report.json để biết kết quả và các chỗ đã đối chiếu, validation/review.csv liệt kê vấn đề chưa giải quyết. Mỗi answers.json có nguồn theo đề. Cam 15, 16, 18, 19 dùng đáp án trong sách. Cam 20 dùng hai nguồn đối chiếu cho mỗi đề. Audio đã giải mã và đối chiếu với file Part 4 trong từng kho gốc, không nhận dạng giọng nói. Chưa kiểm thử trên website.

GitHub Pages công khai cả answers.json. Nếu muốn bảo mật khi thi, chuyển đáp án và chấm điểm sang máy chủ.
