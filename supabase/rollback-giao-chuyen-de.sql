-- Tắt phần giao bài theo chuyên đề (migration 20261229020000_hp10_giao_chuyen_de.sql). Chạy tay trong SQL Editor khi cần.
-- Giáo viên không giao thêm được, học sinh không còn thấy bài chuyên đề đã giao. Bài đã nộp, điểm, tiến độ luyện và mọi phần khác giữ nguyên.
-- Các hàm dùng chung được để lại vì chúng chạy đúng như trước khi không có bài chuyên đề nào đang mở.
-- Bật lại: chạy lại tệp migration, rồi câu này để mở các bài đã giao:
--   update public.exercises set active = true where module_id = 'vao10_cd';
begin;
update public.exercises set active = false where module_id = 'vao10_cd';
drop function if exists public.hp10_make_sets(jsonb);
drop function if exists public.hp10_lot_list(text);
commit;
notify pgrst, 'reload schema';
