-- Lớp nào được cấp khóa nào thì học sinh lớp đó học được khóa đó, kể cả Ôn thi vào 10.
-- Trước đây khóa Vào 10 chỉ mở cho một "lớp chung" (code = 'VAO10_HP'), dù lớp khác đã chọn "Mở hết".
-- Đồng thời sửa lỗi học sinh nhập mã rồi mà lớp được thêm hoặc chuyển trước đó vẫn kẹt ở "Chờ kích hoạt".
-- Không xóa gì. Phần duy nhất đổi dữ liệu là câu UPDATE ở cuối tệp. Quay lại: supabase/rollback-quyen-theo-lop.sql

-- ===== Khóa Vào 10: quyền đi theo lớp như mọi khóa khác =====
create or replace function app.can_access(p_student uuid, p_exercise text) returns boolean language plpgsql stable security definer set search_path = '' as $$
declare x public.exercises; prev text;
begin
  if p_student is null or not exists (select 1 from public.students s left join public.profiles p on p.id = s.auth_user_id where s.id = p_student and s.status = 'active' and p.status = 'active') then return false; end if;
  select * into x from public.exercises where id = p_exercise and active; if not found then return false; end if;
  if exists (select 1 from app.rules_for(p_student, x.module_id, x.id) r where r.mode = 'open') then return true; end if;
  if app.open_assignment(p_student, p_exercise) is not null then return true; end if;
  if exists (select 1 from app.rules_for(p_student, x.module_id, x.id) r where r.mode = 'progressive') then
    select e.id into prev from public.exercises e where e.module_id = x.module_id and e.active and e.ord < x.ord order by e.ord desc limit 1;
    return prev is null or exists (select 1 from public.submissions s where s.student_id = p_student and s.exercise_id = prev);
  end if;
  return false;
end $$;

/** Lớp có dùng khóa vào 10: được cấp quyền, đã giao đề, hoặc đã có bài làm. Dùng cho danh sách lớp ở báo cáo. */
create function app.hp10_has(p_class uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.access_rules r where r.class_id = p_class and (r.scope_type = 'all' or (r.scope_type in ('course','module') and r.scope_id = 'vao10') or (r.scope_type = 'exercise' and r.scope_id in (select id from public.exercises where kind = 'hp10'))))
    or exists (select 1 from public.assignments a join public.assignment_items i on i.assignment_id = a.id join public.exercises x on x.id = i.exercise_id where a.class_id = p_class and x.kind = 'hp10')
    or exists (select 1 from private.hp10_sessions s where s.class_id = p_class) $$;
/** Lớp ghi nhận bài làm: ưu tiên lớp đang được cấp khóa, lớp riêng trước lớp chung cũ, rồi tới lớp vào gần nhất. null nếu học sinh không ở lớp nào còn hiệu lực. */
create function app.hp10_class_of(p_student uuid) returns uuid language sql stable security definer set search_path = '' as $$
  select e.class_id from public.enrollments e where e.student_id = p_student and app.enrolled(p_student, e.class_id)
    order by exists (select 1 from public.access_rules r where r.class_id = e.class_id and r.mode in ('open','progressive') and (r.expires_on is null or r.expires_on >= app.today()) and (r.scope_type = 'all' or (r.scope_type in ('course','module') and r.scope_id = 'vao10'))) desc,
      app.hp10_has(e.class_id) desc, (e.class_id is distinct from app.hp10_class()) desc, e.joined_at desc limit 1 $$;
/**
 * Học sinh được vào khóa: có quyền còn hiệu lực (của lớp hoặc quyền riêng), có đề đang được giao,
 * hoặc đã có bài làm ở một lớp mình vẫn đang học (để xem lại bài cũ). Kiểm tra lại ở mọi lần gọi.
 */
create or replace function app.hp10_member(p_student uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select p_student is not null and (exists (select 1 from app.rules_for(p_student, 'vao10', null))
    or exists (select 1 from public.access_rules r join public.exercises x on x.id = r.scope_id and x.kind = 'hp10' where r.scope_type = 'exercise' and (r.expires_on is null or r.expires_on >= app.today()) and (r.student_id = p_student or (r.class_id is not null and app.enrolled(p_student, r.class_id))))
    or exists (select 1 from public.assignment_recipients n join public.assignment_items i on i.assignment_id = n.assignment_id join public.exercises x on x.id = i.exercise_id and x.kind = 'hp10' where n.student_id = p_student and app.open_assignment(p_student, i.exercise_id) is not null)
    or exists (select 1 from private.hp10_sessions s where s.student_id = p_student and app.enrolled(p_student, s.class_id))) $$;

create or replace function public.hp10_start(p_exercise text) returns jsonb language plpgsql security definer set search_path = '' as $$
declare st uuid := app.hp10_need(); s private.hp10_sessions; e private.hp10_exams; ids text[]; aid uuid; asg uuid; c uuid;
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
  asg := app.open_assignment(st, p_exercise); c := coalesce((select a.class_id from public.assignments a where a.id = asg), app.hp10_class_of(st));
  insert into public.attempts (student_id, user_id, class_id, exercise_id, assignment_id, total) values (st, auth.uid(), c, p_exercise, asg, cardinality(ids))
    on conflict (student_id, exercise_id) where status in ('IN_PROGRESS','PENDING_SUBMISSION') do update set started_at = now(), last_seen_at = now(), status = 'IN_PROGRESS', class_id = excluded.class_id, assignment_id = excluded.assignment_id, total = excluded.total, answered = 0 returning id into aid;
  insert into private.hp10_sessions (kind, student_id, user_id, class_id, exercise_id, attempt_id, question_ids, versions, deadline, total)
    values ('exam', st, auth.uid(), c, p_exercise, aid, ids, jsonb_build_object(p_exercise, e.version), now() + interval '60 minutes', cardinality(ids)) returning * into s;
  return app.hp10_view(s);
end $$;
create or replace function public.hp10_practice(p_type text, p_lot int default null, p_filter text default 'all') returns jsonb language plpgsql security definer set search_path = '' as $$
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
    values ('practice', st, auth.uid(), app.hp10_class_of(st), p_type, p_lot, f, ids, (select jsonb_object_agg(e.exercise_id, e.version) from private.hp10_exams e where e.exercise_id in (select q.exercise_id from private.hp10_questions q where q.id = any(ids))), cardinality(ids)) returning * into s;
  return app.hp10_view(s);
end $$;

/** Báo cáo của một lớp. Bỏ trống p_class thì lấy lớp đang mở có nhiều bài làm nhất mà người gọi được xem. classes: các lớp chọn được. */
drop function public.hp10_report();
create function public.hp10_report(p_class uuid default null) returns jsonb language plpgsql security definer set search_path = '' as $$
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
      from public.submissions b join public.exercises x on x.id = b.exercise_id where b.class_id = c and x.kind = 'hp10' group by b.student_id, b.exercise_id) z),
    'types', (select coalesce(jsonb_agg(z), '[]') from (select b.student_id s, t.key t, sum((t.value->>'correct')::int) c, sum((t.value->>'total')::int) n from public.submissions b join public.exercises x on x.id = b.exercise_id join public.submission_details d on d.submission_id = b.id, jsonb_each(coalesce(d.result->'by_type', '{}')) t where b.class_id = c and x.kind = 'hp10' group by 1, 2) z),
    'practice', (select coalesce(jsonb_agg(z), '[]') from (select student_id s, type t, count(*) runs, sum(correct) c, sum(total) n, max(submitted_at) at from private.hp10_sessions where class_id = c and kind = 'practice' and submitted_at is not null group by 1, 2) z),
    'assignments', (select coalesce(jsonb_agg(jsonb_build_object('id', a.id, 'title', a.title, 'due_at', a.due_at, 'rows', (select coalesce(jsonb_agg(jsonb_build_object('s', r.student_id, 'e', r.exercise_id, 'status', r.status, 'late', r.late)), '[]') from app.assignment_rows(a.id) r)) order by a.created_at desc), '[]') from public.assignments a where a.class_id = c and a.status <> 'archived' and exists (select 1 from public.assignment_items i join public.exercises x on x.id = i.exercise_id where i.assignment_id = a.id and x.kind = 'hp10')));
end $$;

-- ===== Nhập mã xong thì mọi lớp đang chờ đều mở =====
/** Học sinh đã có tài khoản thì không còn lớp nào phải "Chờ kích hoạt". Lớp đang "Tạm khóa" giữ nguyên. */
create function app.open_pending(p_student uuid) returns void language sql security definer set search_path = '' as $$
  update public.enrollments set status = 'active', updated_at = now() where student_id = p_student and left_at is null and status = 'pending' $$;
create or replace function public.activate_code(p_code text) returns jsonb language plpgsql security definer set search_path = '' as $$
declare u uuid := auth.uid(); p public.profiles; c private.access_codes; s public.students; t public.teachers; g jsonb; x jsonb; ex date; bad constant text := 'Mã kích hoạt không hợp lệ, đã dùng hoặc đã hết hạn. Hãy kiểm tra lại hoặc liên hệ thầy.';
begin
  perform app.need(u is not null, 'Cần đăng nhập trước.');
  select * into p from public.profiles where id = u for update; perform app.need(found and p.status = 'active', 'Tài khoản đang bị khóa.');
  if (select count(*) filter (where at > now() - interval '15 minutes') >= 5 or count(*) >= 20 from private.activation_failures where user_id = u and at > now() - interval '1 day') then
    return jsonb_build_object('ok', false, 'error', 'Nhập sai quá nhiều lần. Hãy thử lại sau 15 phút.', 'limited', true); end if;
  select * into c from private.access_codes where code_hash = private.hash_code(p_code) for update;
  if not found or c.activated_at is not null or c.revoked_at is not null or (c.activation_deadline is not null and c.activation_deadline < now())
     or (c.intended_email is not null and c.intended_email is distinct from lower(p.email)) then
    if c.activated_by = u then return jsonb_build_object('ok', true, 'already', true); end if;
    insert into private.activation_failures (user_id) values (u);
    insert into public.activation_history (student_id, user_id, action) values (c.student_id, u, 'failed');
    return jsonb_build_object('ok', false, 'error', bad);
  end if;
  if c.kind = 'teacher' then
    select * into t from public.teachers where id = c.teacher_id for update;
    if (t.user_id is not null and t.user_id <> u) or t.status <> 'active' or exists (select 1 from public.teachers where user_id = u and id <> t.id) or exists (select 1 from public.user_roles where user_id = u and role = 'admin') then
      return jsonb_build_object('ok', false, 'error', 'Không thể gắn hồ sơ giáo viên này với tài khoản đang đăng nhập. Hãy liên hệ thầy.'); end if;
    update public.teachers set user_id = u, updated_at = now() where id = t.id;
    insert into public.user_roles (user_id, role, granted_by) values (u, 'teacher', c.created_by) on conflict (user_id) do nothing;
  else
    select * into s from public.students where id = c.student_id for update;
    if (s.auth_user_id is not null and s.auth_user_id <> u) or s.status <> 'active' or exists (select 1 from public.students where auth_user_id = u and id <> s.id) then
      return jsonb_build_object('ok', false, 'error', 'Tài khoản này hoặc hồ sơ học sinh đã được liên kết từ trước. Hãy liên hệ thầy để được hỗ trợ.'); end if;
    update public.students set auth_user_id = u, email = coalesce(email, p.email), updated_at = now() where id = s.id;
    for g in select * from jsonb_array_elements(c.grants) loop
      -- Học sinh đã được chuyển khỏi hoặc cho rời lớp này trước khi nhập mã: không đưa trở lại.
      continue when exists (select 1 from public.enrollments e where e.student_id = s.id and e.class_id = (g->>'class_id')::uuid and e.left_at is not null)
        and not exists (select 1 from public.enrollments e where e.student_id = s.id and e.class_id = (g->>'class_id')::uuid and e.left_at is null);
      ex := coalesce((g->>'expires_on')::date, app.today() + (g->>'days')::int);
      insert into public.enrollments (student_id, class_id, status, starts_on, expires_on, created_by) values (s.id, (g->>'class_id')::uuid, 'active', app.today(), ex, c.created_by)
        on conflict (student_id, class_id) where left_at is null do update set status = case when enrollments.status = 'suspended' then 'suspended' else 'active' end, expires_on = excluded.expires_on, updated_at = now();
      for x in select * from jsonb_array_elements(coalesce(g->'scopes', '[]')) loop
        insert into public.access_rules (student_id, scope_type, scope_id, mode, expires_on, created_by) values (s.id, x->>'scope_type', coalesce(x->>'scope_id', ''), coalesce(x->>'mode', 'open'), ex, c.created_by) on conflict do nothing;
      end loop;
    end loop;
    perform app.open_pending(s.id);
    insert into public.activation_history (student_id, user_id, action, detail) values (s.id, u, 'activated', jsonb_build_object('code_id', c.id));
  end if;
  update private.access_codes set activated_by = u, activated_at = now() where id = c.id;
  delete from private.activation_failures where user_id = u;
  perform app.audit('code.activate', c.id::text);
  return jsonb_build_object('ok', true, 'kind', c.kind);
end $$;
create or replace function public.link_student(p_student uuid, p_email text) returns void language plpgsql security definer set search_path = '' as $$
declare u uuid; n int;
begin
  perform app.need(app.is_admin());
  if nullif(btrim(p_email), '') is not null then
    select count(*), min(id::text)::uuid into n, u from public.profiles where lower(email) = lower(btrim(p_email));
    perform app.need(n = 1, 'Chưa có đúng một tài khoản đăng nhập với email này. Học sinh cần đăng nhập một lần trước.');
    perform app.need(not exists (select 1 from public.students where auth_user_id = u and id <> p_student), 'Tài khoản này đã gắn với học sinh khác.');
  end if;
  update public.students set auth_user_id = u, updated_at = now() where id = p_student;
  if u is not null then perform app.open_pending(p_student); end if;
  insert into public.activation_history (student_id, user_id, action) values (p_student, u, case when u is null then 'unlinked' else 'relinked' end);
  perform app.audit('student.link', p_student::text, jsonb_build_object('user', u));
end $$;

-- ===== Quyền gọi hàm =====
do $$ declare f record; begin
  for f in select p.oid::regprocedure sig, n.nspname s from pg_proc p join pg_namespace n on n.oid = p.pronamespace where (n.nspname = 'app' and p.proname in ('hp10_has','hp10_class_of','open_pending')) or (n.nspname = 'public' and p.proname = 'hp10_report') loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig); execute format('grant execute on function %s to service_role', f.sig);
    if f.s = 'public' then execute format('grant execute on function %s to authenticated', f.sig); end if;
  end loop; end $$;

-- ===== Mở cho những em đang bị kẹt =====
-- Chỉ gồm em đã nhập mã mà lớp vẫn "Chờ kích hoạt". Bỏ qua lớp đang chờ một mã khác chưa dùng.
update public.enrollments e set status = 'active', updated_at = now()
  from public.students s where s.id = e.student_id and s.auth_user_id is not null and e.left_at is null and e.status = 'pending'
    and not exists (select 1 from private.access_codes c where c.student_id = s.id and c.activated_at is null and c.revoked_at is null and (c.activation_deadline is null or c.activation_deadline > now())
      and c.grants @> jsonb_build_array(jsonb_build_object('class_id', e.class_id)));
notify pgrst, 'reload schema';
