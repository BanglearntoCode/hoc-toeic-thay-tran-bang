-- Giao bài theo chuyên đề của khóa Ôn thi vào 10: giáo viên chọn từng lượt luyện trong một hoặc nhiều dạng, đặt hạn, theo dõi và lấy điểm như khi giao đề.
-- Chỉ thêm bảng, cột và dòng mới; không sửa hay xóa bài làm cũ. Chạy lại tệp này nhiều lần vẫn an toàn.
-- Tắt: supabase/rollback-giao-chuyen-de.sql

-- Bài giao nằm ở một phần riêng để bảng điểm không trộn với đề 40 câu.
insert into public.course_modules (id, course_id, title, ord) values ('vao10_cd', 'vao10', 'Chuyên đề vào 10', 31) on conflict (id) do nothing;
/**
 * Một lượt luyện đã được giao. Danh sách câu được chốt lúc giao, vì số lượt có thể đổi khi Admin duyệt thêm đề.
 * Mỗi bộ câu chỉ có một dòng, giao cho nhiều lớp thì dùng chung.
 */
create table if not exists private.hp10_sets (
  exercise_id text primary key references public.exercises(id), type text not null, lot int not null, question_ids text[] not null check (cardinality(question_ids) > 0),
  created_by uuid references public.profiles(id) on delete set null, created_at timestamptz not null default now()
);
alter table private.hp10_sets enable row level security; revoke all on private.hp10_sets from public, anon, authenticated; grant all on private.hp10_sets to service_role;
-- set_id: lượt này là bài thầy giao. Khi đó lượt có attempt_id và submission_id như một bài thi, nhưng không có đồng hồ.
alter table private.hp10_sessions add column if not exists set_id text references private.hp10_sets(exercise_id);
drop index if exists private.hp10_one_run;
create unique index hp10_one_run on private.hp10_sessions (student_id, type, filter, lot, set_id) nulls not distinct where kind = 'practice' and submitted_at is null;

-- ===== Quyền =====
-- Bài chuyên đề được giao chỉ mở theo nhiệm vụ. Mở cả khóa không làm hiện bài của lớp khác.
create or replace function app.can_access(p_student uuid, p_exercise text) returns boolean language plpgsql stable security definer set search_path = '' as $$
declare x public.exercises; prev text;
begin
  if p_student is null or not exists (select 1 from public.students s left join public.profiles p on p.id = s.auth_user_id where s.id = p_student and s.status = 'active' and p.status = 'active') then return false; end if;
  select * into x from public.exercises where id = p_exercise and active; if not found then return false; end if;
  if exists (select 1 from private.hp10_sets t where t.exercise_id = x.id) then return app.open_assignment(p_student, x.id) is not null; end if;
  if exists (select 1 from app.rules_for(p_student, x.module_id, x.id) r where r.mode = 'open') then return true; end if;
  if app.open_assignment(p_student, p_exercise) is not null then return true; end if;
  if exists (select 1 from app.rules_for(p_student, x.module_id, x.id) r where r.mode = 'progressive') then
    select e.id into prev from public.exercises e where e.module_id = x.module_id and e.active and e.ord < x.ord order by e.ord desc limit 1;
    return prev is null or exists (select 1 from public.submissions s where s.student_id = p_student and s.exercise_id = prev);
  end if;
  return false;
end $$;

/** Có câu nào trong danh sách thuộc một bài giao đang giữ đáp án hay không. Không có bước này thì học sinh tự luyện cùng lượt là xem được đáp án trước hạn. */
create or replace function app.hp10_held(p_student uuid, p_ids text[]) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.assignment_recipients r join public.assignments a on a.id = r.assignment_id join public.assignment_items i on i.assignment_id = a.id join private.hp10_sets t on t.exercise_id = i.exercise_id
    where r.student_id = p_student and r.status = 'assigned' and a.status = 'open' and a.opens_at <= now() and not a.answers_opened and (a.answers_release = 'manual' or (a.answers_release = 'after_due' and a.due_at > now())) and t.question_ids && p_ids) $$;

-- ===== Giáo viên chọn bài =====
create or replace function app.hp10_type_name(p_type text) returns text language sql immutable set search_path = '' as $$
  select case p_type when 'pronunciation' then 'Phát âm' when 'dialogue' then 'Sắp xếp hội thoại' when 'grammar_vocab' then 'Ngữ pháp và từ vựng' when 'combine' then 'Kết hợp câu' when 'announcement' then 'Điền từ thông báo' when 'reading' then 'Đọc hiểu' when 'cloze' then 'Điền từ đoạn văn' when 'equivalent' then 'Câu đồng nghĩa' else p_type end $$;
/** Các lượt hiện có của một dạng. sig là dấu của bộ câu: lượt bị xếp lại giữa lúc chọn và lúc giao thì phát hiện được. */
create or replace function app.hp10_lot_rows(p_type text) returns table (lot int, ids text[], sig text, label text) language sql stable security definer set search_path = '' as $$
  select z.lot, z.ids, md5(z.ids::text), z.label from (select q.lot, array_agg(q.id order by e.display, q.number) ids, case when app.hp10_grouped(p_type) then min(app.hp10_label(e)) end label
    from private.hp10_questions q join private.hp10_exams e using (exercise_id) where q.type = p_type and q.lot is not null group by q.lot) z $$;
/** Danh sách bài để giáo viên chọn. given: những lần đã giao đúng bộ câu này, chỉ gồm lớp mà người gọi được xem. */
create or replace function public.hp10_lot_list(p_type text) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform app.need(app.is_admin() or app.my_teacher() is not null);
  return (select coalesce(jsonb_agg(jsonb_build_object('lot', l.lot, 'n', cardinality(l.ids), 'sig', l.sig, 'label', l.label,
      'text', (select left(regexp_replace(coalesce(nullif(case when app.hp10_grouped(p_type) then s.v->'passage'->>0 end, ''), nullif(x.v->>'stem', ''), (select string_agg(o.value, ', ' order by o.key) from jsonb_each_text(x.v->'options') o)), '</?u>', '', 'g'), 160)
        from private.hp10_questions q join private.hp10_exams e using (exercise_id) join private.hp10_versions v on v.exercise_id = e.exercise_id and v.version = e.version, jsonb_array_elements(v.content->'sections') s(v), jsonb_array_elements(s.v->'questions') x(v) where q.id = l.ids[1] and x.v->>'id' = q.id limit 1),
      'given', (select coalesce(jsonb_agg(jsonb_build_object('class_id', a.class_id, 'title', a.title, 'at', a.created_at, 'due_at', a.due_at) order by a.created_at desc), '[]') from private.hp10_sets t join public.assignment_items i on i.exercise_id = t.exercise_id join public.assignments a on a.id = i.assignment_id
        where t.type = p_type and t.question_ids = l.ids and a.status <> 'archived' and app.sees_class(a.class_id))) order by l.lot), '[]') from app.hp10_lot_rows(p_type) l);
end $$;
/** Biến các lượt đã chọn thành bài giao được, trả về đúng thứ tự chọn. p_lots: [{type, lot, sig}]. Bộ câu đã từng giao thì dùng lại bài cũ. */
create or replace function public.hp10_make_sets(p_lots jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare r record; l record; x text; same int; out_ jsonb := '[]';
begin
  perform app.need(app.is_admin() or exists (select 1 from public.teachers t where t.id = app.my_teacher() and 'assignments' = any(t.permissions)));
  perform app.need(jsonb_typeof(p_lots) = 'array' and jsonb_array_length(p_lots) between 1 and 60, 'Cần chọn từ 1 đến 60 bài.');
  perform pg_advisory_xact_lock(hashtextextended('hp10-sets', 0));
  for r in select v->>'type' type, (v->>'lot')::int lot, v->>'sig' sig from jsonb_array_elements(p_lots) with ordinality t(v, n) order by n loop
    select * into l from app.hp10_lot_rows(r.type) z where z.lot = r.lot;
    perform app.need(found and l.sig = r.sig, 'Danh sách bài vừa được cập nhật. Hãy đóng hộp thoại rồi chọn lại.');
    x := 'HP10T_' || r.type || '_' || left(l.sig, 12);
    if not exists (select 1 from private.hp10_sets where exercise_id = x) then
      select count(*) into same from private.hp10_sets t where t.type = r.type and t.lot = r.lot;
      insert into public.exercises (id, module_id, title, ord, kind, question_count, url, version, active)
        values (x, 'vao10_cd', app.hp10_type_name(r.type) || ', ' || coalesce(l.label, 'lượt ' || r.lot) || case when same > 0 then ' (bản ' || same + 1 || ')' else '' end,
          1000 * array_position(array['pronunciation','dialogue','grammar_vocab','combine','announcement','reading','cloze','equivalent'], r.type) + r.lot, 'hp10', cardinality(l.ids), 'vao10.html#bai/' || x, '1', true);
      insert into private.hp10_sets (exercise_id, type, lot, question_ids, created_by) values (x, r.type, r.lot, l.ids, auth.uid());
    end if;
    update public.exercises set active = true where id = x and not active;
    out_ := out_ || (select to_jsonb(e) from public.exercises e where e.id = x);
  end loop;
  return out_;
end $$;

-- ===== Học sinh làm bài giao =====
create or replace function app.hp10_name(s private.hp10_sessions) returns text language sql stable security definer set search_path = '' as $$
  select case when s.set_id is not null then (select x.title from public.exercises x where x.id = s.set_id) else (select app.hp10_label(e) from private.hp10_exams e where e.exercise_id = s.exercise_id) end $$;
/** Bài chuyên đề thầy giao cho một học sinh, mỗi dòng là một bài trong một nhiệm vụ đang mở. */
create or replace function app.hp10_tasks(p_student uuid) returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(z order by (z.n > 0), z.due_at nulls last, z.created_at, z.ord), '[]') from (
    select x.id, x.title, t.type, x.question_count total, a.id assignment_id, a.title assignment, a.note, a.due_at, a.allow_late, a.max_attempts, a.created_at, i.ord,
      b.n, b.best, b.last_id, app.open_assignment(p_student, x.id) is not null open, (select s.id from private.hp10_sessions s where s.student_id = p_student and s.set_id = x.id and s.submitted_at is null limit 1) session,
      (select count(*) from private.hp10_sessions s, jsonb_object_keys(s.answers) where s.student_id = p_student and s.set_id = x.id and s.submitted_at is null) answered
    from public.assignment_recipients r join public.assignments a on a.id = r.assignment_id join public.assignment_items i on i.assignment_id = a.id join private.hp10_sets t on t.exercise_id = i.exercise_id join public.exercises x on x.id = t.exercise_id and x.active
      left join lateral (select count(*) n, max(m.correct) best, (array_agg(m.id order by m.submitted_at desc))[1] last_id from public.submissions m where m.assignment_id = a.id and m.student_id = p_student and m.exercise_id = x.id) b on true
    where r.student_id = p_student and r.status = 'assigned' and a.status = 'open' and a.opens_at <= now() and app.enrolled(p_student, a.class_id)) z $$;
/** Bắt đầu hoặc làm tiếp một bài chuyên đề được giao. */
create or replace function public.hp10_task(p_exercise text) returns jsonb language plpgsql security definer set search_path = '' as $$
declare st uuid := app.hp10_need(); s private.hp10_sessions; t private.hp10_sets; ids text[]; aid uuid; a public.assignments;
begin
  perform pg_advisory_xact_lock(hashtextextended('hp10' || st, 0)); perform app.hp10_expire(st);
  select * into t from private.hp10_sets where exercise_id = p_exercise; perform app.need(found, 'Không có bài này.');
  perform app.need(not app.hp10_busy(st), 'Em đang trong giờ thi. Nộp bài thi xong rồi làm bài này nhé.');
  select * into a from public.assignments where id = app.open_assignment(st, p_exercise);
  select * into s from private.hp10_sessions where student_id = st and set_id = p_exercise and submitted_at is null;
  if s.id is not null then
    -- Bài làm dở từ nhiệm vụ trước mà nay được giao lại: tính cho nhiệm vụ đang mở.
    if a.id is not null then update public.attempts set assignment_id = a.id, class_id = a.class_id where id = s.attempt_id and assignment_id is distinct from a.id; update private.hp10_sessions set class_id = a.class_id where id = s.id returning * into s; end if;
    return app.hp10_view(s);
  end if;
  perform app.need(a.id is not null, 'Bài này đã đóng, đã hết hạn hoặc em đã dùng hết số lần làm.');
  perform app.need(app.can_access(st, p_exercise), 'Thầy chưa mở bài này cho em.');
  -- Nội dung lấy theo bản mới nhất của đề, nên lỗi đã được Admin sửa thì học sinh thấy bản đúng.
  select array_agg(u.id order by u.n) into ids from unnest(t.question_ids) with ordinality u(id, n) join private.hp10_questions q on q.id = u.id;
  perform app.need(ids is not null, 'Bài này không còn câu nào. Em báo thầy nhé.');
  insert into public.attempts (student_id, user_id, class_id, exercise_id, assignment_id, total) values (st, auth.uid(), a.class_id, p_exercise, a.id, cardinality(ids))
    on conflict (student_id, exercise_id) where status in ('IN_PROGRESS','PENDING_SUBMISSION') do update set started_at = now(), last_seen_at = now(), status = 'IN_PROGRESS', class_id = excluded.class_id, assignment_id = excluded.assignment_id, total = excluded.total, answered = 0 returning id into aid;
  insert into private.hp10_sessions (kind, student_id, user_id, class_id, attempt_id, type, lot, filter, set_id, question_ids, versions, total)
    values ('practice', st, auth.uid(), a.class_id, aid, t.type, t.lot, 'task', p_exercise, ids, (select jsonb_object_agg(e.exercise_id, e.version) from private.hp10_exams e where e.exercise_id in (select q.exercise_id from private.hp10_questions q where q.id = any(ids))), cardinality(ids)) returning * into s;
  return app.hp10_view(s);
end $$;

-- ===== Các hàm có sẵn, thêm nhánh cho bài giao. Phần còn lại giữ nguyên =====
/** Đề của lượt đang làm. label: tên đề hoặc tên bài giao; task: mã bài giao, null là tự luyện hoặc thi. */
create or replace function app.hp10_view(s private.hp10_sessions) returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', s.id, 'kind', s.kind, 'type', s.type, 'lot', s.lot, 'filter', s.filter, 'exercise_id', s.exercise_id, 'label', app.hp10_name(s), 'task', s.set_id,
    'sections', app.hp10_render(s, false), 'answers', s.answers, 'ui', s.ui, 'total', s.total, 'started_at', s.started_at, 'deadline', s.deadline, 'now', clock_timestamp()) $$;
/** Chốt và chấm. Bài giao vừa ghi điểm như đề thi, vừa tính vào tiến độ luyện của học sinh. */
create or replace function app.hp10_close(p_id uuid) returns private.hp10_sessions language plpgsql security definer set search_path = '' as $$
declare s private.hp10_sessions; g jsonb; ok int; wr jsonb; bl jsonb; bt jsonb; t timestamptz; att public.attempts; sub uuid; due timestamptz;
begin
  select * into s from private.hp10_sessions where id = p_id for update; if s.submitted_at is not null then return s; end if;
  t := least(now(), coalesce(s.deadline, now()));
  with r as (select u.id, u.n, s.set_id is not null and not app.hp10_grouped(s.type) seq, s.answers->>u.id a, v.key->'answers'->u.id->>'correct' c, x.v->>'number' num, sec.v->>'type' ty
      from unnest(s.question_ids) with ordinality u(id, n) join private.hp10_versions v on (s.versions->>v.exercise_id)::int = v.version and s.versions ? v.exercise_id, jsonb_array_elements(v.content->'sections') sec(v), jsonb_array_elements(sec.v->'questions') x(v) where x.v->>'id' = u.id)
  select count(*) filter (where a = c), coalesce(jsonb_agg(jsonb_build_object('id', id, 'number', case when seq then n else num::int end) order by n) filter (where a is not null and a is distinct from c), '[]'), coalesce(jsonb_agg(jsonb_build_object('id', id, 'number', case when seq then n else num::int end) order by n) filter (where a is null), '[]'),
    (select jsonb_object_agg(ty, jsonb_build_object('correct', k, 'total', m)) from (select ty, count(*) filter (where a = c) k, count(*) m from r group by ty) z), jsonb_object_agg(id, coalesce(a = c, false)) into ok, wr, bl, bt, g from r;
  if s.kind = 'exam' or s.set_id is not null then
    select * into att from public.attempts where id = s.attempt_id; select due_at into due from public.assignments where id = att.assignment_id;
    insert into public.submissions (client_id, attempt_id, student_id, user_id, class_id, assignment_id, exercise_id, exercise_version, mode, attempt_no, started_at, submitted_at, duration_seconds, late, status, correct, total, score, scale, wrong_count, blank_count, graded_at)
      values ('hp10-' || s.id, s.attempt_id, s.student_id, s.user_id, s.class_id, att.assignment_id, coalesce(s.set_id, s.exercise_id), coalesce(s.versions->>s.exercise_id, ''), case when s.kind = 'exam' then 'mock' else 'practice' end, 1 + (select count(*) from public.submissions z where z.student_id = s.student_id and z.exercise_id = coalesce(s.set_id, s.exercise_id)),
        s.started_at, t, extract(epoch from t - s.started_at)::int, coalesce(t > due, false), 'AUTO_GRADED', ok, s.total, round(ok * 100.0 / s.total, 2), 'count', jsonb_array_length(wr), jsonb_array_length(bl), now()) returning id into sub;
    insert into public.submission_details values (sub, s.answers, jsonb_build_object('auto_correct', ok, 'by_type', bt), wr, bl);
    update public.attempts set status = 'SUBMITTED', submitted_at = t, last_seen_at = now(), answered = s.total - jsonb_array_length(bl) where id = s.attempt_id;
  end if;
  if s.kind = 'practice' then
    insert into private.hp10_progress (student_id, question_id, correct) select s.student_id, k, v::boolean from jsonb_each_text(g) j(k, v) where s.answers ? k
      on conflict (student_id, question_id) do update set correct = excluded.correct, tries = hp10_progress.tries + 1, at = now();
  end if;
  update private.hp10_sessions set submitted_at = t, correct = ok, submission_id = sub where id = s.id returning * into s;
  return s;
end $$;

create or replace function public.hp10_save(p_id uuid, p_answers jsonb default '{}', p_ui jsonb default null) returns jsonb language plpgsql security definer set search_path = '' as $$
declare st uuid := app.hp10_need(); s private.hp10_sessions;
begin
  s := app.hp10_own(p_id, st); if s.submitted_at is not null then return jsonb_build_object('done', true); end if;
  if s.kind = 'exam' and s.deadline + interval '10 seconds' <= now() then perform app.hp10_close(s.id); return jsonb_build_object('done', true, 'expired', true); end if;
  perform app.need(jsonb_typeof(p_answers) = 'object' and not exists (select 1 from jsonb_each(p_answers) a where not a.key = any(s.question_ids) or not (a.value = 'null' or a.value in ('"A"','"B"','"C"','"D"'))), 'Câu trả lời không hợp lệ.');
  perform app.need(p_ui is null or (jsonb_typeof(p_ui) = 'object' and length(p_ui::text) <= 200000), 'Ghi chú quá dài.');
  update private.hp10_sessions set answers = jsonb_strip_nulls(answers || p_answers), ui = coalesce(p_ui, ui), saved_at = now() where id = s.id returning * into s;
  if s.attempt_id is not null then update public.attempts set answered = (select count(*) from jsonb_object_keys(s.answers)), last_seen_at = now() where id = s.attempt_id; end if;
  return jsonb_build_object('ok', true, 'now', clock_timestamp());
end $$;

create or replace function public.hp10_result(p_id uuid) returns jsonb language plpgsql security definer set search_path = '' as $$
declare s private.hp10_sessions; st uuid := app.my_student(); staff boolean; sub public.submissions; head jsonb;
begin
  select * into s from private.hp10_sessions where (id = p_id or submission_id = p_id) and submitted_at is not null; perform app.need(found, 'Không có bài làm này.');
  staff := app.is_admin() or app.can(s.class_id, 'submissions');
  if not staff then
    perform app.need(s.student_id = st, 'Không có bài làm này.'); perform app.hp10_need(); perform app.hp10_expire(st);
    perform app.need(not app.hp10_busy(st), 'Em đang trong giờ thi. Nộp bài thi xong rồi xem lại đáp án nhé.');
  end if;
  select * into sub from public.submissions where id = s.submission_id;
  head := jsonb_build_object('id', s.id, 'kind', s.kind, 'type', s.type, 'lot', s.lot, 'filter', s.filter, 'exercise_id', s.exercise_id, 'label', app.hp10_name(s), 'task', s.set_id, 'again', s.set_id is not null and not staff and app.can_access(st, s.set_id), 'self', staff or app.hp10_practice_open(st), 'correct', case when s.kind = 'exam' then sub.correct else s.correct end, 'total', s.total,
    'blank', s.total - (select count(*) from jsonb_object_keys(s.answers)), 'score', sub.score, 'seconds', extract(epoch from s.submitted_at - s.started_at)::int, 'submitted_at', s.submitted_at, 'version', s.versions->>s.exercise_id, 'late', sub.late, 'student', case when staff then (select jsonb_build_object('name', full_name, 'code', code) from public.students where id = s.student_id) end);
  if not staff and (case when s.submission_id is not null then not app.released(st, coalesce(s.set_id, s.exercise_id)) else app.hp10_held(st, s.question_ids) end) then return head || '{"locked":true}'; end if;
  return head || jsonb_build_object('answers', s.answers, 'ui', s.ui, 'sections', app.hp10_render(s, true));
end $$;

create or replace function public.hp10_overview() returns jsonb language plpgsql security definer set search_path = '' as $$
declare st uuid := app.my_student(); staff boolean := app.is_admin() or app.my_teacher() is not null;
begin
  if not staff then st := app.hp10_need(); perform app.hp10_expire(st); else st := null; end if;
  return jsonb_build_object('staff', staff, 'practice', staff or app.hp10_practice_open(st),
    'active', (select jsonb_build_object('id', s.id, 'exercise_id', s.exercise_id, 'label', app.hp10_label(e), 'deadline', s.deadline, 'now', clock_timestamp()) from private.hp10_sessions s join private.hp10_exams e using (exercise_id) where s.student_id = st and s.kind = 'exam' and s.submitted_at is null),
    'exams', (select coalesce(jsonb_agg(jsonb_build_object('id', e.exercise_id, 'label', app.hp10_label(e), 'set', e.set_code, 'questions', x.question_count, 'ready', x.active, 'open', staff or (x.active and app.can_access(st, x.id)),
        'n', b.n, 'best', b.best, 'last', b.last) order by e.display), '[]') from private.hp10_exams e join public.exercises x on x.id = e.exercise_id
      left join lateral (select count(*) n, max(z.score) best, (array_agg(z.score order by z.submitted_at desc))[1] last from public.submissions z where z.student_id = st and z.exercise_id = e.exercise_id) b on true),
    'tasks', app.hp10_tasks(st),
    'topics', (select coalesce(jsonb_object_agg(t.type, to_jsonb(t) - 'type' || jsonb_build_object('resume', (select jsonb_build_object('id', s.id, 'answered', (select count(*) from jsonb_object_keys(s.answers)), 'total', s.total) from private.hp10_sessions s where s.student_id = st and s.kind = 'practice' and s.type = t.type and s.set_id is null and s.submitted_at is null order by s.saved_at desc limit 1))), '{}')
      from (select q.type, count(*) total, count(q.lot) available, max(q.lot) lots, count(p.question_id) filter (where q.lot is not null) done, count(*) filter (where q.lot is not null and not p.correct) wrong
        from private.hp10_questions q left join private.hp10_progress p on p.question_id = q.id and p.student_id = st group by q.type) t));
end $$;
create or replace function public.hp10_topic(p_type text, p_filter text default 'all', p_offset int default 0, p_limit int default 24) returns jsonb language plpgsql security definer set search_path = '' as $$
declare st uuid := app.my_student(); staff boolean := app.is_admin() or app.my_teacher() is not null;
begin
  if not staff then st := app.hp10_need(); perform app.hp10_expire(st); perform app.need(app.hp10_practice_open(st), 'Thầy chưa mở phần luyện theo chuyên đề.'); else st := null; end if;
  return (with l as (select q.lot, count(*) n, count(p.question_id) done, count(*) filter (where not p.correct) wrong, case when app.hp10_grouped(p_type) then min(app.hp10_label(e)) end label
      from private.hp10_questions q join private.hp10_exams e using (exercise_id) left join private.hp10_progress p on p.question_id = q.id and p.student_id = st where q.type = p_type and q.lot is not null group by q.lot),
    f as (select * from l where p_filter = 'all' or (p_filter = 'new' and done < n) or (p_filter = 'wrong' and wrong > 0))
    select jsonb_build_object('total', (select count(*) from f), 'lots', (select coalesce(jsonb_agg(to_jsonb(z) || jsonb_build_object('session', (select s.id from private.hp10_sessions s where s.student_id = st and s.kind = 'practice' and s.type = p_type and s.lot = z.lot and s.set_id is null and s.submitted_at is null limit 1)) order by z.lot), '[]') from (select * from f order by lot offset greatest(0, p_offset) limit least(greatest(1, p_limit), 60)) z),
      'runs', (select coalesce(jsonb_agg(z), '[]') from (select s.id, s.lot, s.filter, s.correct, s.total, s.submitted_at from private.hp10_sessions s where s.student_id = st and s.kind = 'practice' and s.type = p_type and s.submitted_at is not null order by s.submitted_at desc limit 10) z)));
end $$;

/** Báo cáo của một lớp. Bài chuyên đề được giao hiện ở "Bài đã giao" kèm điểm và ở "Luyện chuyên đề", không tính vào điểm thi. */
create or replace function public.hp10_report(p_class uuid default null) returns jsonb language plpgsql security definer set search_path = '' as $$
declare c uuid; list jsonb;
begin
  perform app.need(app.is_admin() or app.my_teacher() is not null);
  select jsonb_agg(jsonb_build_object('id', x.id, 'name', x.name) order by x.name), (array_agg(x.id order by (x.status = 'active') desc, (select count(*) from private.hp10_sessions z where z.class_id = x.id) desc, (select count(*) from public.enrollments e where e.class_id = x.id and e.left_at is null) desc, x.name))[1]
    into list, c from public.classes x where x.status <> 'archived' and app.can(x.id, 'reports') and app.hp10_has(x.id);
  if p_class is not null then perform app.need(app.can(p_class, 'reports')); c := p_class; end if;
  if c is null then return null; end if; perform app.hp10_expire(null);
  return jsonb_build_object('classes', coalesce(list, '[]'), 'class', (select jsonb_build_object('id', id, 'name', name, 'status', status) from public.classes where id = c),
    'students', (select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'code', s.code, 'name', s.full_name, 'status', case when s.status <> 'active' then 'locked' else n.status end) order by s.full_name), '[]') from public.enrollments n join public.students s on s.id = n.student_id where n.class_id = c and n.left_at is null),
    'exams', (select coalesce(jsonb_agg(jsonb_build_object('id', e.exercise_id, 'label', app.hp10_label(e), 'ready', x.active) order by e.display), '[]') from private.hp10_exams e join public.exercises x on x.id = e.exercise_id),
    'subs', (select coalesce(jsonb_agg(z), '[]') from (select b.student_id s, b.exercise_id e, count(*) n, (array_agg(b.score order by b.submitted_at))[1] first, max(b.score) best, (array_agg(b.score order by b.submitted_at desc))[1] latest, (array_agg(b.id order by b.submitted_at desc))[1] last_id, max(b.submitted_at) at, round(avg(b.duration_seconds)) sec
      from public.submissions b join public.exercises x on x.id = b.exercise_id where b.class_id = c and x.kind = 'hp10' and x.module_id = 'vao10' group by b.student_id, b.exercise_id) z),
    'types', (select coalesce(jsonb_agg(z), '[]') from (select b.student_id s, t.key t, sum((t.value->>'correct')::int) c, sum((t.value->>'total')::int) n from public.submissions b join public.exercises x on x.id = b.exercise_id join public.submission_details d on d.submission_id = b.id, jsonb_each(coalesce(d.result->'by_type', '{}')) t where b.class_id = c and x.kind = 'hp10' and x.module_id = 'vao10' group by 1, 2) z),
    'practice', (select coalesce(jsonb_agg(z), '[]') from (select student_id s, type t, count(*) runs, sum(correct) c, sum(total) n, max(submitted_at) at from private.hp10_sessions where class_id = c and kind = 'practice' and submitted_at is not null group by 1, 2) z),
    'sets', (select coalesce(jsonb_object_agg(x.id, x.title), '{}') from public.exercises x where x.module_id = 'vao10_cd' and exists (select 1 from public.assignment_items i join public.assignments a on a.id = i.assignment_id where i.exercise_id = x.id and a.class_id = c)),
    'assignments', (select coalesce(jsonb_agg(jsonb_build_object('id', a.id, 'title', a.title, 'due_at', a.due_at, 'rows', (select coalesce(jsonb_agg(jsonb_build_object('s', r.student_id, 'e', r.exercise_id, 'status', r.status, 'late', r.late, 'c', r.correct, 'n', r.total, 'score', r.score, 'id', r.submission_id)), '[]') from app.assignment_rows(a.id) r)) order by a.created_at desc), '[]') from public.assignments a where a.class_id = c and a.status <> 'archived' and exists (select 1 from public.assignment_items i join public.exercises x on x.id = i.exercise_id where i.assignment_id = a.id and x.kind = 'hp10')));
end $$;

-- ===== Quyền gọi hàm =====
do $$ declare f record; begin
  for f in select p.oid::regprocedure sig, n.nspname s from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname in ('public','app') and p.proname in ('hp10_held','hp10_type_name','hp10_lot_rows','hp10_lot_list','hp10_make_sets','hp10_name','hp10_tasks','hp10_task') loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig); execute format('grant execute on function %s to service_role', f.sig);
    if f.s = 'public' then execute format('grant execute on function %s to authenticated', f.sig); end if;
  end loop; end $$;
notify pgrst, 'reload schema';
