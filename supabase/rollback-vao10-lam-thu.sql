-- Gỡ phần "Làm thử" của khóa ôn thi vào 10 (migration 20261225160000_hp10_try.sql). Chạy tay trong SQL Editor khi cần.
-- Không đụng tới đề, bài làm, điểm hay các hàm khác. Website tự ẩn nút Làm thử khi không còn các hàm này.
begin;
drop function if exists public.hp10_try_grade(text, jsonb, text, text, int);
drop function if exists public.hp10_try(text, text, int);
drop function if exists public.hp10_try_open();
drop function if exists app.hp10_try_head(private.hp10_sessions);
drop function if exists app.hp10_try_stamp(private.hp10_sessions);
drop function if exists app.hp10_try_session(text, text, int);
drop function if exists app.hp10_try_ok();
commit;
