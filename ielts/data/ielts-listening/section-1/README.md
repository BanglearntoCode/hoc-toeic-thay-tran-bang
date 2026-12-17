# IELTS Listening · Section 1 · v1.0.0

Giải nén vào thư mục gốc của website. Đọc ielts-listening/section-1/index.json. Giải quyết các đường dẫn *Path theo URL của index.json, còn audio trong questions.json và src của ảnh theo URL của questions.json. Ghép các phần bằng fullTestId. Chỉ tải audio khi học sinh mở bài.

## Hiển thị

Duyệt groups theo thứ tự, hiển thị instruction và blocks. Với heading, paragraph, bullet và từng ô table, tách {{n}} để đặt số câu và ô nhập có khóa là id của câu số n. Giữ xuống dòng trong ô bằng white-space: pre-line. Dùng textContent cho văn bản. Không hiển thị thêm questions[].text khi đã render blocks. Tiêu đề có trong đề chỉ cần hiển thị một lần. Dùng level để thụt lề. null nghĩa là không áp dụng hoặc chưa có dữ liệu. Gói không kèm bản chép lời, ẩn nút transcript khi transcriptPath là null.

## Chấm bài

Import { scoreTest } từ ./tools/score.mjs. Gọi scoreTest(questions, answers, responses) với hai đối tượng JSON và responses dạng {"CAM15-T01-S01-Q01":"..."} hoặc mảng lựa chọn theo ID nhóm. Chặn chọn quá selectCount. Nếu status là invalid thì yêu cầu sửa lựa chọn. Nếu needs_review thì ẩn điểm. Khi scored, dùng correctCount/maxScore và percentage, tách wrongQuestions khỏi unansweredQuestions. Không quy đổi band.

Bộ chấm chỉ nhận các chuỗi trong acceptedAnswers sau chuẩn hóa NFC, chữ hoa thường và khoảng trắng. Giới hạn từ và số áp dụng qua danh sách đáp án được duyệt. Cụm số viết bằng chữ, ngày tháng, số điện thoại giữ theo key. Ví dụ Cam 19 Test 3 câu 3 giữ cả các biến thể in trong sách. Khi thêm key cần duyệt lại các biến thể. Cam 20 dùng phần đáp án chung giữa hai nguồn trong answers.json, có thể chưa bao gồm mọi cách viết tương đương. Đề Cam 20 giữ cách diễn đạt của PDF đính kèm, kể cả “Proportions” ở Test 1. Test 3 câu 8 bổ sung ô nhập trước Rentals theo vị trí số 8.

## Kiểm tra

Từ thư mục section-1 chạy với Node.js 18 trở lên, không cần cài thư viện.

    node tools/validate.mjs
    node tools/score.test.mjs

schema.json dùng chung cho 4 phần. Trình kiểm tra dữ liệu trong gói này dành riêng cho 20 bài Section 1. Xem validation/report.json để kiểm tra đối chiếu audio, nguồn và kết quả. Không thực hiện nhận dạng giọng nói hay kiểm thử trên website. Mỗi file audio đã được đối chiếu SHA-256 với file đúng Test và Part trong kho gốc.

GitHub Pages công khai cả answers.json. Nếu cần bảo mật đề thi, lưu đáp án và chấm trên máy chủ. Không lưu dữ liệu học sinh trong gói.
