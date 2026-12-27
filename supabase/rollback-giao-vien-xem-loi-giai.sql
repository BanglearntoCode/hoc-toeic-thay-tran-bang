-- Gỡ migration 20261227030000_staff_answers.sql. Chạy tay trong SQL Editor khi cần, trước rollback-vao10-lam-thu.sql nếu gỡ cả hai.
-- Không đụng tới đề, đáp án, bài làm hay điểm. Làm thử khóa vào 10 trở lại chỉ dành cho Admin và giáo viên phụ trách lớp chung.
begin;
drop function if exists public.staff_lesson_keys(text, text[]);
create or replace function app.hp10_try_ok() returns boolean language sql stable security definer set search_path = '' as $$
  select app.is_admin() or coalesce(app.teaches(app.hp10_class()), false) $$;
commit;
