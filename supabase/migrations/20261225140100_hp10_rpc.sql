-- Hàm của khóa ôn thi vào 10: kiểm duyệt đề, làm bài, chấm, báo cáo, nhập đề.
create function app.hp10_grouped(p_type text) returns boolean language sql immutable set search_path = '' as $$ select p_type in ('announcement','reading','cloze') $$;
create function app.hp10_size(p_type text) returns int language sql immutable set search_path = '' as $$ select case when p_type in ('pronunciation','dialogue') then 10 else 20 end $$;
create function app.hp10_label(e private.hp10_exams) returns text language sql immutable set search_path = '' as $$
  select 'Đề ' || lpad((e).display::text, 2, '0') || case when (e).set_code = 'B' then ' · B' || lpad((e).number::text, 2, '0') else '' end $$;

-- ===== Kiểm tra đề và chia lượt luyện =====
/** Mọi lý do khiến đề chưa thi được: câu thiếu, key lỗi, cảnh báo chưa duyệt. Mảng rỗng là đạt. */
create function app.hp10_problems(p_content jsonb, p_key jsonb) returns jsonb language sql stable set search_path = '' as $$
  with q as (select s.v->>'type' t, x.v q, p_key->'answers'->(x.v->>'id') k from jsonb_array_elements(p_content->'sections') s(v), jsonb_array_elements(s.v->'questions') x(v)),
  p as (
    select q->>'id' id, (q->>'number')::int n, t, r.reason from q cross join lateral (
      select v reason from jsonb_array_elements_text(coalesce(k->'review', '[]')) v
      union all select 'Chưa có đáp án hợp lệ' where not coalesce(q->'options' ? (k->>'correct'), false)
      union all select 'Chưa có lời giải' where coalesce(jsonb_array_length(k->'explanation'), 0) = 0
      union all select 'Phương án trống' where (select count(*) from jsonb_each_text(q->'options') o where btrim(o.value) <> '') < greatest(3, (select count(*) from jsonb_object_keys(q->'options')))) r
    union all select null, n, (select m->>'type' from jsonb_array_elements(coalesce(p_key->'missing', '[]')) m where (m->>'number')::int = n limit 1), 'Thiếu câu trong nguồn' from generate_series(1, 40) n where not exists (select 1 from q where (q->>'number')::int = n)
    union all select null, (q->>'number')::int, min(t), 'Trùng hoặc sai số câu' from q group by (q->>'number')::int having count(*) > 1 or (q->>'number')::int not between 1 and 40)
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'number', n, 'type', t, 'reason', reason) order by n), '[]') from p $$;

/** Cập nhật trạng thái đề và chỉ mục câu theo phiên bản hiện tại. */
create function app.hp10_apply(p_exercise text) returns void language plpgsql security definer set search_path = '' as $$
declare e private.hp10_exams; v private.hp10_versions; pr jsonb;
begin
  select * into e from private.hp10_exams where exercise_id = p_exercise for update;
  select * into v from private.hp10_versions where exercise_id = p_exercise and version = e.version;
  pr := app.hp10_problems(v.content, v.key);
  update private.hp10_exams set valid = pr = '[]', problems = pr, opened = opened and pr = '[]' where exercise_id = p_exercise returning * into e;
  delete from private.hp10_questions where exercise_id = p_exercise;
  insert into private.hp10_questions (id, exercise_id, type, number, clean, dup)
    select x.v->>'id', p_exercise, s.v->>'type', (x.v->>'number')::int,
      not exists (select 1 from jsonb_array_elements(pr) p where p->>'id' = x.v->>'id' or (app.hp10_grouped(s.v->>'type') and p->>'type' = s.v->>'type')),
      md5((s.v->>'type') || '|' || regexp_replace(lower(regexp_replace(x.v->>'stem', '</?u>', '', 'g')), '[\s_[:punct:]]+', '', 'g') || '|' ||
        (select string_agg(o, '|' order by o) from (select regexp_replace(lower(value), '[\s[:punct:]]+$|^\s+', '', 'g') o from jsonb_each_text(x.v->'options')) z))
    from jsonb_array_elements(v.content->'sections') s(v), jsonb_array_elements(s.v->'questions') x(v);
  update public.exercises set active = e.valid and e.opened, version = e.version::text, question_count = (select count(*) from private.hp10_questions where exercise_id = p_exercise) where id = p_exercise;
end $$;
/** Chia lượt: dạng đọc mỗi văn bản một lượt; dạng khác 10 hoặc 20 câu, câu trùng nội dung nằm ở lượt khác nhau. */
create function app.hp10_lots() returns void language plpgsql security definer set search_path = '' as $$
declare q record; ty text := ''; l int; lo int; cnt int[]; seen text[]; ids text[] := '{}'; ls int[] := '{}';
begin
  for q in select x.id, x.type, x.dup from private.hp10_questions x join private.hp10_exams e using (exercise_id) where x.clean and not app.hp10_grouped(x.type) order by x.type, e.display, x.number loop
    if q.type <> ty then ty := q.type; cnt := '{}'; seen := '{}'; lo := 1; end if;
    l := lo; while coalesce(cnt[l], 0) >= app.hp10_size(ty) or l || q.dup = any(seen) loop l := l + 1; end loop;
    cnt[l] := coalesce(cnt[l], 0) + 1; seen := seen || (l || q.dup); ids := ids || q.id; ls := ls || l;
    while coalesce(cnt[lo], 0) >= app.hp10_size(ty) loop lo := lo + 1; end loop;
  end loop;
  update private.hp10_questions x set lot = n.lot from (
      select x.id, coalesce(u.l, g.l) lot from private.hp10_questions x left join unnest(ids, ls) u(id, l) on u.id = x.id
        left join (select z.exercise_id, z.type, row_number() over (partition by z.type order by e.display)::int l from (select distinct exercise_id, type from private.hp10_questions where clean and app.hp10_grouped(type)) z join private.hp10_exams e using (exercise_id)) g on g.exercise_id = x.exercise_id and g.type = x.type) n
    where n.id = x.id and x.lot is distinct from n.lot;
end $$;

-- ===== Trả đề =====
/** Đề của một lượt theo đúng phiên bản lúc bắt đầu. p_key = false thì không có đáp án, lời giải, từ vựng. */
create function app.hp10_render(s private.hp10_sessions, p_key boolean) returns jsonb language sql stable security definer set search_path = '' as $$
  with ids as (select id, n from unnest(s.question_ids) with ordinality u(id, n)),
  v as (select r.*, e as ex from private.hp10_versions r join private.hp10_exams e using (exercise_id) where r.version = (s.versions->>r.exercise_id)::int),
  q as (select v.exercise_id, v.ex, sec.v - 'questions' sec, sec.n sn, ids.n, x.v || case when p_key then jsonb_build_object('correct', v.key->'answers'->ids.id->'correct', 'explanation', v.key->'answers'->ids.id->'explanation', 'vocab', coalesce(v.key->'vocab'->ids.id, '[]'), 'source', v.key->'answers'->ids.id->'source') else '{}' end
      || case when s.kind = 'practice' then jsonb_build_object('from', app.hp10_label(v.ex) || ', câu ' || (x.v->>'number')) else '{}' end q,
      case when p_key then coalesce(v.key->'passage_notes'->(sec.v->>'type'), '[]') end notes
    from v, jsonb_array_elements(v.content->'sections') with ordinality sec(v, n), jsonb_array_elements(sec.v->'questions') x(v), ids where ids.id = x.v->>'id'),
  g as (select case when s.kind = 'practice' and not app.hp10_grouped(s.type) then 0 else sn end k, min(n) n, (array_agg(sec order by n))[1] sec, (array_agg(notes order by n))[1] notes, jsonb_agg(q order by n) qs from q group by 1)
  select coalesce(jsonb_agg(sec || jsonb_build_object('questions', qs) || case when p_key then jsonb_build_object('notes', notes) else '{}' end order by n), '[]') from g $$;
create function app.hp10_view(s private.hp10_sessions) returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', s.id, 'kind', s.kind, 'type', s.type, 'lot', s.lot, 'filter', s.filter, 'exercise_id', s.exercise_id, 'label', (select app.hp10_label(e) from private.hp10_exams e where e.exercise_id = s.exercise_id),
    'sections', app.hp10_render(s, false), 'answers', s.answers, 'ui', s.ui, 'total', s.total, 'started_at', s.started_at, 'deadline', s.deadline, 'now', clock_timestamp()) $$;

-- ===== Chấm =====
/** Chốt một lượt và chấm từ bản đã lưu. Gọi lại nhiều lần chỉ ra một bài nộp. */
create function app.hp10_close(p_id uuid) returns private.hp10_sessions language plpgsql security definer set search_path = '' as $$
declare s private.hp10_sessions; g jsonb; ok int; wr jsonb; bl jsonb; bt jsonb; t timestamptz; att public.attempts; sub uuid; due timestamptz;
begin
  select * into s from private.hp10_sessions where id = p_id for update; if s.submitted_at is not null then return s; end if;
  t := least(now(), coalesce(s.deadline, now()));
  with r as (select u.id, u.n, s.answers->>u.id a, v.key->'answers'->u.id->>'correct' c, x.v->>'number' num, sec.v->>'type' ty
      from unnest(s.question_ids) with ordinality u(id, n) join private.hp10_versions v on (s.versions->>v.exercise_id)::int = v.version and s.versions ? v.exercise_id, jsonb_array_elements(v.content->'sections') sec(v), jsonb_array_elements(sec.v->'questions') x(v) where x.v->>'id' = u.id)
  select count(*) filter (where a = c), coalesce(jsonb_agg(jsonb_build_object('id', id, 'number', num::int) order by n) filter (where a is not null and a is distinct from c), '[]'), coalesce(jsonb_agg(jsonb_build_object('id', id, 'number', num::int) order by n) filter (where a is null), '[]'),
    (select jsonb_object_agg(ty, jsonb_build_object('correct', k, 'total', m)) from (select ty, count(*) filter (where a = c) k, count(*) m from r group by ty) z), jsonb_object_agg(id, coalesce(a = c, false)) into ok, wr, bl, bt, g from r;
  if s.kind = 'exam' then
    select * into att from public.attempts where id = s.attempt_id; select due_at into due from public.assignments where id = att.assignment_id;
    insert into public.submissions (client_id, attempt_id, student_id, user_id, class_id, assignment_id, exercise_id, exercise_version, mode, attempt_no, started_at, submitted_at, duration_seconds, late, status, correct, total, score, scale, wrong_count, blank_count, graded_at)
      values ('hp10-' || s.id, s.attempt_id, s.student_id, s.user_id, s.class_id, att.assignment_id, s.exercise_id, s.versions->>s.exercise_id, 'mock', 1 + (select count(*) from public.submissions z where z.student_id = s.student_id and z.exercise_id = s.exercise_id),
        s.started_at, t, extract(epoch from t - s.started_at)::int, coalesce(t > due, false), 'AUTO_GRADED', ok, s.total, round(ok * 100.0 / s.total, 2), 'count', jsonb_array_length(wr), jsonb_array_length(bl), now()) returning id into sub;
    insert into public.submission_details values (sub, s.answers, jsonb_build_object('auto_correct', ok, 'by_type', bt), wr, bl);
    update public.attempts set status = 'SUBMITTED', submitted_at = t, last_seen_at = now(), answered = s.total - jsonb_array_length(bl) where id = s.attempt_id;
  else
    insert into private.hp10_progress (student_id, question_id, correct) select s.student_id, k, v::boolean from jsonb_each_text(g) j(k, v) where s.answers ? k
      on conflict (student_id, question_id) do update set correct = excluded.correct, tries = hp10_progress.tries + 1, at = now();
  end if;
  update private.hp10_sessions set submitted_at = t, correct = ok, submission_id = sub where id = s.id returning * into s;
  return s;
end $$;
/** Chốt các lượt thi đã quá giờ mà học sinh không quay lại. */
create function app.hp10_expire(p_student uuid) returns void language plpgsql security definer set search_path = '' as $$
declare i uuid; begin
  for i in select id from private.hp10_sessions where kind = 'exam' and submitted_at is null and deadline + interval '10 seconds' <= now() and (p_student is null or student_id = p_student) loop perform app.hp10_close(i); end loop; end $$;
create function app.hp10_need() returns uuid language plpgsql stable security definer set search_path = '' as $$
declare st uuid := app.my_student(); begin perform app.need(app.hp10_member(st), 'Em chưa được mở khóa ôn thi vào 10, hoặc quyền học đã hết hạn.'); return st; end $$;
create function app.hp10_practice_open(p_student uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from app.rules_for(p_student, 'vao10', null) r where r.mode in ('open','progressive')) $$;
create function app.hp10_own(p_id uuid, p_student uuid) returns private.hp10_sessions language plpgsql security definer set search_path = '' as $$
declare s private.hp10_sessions; begin select * into s from private.hp10_sessions where id = p_id and student_id = p_student for update; perform app.need(found, 'Không có bài làm này.'); return s; end $$;

-- ===== Học sinh =====
create function public.hp10_overview() returns jsonb language plpgsql security definer set search_path = '' as $$
declare st uuid := app.my_student(); staff boolean := app.is_admin() or app.my_teacher() is not null;
begin
  if not staff then st := app.hp10_need(); perform app.hp10_expire(st); else st := null; end if;
  return jsonb_build_object('staff', staff, 'practice', staff or app.hp10_practice_open(st),
    'active', (select jsonb_build_object('id', s.id, 'exercise_id', s.exercise_id, 'label', app.hp10_label(e), 'deadline', s.deadline, 'now', clock_timestamp()) from private.hp10_sessions s join private.hp10_exams e using (exercise_id) where s.student_id = st and s.kind = 'exam' and s.submitted_at is null),
    'exams', (select coalesce(jsonb_agg(jsonb_build_object('id', e.exercise_id, 'label', app.hp10_label(e), 'set', e.set_code, 'questions', x.question_count, 'ready', x.active, 'open', staff or (x.active and app.can_access(st, x.id)),
        'n', b.n, 'best', b.best, 'last', b.last) order by e.display), '[]') from private.hp10_exams e join public.exercises x on x.id = e.exercise_id
      left join lateral (select count(*) n, max(z.score) best, (array_agg(z.score order by z.submitted_at desc))[1] last from public.submissions z where z.student_id = st and z.exercise_id = e.exercise_id) b on true),
    'topics', (select coalesce(jsonb_object_agg(t.type, to_jsonb(t) - 'type' || jsonb_build_object('resume', (select jsonb_build_object('id', s.id, 'answered', (select count(*) from jsonb_object_keys(s.answers)), 'total', s.total) from private.hp10_sessions s where s.student_id = st and s.kind = 'practice' and s.type = t.type and s.submitted_at is null order by s.saved_at desc limit 1))), '{}')
      from (select q.type, count(*) total, count(q.lot) available, max(q.lot) lots, count(p.question_id) filter (where q.lot is not null) done, count(*) filter (where q.lot is not null and not p.correct) wrong
        from private.hp10_questions q left join private.hp10_progress p on p.question_id = q.id and p.student_id = st group by q.type) t));
end $$;
/** Danh sách lượt của một dạng, tải theo trang. p_filter: all, new (còn câu chưa làm), wrong (còn câu sai). */
create function public.hp10_topic(p_type text, p_filter text default 'all', p_offset int default 0, p_limit int default 24) returns jsonb language plpgsql security definer set search_path = '' as $$
declare st uuid := app.my_student(); staff boolean := app.is_admin() or app.my_teacher() is not null;
begin
  if not staff then st := app.hp10_need(); perform app.hp10_expire(st); perform app.need(app.hp10_practice_open(st), 'Thầy chưa mở phần luyện theo chuyên đề.'); else st := null; end if;
  return (with l as (select q.lot, count(*) n, count(p.question_id) done, count(*) filter (where not p.correct) wrong, case when app.hp10_grouped(p_type) then min(app.hp10_label(e)) end label
      from private.hp10_questions q join private.hp10_exams e using (exercise_id) left join private.hp10_progress p on p.question_id = q.id and p.student_id = st where q.type = p_type and q.lot is not null group by q.lot),
    f as (select * from l where p_filter = 'all' or (p_filter = 'new' and done < n) or (p_filter = 'wrong' and wrong > 0))
    select jsonb_build_object('total', (select count(*) from f), 'lots', (select coalesce(jsonb_agg(to_jsonb(z) || jsonb_build_object('session', (select s.id from private.hp10_sessions s where s.student_id = st and s.kind = 'practice' and s.type = p_type and s.lot = z.lot and s.submitted_at is null limit 1)) order by z.lot), '[]') from (select * from f order by lot offset greatest(0, p_offset) limit least(greatest(1, p_limit), 60)) z),
      'runs', (select coalesce(jsonb_agg(z), '[]') from (select s.id, s.lot, s.filter, s.correct, s.total, s.submitted_at from private.hp10_sessions s where s.student_id = st and s.kind = 'practice' and s.type = p_type and s.submitted_at is not null order by s.submitted_at desc limit 10) z)));
end $$;
create function public.hp10_start(p_exercise text) returns jsonb language plpgsql security definer set search_path = '' as $$
declare st uuid := app.hp10_need(); s private.hp10_sessions; e private.hp10_exams; ids text[]; aid uuid;
begin
  perform pg_advisory_xact_lock(hashtextextended('hp10' || st, 0)); perform app.hp10_expire(st);
  select * into s from private.hp10_sessions where student_id = st and kind = 'exam' and submitted_at is null;
  if found then
    if s.exercise_id <> p_exercise then return jsonb_build_object('other', jsonb_build_object('exercise_id', s.exercise_id, 'label', (select app.hp10_label(x) from private.hp10_exams x where x.exercise_id = s.exercise_id))); end if;
    return app.hp10_view(s);
  end if;
  select * into e from private.hp10_exams where exercise_id = p_exercise; perform app.need(found and e.valid and e.opened, 'Đề này đang rà soát nên chưa thi được.');
  perform app.need(app.can_access(st, p_exercise), 'Thầy chưa mở đề này cho em.');
  select array_agg(x.v->>'id' order by sec.n, x.n) into ids from private.hp10_versions v, jsonb_array_elements(v.content->'sections') with ordinality sec(v, n), jsonb_array_elements(sec.v->'questions') with ordinality x(v, n) where v.exercise_id = p_exercise and v.version = e.version;
  insert into public.attempts (student_id, user_id, class_id, exercise_id, assignment_id, total) values (st, auth.uid(), app.hp10_class(), p_exercise, app.open_assignment(st, p_exercise), cardinality(ids))
    on conflict (student_id, exercise_id) where status in ('IN_PROGRESS','PENDING_SUBMISSION') do update set started_at = now(), last_seen_at = now(), status = 'IN_PROGRESS', class_id = excluded.class_id, assignment_id = excluded.assignment_id, total = excluded.total, answered = 0 returning id into aid;
  insert into private.hp10_sessions (kind, student_id, user_id, class_id, exercise_id, attempt_id, question_ids, versions, deadline, total)
    values ('exam', st, auth.uid(), app.hp10_class(), p_exercise, aid, ids, jsonb_build_object(p_exercise, e.version), now() + interval '60 minutes', cardinality(ids)) returning * into s;
  return app.hp10_view(s);
end $$;
/** Bắt đầu hoặc làm tiếp một lượt luyện. Chọn đúng một: p_lot (lượt cố định) hoặc p_filter = 'new' | 'wrong'. */
create function public.hp10_practice(p_type text, p_lot int default null, p_filter text default 'all') returns jsonb language plpgsql security definer set search_path = '' as $$
declare st uuid := app.hp10_need(); s private.hp10_sessions; ids text[]; f text := case when p_lot is null then p_filter else 'all' end;
begin
  perform pg_advisory_xact_lock(hashtextextended('hp10' || st, 0)); perform app.hp10_expire(st);
  perform app.need(app.hp10_practice_open(st), 'Thầy chưa mở phần luyện theo chuyên đề.'); perform app.need(not app.hp10_busy(st), 'Em đang trong giờ thi. Nộp bài thi xong rồi luyện chuyên đề nhé.');
  perform app.need(p_lot is not null or f in ('new','wrong'), 'Chưa chọn lượt luyện.');
  select * into s from private.hp10_sessions where student_id = st and kind = 'practice' and type = p_type and submitted_at is null and lot is not distinct from p_lot and filter = f;
  if found then return app.hp10_view(s); end if;
  if p_lot is not null then select array_agg(q.id order by e.display, q.number) into ids from private.hp10_questions q join private.hp10_exams e using (exercise_id) where q.type = p_type and q.lot = p_lot;
  else
    with w as (select q.*, e.display from private.hp10_questions q join private.hp10_exams e using (exercise_id) left join private.hp10_progress p on p.question_id = q.id and p.student_id = st where q.type = p_type and q.lot is not null and case when f = 'new' then p.question_id is null else not p.correct end),
    d as (select * from (select w.*, row_number() over (partition by dup order by display, number) r from w) z where r = 1 order by display, number limit app.hp10_size(p_type))
    select case when app.hp10_grouped(p_type) then (select array_agg(q.id order by q.number) from private.hp10_questions q where q.type = p_type and q.lot = (select min(lot) from w)) else (select array_agg(id order by display, number) from d) end into ids;
  end if;
  perform app.need(ids is not null, case f when 'wrong' then 'Em không còn câu sai nào ở dạng này.' when 'new' then 'Em đã làm hết các câu ở dạng này.' else 'Không có lượt luyện này.' end);
  insert into private.hp10_sessions (kind, student_id, user_id, class_id, type, lot, filter, question_ids, versions, total)
    values ('practice', st, auth.uid(), app.hp10_class(), p_type, p_lot, f, ids, (select jsonb_object_agg(e.exercise_id, e.version) from private.hp10_exams e where e.exercise_id in (select q.exercise_id from private.hp10_questions q where q.id = any(ids))), cardinality(ids)) returning * into s;
  return app.hp10_view(s);
end $$;
/** Mở lại đúng một lượt đang làm. Đã nộp thì trả {done}. */
create function public.hp10_resume(p_id uuid) returns jsonb language plpgsql security definer set search_path = '' as $$
declare st uuid := app.hp10_need(); s private.hp10_sessions;
begin
  perform app.hp10_expire(st); s := app.hp10_own(p_id, st); if s.submitted_at is not null then return jsonb_build_object('done', true); end if;
  perform app.need(s.kind = 'exam' or not app.hp10_busy(st), 'Em đang trong giờ thi. Nộp bài thi xong rồi luyện chuyên đề nhé.'); return app.hp10_view(s);
end $$;
/** Lưu phần vừa đổi. p_answers: {mã câu: "A".."D" hoặc null}. Gửi lặp hay gửi từ hai máy đều gộp theo từng câu. */
create function public.hp10_save(p_id uuid, p_answers jsonb default '{}', p_ui jsonb default null) returns jsonb language plpgsql security definer set search_path = '' as $$
declare st uuid := app.hp10_need(); s private.hp10_sessions;
begin
  s := app.hp10_own(p_id, st); if s.submitted_at is not null then return jsonb_build_object('done', true); end if;
  if s.kind = 'exam' and s.deadline + interval '10 seconds' <= now() then perform app.hp10_close(s.id); return jsonb_build_object('done', true, 'expired', true); end if;
  perform app.need(jsonb_typeof(p_answers) = 'object' and not exists (select 1 from jsonb_each(p_answers) a where not a.key = any(s.question_ids) or not (a.value = 'null' or a.value in ('"A"','"B"','"C"','"D"'))), 'Câu trả lời không hợp lệ.');
  perform app.need(p_ui is null or (jsonb_typeof(p_ui) = 'object' and length(p_ui::text) <= 200000), 'Ghi chú quá dài.');
  update private.hp10_sessions set answers = jsonb_strip_nulls(answers || p_answers), ui = coalesce(p_ui, ui), saved_at = now() where id = s.id returning * into s;
  if s.kind = 'exam' then update public.attempts set answered = (select count(*) from jsonb_object_keys(s.answers)), last_seen_at = now() where id = s.attempt_id; end if;
  return jsonb_build_object('ok', true, 'now', clock_timestamp());
end $$;
create function public.hp10_submit(p_id uuid, p_answers jsonb default '{}', p_ui jsonb default null) returns jsonb language plpgsql security definer set search_path = '' as $$
declare r jsonb := public.hp10_save(p_id, p_answers, p_ui); s private.hp10_sessions;
begin s := app.hp10_close(p_id); return jsonb_build_object('done', true, 'expired', coalesce((r->>'expired')::boolean, false), 'submission_id', s.submission_id); end $$;
/** Kết quả và lời giải. p_id là mã lượt hoặc mã bài nộp. Giáo viên xem được bài thi của lớp mình phụ trách. */
create function public.hp10_result(p_id uuid) returns jsonb language plpgsql security definer set search_path = '' as $$
declare s private.hp10_sessions; st uuid := app.my_student(); staff boolean; sub public.submissions; head jsonb;
begin
  select * into s from private.hp10_sessions where (id = p_id or submission_id = p_id) and submitted_at is not null; perform app.need(found, 'Không có bài làm này.');
  staff := app.is_admin() or app.can(s.class_id, 'submissions');
  if not staff then
    perform app.need(s.student_id = st, 'Không có bài làm này.'); perform app.hp10_need(); perform app.hp10_expire(st);
    perform app.need(not app.hp10_busy(st), 'Em đang trong giờ thi. Nộp bài thi xong rồi xem lại đáp án nhé.');
  end if;
  select * into sub from public.submissions where id = s.submission_id;
  head := jsonb_build_object('id', s.id, 'kind', s.kind, 'type', s.type, 'lot', s.lot, 'filter', s.filter, 'exercise_id', s.exercise_id, 'label', (select app.hp10_label(e) from private.hp10_exams e where e.exercise_id = s.exercise_id), 'correct', case when s.kind = 'exam' then sub.correct else s.correct end, 'total', s.total,
    'blank', s.total - (select count(*) from jsonb_object_keys(s.answers)), 'score', sub.score, 'seconds', extract(epoch from s.submitted_at - s.started_at)::int, 'submitted_at', s.submitted_at, 'version', s.versions->>s.exercise_id, 'late', sub.late, 'student', case when staff then (select jsonb_build_object('name', full_name, 'code', code) from public.students where id = s.student_id) end);
  if not staff and s.kind = 'exam' and not app.released(st, s.exercise_id) then return head || '{"locked":true}'; end if;
  return head || jsonb_build_object('answers', s.answers, 'ui', s.ui, 'sections', app.hp10_render(s, true));
end $$;

-- ===== Lớp chung =====
/** Liên kết một lớp có sẵn làm lớp chung, hoặc tạo lớp nếu p_class null. Không chuyển học sinh. */
create function public.hp10_link_class(p_class uuid default null) returns uuid language plpgsql security definer set search_path = '' as $$
declare c uuid := coalesce(p_class, app.hp10_class());
begin
  perform app.need(app.is_admin()); perform pg_advisory_xact_lock(hashtextextended('hp10-class', 0)); c := coalesce(p_class, app.hp10_class());
  if c is null then c := public.save_class(jsonb_build_object('name', 'Ôn thi vào 10 Hải Phòng', 'program', 'Ôn thi Tiếng Anh vào 10 Hải Phòng')); end if;
  perform app.need(exists (select 1 from public.classes where id = c and status <> 'archived'), 'Không có lớp này hoặc lớp đã lưu trữ.');
  update public.classes set code = null where code = 'VAO10_HP' and id <> c; update public.classes set code = 'VAO10_HP', updated_at = now() where id = c;
  insert into public.access_rules (class_id, scope_type, scope_id, mode, created_by) select c, 'course', 'vao10', 'open', auth.uid() where not exists (select 1 from public.access_rules where class_id = c and (scope_type = 'all' or scope_id = 'vao10'));
  perform app.audit('hp10.class', c::text); return c;
end $$;

-- ===== Duyệt đề: chỉ Admin =====
create function public.hp10_admin_list() returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin perform app.need(app.is_admin());
  return (select coalesce(jsonb_agg(jsonb_build_object('id', e.exercise_id, 'label', app.hp10_label(e), 'set', e.set_code, 'questions', x.question_count, 'valid', e.valid, 'opened', e.opened, 'problems', e.problems, 'version', e.version, 'reviewed_at', e.reviewed_at, 'reviewer', p.display_name) order by e.display), '[]')
    from private.hp10_exams e join public.exercises x on x.id = e.exercise_id left join public.profiles p on p.id = e.reviewed_by); end $$;
create function public.hp10_admin_exam(p_exercise text) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare e private.hp10_exams; begin perform app.need(app.is_admin()); select * into e from private.hp10_exams where exercise_id = p_exercise; perform app.need(found, 'Không có đề này.');
  return jsonb_build_object('id', e.exercise_id, 'label', app.hp10_label(e), 'version', e.version, 'valid', e.valid, 'opened', e.opened, 'problems', e.problems,
    'content', (select content from private.hp10_versions v where v.exercise_id = e.exercise_id and v.version = e.version), 'key', (select key from private.hp10_versions v where v.exercise_id = e.exercise_id and v.version = e.version),
    'original', (select jsonb_build_object('content', content, 'key', key) from private.hp10_versions v where v.exercise_id = e.exercise_id and origin = 'import' order by version desc limit 1),
    'versions', (select jsonb_agg(jsonb_build_object('version', v.version, 'origin', v.origin, 'note', v.note, 'at', v.created_at, 'by', p.display_name) order by v.version desc) from private.hp10_versions v left join public.profiles p on p.id = v.created_by where v.exercise_id = e.exercise_id),
    'matches', (select coalesce(jsonb_object_agg(question_id, l), '{}') from (select question_id, jsonb_agg(other_id) l from (select question_id, other_id from private.hp10_matches union select other_id, question_id from private.hp10_matches) m where question_id like p_exercise || '\_Q%' group by question_id) z)); end $$;
/** Áp bản sửa thành phiên bản mới (origin admin: Admin sửa trên web; review: hiệu đính theo tệp). p.questions: [{number, type, stem, options, correct, explanation[], review[], source}], p.passages: {dạng: [đoạn]}. */
create function app.hp10_patch(p_exercise text, p_base int, p jsonb, p_note text, p_origin text) returns jsonb language plpgsql security definer set search_path = '' as $$
declare e private.hp10_exams; v private.hp10_versions; c jsonb; k jsonb; q jsonb; id_ text; ty text; body jsonb;
begin
  select * into e from private.hp10_exams where exercise_id = p_exercise for update; perform app.need(found, 'Không có đề này.');
  perform app.need(e.version = p_base, 'Đề vừa được sửa ở nơi khác. Hãy tải lại rồi sửa tiếp.');
  select * into v from private.hp10_versions where exercise_id = p_exercise and version = e.version; c := v.content; k := v.key;
  for q in select * from jsonb_array_elements(coalesce(p->'questions', '[]')) loop
    ty := q->>'type'; id_ := p_exercise || '_Q' || lpad(q->>'number', 3, '0');
    perform app.need((q->>'number')::int between 1 and 40 and ty in ('pronunciation','dialogue','grammar_vocab','combine','announcement','reading','cloze','equivalent'), 'Số câu hoặc dạng câu không hợp lệ.');
    perform app.need(jsonb_typeof(q->'options') = 'object' and not exists (select 1 from jsonb_each_text(q->'options') o where o.key not in ('A','B','C','D') or btrim(o.value) = '') and q->'options' ?& array['A','B','C'], 'Cần ít nhất ba phương án A, B, C và không phương án nào để trống.');
    perform app.need(coalesce(q->'options' ? (q->>'correct'), false), 'Đáp án phải là một phương án của câu.');
    perform app.need(jsonb_typeof(q->'explanation') = 'array' and jsonb_array_length(q->'explanation') > 0, 'Cần có lời giải.');
    body := jsonb_build_object('id', id_, 'number', (q->>'number')::int, 'stem', coalesce(q->>'stem', ''), 'options', q->'options');
    if not exists (select 1 from jsonb_array_elements(c->'sections') s where s->>'type' = ty) then c := jsonb_set(c, '{sections}', c->'sections' || jsonb_build_array(jsonb_build_object('type', ty, 'instruction', '', 'passage', '[]'::jsonb, 'questions', '[]'::jsonb))); end if;
    c := jsonb_set(c, '{sections}', (select jsonb_agg(jsonb_set(s.v, '{questions}', (select coalesce(jsonb_agg(z.x order by (z.x->>'number')::int), '[]') from (select x from jsonb_array_elements(s.v->'questions') x where x->>'id' <> id_ union all select body where s.v->>'type' = ty) z)) order by s.n) from jsonb_array_elements(c->'sections') with ordinality s(v, n)));
    k := jsonb_set(k, array['answers', id_], coalesce(k->'answers'->id_, '{}') || jsonb_build_object('correct', q->>'correct', 'explanation', q->'explanation', 'review', coalesce(q->'review', '[]')) || case when coalesce(q->>'source', '') <> '' then jsonb_build_object('source', left(q->>'source', 200)) else '{}' end);
    k := jsonb_set(k, '{missing}', (select coalesce(jsonb_agg(m), '[]') from jsonb_array_elements(coalesce(k->'missing', '[]')) m where (m->>'number')::int <> (q->>'number')::int));
  end loop;
  c := jsonb_set(c, '{sections}', (select jsonb_agg(case when p->'passages' ? (s.v->>'type') then jsonb_set(s.v, '{passage}', p->'passages'->(s.v->>'type')) else s.v end order by s.n) from jsonb_array_elements(c->'sections') with ordinality s(v, n) where jsonb_array_length(s.v->'questions') > 0));
  insert into private.hp10_versions (exercise_id, version, content, key, origin, note, created_by) values (p_exercise, e.version + 1, c, k, p_origin, left(coalesce(p_note, ''), 500), auth.uid());
  update private.hp10_exams set version = e.version + 1, reviewed_by = auth.uid(), reviewed_at = now() where exercise_id = p_exercise;
  perform app.hp10_apply(p_exercise); perform app.hp10_lots(); perform app.audit('hp10.review', p_exercise, jsonb_build_object('origin', p_origin, 'version', e.version + 1, 'questions', (select jsonb_agg(x->'number') from jsonb_array_elements(coalesce(p->'questions', '[]')) x)));
  select * into e from private.hp10_exams where exercise_id = p_exercise; return jsonb_build_object('version', e.version, 'valid', e.valid, 'problems', e.problems);
end $$;
create function public.hp10_admin_save(p_exercise text, p_base int, p jsonb, p_note text default '') returns jsonb language plpgsql security definer set search_path = '' as $$
begin perform app.need(app.is_admin()); return app.hp10_patch(p_exercise, p_base, p, p_note, 'admin'); end $$;
create function public.hp10_admin_open(p_exercise text, p_open boolean) returns void language plpgsql security definer set search_path = '' as $$
declare e private.hp10_exams; begin perform app.need(app.is_admin()); select * into e from private.hp10_exams where exercise_id = p_exercise for update; perform app.need(found, 'Không có đề này.');
  perform app.need(not p_open or e.valid, 'Đề chưa đủ 40 câu hợp lệ hoặc còn cảnh báo.');
  update private.hp10_exams set opened = p_open, reviewed_by = auth.uid(), reviewed_at = now() where exercise_id = p_exercise; update public.exercises set active = p_open where id = p_exercise; perform app.audit('hp10.open', p_exercise, jsonb_build_object('open', p_open)); end $$;

-- ===== Báo cáo =====
create function public.hp10_report() returns jsonb language plpgsql security definer set search_path = '' as $$
declare c uuid := app.hp10_class();
begin
  perform app.need(app.is_admin() or app.can(c, 'reports')); if c is null then return null; end if; perform app.hp10_expire(null);
  return jsonb_build_object('class', (select jsonb_build_object('id', id, 'name', name, 'status', status) from public.classes where id = c),
    'students', (select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'code', s.code, 'name', s.full_name, 'status', case when s.status <> 'active' then 'locked' else n.status end) order by s.full_name), '[]') from public.enrollments n join public.students s on s.id = n.student_id where n.class_id = c and n.left_at is null),
    'exams', (select coalesce(jsonb_agg(jsonb_build_object('id', e.exercise_id, 'label', app.hp10_label(e), 'ready', x.active) order by e.display), '[]') from private.hp10_exams e join public.exercises x on x.id = e.exercise_id),
    'subs', (select coalesce(jsonb_agg(z), '[]') from (select b.student_id s, b.exercise_id e, count(*) n, (array_agg(b.score order by b.submitted_at))[1] first, max(b.score) best, (array_agg(b.score order by b.submitted_at desc))[1] latest, (array_agg(b.id order by b.submitted_at desc))[1] last_id, max(b.submitted_at) at, round(avg(b.duration_seconds)) sec
      from public.submissions b join public.exercises x on x.id = b.exercise_id where b.class_id = c and x.kind = 'hp10' group by b.student_id, b.exercise_id) z),
    'types', (select coalesce(jsonb_agg(z), '[]') from (select b.student_id s, t.key t, sum((t.value->>'correct')::int) c, sum((t.value->>'total')::int) n from public.submissions b join public.exercises x on x.id = b.exercise_id join public.submission_details d on d.submission_id = b.id, jsonb_each(coalesce(d.result->'by_type', '{}')) t where b.class_id = c and x.kind = 'hp10' group by 1, 2) z),
    'practice', (select coalesce(jsonb_agg(z), '[]') from (select student_id s, type t, count(*) runs, sum(correct) c, sum(total) n, max(submitted_at) at from private.hp10_sessions where class_id = c and kind = 'practice' and submitted_at is not null group by 1, 2) z),
    'assignments', (select coalesce(jsonb_agg(jsonb_build_object('id', a.id, 'title', a.title, 'due_at', a.due_at, 'rows', (select coalesce(jsonb_agg(jsonb_build_object('s', r.student_id, 'e', r.exercise_id, 'status', r.status, 'late', r.late)), '[]') from app.assignment_rows(a.id) r)) order by a.created_at desc), '[]') from public.assignments a where a.class_id = c and a.status <> 'archived' and exists (select 1 from public.assignment_items i join public.exercises x on x.id = i.exercise_id where i.assignment_id = a.id and x.kind = 'hp10')));
end $$;

-- ===== Nhập đề: chỉ service role =====
create function public.svc_hp10_stage(p_batch uuid, p_rows jsonb) returns int language plpgsql security definer set search_path = '' as $$
declare n int; begin delete from private.hp10_staging where at < now() - interval '1 day';
  insert into private.hp10_staging (batch, exercise_id, payload) select p_batch, r->>'exercise_id', r from jsonb_array_elements(p_rows) r on conflict (batch, exercise_id) do update set payload = excluded.payload; get diagnostics n = row_count; return n; end $$;
/**
 * Ghi cả lô trong một giao dịch. Cùng nội dung thì bỏ qua. Nguồn đổi thì thành phiên bản mới.
 * Đề đã có bản duyệt của Admin thì không ghi đè, trừ khi p_force. p_dry = true: chạy đủ mọi bước rồi hủy, chỉ trả kết quả.
 */
create function public.svc_hp10_commit(p_batch uuid, p_expect int, p_dry boolean, p_force boolean default false) returns jsonb language plpgsql security definer set search_path = '' as $$
declare r jsonb; e private.hp10_exams; cur private.hp10_versions; last_sha text; added int := 0; changed int := 0; same int := 0; kept jsonb := '[]'; res jsonb; x text;
begin
  perform pg_advisory_xact_lock(hashtextextended('hp10-import', 0));
  perform app.need((select count(*) from private.hp10_staging where batch = p_batch) = p_expect, 'Lô nhập chưa đủ số đề.');
  begin
    for r in select payload from private.hp10_staging where batch = p_batch order by (payload->>'display')::int loop
      x := r->>'exercise_id';
      perform app.need(x ~ '^HP10B?_\d{3}$' and not exists (select 1 from jsonb_array_elements(r->'content'->'sections') s, jsonb_array_elements(s->'questions') q where q->>'id' <> x || '_Q' || lpad(q->>'number', 3, '0') or not r->'key'->'answers' ? (q->>'id')), 'Sai mã câu hoặc thiếu đáp án ở ' || coalesce(x, '?'));
      select * into e from private.hp10_exams where exercise_id = x for update;
      if not found then
        insert into public.exercises (id, module_id, title, ord, kind, question_count, url, version, active) values (x, 'vao10', r->>'title', (r->>'display')::int, 'hp10', 0, 'vao10.html#de/' || x, '1', false);
        insert into private.hp10_exams (exercise_id, set_code, number, display, version, opened) values (x, r->>'set', (r->>'number')::int, (r->>'display')::int, 1, (r->>'eligible')::boolean);
        insert into private.hp10_versions (exercise_id, version, content, key, sha256, origin) values (x, 1, r->'content', r->'key', r->>'sha256', 'import'); added := added + 1;
      else
        select * into cur from private.hp10_versions where exercise_id = x and version = e.version;
        select sha256 into last_sha from private.hp10_versions where exercise_id = x and origin = 'import' order by version desc limit 1;
        if last_sha = r->>'sha256' then same := same + 1; continue; end if;
        if cur.origin <> 'import' and not p_force then kept := kept || to_jsonb(x); continue; end if;
        insert into private.hp10_versions (exercise_id, version, content, key, sha256, origin) values (x, e.version + 1, r->'content', r->'key', r->>'sha256', 'import');
        update private.hp10_exams set version = e.version + 1, opened = opened or (r->>'eligible')::boolean where exercise_id = x; changed := changed + 1;
      end if;
      insert into private.hp10_matches (question_id, other_id) select m->>0, m->>1 from jsonb_array_elements(coalesce(r->'matches', '[]')) m on conflict do nothing;
      perform app.hp10_apply(x);
    end loop;
    if added + changed > 0 then perform app.hp10_lots(); end if;
    res := jsonb_build_object('added', added, 'changed', changed, 'same', same, 'kept', kept, 'exams', (select count(*) from private.hp10_exams), 'questions', (select count(*) from private.hp10_questions), 'usable', (select count(*) from private.hp10_questions where lot is not null),
      'types', (select jsonb_object_agg(type, n) from (select type, count(*) n from private.hp10_questions group by type) z), 'open', (select jsonb_agg(exercise_id order by display) from private.hp10_exams where valid and opened));
    if p_dry then raise exception 'hp10-dry' using errcode = 'P0D01'; end if;
  exception when sqlstate 'P0D01' then null; end;
  delete from private.hp10_staging where batch = p_batch;
  return res || jsonb_build_object('dry', p_dry);
end $$;

/** Hiệu đính theo tệp. p_rows: [{exercise_id, note, open, questions, passages}]. Đề đã có bản sửa sau lần nhập thì bỏ qua, nên chạy lại không nhân đôi. */
create function public.svc_hp10_review(p_rows jsonb, p_dry boolean) returns jsonb language plpgsql security definer set search_path = '' as $$
declare r jsonb; e private.hp10_exams; o text; done jsonb := '[]'; skipped jsonb := '[]'; res jsonb;
begin
  perform pg_advisory_xact_lock(hashtextextended('hp10-import', 0));
  begin
    for r in select * from jsonb_array_elements(p_rows) loop
      select * into e from private.hp10_exams where exercise_id = r->>'exercise_id' for update; perform app.need(found, 'Không có đề ' || coalesce(r->>'exercise_id', '?'));
      select origin into o from private.hp10_versions where exercise_id = e.exercise_id and version = e.version;
      if o <> 'import' then skipped := skipped || to_jsonb(e.exercise_id); continue; end if;
      res := app.hp10_patch(e.exercise_id, e.version, r, r->>'note', 'review');
      if (r->>'open')::boolean then
        perform app.need((res->>'valid')::boolean, 'Chưa mở được ' || e.exercise_id || ': ' || (res->>'problems'));
        update private.hp10_exams set opened = true where exercise_id = e.exercise_id; update public.exercises set active = true where id = e.exercise_id;
      end if; done := done || jsonb_build_object('id', e.exercise_id, 'valid', res->'valid', 'problems', jsonb_array_length(res->'problems'));
    end loop;
    res := jsonb_build_object('done', done, 'skipped', skipped, 'usable', (select count(*) from private.hp10_questions where lot is not null), 'open', (select count(*) from private.hp10_exams where valid and opened));
    if p_dry then raise exception 'hp10-dry' using errcode = 'P0D01'; end if;
  exception when sqlstate 'P0D01' then null; end;
  return res || jsonb_build_object('dry', p_dry);
end $$;

-- ===== Quyền gọi hàm =====
do $$ declare f record; begin
  for f in select p.oid::regprocedure sig, p.proname n, ns.nspname s from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace where ns.nspname in ('public','app') and p.proname ~ '^(svc_)?hp10_' loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig); execute format('grant execute on function %s to service_role', f.sig);
    if f.s = 'public' and f.n like 'hp10\_%' then execute format('grant execute on function %s to authenticated', f.sig); end if;
  end loop; end $$;
