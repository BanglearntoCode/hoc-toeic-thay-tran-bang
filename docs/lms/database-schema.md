# Bảng dữ liệu

Nguồn chính xác là `supabase/migrations/`. Danh sách cột dưới đây lấy từ database đã cài thử.

- Schema `public`: truy cập qua API, mọi bảng bật Row Level Security. Trình duyệt chỉ có quyền đọc theo chính sách, mọi thao tác ghi đi qua hàm có kiểm tra quyền.
- Schema `private`: không mở qua API. Chứa đề, đáp án, mã kích hoạt, token.
- Schema `app`: hàm kiểm tra quyền dùng trong chính sách.

| Bảng | Nội dung | Cột |
|---|---|---|
| `private.access_codes` | Mã kích hoạt, chỉ có dấu vân tay | id, code_hash, hint, kind, student_id, teacher_id, grants, intended_email, activation_deadline, created_by, created_at, activated_by, activated_at, revoked_by, revoked_at |
| `private.activation_failures` | Lần nhập mã sai | user_id, at |
| `private.content_docs` | Nội dung đề, đáp án | path, module_id, kind, body, body_locked, sha256, bytes, updated_at |
| `private.content_log` | Nhật ký tải nội dung, để giới hạn tốc độ | user_id, path, at |
| `private.exercise_docs` | Bài dùng tài liệu nào | exercise_id, path, role, ord |
| `private.lesson_keys` | Đáp án hai khóa ngữ pháp | exercise_id, question_id, accepted, mode, correct_text, explanation, note |
| `private.service_tokens` | Token giới hạn, chỉ có dấu vân tay | id, name, token_hash, scopes, created_by, created_at, last_used_at, expires_at, revoked_at |
| `public.accepted_translations` | Kho đáp án dịch đã duyệt | id, exercise_id, question_id, exercise_version, grammar_target, answer, answer_norm, approved_by, approved_at |
| `public.access_rules` | Mở khóa học cho lớp hoặc học sinh | id, class_id, student_id, scope_type, scope_id, mode, expires_on, created_by, created_at |
| `public.activation_history` | Lịch sử mã và tài khoản | id, student_id, user_id, action, detail, at |
| `public.assignment_items` | Bài trong nhiệm vụ | assignment_id, exercise_id, ord |
| `public.assignment_recipients` | Miễn hoặc gia hạn riêng | assignment_id, student_id, status, assigned_at |
| `public.assignments` | Nhiệm vụ | id, class_id, title, note, opens_at, due_at, allow_late, max_attempts, time_limit_min, score_policy, answers_release, answers_opened, mode, status, created_by, created_at, updated_at |
| `public.attempts` | Lượt làm và hoạt động trực tiếp | id, student_id, user_id, class_id, exercise_id, assignment_id, status, answered, total, started_at, last_seen_at, submitted_at |
| `public.audit_logs` | Nhật ký thao tác quản trị | id, actor, action, target, detail, at |
| `public.class_teachers` | Giáo viên phụ trách lớp và quyền | class_id, teacher_id, created_at |
| `public.classes` | Lớp | id, name, program, starts_on, ends_on, status, note, sheet_name, created_by, created_at, updated_at |
| `public.client_state` | Bản nháp đồng bộ giữa các máy | user_id, key, value, version, updated_at |
| `public.course_modules` | Phần của khóa | id, course_id, title, ord |
| `public.courses` | Khóa | id, title, ord, status |
| `public.documents` | Tệp Word, PDF đã xuất | id, kind, class_id, student_id, submission_id, version, file_name, drive_id, storage_path, created_by, created_at |
| `public.enrollments` | Học sinh trong lớp, thời hạn | id, student_id, class_id, status, joined_at, left_at, starts_on, expires_on, created_by, updated_at |
| `public.exercises` | Bài | id, module_id, title, ord, kind, question_count, url, version, active |
| `public.grading_jobs` | Hàng chờ chấm | id, type, submission_id, status, provider, rubric_version, prompt_version, retry_count, error, lock_id, locked_until, run_after, created_at, started_at, finished_at |
| `public.notifications` | Thông báo | id, user_id, title, body, link, read_at, created_at |
| `public.profiles` | Tài khoản đã đăng nhập | id, display_name, email, status, last_seen_at, created_at, updated_at |
| `public.report_runs` | Các kỳ báo cáo đã chạy | id, kind, period, status, detail, at |
| `public.rubrics` | Tiêu chí chấm theo phiên bản | id, kind, version, title, body, active, created_by, created_at |
| `public.score_history` | Lịch sử sửa điểm | id, submission_id, old_score, new_score, reason, actor, at |
| `public.service_status` | Trạng thái dịch vụ ngoài | service, status, detail, checked_at |
| `public.settings` | Cài đặt | key, value, updated_by, updated_at |
| `public.student_notes` | Ghi chú nội bộ, học sinh không thấy | student_id, note, updated_by, updated_at |
| `public.students` | Hồ sơ học sinh | id, code, auth_user_id, full_name, email, status, level, created_by, created_at, updated_at |
| `public.submission_details` | Câu trả lời, câu sai | submission_id, answers, result, wrong, blank |
| `public.submissions` | Bài nộp và điểm | id, client_id, attempt_id, student_id, user_id, class_id, assignment_id, exercise_id, exercise_version, mode, attempt_no, started_at, submitted_at, duration_seconds, late, status, correct, total, score, scale, band, wrong_count, blank_count, translation_count, source, legacy, graded_at, returned_at, approved_by, created_at |
| `public.sync_jobs` | Hàng chờ gửi Google Sheets | id, submission_id, payload, status, tries, last_error, run_after, sent_at, created_at |
| `public.teachers` | Hồ sơ giáo viên | id, code, user_id, full_name, invited_email, permissions, status, created_by, created_at, updated_at |
| `public.translation_responses` | Từng câu dịch, điểm nháp và điểm chính thức | id, submission_id, question_id, number, source_vi, reference, student_answer, status, ai_score, ai_feedback, corrected, error_categories, review_reason, rubric_version, teacher_score, teacher_feedback, graded_by, reviewed_by, reviewed_at, updated_at |
| `public.user_roles` | Vai trò admin hoặc teacher, tối đa một admin | user_id, role, granted_by, granted_at |
| `public.writing_reviews` | Các phiên bản bản chữa | id, submission_id, version, source, content, rubric_version, approved, created_by, created_at, updated_at |
| `public.writing_submissions` | Bài Writing | submission_id, task, prompt, image_path, essay, word_count, status, document_version, document_stale, updated_at |

Trạng thái bài nộp: `AUTO_GRADED` (đã chấm tự động), `PENDING_REVIEW` (chờ giáo viên), `AI_DRAFT_READY` (có bản nháp), `APPROVED` (đã duyệt), `RETURNED` (đã trả).

`submissions.client_id` là mã do trình duyệt tạo một lần cho mỗi lượt nộp. Gửi lại cùng mã thì trả về bài đã lưu, không tạo bài thứ hai.
