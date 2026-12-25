-- "Làm thử" khóa ôn thi vào 10 cho Admin và giáo viên phụ trách lớp chung.
-- Không có lượt làm nào được tạo: đề dựng trong bộ nhớ, bài chấm trả thẳng về trình duyệt. Mọi hàm đều STABLE nên PostgreSQL
-- không cho ghi bảng nào từ đây (điểm, tiến độ, báo cáo, hàng đợi đồng bộ đều không bị chạm tới).
-- Quay lại: supabase/rollback-vao10-lam-thu.sql

/** Ai được làm thử: Admin, hoặc giáo viên được phân công lớp chung. */
create function app.hp10_try_ok() returns boolean language sql stable security definer set search_path = '' as $$
  select app.is_admin() or coalesce(app.teaches(app.hp10_class()), false) $$;
/** Lượt làm thử, chỉ nằm trong bộ nhớ. Chọn đúng một: một đề đang mở, hoặc một lượt luyện của một dạng. */
create function app.hp10_try_session(p_exercise text, p_type text, p_lot int) returns private.hp10_sessions language plpgsql stable security definer set search_path = '' as $$
declare s private.hp10_sessions; e private.hp10_exams;
begin
  perform app.need(app.hp10_try_ok(), 'Chỉ Admin và giáo viên phụ trách lớp Ôn thi vào 10 được làm thử.');
  if p_exercise is not null then
    select * into e from private.hp10_exams where exercise_id = p_exercise; perform app.need(found and e.valid and e.opened, 'Đề này đang rà soát nên chưa làm thử được. Admin xem nội dung ở mục Duyệt đề.');
    s.kind := 'exam'; s.exercise_id := p_exercise; s.versions := jsonb_build_object(p_exercise, e.version);
    select array_agg(x.v->>'id' order by sec.n, x.n) into s.question_ids from private.hp10_versions v, jsonb_array_elements(v.content->'sections') with ordinality sec(v, n), jsonb_array_elements(sec.v->'questions') with ordinality x(v, n) where v.exercise_id = p_exercise and v.version = e.version;
  else
    s.kind := 'practice'; s.type := p_type; s.lot := p_lot; s.filter := 'all';
    select array_agg(q.id order by x.display, q.number), jsonb_object_agg(x.exercise_id, x.version) into s.question_ids, s.versions from private.hp10_questions q join private.hp10_exams x using (exercise_id) where q.type = p_type and q.lot = p_lot;
  end if;
  perform app.need(s.question_ids is not null, 'Không có lượt luyện này.');
  s.total := cardinality(s.question_ids); s.answers := '{}'; s.ui := '{}'; return s;
end $$;
/** Dấu của đúng bộ câu và phiên bản đã gửi xuống: đề được sửa giữa chừng thì không chấm nhầm theo bản mới. */
create function app.hp10_try_stamp(s private.hp10_sessions) returns text language sql immutable set search_path = '' as $$ select md5((s).question_ids::text || (s).versions::text) $$;
create function app.hp10_try_head(s private.hp10_sessions) returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('trial', true, 'kind', s.kind, 'type', s.type, 'lot', s.lot, 'filter', s.filter, 'exercise_id', s.exercise_id, 'total', s.total, 'stamp', app.hp10_try_stamp(s),
    'label', (select app.hp10_label(e) from private.hp10_exams e where e.exercise_id = s.exercise_id)) $$;

create function public.hp10_try_open() returns boolean language sql stable security definer set search_path = '' as $$ select app.hp10_try_ok() $$;
/** Đề làm thử, không kèm đáp án hay lời giải (giống bản học sinh nhận). */
create function public.hp10_try(p_exercise text default null, p_type text default null, p_lot int default null) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare s private.hp10_sessions := app.hp10_try_session(p_exercise, p_type, p_lot);
begin return app.hp10_try_head(s) || jsonb_build_object('sections', app.hp10_render(s, false), 'answers', '{}'::jsonb, 'ui', '{}'::jsonb, 'now', clock_timestamp()); end $$;
/** Chấm bài làm thử rồi trả kết quả kèm lời giải, cùng dạng với hp10_result. Không lưu gì. */
create function public.hp10_try_grade(p_stamp text, p_answers jsonb, p_exercise text default null, p_type text default null, p_lot int default null) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare s private.hp10_sessions := app.hp10_try_session(p_exercise, p_type, p_lot); ok int; a jsonb;
begin
  perform app.need(p_stamp = app.hp10_try_stamp(s), 'Nội dung vừa được cập nhật. Hãy mở lại lượt làm thử.');
  perform app.need(jsonb_typeof(p_answers) = 'object' and not exists (select 1 from jsonb_each(p_answers) x where not x.key = any(s.question_ids) or not (x.value = 'null' or x.value in ('"A"','"B"','"C"','"D"'))), 'Câu trả lời không hợp lệ.');
  a := jsonb_strip_nulls(p_answers);
  select count(*) into ok from unnest(s.question_ids) u(id) join private.hp10_versions v on s.versions ? v.exercise_id and (s.versions->>v.exercise_id)::int = v.version and v.key->'answers' ? u.id where a->>u.id = v.key->'answers'->u.id->>'correct';
  return app.hp10_try_head(s) || jsonb_build_object('correct', ok, 'blank', s.total - (select count(*) from jsonb_object_keys(a)), 'score', case when s.kind = 'exam' then round(ok * 100.0 / s.total, 2) end, 'submitted_at', now(), 'answers', a, 'ui', '{}'::jsonb, 'sections', app.hp10_render(s, true));
end $$;

do $$ declare f regprocedure; begin
  for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname in ('public','app') and p.proname like 'hp10\_try%' loop
    execute format('revoke all on function %s from public, anon, authenticated', f); execute format('grant execute on function %s to service_role', f);
    if f::text !~ '^app\.' then execute format('grant execute on function %s to authenticated', f); end if;
  end loop; end $$;
