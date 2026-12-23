-- Tiêu chí chấm mặc định. Admin sửa ở mục Trợ lý AI, mỗi lần sửa tạo một phiên bản mới.
insert into public.rubrics (kind, version, title, body, active) values
('translation', 1, 'Chấm câu dịch, thang 1 điểm', $r$1.00: đúng nghĩa, đúng ngữ pháp, đáp ứng yêu cầu của bài.
0.75: đúng trọng tâm ngữ pháp, có lỗi nhỏ không ảnh hưởng nhiều đến nghĩa.
0.50: đúng phần lớn ý nhưng có lỗi ngữ pháp đáng kể.
0.25: chỉ dịch đúng một phần nội dung.
0.00: sai phần lớn, không đáp ứng yêu cầu hoặc bỏ trống.

Xét theo thứ tự: đúng nghĩa, đúng cấu trúc và đúng thì, đúng trọng tâm ngữ pháp của buổi học, tự nhiên so với trình độ, chính tả.
Không trừ điểm chỉ vì câu khác đáp án tham khảo. Dạng viết tắt và dạng đầy đủ (don't, do not) như nhau.
Nếu cả hai cách hiểu câu tiếng Việt đều hợp lý thì chấp nhận cả hai và ghi lý do để giáo viên xem.$r$, true),
('writing_task1', 1, 'IELTS Writing Task 1, mục tiêu 5.5 đến 6.0', $r$Chấm bốn tiêu chí theo band descriptors công khai của IELTS: Task Achievement, Coherence and Cohesion, Lexical Resource, Grammatical Range and Accuracy. Bước điểm 0.5.
Chấm trên bài gốc của học sinh, không chấm trên bản đã sửa.
Kiểm tra: có overview nêu xu hướng chính, chọn số liệu tiêu biểu, số liệu khớp hình, có so sánh.
Không bịa số liệu hay xu hướng. Không đọc được hình thì chuyển giáo viên xem.
Bài mẫu viết lại giữ ý của học sinh, trình độ 5.5 đến 6.0.$r$, true),
('writing_task2', 1, 'IELTS Writing Task 2, mục tiêu 5.5 đến 6.0', $r$Chấm bốn tiêu chí theo band descriptors công khai của IELTS: Task Response, Coherence and Cohesion, Lexical Resource, Grammatical Range and Accuracy. Bước điểm 0.5.
Chấm trên bài gốc của học sinh, không chấm trên bản đã sửa.
Kiểm tra: trả lời đủ các vế của đề, quan điểm rõ và nhất quán, mỗi đoạn thân bài có ý chính và ví dụ, liên kết hợp lý.
Giữ ý tưởng và quan điểm của học sinh. Ưu tiên cấu trúc đã dạy trong khóa.
Bài mẫu viết lại ở trình độ 5.5 đến 6.0, không thay bằng bài quá khó.$r$, true);
