-- Học, nộp bài, giao bài, chấm bài, đồng bộ và API giới hạn cho tự động hóa.
create function app.notify_student(p_student uuid, p_title text, p_body text, p_link text) returns void language sql security definer set search_path = '' as $$
  insert into public.notifications (user_id, title, body, link) select auth_user_id, p_title, p_body, p_link from public.students where id = p_student and auth_user_id is not null $$;

-- ===== Nội dung =====
/** Trả {locked, body}. Học sinh chưa nộp chỉ nhận bản đã bỏ đáp án. */
create function public.get_content(p_path text) returns jsonb language plpgsql security definer set search_path = '' as $$
declare d private.content_docs; u uuid := auth.uid(); st uuid; full_ok boolean;
begin
  if u is null then raise exception 'Cần đăng nhập.' using errcode = '28000'; end if;
  if (select count(*) from private.content_log where user_id = u and at > now() - interval '10 minutes') >= 600 then raise exception 'Tải quá nhiều nội dung trong thời gian ngắn.' using errcode = '54000'; end if;
  if not app.can_read_doc(p_path) then raise exception 'Bạn chưa được mở nội dung này.' using errcode = '42501'; end if;
  insert into private.content_log values (u, p_path); if random() < 0.01 then delete from private.content_log where at < now() - interval '1 day'; end if;
  select * into d from private.content_docs where path = p_path; st := app.my_student();
  full_ok := d.kind = 'study' or app.is_admin() or app.my_teacher() is not null or app.doc_released(st, p_path);
  if not full_ok and d.body_locked is null then raise exception 'Đáp án sẽ mở sau khi bạn nộp bài.' using errcode = '42501'; end if;
  return jsonb_build_object('locked', not full_ok, 'body', case when full_ok then d.body else d.body_locked end);
end $$;

create function public.my_exercises() returns table (id text, open boolean, submissions int, best numeric, last_at timestamptz, last_status text, in_progress boolean) language sql stable security definer set search_path = '' as $$
  with me as (select app.my_student() s), acc as (select x.id from public.exercises x, me where me.s is not null and app.can_access(me.s, x.id))
  select x.id, a.id is not null, count(b.id)::int, max(b.score), max(b.submitted_at), (array_agg(b.status order by b.submitted_at desc) filter (where b.id is not null))[1],
    exists (select 1 from public.attempts t, me where t.student_id = me.s and t.exercise_id = x.id and t.status = 'IN_PROGRESS')
  from public.exercises x cross join me left join acc a on a.id = x.id left join public.submissions b on b.student_id = me.s and b.exercise_id = x.id
  where x.active and me.s is not null group by x.id, a.id, me.s $$;

create function public.open_attempt(p_exercise text, p_total int, p_answered int, p_pending boolean default false) returns uuid language plpgsql security definer set search_path = '' as $$
declare st uuid := app.my_student(); aid uuid; asg uuid; cls uuid;
begin
  perform app.need(st is not null, 'Tài khoản chưa kích hoạt.'); perform app.need(app.can_access(st, p_exercise), 'Bạn chưa được mở bài này.');
  update public.attempts set answered = greatest(0, least(p_answered, 1000)), total = greatest(0, least(p_total, 1000)), last_seen_at = now(), status = case when p_pending then 'PENDING_SUBMISSION' else 'IN_PROGRESS' end
    where student_id = st and exercise_id = p_exercise and status in ('IN_PROGRESS','PENDING_SUBMISSION') returning id into aid;
  if aid is null then
    asg := app.open_assignment(st, p_exercise);
    cls := coalesce((select class_id from public.assignments where id = asg), app.main_class(st));
    insert into public.attempts (student_id, user_id, class_id, exercise_id, assignment_id, total, answered) values (st, auth.uid(), cls, p_exercise, asg, greatest(0, least(p_total, 1000)), greatest(0, least(p_answered, 1000)))
      on conflict (student_id, exercise_id) where status in ('IN_PROGRESS','PENDING_SUBMISSION') do update set last_seen_at = now() returning id into aid;
  end if;
  return aid;
end $$;
create function app.main_class(p_student uuid) returns uuid language sql stable security definer set search_path = '' as $$
  select e.class_id from public.enrollments e where e.student_id = p_student and app.enrolled(p_student, e.class_id) order by e.joined_at desc limit 1 $$;

/** Ghi trạng thái có kiểm tra phiên bản. Khác phiên bản: không ghi, trả bản trên máy chủ để người học chọn. */
create function public.save_state(p_key text, p_value text, p_base bigint, p_force boolean default false) returns jsonb language plpgsql security definer set search_path = '' as $$
declare u uuid := auth.uid(); c public.client_state;
begin
  perform app.need(app.my_student() is not null or app.my_teacher() is not null or app.is_admin());
  select * into c from public.client_state where user_id = u and key = p_key for update;
  if not found then
    perform app.need((select count(*) from public.client_state where user_id = u) < 5000, 'Đã đạt giới hạn lưu trữ.');
    insert into public.client_state (user_id, key, value) values (u, p_key, p_value) on conflict do nothing returning * into c;
    if found then return jsonb_build_object('ok', true, 'version', c.version); end if;
    select * into c from public.client_state where user_id = u and key = p_key for update;
  end if;
  if c.value is not distinct from p_value then return jsonb_build_object('ok', true, 'version', c.version); end if;
  if c.version <> p_base and not p_force then return jsonb_build_object('ok', false, 'version', c.version, 'value', c.value, 'updated_at', c.updated_at); end if;
  update public.client_state set value = p_value, version = version + 1, updated_at = now() where user_id = u and key = p_key returning * into c;
  return jsonb_build_object('ok', true, 'version', c.version);
end $$;

-- ===== Nộp bài: chỉ Edge Function (service role) gọi được hai hàm này =====
create function public.svc_begin_submit(p_user uuid, p_exercise text, p_client_id text) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare st public.students; x public.exercises; old public.submissions; asg uuid; cls uuid;
begin
  select s.* into st from public.students s join public.profiles p on p.id = s.auth_user_id where s.auth_user_id = p_user and s.status = 'active' and p.status = 'active';
  if not found then return jsonb_build_object('error', 'Tài khoản chưa kích hoạt hoặc đang bị khóa.', 'code', 'inactive'); end if;
  select * into old from public.submissions where student_id = st.id and client_id = p_client_id;
  if found then return jsonb_build_object('existing', to_jsonb(old), 'detail', (select to_jsonb(d) from public.submission_details d where d.submission_id = old.id), 'released', app.released(st.id, old.exercise_id)); end if;
  if not app.can_access(st.id, p_exercise) then return jsonb_build_object('error', 'Bạn chưa được mở bài này, hoặc nhiệm vụ đã đóng.', 'code', 'forbidden'); end if;
  select * into x from public.exercises where id = p_exercise; asg := app.open_assignment(st.id, p_exercise);
  cls := coalesce((select class_id from public.assignments where id = asg), app.main_class(st.id));
  return jsonb_build_object('student', jsonb_build_object('id', st.id, 'code', st.code, 'name', st.full_name), 'exercise', to_jsonb(x), 'attempt_no', 1 + (select count(*) from public.submissions z where z.student_id = st.id and z.exercise_id = x.id), 'assignment_id', asg, 'class_id', cls,
    'class_name', coalesce((select coalesce(nullif(sheet_name, ''), name) from public.classes where id = cls), ''),
    'docs', coalesce((select jsonb_agg(jsonb_build_object('path', d.path, 'role', d.role, 'body', c.body) order by d.ord) from private.exercise_docs d join private.content_docs c on c.path = d.path where d.exercise_id = x.id and c.kind in ('exam','key')), '[]'),
    'study', case when x.kind = 'writing' then (select jsonb_agg(jsonb_build_object('path', d.path, 'role', 'study', 'body', c.body)) from private.exercise_docs d join private.content_docs c on c.path = d.path where d.exercise_id = x.id and c.kind = 'study') end,
    'keys', coalesce((select jsonb_object_agg(k.question_id, to_jsonb(k) - 'exercise_id') from private.lesson_keys k where k.exercise_id = x.id), '{}'));
end $$;
create function app.norm_answer(p text) returns text language sql immutable set search_path = '' as $$
  select btrim(regexp_replace(regexp_replace(lower(translate(coalesce(p, ''), '’‘“”', '''''""')), '[.!?,;:"]', ' ', 'g'), '\s+', ' ', 'g')) $$;
create function public.svc_finish_submit(p_user uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare b jsonb; sid uuid; st uuid; asg public.assignments; att public.attempts; s public.submissions; is_late boolean := false; tr jsonb; w jsonb := p->'writing'; tr_n int; typ text;
begin
  perform pg_advisory_xact_lock(hashtextextended(p_user::text || (p->>'client_id'), 0));
  b := public.svc_begin_submit(p_user, p->>'exercise_id', p->>'client_id'); if b ? 'existing' or b ? 'error' then return b; end if;
  st := (b->'student'->>'id')::uuid; select * into asg from public.assignments where id = (b->>'assignment_id')::uuid;
  select * into att from public.attempts where student_id = st and exercise_id = p->>'exercise_id' and status in ('IN_PROGRESS','PENDING_SUBMISSION') for update;
  if asg.id is not null then is_late := coalesce(now() > asg.due_at, false) or coalesce(now() > att.started_at + make_interval(mins => asg.time_limit_min + 2), false); end if;
  tr_n := jsonb_array_length(coalesce(p->'translations', '[]'));
  insert into public.submissions (client_id, attempt_id, student_id, user_id, class_id, assignment_id, exercise_id, exercise_version, mode, attempt_no, started_at, duration_seconds, late, status, correct, total, score, scale, band, wrong_count, blank_count, translation_count, graded_at)
  values (p->>'client_id', att.id, st, p_user, (b->>'class_id')::uuid, asg.id, p->>'exercise_id', b->'exercise'->>'version', coalesce(p->>'mode', 'practice'), 1 + (select count(*) from public.submissions z where z.student_id = st and z.exercise_id = p->>'exercise_id'),
    att.started_at, greatest(0, least(coalesce((p->>'duration')::int, 0), 86400)), is_late, case when w is not null or tr_n > 0 then 'PENDING_REVIEW' else 'AUTO_GRADED' end,
    (p->>'correct')::numeric, (p->>'total')::int, (p->>'score')::numeric, coalesce(p->>'scale', 'count'), (p->>'band')::numeric, jsonb_array_length(coalesce(p->'wrong', '[]')), jsonb_array_length(coalesce(p->'blank', '[]')), tr_n, case when w is null and tr_n = 0 then now() end) returning * into s;
  insert into public.submission_details values (s.id, coalesce(p->'answers', '{}'), coalesce(p->'result', '{}') || jsonb_build_object('auto_correct', p->'correct'), coalesce(p->'wrong', '[]'), coalesce(p->'blank', '[]'));
  for tr in select * from jsonb_array_elements(coalesce(p->'translations', '[]')) loop
    insert into public.translation_responses (submission_id, question_id, number, source_vi, reference, student_answer, status, teacher_score, graded_by, reviewed_at)
      select s.id, tr->>'question_id', (tr->>'number')::int, coalesce(tr->>'source_vi', ''), coalesce(tr->'reference', '[]'), tr->>'answer', case when k then 'approved' else 'pending' end, case when k then 1 end, case when k then 'bank' end, case when k then now() end
      from (select exists (select 1 from public.accepted_translations a where a.exercise_id = s.exercise_id and a.question_id = tr->>'question_id' and a.answer_norm = app.norm_answer(tr->>'answer')) k) q;
  end loop;
  if w is not null then
    insert into public.writing_submissions (submission_id, task, prompt, image_path, essay, word_count) values (s.id, w->>'task', w->>'prompt', w->>'image_path', w->>'essay', (w->>'word_count')::int);
  end if;
  typ := case when w is not null then case w->>'task' when 'task-1' then 'writing_task1' else 'writing_task2' end when exists (select 1 from public.translation_responses r where r.submission_id = s.id and r.status = 'pending') then 'translation' end;
  if typ is not null then insert into public.grading_jobs (type, submission_id) values (typ, s.id); elsif tr_n > 0 then perform app.recompute(s.id, 'Khớp ngân hàng câu dịch đã duyệt'); end if;
  update public.attempts set status = 'SUBMITTED', submitted_at = now(), last_seen_at = now(), answered = greatest(answered, coalesce((p->>'answered')::int, 0)) where id = att.id;
  if p->'sheet' is not null and p->'sheet' <> 'null' then insert into public.sync_jobs (submission_id, payload, status) values (s.id, p->'sheet', case when app.setting('sheet_sync') = '"live"' then 'pending' else 'off' end); end if;
  select * into s from public.submissions where id = s.id;
  return jsonb_build_object('saved', to_jsonb(s), 'released', app.released(st, s.exercise_id));
end $$;
/** Nhận việc đồng bộ Sheets. Mỗi việc khóa bằng trạng thái sending; quá 5 phút thì được nhận lại. */
create function public.svc_claim_sync(p_limit int) returns setof public.sync_jobs language sql security definer set search_path = '' as $$
  update public.sync_jobs set status = 'sending', tries = tries + 1, run_after = now() + interval '5 minutes'
    where app.setting('sheet_sync') = '"live"' and id in (select id from public.sync_jobs where (status in ('pending','sending') and run_after <= now()) order by created_at limit least(p_limit, 20) for update skip locked) returning * $$;
create function public.svc_finish_sync(p_id uuid, p_ok boolean, p_error text) returns void language sql security definer set search_path = '' as $$
  update public.sync_jobs set status = case when p_ok then 'sent' when tries >= 6 then 'failed' else 'pending' end, sent_at = case when p_ok then now() end, last_error = left(p_error, 300), run_after = now() + make_interval(mins => (2 ^ tries)::int) where id = p_id $$;
create function public.resync(p_ids uuid[]) returns int language plpgsql security definer set search_path = '' as $$
declare n int; begin perform app.need(app.is_admin()); update public.sync_jobs set status = 'pending', tries = 0, run_after = now(), last_error = null where submission_id = any(p_ids) and status in ('failed','off','pending'); get diagnostics n = row_count; perform app.audit('sheet.resync', '', jsonb_build_object('count', n)); return n; end $$;

-- ===== Giao bài =====
create function public.save_assignment(p jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare aid uuid := (p->>'id')::uuid; cls uuid; isnew boolean := aid is null; opens timestamptz;
begin
  cls := case when isnew then (p->>'class_id')::uuid else (select class_id from public.assignments where id = aid) end;
  perform app.need(cls is not null and app.can(cls, 'assignments'));
  if isnew then
    perform app.need(jsonb_array_length(coalesce(p->'exercise_ids', '[]')) between 1 and 60, 'Cần chọn từ 1 đến 60 bài.');
    insert into public.assignments (class_id, title, note, opens_at, due_at, allow_late, max_attempts, time_limit_min, score_policy, answers_release, mode, created_by)
      values (cls, btrim(p->>'title'), coalesce(p->>'note', ''), coalesce((p->>'opens_at')::timestamptz, now()), (p->>'due_at')::timestamptz, coalesce((p->>'allow_late')::boolean, true), (p->>'max_attempts')::int, (p->>'time_limit_min')::int, coalesce(p->>'score_policy', 'best'), coalesce(p->>'answers_release', 'after_submit'), coalesce(p->>'mode', 'practice'), auth.uid()) returning id into aid;
    insert into public.assignment_items select aid, v, ord from jsonb_array_elements_text(p->'exercise_ids') with ordinality t(v, ord);
    insert into public.assignment_recipients (assignment_id, student_id) select aid, e.student_id from public.enrollments e join public.students s on s.id = e.student_id where e.class_id = cls and e.left_at is null and e.status in ('pending','active') and (e.expires_on is null or e.expires_on >= app.today()) and s.status = 'active'
      and (p->'student_ids' is null or e.student_id in (select v::uuid from jsonb_array_elements_text(p->'student_ids') v));
    perform app.notify_student(student_id, 'Bài tập mới: ' || (p->>'title'), '', 'hoc-tap.html#bai-tap') from public.assignment_recipients where assignment_id = aid;
  else
    update public.assignments set title = coalesce(nullif(btrim(p->>'title'), ''), title), note = coalesce(p->>'note', note), due_at = case when p ? 'due_at' then (p->>'due_at')::timestamptz else due_at end, allow_late = coalesce((p->>'allow_late')::boolean, allow_late),
      answers_opened = coalesce((p->>'answers_opened')::boolean, answers_opened), status = coalesce(p->>'status', status), updated_at = now() where id = aid;
  end if;
  perform app.audit('assignment.save', aid::text, p); return aid;
end $$;
create function public.set_recipient(p_assignment uuid, p_student uuid, p_status text) returns void language plpgsql security definer set search_path = '' as $$
declare c uuid; begin select class_id into c from public.assignments where id = p_assignment; perform app.need(app.can(c, 'assignments'));
  perform app.need(exists (select 1 from public.enrollments where class_id = c and student_id = p_student and left_at is null), 'Học sinh không ở lớp này.');
  insert into public.assignment_recipients (assignment_id, student_id, status) values (p_assignment, p_student, p_status) on conflict (assignment_id, student_id) do update set status = excluded.status; perform app.audit('assignment.recipient', p_assignment::text, jsonb_build_object('student', p_student, 'status', p_status)); end $$;
/** Mỗi học sinh × mỗi bài đúng một dòng, kể cả người chưa nộp. */
create function app.assignment_rows(p_assignment uuid) returns table (student_id uuid, student_code text, student_name text, exercise_id text, exercise_title text, status text, score numeric, scale text, correct numeric, total int, submissions int, submitted_at timestamptz, late boolean, submission_id uuid) language sql stable security definer set search_path = '' as $$
  select s.id, s.code, s.full_name, i.exercise_id, x.title,
    case when r.status = 'excused' then 'excused' when l.id is null then case when t.id is not null then 'in_progress' else 'missing' end when l.status in ('PENDING_REVIEW','AI_DRAFT_READY') then 'pending_review' else 'submitted' end,
    case a.score_policy when 'average' then g.av else c.score end, c.scale, c.correct, c.total, coalesce(g.n, 0)::int, l.submitted_at, coalesce(c.late, false), c.id
  from public.assignments a join public.assignment_recipients r on r.assignment_id = a.id join public.students s on s.id = r.student_id join public.assignment_items i on i.assignment_id = a.id join public.exercises x on x.id = i.exercise_id
  left join lateral (select count(*) n, round(avg(b.score), 2) av from public.submissions b where b.assignment_id = a.id and b.student_id = s.id and b.exercise_id = i.exercise_id) g on true
  left join lateral (select * from public.submissions b where b.assignment_id = a.id and b.student_id = s.id and b.exercise_id = i.exercise_id order by b.submitted_at desc limit 1) l on true
  left join lateral (select * from public.submissions b where b.assignment_id = a.id and b.student_id = s.id and b.exercise_id = i.exercise_id
    order by case when a.score_policy = 'best' then b.score end desc nulls last, case when a.score_policy = 'first' then b.submitted_at end, b.submitted_at desc limit 1) c on true
  left join public.attempts t on t.student_id = s.id and t.exercise_id = i.exercise_id and t.status = 'IN_PROGRESS'
  where a.id = p_assignment order by s.full_name, i.ord $$;
create function public.assignment_report(p_assignment uuid) returns setof jsonb language plpgsql stable security definer set search_path = '' as $$
begin perform app.need(app.staff_assignment(p_assignment)); return query select to_jsonb(r) from app.assignment_rows(p_assignment) r; end $$;

-- ===== Chấm bài =====
create function app.recompute(p_submission uuid, p_reason text) returns void language plpgsql security definer set search_path = '' as $$
declare s public.submissions; extra numeric; left_n int; auto numeric; nc numeric;
begin
  select * into s from public.submissions where id = p_submission for update; select (result->>'auto_correct')::numeric into auto from public.submission_details where submission_id = s.id;
  select coalesce(sum(teacher_score) filter (where status = 'approved'), 0), count(*) filter (where status <> 'approved') into extra, left_n from public.translation_responses where submission_id = s.id;
  nc := coalesce(auto, 0) + extra;
  if nc is distinct from s.correct then insert into public.score_history (submission_id, old_score, new_score, reason, actor) values (s.id, s.correct, nc, p_reason, auth.uid()); end if;
  update public.submissions set correct = nc, score = case when total > 0 then round(nc / total * 100, 2) end, graded_at = case when left_n = 0 then now() end, approved_by = case when left_n = 0 then auth.uid() end,
    status = case when left_n > 0 then 'PENDING_REVIEW' when status = 'RETURNED' then 'RETURNED' else 'APPROVED' end where id = s.id;
  if left_n = 0 then update public.grading_jobs set status = 'approved', finished_at = now() where submission_id = s.id and type = 'translation' and status not in ('approved','returned'); end if;
end $$;
/** items: [{id, score, feedback?, corrected?, accept?}]. Dùng cho cả chấm theo học sinh lẫn theo câu. */
create function public.review_translations(p_items jsonb) returns int language plpgsql security definer set search_path = '' as $$
declare i jsonb; r public.translation_responses; s public.submissions; n int := 0; subs uuid[] := '{}'; x uuid;
begin
  for i in select * from jsonb_array_elements(p_items) loop
    select * into r from public.translation_responses where id = (i->>'id')::uuid for update; perform app.need(found and app.staff_submission(r.submission_id, 'grade_translation'));
    perform app.need((i->>'score')::numeric in (0, .25, .5, .75, 1), 'Điểm câu dịch chỉ nhận 0, 0,25, 0,5, 0,75 hoặc 1.');
    update public.translation_responses set teacher_score = (i->>'score')::numeric, teacher_feedback = coalesce(i->>'feedback', teacher_feedback, ai_feedback), corrected = coalesce(i->>'corrected', corrected), status = 'approved', graded_by = 'teacher', reviewed_by = auth.uid(), reviewed_at = now(), updated_at = now() where id = r.id;
    if (i->>'accept')::boolean and (i->>'score')::numeric = 1 then
      select * into s from public.submissions where id = r.submission_id;
      insert into public.accepted_translations (exercise_id, question_id, exercise_version, answer, answer_norm, approved_by) values (s.exercise_id, r.question_id, s.exercise_version, r.student_answer, app.norm_answer(r.student_answer), auth.uid()) on conflict do nothing;
    end if;
    if not r.submission_id = any(subs) then subs := subs || r.submission_id; end if; n := n + 1;
  end loop;
  foreach x in array subs loop perform app.recompute(x, 'Duyệt câu dịch'); end loop;
  perform app.audit('translation.review', '', jsonb_build_object('count', n)); return n;
end $$;
create function public.save_writing_review(p_submission uuid, p_content jsonb, p_approve boolean) returns int language plpgsql security definer set search_path = '' as $$
declare v int; b numeric; old numeric;
begin
  perform app.need(app.staff_submission(p_submission, 'grade_writing'));
  perform 1 from public.writing_submissions where submission_id = p_submission for update; perform app.need(found, 'Không có bài viết này.');
  b := (p_content->'scores'->>'overall')::numeric; perform app.need(not p_approve or (b between 0 and 9 and b * 2 = floor(b * 2)), 'Cần nhập band tổng từ 0 đến 9, bước 0,5.');
  select coalesce(max(version), 0) + 1 into v from public.writing_reviews where submission_id = p_submission;
  if p_approve then update public.writing_reviews set approved = false where submission_id = p_submission and approved; end if;
  insert into public.writing_reviews (submission_id, version, source, content, approved, created_by) values (p_submission, v, 'teacher', p_content, p_approve, auth.uid());
  update public.writing_submissions set status = case when p_approve then 'approved' else 'needs_review' end, document_stale = true, updated_at = now() where submission_id = p_submission;
  if p_approve then
    select score into old from public.submissions where id = p_submission;
    if old is distinct from b then insert into public.score_history (submission_id, old_score, new_score, reason, actor) values (p_submission, old, b, 'Duyệt bài viết', auth.uid()); end if;
    update public.submissions set score = b, band = b, scale = 'band', status = 'APPROVED', approved_by = auth.uid(), graded_at = now() where id = p_submission;
    update public.grading_jobs set status = 'approved', finished_at = now() where submission_id = p_submission and status <> 'approved';
  end if;
  perform app.audit('writing.' || case when p_approve then 'approve' else 'save' end, p_submission::text, jsonb_build_object('version', v)); return v;
end $$;
create function public.return_submission(p_submission uuid) returns void language plpgsql security definer set search_path = '' as $$
declare s public.submissions;
begin
  perform app.need(app.staff_submission(p_submission, 'return')); select * into s from public.submissions where id = p_submission for update;
  perform app.need(s.status in ('APPROVED','RETURNED'), 'Cần duyệt hết bài trước khi trả.');
  update public.submissions set status = 'RETURNED', returned_at = now() where id = s.id; update public.writing_submissions set status = 'returned' where submission_id = s.id;
  update public.grading_jobs set status = 'returned' where submission_id = s.id and status = 'approved';
  if s.status <> 'RETURNED' then perform app.notify_student(s.student_id, 'Thầy đã trả bài: ' || (select title from public.exercises where id = s.exercise_id), '', 'hoc-tap.html#ket-qua'); end if;
  perform app.audit('submission.return', s.id::text);
end $$;
create function public.override_score(p_submission uuid, p_score numeric, p_reason text) returns void language plpgsql security definer set search_path = '' as $$
declare s public.submissions;
begin perform app.need(app.is_admin()); perform app.need(length(btrim(p_reason)) > 0, 'Cần ghi lý do sửa điểm.'); select * into s from public.submissions where id = p_submission for update;
  perform app.need(p_score between 0 and case when s.scale = 'band' then 9 else 100 end, 'Điểm không hợp lệ.');
  insert into public.score_history (submission_id, old_score, new_score, reason, actor) values (s.id, s.score, p_score, p_reason, auth.uid()); update public.submissions set score = p_score where id = s.id; perform app.audit('score.override', s.id::text, jsonb_build_object('from', s.score, 'to', p_score)); end $$;
create function public.queue_grading(p_submission uuid) returns void language plpgsql security definer set search_path = '' as $$
declare t text;
begin select case task when 'task-1' then 'writing_task1' else 'writing_task2' end into t from public.writing_submissions where submission_id = p_submission; t := coalesce(t, 'translation');
  perform app.need(app.staff_submission(p_submission, case when t = 'translation' then 'grade_translation' else 'grade_writing' end));
  insert into public.grading_jobs (type, submission_id) values (t, p_submission) on conflict do nothing; update public.writing_submissions set status = 'waiting' where submission_id = p_submission; perform app.audit('grading.queue', p_submission::text); end $$;
create function public.save_rubric(p_kind text, p_title text, p_body text) returns int language plpgsql security definer set search_path = '' as $$
declare v int; begin perform app.need(app.is_admin()); select coalesce(max(version), 0) + 1 into v from public.rubrics where kind = p_kind; update public.rubrics set active = false where kind = p_kind;
  insert into public.rubrics (kind, version, title, body, active, created_by) values (p_kind, v, p_title, p_body, true, auth.uid()); perform app.audit('rubric.save', p_kind, jsonb_build_object('version', v)); return v; end $$;
create function public.record_document(p_submission uuid, p_kind text, p_file text) returns int language plpgsql security definer set search_path = '' as $$
declare v int; s public.submissions; begin perform app.need(app.staff_submission(p_submission, 'export')); select * into s from public.submissions where id = p_submission;
  update public.writing_submissions set document_version = document_version + 1, document_stale = false where submission_id = p_submission returning document_version into v;
  insert into public.documents (kind, class_id, student_id, submission_id, version, file_name, created_by) values (p_kind, s.class_id, s.student_id, s.id, coalesce(v, 1), left(p_file, 200), auth.uid()); return v; end $$;
create function public.read_notifications() returns void language sql security definer set search_path = '' as $$ update public.notifications set read_at = now() where user_id = auth.uid() and read_at is null $$;

-- ===== API giới hạn cho Claude và Apps Script. Token nằm trong header x-lms-token =====
create function app.need_token(p_scope text) returns uuid language plpgsql security definer set search_path = '' as $$
declare h text := nullif(current_setting('request.headers', true), '')::json->>'x-lms-token'; t uuid;
begin update private.service_tokens set last_used_at = now() where token_hash = extensions.digest(coalesce(h, ''), 'sha256') and p_scope = any(scopes) and revoked_at is null and expires_at > now() returning id into t;
  if t is null then raise exception 'Token không hợp lệ.' using errcode = '28000'; end if; return t; end $$;
/** Không trả tên, email, lớp hay mã học sinh. */
create function public.automation_claim(p_type text, p_limit int default 5) returns jsonb language plpgsql security definer set search_path = '' as $$
declare lock uuid := gen_random_uuid(); o jsonb;
begin
  perform app.need_token('grade'); perform app.need(app.setting('ai_enabled') = 'true', 'Chấm nháp tự động đang tắt.');
  update public.grading_jobs set status = 'failed', error = 'Quá số lần thử', finished_at = now() where status = 'processing' and locked_until < now() and retry_count >= 3;
  with pick as (select id from public.grading_jobs where type = p_type and run_after <= now() and (status in ('pending','retry_scheduled') or (status = 'processing' and locked_until < now())) order by created_at limit greatest(1, least(p_limit, 20)) for update skip locked),
  got as (update public.grading_jobs j set status = 'processing', lock_id = lock, locked_until = now() + interval '30 minutes', started_at = now(), retry_count = retry_count + 1, rubric_version = (select version from public.rubrics r where r.kind = p_type and r.active) from pick where j.id = pick.id returning j.*)
  select jsonb_agg(jsonb_build_object('job_id', g.id, 'type', g.type, 'exercise_id', x.id, 'exercise', x.title,
    'writing', (select jsonb_build_object('prompt', w.prompt, 'image_path', w.image_path, 'essay', w.essay, 'word_count', w.word_count) from public.writing_submissions w where w.submission_id = g.submission_id),
    'translations', (select jsonb_agg(jsonb_build_object('response_id', t.id, 'source_vi', t.source_vi, 'reference', t.reference, 'student_answer', t.student_answer,
        'accepted', (select coalesce(jsonb_agg(b.answer), '[]') from (select answer from public.accepted_translations a where a.exercise_id = s.exercise_id and a.question_id = t.question_id order by approved_at desc limit 8) b)) order by t.number) from public.translation_responses t where t.submission_id = g.submission_id and t.status in ('pending','needs_review'))))
  into o from got g join public.submissions s on s.id = g.submission_id left join public.exercises x on x.id = s.exercise_id;
  update public.writing_submissions set status = 'processing' where submission_id in (select submission_id from public.grading_jobs where lock_id = lock);
  return jsonb_build_object('lock_id', lock, 'rubric', (select jsonb_build_object('version', version, 'body', body) from public.rubrics where kind = p_type and active), 'jobs', coalesce(o, '[]'));
end $$;
/** Chỉ ghi NHÁP. Không có đường nào từ đây tới điểm chính thức. */
create function public.automation_draft(p_job uuid, p_lock uuid, p_output jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare j public.grading_jobs; t jsonb; n int := 0; v int; k text; must int; seen uuid[] := '{}';
begin
  perform app.need_token('grade'); select * into j from public.grading_jobs where id = p_job for update;
  perform app.need(found and j.lock_id = p_lock, 'Khóa công việc không đúng.'); if j.status = 'draft_ready' then return '{"ok":true,"duplicate":true}'; end if;
  perform app.need(j.status = 'processing', 'Công việc không còn ở trạng thái đang xử lý.');
  -- Hết hạn mức giữa chừng: trả việc về hàng chờ, không tính là một lần lỗi.
  if p_output ? 'release' then
    update public.grading_jobs set status = 'pending', retry_count = greatest(0, retry_count - 1), lock_id = null, locked_until = null, run_after = now() + interval '30 minutes' where id = j.id;
    update public.writing_submissions set status = 'waiting' where submission_id = j.submission_id and status = 'processing'; return '{"ok":true}'; end if;
  if p_output ? 'error' then
    update public.grading_jobs set status = case when retry_count >= 3 then 'failed' else 'retry_scheduled' end, error = left(p_output->>'error', 300), run_after = now() + interval '30 minutes' where id = j.id;
    update public.writing_submissions set status = case when j.retry_count >= 3 then 'failed' else 'waiting' end where submission_id = j.submission_id; return '{"ok":true}'; end if;
  if j.type = 'translation' then
    select count(*) into must from public.translation_responses where submission_id = j.submission_id and status in ('pending','needs_review');
    for t in select * from jsonb_array_elements(p_output->'items') loop
      perform app.need((t->>'score')::numeric in (0,.25,.5,.75,1) and length(coalesce(t->>'feedback', '')) between 1 and 1500, 'Dữ liệu câu dịch không hợp lệ.');
      perform app.need(not (t->>'response_id')::uuid = any(seen), 'Trùng câu.'); seen := seen || (t->>'response_id')::uuid;
      update public.translation_responses set ai_score = (t->>'score')::numeric, ai_feedback = t->>'feedback', corrected = left(t->>'corrected', 1000), error_categories = coalesce(array(select jsonb_array_elements_text(t->'errors')), '{}'), review_reason = left(t->>'review_reason', 500),
        status = case when (t->>'needs_review')::boolean then 'needs_review' else 'ai_draft' end, rubric_version = j.rubric_version, updated_at = now() where id = (t->>'response_id')::uuid and submission_id = j.submission_id and status in ('pending','needs_review'); if found then n := n + 1; end if;
    end loop;
    perform app.need(n = must, 'Thiếu câu hoặc có câu lạ trong kết quả.');
  else
    foreach k in array array['scores','corrections','overall_vi','strengths','improvements','error_repair','upgraded_essay','vocabulary'] loop perform app.need(p_output ? k, 'Thiếu trường ' || k); end loop;
    foreach k in array array['task','coherence','lexical','grammar','overall'] loop perform app.need((p_output->'scores'->>k)::numeric between 0 and 9 and (p_output->'scores'->>k)::numeric * 2 = floor((p_output->'scores'->>k)::numeric * 2), 'Band không hợp lệ: ' || k); end loop;
    perform app.need(not exists (select 1 from jsonb_array_elements(p_output->'corrections') c, public.writing_submissions w where w.submission_id = j.submission_id and position(c->>'original' in w.essay) = 0), 'Có trích dẫn không nằm nguyên văn trong bài viết.');
    select coalesce(max(version), 0) + 1 into v from public.writing_reviews where submission_id = j.submission_id;
    insert into public.writing_reviews (submission_id, version, source, content, rubric_version) values (j.submission_id, v, 'ai', p_output, j.rubric_version);
    update public.writing_submissions set status = 'ai_draft', updated_at = now() where submission_id = j.submission_id and status in ('waiting','processing','failed');
  end if;
  update public.grading_jobs set status = 'draft_ready', finished_at = now(), error = null, provider = left(coalesce(p_output->>'provider', 'claude-scheduled'), 40), prompt_version = left(p_output->>'prompt_version', 40) where id = j.id;
  update public.submissions set status = 'AI_DRAFT_READY' where id = j.submission_id and status = 'PENDING_REVIEW'; return '{"ok":true}';
end $$;
create function app.report_data(p_from timestamptz, p_to timestamptz, p_class uuid) returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('class_id', c.id, 'class_name', c.name,
    'size', (select count(*) from public.enrollments e where e.class_id = c.id and e.left_at is null and e.status in ('active','pending')),
    'students', (select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'code', s.code, 'name', s.full_name) order by s.full_name), '[]') from public.enrollments e join public.students s on s.id = e.student_id where e.class_id = c.id and e.left_at is null and e.status in ('active','pending')),
    'submissions', (select coalesce(jsonb_agg(jsonb_build_object('student_id', b.student_id, 'student_code', s.code, 'student_name', s.full_name, 'exercise', x.title, 'exercise_id', b.exercise_id, 'attempt_no', b.attempt_no, 'correct', b.correct, 'total', b.total, 'score', b.score, 'scale', b.scale, 'band', b.band, 'late', b.late, 'status', b.status, 'submitted_at', b.submitted_at, 'wrong', d.wrong, 'blank', d.blank) order by s.full_name, b.submitted_at), '[]')
      from public.submissions b join public.students s on s.id = b.student_id left join public.exercises x on x.id = b.exercise_id left join public.submission_details d on d.submission_id = b.id where b.class_id = c.id and b.submitted_at >= p_from and b.submitted_at < p_to and x.kind is distinct from 'writing'),
    'missing', (select coalesce(jsonb_agg(jsonb_build_object('assignment', a.title, 'due_at', a.due_at, 'student_name', r.student_name, 'student_code', r.student_code, 'exercise', r.exercise_title, 'status', r.status) order by r.student_name), '[]')
      from public.assignments a cross join lateral app.assignment_rows(a.id) r join public.exercises x on x.id = r.exercise_id where a.class_id = c.id and a.status <> 'archived' and r.status in ('missing','in_progress') and x.kind <> 'writing' and a.opens_at < p_to and coalesce(a.due_at, p_to) >= p_from)) order by c.name), '[]')
  from public.classes c where c.status = 'active' and (p_class is null or c.id = p_class) $$;
create function public.class_report(p_class uuid, p_from date, p_to date) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin perform app.need(app.can(p_class, 'reports')); perform app.need(p_to >= p_from and p_to - p_from <= 92, 'Chọn khoảng thời gian tối đa 92 ngày.');
  return app.report_data(p_from::timestamp at time zone 'Asia/Ho_Chi_Minh', (p_to + 1)::timestamp at time zone 'Asia/Ho_Chi_Minh', p_class)->0; end $$;
create function public.automation_report(p_from timestamptz, p_to timestamptz) returns jsonb language plpgsql security definer set search_path = '' as $$
begin perform app.need_token('report'); perform app.need(p_to > p_from and p_to - p_from <= interval '32 days', 'Khoảng thời gian không hợp lệ.');
  return jsonb_build_object('from', p_from, 'to', p_to, 'email_enabled', app.setting('email_enabled'), 'report_email', app.setting('report_email'), 'classes', app.report_data(p_from, p_to, null),
    'queue', (select coalesce(jsonb_object_agg(status, n), '{}') from (select status, count(*) n from public.grading_jobs group by status) q), 'sync_failed', (select count(*) from public.sync_jobs where status = 'failed'),
    'translation', (select jsonb_build_object('approved', count(*) filter (where t.status = 'approved' and t.reviewed_at >= p_from and t.reviewed_at < p_to), 'waiting', count(*) filter (where t.status <> 'approved')) from public.translation_responses t),
    'writing', (select jsonb_build_object('drafts', count(*) filter (where status in ('ai_draft','needs_review')), 'waiting', count(*) filter (where status in ('waiting','processing','failed')), 'done', count(*) filter (where status in ('approved','returned') and updated_at >= p_from and updated_at < p_to)) from public.writing_submissions),
    'errors', (select coalesce(jsonb_object_agg(k, n), '{}') from (select k, count(*) n from public.translation_responses t join public.submissions s on s.id = t.submission_id, unnest(t.error_categories) k where s.submitted_at >= p_from and s.submitted_at < p_to group by k order by n desc limit 8) q)); end $$;
/** Bài Writing đã duyệt mà bản mới nhất chưa có file Word trên Drive. */
create function public.automation_documents(p_limit int default 10) returns jsonb language plpgsql security definer set search_path = '' as $$
begin perform app.need_token('report');
  return (select coalesce(jsonb_agg(d), '[]') from (
    select b.id submission_id, r.version, b.class_id, c.name class_name, st.code student_code, st.full_name student_name, w.task, x.title, b.exercise_id exercise, b.attempt_no attempt, b.submitted_at, w.word_count, w.prompt, w.image_path, w.essay, r.content, true approved
    from public.writing_submissions w join public.submissions b on b.id = w.submission_id join public.students st on st.id = b.student_id left join public.classes c on c.id = b.class_id left join public.exercises x on x.id = b.exercise_id
    cross join lateral (select v.version, v.content from public.writing_reviews v where v.submission_id = w.submission_id and v.approved order by v.version desc limit 1) r
    where w.status in ('approved','returned') and not exists (select 1 from public.documents d where d.submission_id = b.id and d.version = r.version and d.drive_id is not null)
    order by b.submitted_at limit greatest(1, least(p_limit, 30))) d); end $$;
create function public.automation_document_saved(p_kind text, p_class uuid, p_submission uuid, p_version int, p_file_name text, p_drive_id text) returns void language plpgsql security definer set search_path = '' as $$
begin perform app.need_token('report');
  perform app.need(p_kind in ('writing_docx','class_pdf') and p_drive_id ~ '^[A-Za-z0-9_-]{10,100}$' and length(p_file_name) between 1 and 200 and (p_kind = 'class_pdf' or p_submission is not null), 'Thông tin tài liệu không hợp lệ.');
  if exists (select 1 from public.documents where drive_id = p_drive_id and version = p_version) then return; end if;
  insert into public.documents (kind, class_id, student_id, submission_id, version, file_name, drive_id) values (p_kind, p_class, (select student_id from public.submissions where id = p_submission), p_submission, p_version, p_file_name, p_drive_id); end $$;
/** Xin quyền chạy báo cáo một lần cho mỗi kỳ, tránh gửi trùng. */
create function public.automation_report_run(p_kind text, p_period text, p_status text, p_detail jsonb default '{}') returns boolean language plpgsql security definer set search_path = '' as $$
begin perform app.need_token('report');
  if p_status = 'started' then insert into public.report_runs (kind, period, status, detail) values (p_kind, p_period, 'started', p_detail) on conflict (kind, period) do update set status = 'started', at = now() where report_runs.status = 'failed' or (report_runs.status = 'started' and report_runs.at < now() - interval '1 hour'); return found; end if;
  update public.report_runs set status = p_status, detail = p_detail, at = now() where kind = p_kind and period = p_period; return found; end $$;

-- ===== Nhập nội dung: chỉ service role =====
create function public.svc_put_docs(p_rows jsonb) returns int language plpgsql security definer set search_path = '' as $$
declare r jsonb; n int := 0;
begin
  for r in select * from jsonb_array_elements(p_rows) loop
    insert into private.content_docs (path, module_id, kind, body, body_locked, sha256, bytes) values (r->>'path', r->>'module_id', r->>'kind', nullif(r->'body', 'null'), nullif(r->'body_locked', 'null'), r->>'sha256', (r->>'bytes')::bigint)
      on conflict (path) do update set module_id = excluded.module_id, kind = excluded.kind, body = excluded.body, body_locked = excluded.body_locked, sha256 = excluded.sha256, bytes = excluded.bytes, updated_at = now();
    delete from private.exercise_docs where path = r->>'path';
    insert into private.exercise_docs (exercise_id, path, role, ord) select l->>'exercise_id', r->>'path', l->>'role', (l->>'ord')::int from jsonb_array_elements(r->'links') l;
    n := n + 1;
  end loop; return n; end $$;
create function public.svc_put_keys(p_rows jsonb) returns int language plpgsql security definer set search_path = '' as $$
declare n int; begin insert into private.lesson_keys (exercise_id, question_id, accepted, mode, correct_text, explanation, note)
  select r->>'exercise_id', r->>'question_id', r->'accepted', coalesce(r->>'mode', ''), coalesce(r->>'correct_text', ''), coalesce(r->>'explanation', ''), coalesce(r->>'note', '') from jsonb_array_elements(p_rows) r
  on conflict (exercise_id, question_id) do update set accepted = excluded.accepted, mode = excluded.mode, correct_text = excluded.correct_text, explanation = excluded.explanation, note = excluded.note; get diagnostics n = row_count; return n; end $$;
/** Admin nhập đáp án hai khóa ngữ pháp từ trình duyệt. Chỉ ghi vào, không có đường đọc lại từ trình duyệt. */
create function public.import_lesson_keys(p_rows jsonb) returns int language plpgsql security definer set search_path = '' as $$
declare n int; begin perform app.need(app.is_admin()); perform app.need(jsonb_typeof(p_rows) = 'array' and jsonb_array_length(p_rows) between 1 and 1000, 'Mỗi lần nhập từ 1 đến 1000 câu.');
  perform app.need(not exists (select 1 from jsonb_array_elements(p_rows) r where coalesce(r->>'question_id', '') = '' or jsonb_typeof(r->'accepted') is distinct from 'array' or not exists (select 1 from public.exercises x where x.id = r->>'exercise_id' and x.kind = 'lesson')), 'Có dòng sai mã chuyên đề hoặc mã câu.');
  n := public.svc_put_keys(p_rows); perform app.audit('keys.import', '', jsonb_build_object('count', n)); return n; end $$;
create function public.svc_list_docs() returns table (path text, sha256 text) language sql stable security definer set search_path = '' as $$ select path, sha256 from private.content_docs $$;

create function public.svc_doc_hashes() returns jsonb language sql stable security definer set search_path = '' as $$ select jsonb_agg(path || '|' || sha256) from private.content_docs $$;
create function public.svc_check_import_token(p_token text) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from private.service_tokens where token_hash = extensions.digest(p_token, 'sha256') and 'import' = any(scopes) and revoked_at is null and expires_at > now()) $$;

-- ===== Bảng tổng quan, đối chiếu, trạng thái =====
create function public.staff_overview() returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare a boolean := app.is_admin(); d timestamptz := app.today()::timestamp at time zone 'Asia/Ho_Chi_Minh';
begin perform app.need(a or app.my_teacher() is not null);
  return jsonb_build_object(
    'students', (select count(distinct e.student_id) from public.enrollments e where e.left_at is null and app.sees_class(e.class_id)), 'classes', (select count(*) from public.classes c where c.status = 'active' and app.sees_class(c.id)),
    'active_now', (select count(*) from public.attempts t where t.status = 'IN_PROGRESS' and t.last_seen_at > now() - interval '3 minutes' and app.sees_class(t.class_id)),
    'submitted_today', (select count(*) from public.submissions s where s.submitted_at >= d and app.sees_class(s.class_id)),
    'pending_translation', (select count(*) from public.translation_responses t join public.submissions s on s.id = t.submission_id where t.status <> 'approved' and app.sees_class(s.class_id)),
    'pending_writing', (select count(*) from public.writing_submissions w join public.submissions s on s.id = w.submission_id where w.status not in ('approved','returned') and app.sees_class(s.class_id)),
    'expiring', (select count(*) from public.enrollments e where e.left_at is null and e.status = 'active' and e.expires_on between app.today() and app.today() + 14 and app.sees_class(e.class_id)),
    'unlinked_accounts', case when a then (select count(*) from public.profiles p where not exists (select 1 from public.students s where s.auth_user_id = p.id) and not exists (select 1 from public.user_roles r where r.user_id = p.id)) end,
    'sync_failed', case when a then (select count(*) from public.sync_jobs where status = 'failed') end); end $$;
create function public.system_status() returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin perform app.need(app.is_admin());
  return jsonb_build_object('db_bytes', pg_database_size(current_database()), 'content', (select jsonb_agg(q) from (select kind, count(*) n, sum(bytes) bytes from private.content_docs group by kind) q), 'lesson_keys', (select count(*) from private.lesson_keys), 'exercises', (select count(*) from public.exercises where active),
    'media_objects', (select count(*) from storage.objects where bucket_id = 'lms-media'), 'sync', (select jsonb_object_agg(status, n) from (select status, count(*) n from public.sync_jobs group by status) q), 'grading', (select jsonb_object_agg(status, n) from (select status, count(*) n from public.grading_jobs group by status) q),
    'services', (select coalesce(jsonb_agg(to_jsonb(s)), '[]') from public.service_status s), 'reports', (select coalesce(jsonb_agg(to_jsonb(r)), '[]') from (select * from public.report_runs order by at desc limit 10) r)); end $$;
create function public.svc_status(p_service text, p_status text, p_detail text) returns void language sql security definer set search_path = '' as $$ insert into public.service_status values (p_service, p_status, left(p_detail, 300), now()) on conflict (service) do update set status = excluded.status, detail = excluded.detail, checked_at = now() $$;
/** Nhập điểm cũ: xem trước rồi mới ghi; giữ nguyên dữ liệu gốc trong cột legacy. */
create function public.import_legacy(p_rows jsonb, p_commit boolean) returns jsonb language plpgsql security definer set search_path = '' as $$
declare r jsonb; n int := 0; dup int := 0; um jsonb := '[]'; sid uuid; cls uuid; k int; cid text;
begin perform app.need(app.is_admin()); perform app.need(jsonb_array_length(p_rows) <= 2000, 'Mỗi lần tối đa 2000 dòng.');
  for r in select * from jsonb_array_elements(p_rows) loop
    select count(*), min(s.id::text)::uuid, min(c.id::text)::uuid into k, sid, cls from public.students s join public.enrollments e on e.student_id = s.id join public.classes c on c.id = e.class_id where (r->>'student_code' is not null and s.code = r->>'student_code') or (r->>'student_code' is null and lower(btrim(s.full_name)) = lower(btrim(r->>'student_name')) and lower(c.name) = lower(btrim(r->>'class_name')));
    if k <> 1 then um := um || (r || jsonb_build_object('reason', case when k = 0 then 'Không tìm thấy học sinh' else 'Có nhiều học sinh trùng' end)); continue; end if;
    cid := 'legacy-' || left(encode(extensions.digest(coalesce(nullif(r->>'source_id', ''), r::text), 'sha256'), 'hex'), 40);
    if exists (select 1 from public.submissions where student_id = sid and client_id = cid) then dup := dup + 1; continue; end if;
    n := n + 1; if p_commit then insert into public.submissions (client_id, student_id, class_id, exercise_id, submitted_at, status, correct, total, score, source, legacy) values (cid, sid, cls, (select id from public.exercises where id = r->>'exercise_id'), (r->>'submitted_at')::timestamptz, 'AUTO_GRADED', (r->>'correct')::numeric, (r->>'total')::int, case when (r->>'total')::numeric > 0 then round((r->>'correct')::numeric / (r->>'total')::numeric * 100, 2) end, 'legacy_import', r); end if;
  end loop; if p_commit then perform app.audit('legacy.import', '', jsonb_build_object('count', n)); end if; return jsonb_build_object('importable', n, 'duplicates', dup, 'unmatched', um, 'committed', p_commit); end $$;

-- ===== Quyền gọi hàm: đóng hết rồi mở từng nhóm =====
do $$ declare f record; begin
  for f in select p.oid::regprocedure sig, p.proname n, ns.nspname s from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace where ns.nspname in ('public','app','private') and p.prokind = 'f' and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e') loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig); execute format('grant execute on function %s to service_role', f.sig);
    if f.s = 'public' and f.n like 'automation\_%' then execute format('grant execute on function %s to anon', f.sig);
    elsif f.s = 'public' and f.n not like 'svc\_%' then execute format('grant execute on function %s to authenticated', f.sig);
    elsif f.s = 'app' and f.n in ('is_admin','my_teacher','my_student','teaches','can','sees_class','sees_student','in_class','is_recipient','staff_assignment','staff_submission','own_submission','released','can_read_media') then execute format('grant execute on function %s to authenticated', f.sig); end if;
  end loop; end $$;
grant execute on function app.is_admin() to anon;
alter default privileges in schema public revoke execute on functions from public, anon, authenticated;
alter default privileges in schema app revoke execute on functions from public;
