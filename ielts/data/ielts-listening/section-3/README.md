# IELTS Listening · Section 3 · 1.0.0

20 bài, 200 điểm, 20 audio. Đặt section-3 cạnh section-1 và section-2. Dùng HTTP để chạy thử. Đọc tests theo thứ tự trong index.json. Tính questionsPath, answersPath, audioPath theo URL index.json và audio theo URL questions.json. Ghép các phần theo fullTestId, lưu từng lượt bằng id riêng của bài. null nghĩa là không áp dụng hoặc không có dữ liệu. Không kèm transcript.

## Dựng đề từ groups

Giữ thứ tự instruction, blocks, options và questions, số 21–30. Không đảo phương án. Render heading và paragraph bằng textContent, giữ xuống dòng. Dùng level cho bullet.

- single_choice (66 điểm) dùng question.options và radio. Lưu chữ cái theo question.id.
- matching (73 điểm) hiện group.options một lần. Khi có hai heading, đầu là tiêu đề hộp lựa chọn, sau là tiêu đề danh sách câu. Nếu chỉ có một heading ở Cam 15 T3 hoặc Cam 20 T2, đặt trên cột câu hỏi. Mỗi câu dùng select theo question.id. Cho phép dùng lại chữ cái khi allowReuse là true.
- multiple_choice (22 cặp, 44 điểm) hiện câu dẫn trong blocks một lần và một cụm checkbox. Lưu mảng ký hiệu theo group.id, tối đa selectCount. Không tạo thêm ô cho hai bản ghi questions.
- note_completion (6 điểm) thay mỗi {{n}} bằng một ô text. Đọc number để tìm question.id. Không lặp ô bên dưới.
- flowchart_completion (11 điểm) mỗi paragraph là một bước. Nối các bước theo chiều dọc, giữ cả bước không có ô trống. Mỗi {{n}} tương ứng một ô. Cam 16 T2 có bảy bước và sáu ô text, bước thứ năm có hai ô. Cam 19 T3 có năm bước và năm ô select A–H, lưu chữ cái thay vì từ. Dựa vào inputType và group.options.

## Chấm

Import { scoreTest } từ ./tools/score.mjs. Gọi scoreTest(questions, answers, responses). Ví dụ định dạng {"CAM15-T01-S03-Q21":"B","CAM15-T01-S03-G03":["A","C"]}. Chỉ tính điểm khi status là scored. invalid yêu cầu sửa dữ liệu, needs_review không cho điểm. wrongQuestions và unansweredQuestions chỉ bao gồm câu đơn. Với groupResults, cộng unanswered vào số trống và missing trừ unanswered vào số sai. Không suy ra số câu cụ thể bị sai trong cặp. Điểm trên 10, không quy band.

Dùng Node.js 18 trở lên, không cần cài gói ngoài. Chạy từ thư mục section-3.

    node tools/validate.mjs
    node tools/score.test.mjs

Schema dùng chung với Section 1–2. Báo cáo ở validation/report.json. Nguồn theo bài trong answers.json. Cam 15, 16, 18, 19 dùng đáp án sách. Cam 20 kiểm tra chéo hai nguồn mỗi đề. Mỗi audio đã đối chiếu với file Part 3 cùng Test trong kho sách, không thực hiện nhận dạng giọng nói. Không có dữ liệu người học trong ZIP. GitHub Pages công khai answers.json. Nếu cần bảo mật, lưu đáp án và chấm trên máy chủ.
