# IELTS Listening · Section 2 · 1.0.0

20 bài, mỗi bài 10 điểm (11–20). Giải nén cạnh section-1, giữ nguyên cây thư mục. Đọc index.json theo thứ tự book, test. Dùng fullTestId để liên kết các phần, id để phân biệt từng bài. Tính questionsPath, answersPath và audioPath theo URL index.json. Tính audio và blocks[].src theo URL questions.json. Giá trị null nghĩa là không có hoặc không áp dụng. Không kèm transcript. Dùng HTTP khi chạy thử.

## Hiển thị và lưu đáp án

Duyệt groups theo thứ tự. Hiện instruction và số câu từ questionNumbers. Dùng textContent khi render. Không hiện tiêu đề hai lần nếu đã có trong blocks.

- single_choice (69 điểm) dùng radio theo question.id, hiện options của từng câu. Lưu ký hiệu in hoa.
- matching (42 điểm) dùng options của nhóm, mỗi câu một select có lựa chọn rỗng. Nếu có hai heading, đặt tiêu đề thứ nhất trước danh sách lựa chọn, thứ hai trước danh sách câu. Cam 19 T4 cho phép dùng lại ký hiệu. Chấm từng số độc lập.
- map_labelling (39 điểm) hiện hình theo src, không cắt viền. Cho phép phóng to. Mỗi câu lưu một chữ cái theo question.id.
- table_completion (6 điểm) thay từng {{n}} bằng ô text ở vị trí gốc theo question.number, lưu theo question.id, không tạo ô trùng. Tôn trọng rowSpan, colSpan và xuống dòng.
- multiple_choice (44 điểm) có 22 nhóm. Render một lần đoạn hỏi trong blocks và một bộ checkbox theo group.options. Hai bản ghi questions dùng cho số điểm và điều hướng. Lưu mảng ký hiệu theo group.id, tối đa selectCount. Mỗi ký hiệu đúng khác nhau được một điểm. Không quy sai cho từng số trong cặp.

## Chấm điểm và kiểm thử

Import { scoreTest } từ ./tools/score.mjs, gọi scoreTest(questions, answers, responses). Ví dụ cấu trúc responses là {"CAM15-T03-S02-Q11":"A","CAM15-T03-S02-G02":["C","D"]}. Chỉ hiển thị điểm khi status bằng scored. invalid yêu cầu sửa lựa chọn. needs_review không có điểm. Phân biệt wrongQuestions và unansweredQuestions. Với từng groupResults, số bỏ trống là unanswered, số chọn sai là missing trừ unanswered. Điểm tính trên 10, không quy đổi band. Không lưu dữ liệu học sinh trong gói.

Từ thư mục section-2 chạy hai lệnh với Node.js 18 trở lên, không cần cài thêm gói.

    node tools/validate.mjs
    node tools/score.test.mjs

schema.json dùng chung với Section 1. Báo cáo kỹ thuật ở validation/report.json. Từng answers.json ghi nguồn. Cam 15/16/18/19 dùng key trong sách. Cam 20 dùng hai nguồn độc lập cho từng bài. Điều chỉnh lỗi bản in Cam 20 được ghi trong report.json. Không kiểm tra bằng nhận dạng giọng nói hoặc chạy trên website thực tế.

GitHub Pages công khai answers.json. Khi cần giữ kín đáp án, hãy chấm trên máy chủ và không phát hành key công khai.
