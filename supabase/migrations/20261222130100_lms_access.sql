-- Hàm kiểm tra quyền và Row Level Security. Nguyên tắc: mặc định từ chối.
create function app.today() returns date language sql stable set search_path = '' as $$ select (now() at time zone 'Asia/Ho_Chi_Minh')::date $$;
create function app.setting(k text) returns jsonb language sql stable security definer set search_path = '' as $$ select value from public.settings where key = k $$;

create function app.is_admin() returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.user_roles r join public.profiles p on p.id = r.user_id
    where r.user_id = auth.uid() and r.role = 'admin' and p.status = 'active')
    and (coalesce((app.setting('require_admin_mfa'))::boolean, false) is not true or coalesce(auth.jwt()->>'aal', '') = 'aal2') $$;
create function app.my_teacher() returns uuid language sql stable security definer set search_path = '' as $$
  select t.id from public.teachers t join public.user_roles r on r.user_id = t.user_id and r.role = 'teacher'
    join public.profiles p on p.id = t.user_id where t.user_id = auth.uid() and t.status = 'active' and p.status = 'active' $$;
create function app.my_student() returns uuid language sql stable security definer set search_path = '' as $$
  select s.id from public.students s join public.profiles p on p.id = s.auth_user_id
    where s.auth_user_id = auth.uid() and s.status = 'active' and p.status = 'active' $$;
create function app.teaches(p_class uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.class_teachers ct where ct.class_id = p_class and ct.teacher_id = app.my_teacher()) $$;
/** Admin, hoặc giáo viên phụ trách lớp và có quyền perm. */
create function app.can(p_class uuid, p_perm text) returns boolean language sql stable security definer set search_path = '' as $$
  select app.is_admin() or (app.teaches(p_class) and exists (select 1 from public.teachers t where t.id = app.my_teacher() and p_perm = any(t.permissions))) $$;
/** Lớp mà người gọi được xem với tư cách nhân sự. */
create function app.sees_class(p_class uuid) returns boolean language sql stable security definer set search_path = '' as $$ select app.is_admin() or app.teaches(p_class) $$;
create function app.sees_student(p_student uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select app.is_admin() or exists (select 1 from public.enrollments e join public.class_teachers ct on ct.class_id = e.class_id
    where e.student_id = p_student and e.left_at is null and ct.teacher_id = app.my_teacher()) $$;
create function app.in_class(p_class uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.enrollments e where e.class_id = p_class and e.student_id = app.my_student() and e.left_at is null) $$;

/** Ghi danh còn hiệu lực: đang học, trong thời hạn, lớp đang mở. */
create function app.enrolled(p_student uuid, p_class uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.enrollments e join public.classes c on c.id = e.class_id join public.students s on s.id = e.student_id
    where e.student_id = p_student and e.class_id = p_class and e.left_at is null and e.status = 'active' and c.status = 'active' and s.status = 'active'
      and e.starts_on <= app.today() and (e.expires_on is null or e.expires_on >= app.today())) $$;

/** Nhiệm vụ đang mở có bài này, ưu tiên hạn gần nhất và nhiệm vụ chưa nộp. */
create function app.open_assignment(p_student uuid, p_exercise text) returns uuid language sql stable security definer set search_path = '' as $$
  select a.id from public.assignments a
    join public.assignment_items i on i.assignment_id = a.id and i.exercise_id = p_exercise
    join public.assignment_recipients r on r.assignment_id = a.id and r.student_id = p_student and r.status = 'assigned'
    where a.status = 'open' and a.opens_at <= now() and (a.due_at is null or a.due_at >= now() or a.allow_late) and app.enrolled(p_student, a.class_id)
      and (a.max_attempts is null or a.max_attempts > (select count(*) from public.submissions s where s.assignment_id = a.id and s.student_id = p_student and s.exercise_id = p_exercise))
    order by exists (select 1 from public.submissions s where s.assignment_id = a.id and s.student_id = p_student and s.exercise_id = p_exercise), a.due_at nulls last, a.created_at limit 1 $$;

/** Quy tắc cấp quyền còn hiệu lực của học sinh cho một module (và một bài nếu có). */
create function app.rules_for(p_student uuid, p_module text, p_exercise text) returns table (mode text, class_id uuid) language sql stable security definer set search_path = '' as $$
  select r.mode, r.class_id from public.access_rules r
    where (r.student_id = p_student or (r.class_id is not null and app.enrolled(p_student, r.class_id)))
      and (r.expires_on is null or r.expires_on >= app.today())
      and (r.scope_type = 'all' or (r.scope_type = 'module' and r.scope_id = p_module) or (r.scope_type = 'exercise' and r.scope_id = p_exercise)
        or (r.scope_type = 'course' and r.scope_id = (select m.course_id from public.course_modules m where m.id = p_module))) $$;

create function app.can_access(p_student uuid, p_exercise text) returns boolean language plpgsql stable security definer set search_path = '' as $$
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

/** Đáp án của một bài đã được mở cho học sinh chưa: phải nộp rồi, và không nhiệm vụ nào còn giữ đáp án. */
create function app.released(p_student uuid, p_exercise text) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.submissions s where s.student_id = p_student and s.exercise_id = p_exercise and s.source = 'web')
    and not exists (select 1 from public.assignments a join public.assignment_items i on i.assignment_id = a.id and i.exercise_id = p_exercise
      join public.assignment_recipients r on r.assignment_id = a.id and r.student_id = p_student and r.status = 'assigned'
      where a.status = 'open' and not a.answers_opened
        and ((a.answers_release = 'manual') or (a.answers_release = 'after_due' and a.due_at > now()))) $$;

/** Tài liệu còn bị giữ đáp án bởi một bài BẤT KỲ có chứa nó (đề Full Test ghép từ các bài lẻ). */
create function app.doc_released(p_student uuid, p_path text) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from private.exercise_docs d where d.path = p_path and app.released(p_student, d.exercise_id))
    and not exists (select 1 from private.exercise_docs d join public.assignment_items i on i.exercise_id = d.exercise_id
      join public.assignments a on a.id = i.assignment_id join public.assignment_recipients r on r.assignment_id = a.id and r.student_id = p_student and r.status = 'assigned'
      where d.path = p_path and a.status = 'open' and a.opens_at <= now() and not a.answers_opened
        and (a.answers_release = 'manual' or (a.answers_release = 'after_due' and a.due_at > now()))) $$;

create function app.can_read_doc(p_path text) returns boolean language plpgsql stable security definer set search_path = '' as $$
declare d private.content_docs; st uuid;
begin
  if auth.uid() is null then return false; end if;
  select * into d from private.content_docs where path = p_path; if not found then return false; end if;
  if app.is_admin() or app.my_teacher() is not null then return true; end if;
  st := app.my_student(); if st is null then return false; end if;
  if exists (select 1 from private.exercise_docs e where e.path = p_path) then
    return exists (select 1 from private.exercise_docs e where e.path = p_path and app.can_access(st, e.exercise_id));
  end if;
  -- Tài liệu dùng chung của module (từ vựng, danh mục): cần quyền ở module hoặc một bài được giao trong module.
  return exists (select 1 from app.rules_for(st, d.module_id, null) r)
    or exists (select 1 from public.exercises x join public.assignment_items i on i.exercise_id = x.id join public.assignment_recipients r on r.assignment_id = i.assignment_id and r.student_id = st
      where x.module_id = d.module_id and app.open_assignment(st, x.id) is not null);
end $$;
/** Dùng cho policy của Storage: tên object = đường dẫn tệp trong repository. */
create function app.can_read_media(p_name text) returns boolean language sql stable security definer set search_path = '' as $$
  select app.can_read_doc(p_name) and (app.is_admin() or app.my_teacher() is not null or app.doc_released(app.my_student(), p_name)
    or not exists (select 1 from private.content_docs d where d.path = p_name and d.kind = 'key')) $$;

-- ===== RLS =====
do $$ declare t text; begin
  for t in select tablename from pg_tables where schemaname = 'public' and tablename in ('profiles','user_roles','teachers','students','student_notes','classes','class_teachers','enrollments','courses','course_modules','exercises','access_rules','activation_history','audit_logs','assignments','assignment_items','assignment_recipients','attempts','submissions','submission_details','score_history','client_state','rubrics','translation_responses','accepted_translations','writing_submissions','writing_reviews','grading_jobs','sync_jobs','documents','report_runs','notifications','settings','service_status')
  loop execute format('alter table public.%I enable row level security', t); execute format('revoke all on public.%I from anon, authenticated', t); execute format('grant select on public.%I to authenticated', t); execute format('grant all on public.%I to service_role', t); end loop;
  for t in select tablename from pg_tables where schemaname = 'private' loop execute format('alter table private.%I enable row level security', t); execute format('grant all on private.%I to service_role', t); end loop;
end $$;
grant usage on all sequences in schema app, public to service_role;
grant select on public.courses, public.course_modules, public.exercises to anon;

create policy r on public.profiles for select to authenticated using (id = (select auth.uid()) or (select app.is_admin()));
create policy r on public.user_roles for select to authenticated using (user_id = (select auth.uid()) or (select app.is_admin()));
create policy r on public.teachers for select to authenticated using (user_id = (select auth.uid()) or (select app.is_admin()));
create policy r on public.students for select to authenticated using (auth_user_id = (select auth.uid()) or app.sees_student(id));
create policy r on public.student_notes for select to authenticated using (app.sees_student(student_id));
create policy r on public.classes for select to authenticated using (app.sees_class(id) or app.in_class(id));
create policy r on public.class_teachers for select to authenticated using ((select app.is_admin()) or teacher_id = (select app.my_teacher()));
create policy r on public.enrollments for select to authenticated using (student_id = (select app.my_student()) or app.sees_class(class_id));
create policy r on public.courses for select to anon, authenticated using (status = 'open' or (select app.is_admin()));
create policy r on public.course_modules for select to anon, authenticated using (true);
create policy r on public.exercises for select to anon, authenticated using (active or (select app.is_admin()));
create policy r on public.access_rules for select to authenticated using ((class_id is not null and app.sees_class(class_id)) or (student_id is not null and app.sees_student(student_id)));
create policy r on public.activation_history for select to authenticated using ((select app.is_admin()));
create policy r on public.audit_logs for select to authenticated using ((select app.is_admin()));
create function app.is_recipient(p_assignment uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.assignment_recipients r where r.assignment_id = p_assignment and r.student_id = app.my_student()) $$;
create function app.staff_assignment(p_assignment uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.assignments a where a.id = p_assignment and app.sees_class(a.class_id)) $$;
create policy r on public.assignments for select to authenticated using (app.sees_class(class_id) or (opens_at <= now() and status <> 'archived' and app.is_recipient(id)));
create policy r on public.assignment_items for select to authenticated using (app.staff_assignment(assignment_id) or exists (select 1 from public.assignments a where a.id = assignment_id));
create policy r on public.assignment_recipients for select to authenticated using (student_id = (select app.my_student()) or app.staff_assignment(assignment_id));
create policy r on public.attempts for select to authenticated using (student_id = (select app.my_student()) or app.sees_class(class_id) or (select app.is_admin()));

/** Nhân sự được xem bài nộp: Admin, hoặc giáo viên của đúng lớp gắn với bài nộp và có quyền xem bài. */
create function app.staff_submission(p_id uuid, p_perm text) returns boolean language sql stable security definer set search_path = '' as $$
  select app.is_admin() or exists (select 1 from public.submissions s where s.id = p_id and app.can(s.class_id, p_perm)) $$;
create function app.own_submission(p_id uuid, p_statuses text[]) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.submissions s where s.id = p_id and s.student_id = app.my_student() and (p_statuses is null or s.status = any(p_statuses))) $$;
create policy r on public.submissions for select to authenticated using (student_id = (select app.my_student()) or (select app.is_admin()) or app.can(class_id, 'submissions'));
create policy r on public.submission_details for select to authenticated using (app.staff_submission(submission_id, 'submissions')
  or (app.own_submission(submission_id, null) and exists (select 1 from public.submissions s where s.id = submission_id and app.released(s.student_id, s.exercise_id))));
create policy r on public.score_history for select to authenticated using (app.staff_submission(submission_id, 'submissions'));
create policy r on public.client_state for select to authenticated using (user_id = (select auth.uid()));
create policy r on public.rubrics for select to authenticated using ((select app.is_admin()) or (select app.my_teacher()) is not null);
create policy r on public.translation_responses for select to authenticated using (app.staff_submission(submission_id, 'submissions') or app.own_submission(submission_id, array['RETURNED']));
create policy r on public.accepted_translations for select to authenticated using ((select app.is_admin()) or (select app.my_teacher()) is not null);
create policy r on public.writing_submissions for select to authenticated using (app.staff_submission(submission_id, 'submissions') or app.own_submission(submission_id, null));
create policy r on public.writing_reviews for select to authenticated using (app.staff_submission(submission_id, 'submissions') or (approved and app.own_submission(submission_id, array['RETURNED'])));
create policy r on public.grading_jobs for select to authenticated using (app.staff_submission(submission_id, 'submissions'));
create policy r on public.sync_jobs for select to authenticated using ((select app.is_admin()));
create policy r on public.documents for select to authenticated using ((select app.is_admin()) or (class_id is not null and app.can(class_id, 'export')));
create policy r on public.report_runs for select to authenticated using ((select app.is_admin()));
create policy r on public.notifications for select to authenticated using (user_id = (select auth.uid()));
create policy r on public.settings for select to authenticated using ((select app.is_admin()));
create policy r on public.service_status for select to authenticated using ((select app.is_admin()));
