-- Giáo viên đang hoạt động xem đề và đọc lời giải như học sinh ở mọi khóa. Trước đây còn thiếu Ôn thi vào 10, Ngữ pháp 25 buổi và 12 thì.
-- Chạy sau 20261225160000_hp10_try.sql. Hai hàm đều STABLE: không ghi điểm, tiến độ, báo cáo hay hàng đợi đồng bộ.
-- Quay lại: supabase/rollback-giao-vien-xem-loi-giai.sql

/** Ai được làm thử khóa vào 10: Admin và mọi giáo viên đang hoạt động, không cần phụ trách lớp chung. Báo cáo và bài làm của học sinh vẫn chỉ mở cho giáo viên phụ trách. */
create or replace function app.hp10_try_ok() returns boolean language sql stable security definer set search_path = '' as $$
  select app.is_admin() or app.my_teacher() is not null $$;

/** Đáp án và lời giải của những câu giáo viên vừa làm thử ở Ngữ pháp, 12 thì. Trình duyệt tự chấm; học sinh gọi thì bị từ chối. */
create function public.staff_lesson_keys(p_exercise text, p_ids text[]) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform app.need(app.is_admin() or app.my_teacher() is not null, 'Chỉ Admin và giáo viên xem được đáp án khi chưa nộp bài.');
  perform app.need(cardinality(p_ids) between 1 and 200, 'Mỗi lần xem từ 1 đến 200 câu.');
  return coalesce((select jsonb_object_agg(k.question_id, jsonb_build_object('accepted', k.accepted, 'mode', k.mode, 'correct_text', k.correct_text, 'explanation', k.explanation)) from private.lesson_keys k where k.exercise_id = p_exercise and k.question_id = any(p_ids)), '{}');
end $$;
revoke all on function public.staff_lesson_keys(text, text[]) from public, anon, authenticated;
grant execute on function public.staff_lesson_keys(text, text[]) to authenticated, service_role;
