-- Gỡ khóa ôn thi vào 10 khỏi database: trả ba hàm dùng chung về bản cũ, bỏ mọi hàm hp10, ẩn đề.
-- GIỮ NGUYÊN lớp, học sinh, mã, bài đã nộp, đề và các bảng private.hp10_*. Không phải migration: chỉ chạy tay trong SQL Editor khi cần.
-- Trước khi chạy: revert pull request để website không còn gọi các hàm hp10_*.
begin;
update public.exercises set active = false where kind = 'hp10';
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
create or replace function app.released(p_student uuid, p_exercise text) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.submissions s where s.student_id = p_student and s.exercise_id = p_exercise and s.source = 'web')
    and not exists (select 1 from public.assignments a join public.assignment_items i on i.assignment_id = a.id and i.exercise_id = p_exercise
      join public.assignment_recipients r on r.assignment_id = a.id and r.student_id = p_student and r.status = 'assigned'
      where a.status = 'open' and not a.answers_opened
        and ((a.answers_release = 'manual') or (a.answers_release = 'after_due' and a.due_at > now()))) $$;
create or replace function app.report_data(p_from timestamptz, p_to timestamptz, p_class uuid) returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('class_id', c.id, 'class_name', c.name,
    'size', (select count(*) from public.enrollments e where e.class_id = c.id and e.left_at is null and e.status in ('active','pending')),
    'students', (select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'code', s.code, 'name', s.full_name) order by s.full_name), '[]') from public.enrollments e join public.students s on s.id = e.student_id where e.class_id = c.id and e.left_at is null and e.status in ('active','pending')),
    'submissions', (select coalesce(jsonb_agg(jsonb_build_object('student_id', b.student_id, 'student_code', s.code, 'student_name', s.full_name, 'exercise', x.title, 'exercise_id', b.exercise_id, 'attempt_no', b.attempt_no, 'correct', b.correct, 'total', b.total, 'score', b.score, 'scale', b.scale, 'band', b.band, 'late', b.late, 'status', b.status, 'submitted_at', b.submitted_at, 'wrong', d.wrong, 'blank', d.blank) order by s.full_name, b.submitted_at), '[]')
      from public.submissions b join public.students s on s.id = b.student_id left join public.exercises x on x.id = b.exercise_id left join public.submission_details d on d.submission_id = b.id where b.class_id = c.id and b.submitted_at >= p_from and b.submitted_at < p_to and x.kind is distinct from 'writing'),
    'missing', (select coalesce(jsonb_agg(jsonb_build_object('assignment', a.title, 'due_at', a.due_at, 'student_name', r.student_name, 'student_code', r.student_code, 'exercise', r.exercise_title, 'status', r.status) order by r.student_name), '[]')
      from public.assignments a cross join lateral app.assignment_rows(a.id) r join public.exercises x on x.id = r.exercise_id where a.class_id = c.id and a.status <> 'archived' and r.status in ('missing','in_progress') and x.kind <> 'writing' and a.opens_at < p_to and coalesce(a.due_at, p_to) >= p_from)) order by c.name), '[]')
  from public.classes c where c.status = 'active' and (p_class is null or c.id = p_class) $$;
drop trigger if exists hp10_no_sheet on public.sync_jobs;
do $$ declare f regprocedure; begin
  for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where (n.nspname = 'public' and (p.proname like 'hp10\_%' or p.proname like 'svc\_hp10\_%')) or (n.nspname = 'app' and p.proname like 'hp10\_%') loop execute 'drop function if exists ' || f || ' cascade'; end loop;
end $$;
commit;
