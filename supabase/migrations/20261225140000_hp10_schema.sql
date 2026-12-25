-- Khóa Tiếng Anh ôn thi vào 10 Hải Phòng (hai bộ A và B, 90 đề). Dùng lại học sinh, lớp, quyền, bài giao, lượt làm và bài nộp của LMS.
-- Chỉ thêm bảng mới và vài nhánh riêng cho kind = 'hp10'. Không đổi, không xóa dữ liệu của khóa khác.
-- Đề, đáp án và bài đang làm nằm ở schema private: trình duyệt chỉ nhận qua hàm có kiểm tra quyền.
alter table public.exercises drop constraint exercises_kind_check;
alter table public.exercises add constraint exercises_kind_check check (kind in ('lesson','toeic','listening','listening_full','reading','reading_full','writing','nghe','hp10'));
-- Mã nội bộ của lớp. Lớp chung của khóa này là lớp có code = 'VAO10_HP'.
alter table public.classes add column code text check (code ~ '^[A-Z0-9_]{3,30}$');
create unique index classes_code on public.classes (code) where code is not null;

insert into public.courses (id, title, ord) values ('vao10', 'Ôn thi Tiếng Anh vào 10 Hải Phòng', 6) on conflict (id) do nothing;
insert into public.course_modules (id, course_id, title, ord) values ('vao10', 'vao10', 'Luyện đề vào 10', 30) on conflict (id) do nothing;

create table private.hp10_exams (
  exercise_id text primary key references public.exercises(id), set_code text not null check (set_code in ('A','B')),
  number int not null check (number > 0), display int not null unique, version int not null,
  opened boolean not null default false, valid boolean not null default false, problems jsonb not null default '[]',
  reviewed_by uuid references public.profiles(id) on delete set null, reviewed_at timestamptz, unique (set_code, number)
);
-- Mỗi lần nhập hoặc sửa là một phiên bản mới. Bài đã làm luôn chấm và xem lại theo phiên bản lúc bắt đầu.
create table private.hp10_versions (
  exercise_id text not null references private.hp10_exams(exercise_id) deferrable initially deferred, version int not null,
  content jsonb not null, key jsonb not null, sha256 text not null default '', origin text not null check (origin in ('import','admin','review')),
  note text not null default '', created_by uuid references public.profiles(id) on delete set null, created_at timestamptz not null default now(),
  primary key (exercise_id, version)
);
-- Chỉ mục câu của phiên bản hiện tại. Không chép nội dung câu. lot: lượt luyện chuyên đề, null là câu chưa được dùng.
create table private.hp10_questions (
  id text primary key, exercise_id text not null references private.hp10_exams(exercise_id) on delete cascade,
  type text not null, number int not null, clean boolean not null, dup text not null, lot int
);
create index on private.hp10_questions (type, lot);
create index on private.hp10_questions (exercise_id);
create table private.hp10_matches (question_id text not null, other_id text not null, primary key (question_id, other_id));
create table private.hp10_staging (batch uuid not null, exercise_id text not null, payload jsonb not null, at timestamptz not null default now(), primary key (batch, exercise_id));

-- Một lượt thi (exam) hoặc một lượt luyện chuyên đề (practice). Điểm luyện chỉ nằm ở đây, không vào bảng bài nộp.
create table private.hp10_sessions (
  id uuid primary key default gen_random_uuid(), kind text not null check (kind in ('exam','practice')),
  student_id uuid not null references public.students(id) on delete restrict, user_id uuid not null, class_id uuid references public.classes(id) on delete set null,
  exercise_id text references private.hp10_exams(exercise_id), attempt_id uuid unique references public.attempts(id) on delete set null,
  type text, lot int, filter text, question_ids text[] not null, versions jsonb not null,
  answers jsonb not null default '{}', ui jsonb not null default '{}',
  started_at timestamptz not null default now(), deadline timestamptz, saved_at timestamptz not null default now(), submitted_at timestamptz,
  correct int, total int not null, submission_id uuid unique references public.submissions(id) on delete set null,
  check ((kind = 'exam') = (exercise_id is not null)), check ((kind = 'exam') = (deadline is not null)), check ((kind = 'practice') = (type is not null))
);
create unique index hp10_one_exam on private.hp10_sessions (student_id) where kind = 'exam' and submitted_at is null;
create unique index hp10_one_run on private.hp10_sessions (student_id, type, filter, lot) nulls not distinct where kind = 'practice' and submitted_at is null;
create index on private.hp10_sessions (student_id, kind, submitted_at);
create index on private.hp10_sessions (class_id);
create table private.hp10_progress (
  student_id uuid not null references public.students(id) on delete cascade, question_id text not null, correct boolean not null, tries int not null default 1, at timestamptz not null default now(),
  primary key (student_id, question_id)
);
do $$ declare t text; begin
  for t in select tablename from pg_tables where schemaname = 'private' and tablename like 'hp10\_%' loop
    execute format('alter table private.%I enable row level security', t); execute format('revoke all on private.%I from public, anon, authenticated', t); execute format('grant all on private.%I to service_role', t); end loop; end $$;

-- ===== Quyền =====
create function app.hp10_class() returns uuid language sql stable security definer set search_path = '' as $$ select id from public.classes where code = 'VAO10_HP' $$;
/** Học sinh còn hiệu lực trong lớp chung. Kiểm tra lại ở mọi lần gọi, không chỉ lúc nhập mã. */
create function app.hp10_member(p_student uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select p_student is not null and app.enrolled(p_student, app.hp10_class()) $$;
/** Đang trong giờ thi. Khi đó không hàm nào được trả đáp án cho học sinh này. */
create function app.hp10_busy(p_student uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from private.hp10_sessions where student_id = p_student and kind = 'exam' and submitted_at is null and deadline + interval '10 seconds' > now()) $$;

-- Thêm một điều kiện riêng cho hp10, phần còn lại giữ nguyên.
create or replace function app.can_access(p_student uuid, p_exercise text) returns boolean language plpgsql stable security definer set search_path = '' as $$
declare x public.exercises; prev text;
begin
  if p_student is null or not exists (select 1 from public.students s left join public.profiles p on p.id = s.auth_user_id where s.id = p_student and s.status = 'active' and p.status = 'active') then return false; end if;
  select * into x from public.exercises where id = p_exercise and active; if not found then return false; end if;
  if x.kind = 'hp10' and not app.hp10_member(p_student) then return false; end if;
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
        and ((a.answers_release = 'manual') or (a.answers_release = 'after_due' and a.due_at > now())))
    and not (exists (select 1 from public.exercises x where x.id = p_exercise and x.kind = 'hp10') and app.hp10_busy(p_student)) $$;

-- ===== Không gửi gì của khóa này sang Google =====
create function app.hp10_no_sheet() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.submissions s join public.exercises x on x.id = s.exercise_id where s.id = new.submission_id and x.kind = 'hp10') then return null; end if;
  return new;
end $$;
create trigger hp10_no_sheet before insert on public.sync_jobs for each row execute function app.hp10_no_sheet();
-- p_class null chỉ dùng cho báo cáo tự động mà Apps Script đọc: bỏ lớp và bài của khóa này. Trang báo cáo lớp (có p_class) vẫn thấy đủ.
create or replace function app.report_data(p_from timestamptz, p_to timestamptz, p_class uuid) returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('class_id', c.id, 'class_name', c.name,
    'size', (select count(*) from public.enrollments e where e.class_id = c.id and e.left_at is null and e.status in ('active','pending')),
    'students', (select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'code', s.code, 'name', s.full_name) order by s.full_name), '[]') from public.enrollments e join public.students s on s.id = e.student_id where e.class_id = c.id and e.left_at is null and e.status in ('active','pending')),
    'submissions', (select coalesce(jsonb_agg(jsonb_build_object('student_id', b.student_id, 'student_code', s.code, 'student_name', s.full_name, 'exercise', x.title, 'exercise_id', b.exercise_id, 'attempt_no', b.attempt_no, 'correct', b.correct, 'total', b.total, 'score', b.score, 'scale', b.scale, 'band', b.band, 'late', b.late, 'status', b.status, 'submitted_at', b.submitted_at, 'wrong', d.wrong, 'blank', d.blank) order by s.full_name, b.submitted_at), '[]')
      from public.submissions b join public.students s on s.id = b.student_id left join public.exercises x on x.id = b.exercise_id left join public.submission_details d on d.submission_id = b.id where b.class_id = c.id and b.submitted_at >= p_from and b.submitted_at < p_to and x.kind is distinct from 'writing' and (p_class is not null or x.kind is distinct from 'hp10')),
    'missing', (select coalesce(jsonb_agg(jsonb_build_object('assignment', a.title, 'due_at', a.due_at, 'student_name', r.student_name, 'student_code', r.student_code, 'exercise', r.exercise_title, 'status', r.status) order by r.student_name), '[]')
      from public.assignments a cross join lateral app.assignment_rows(a.id) r join public.exercises x on x.id = r.exercise_id where a.class_id = c.id and a.status <> 'archived' and r.status in ('missing','in_progress') and x.kind <> 'writing' and (p_class is not null or x.kind <> 'hp10') and a.opens_at < p_to and coalesce(a.due_at, p_to) >= p_from)) order by c.name), '[]')
  from public.classes c where c.status = 'active' and (p_class is null or c.id = p_class) and (p_class is not null or c.code is distinct from 'VAO10_HP') $$;
