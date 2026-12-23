-- LMS Học tiếng Anh cùng thầy Trần Bằng: bảng, khóa ngoại, ràng buộc, chỉ mục.
-- public  : bảng có RLS, trình duyệt chỉ ĐỌC trong phạm vi quyền; mọi thao tác ghi đi qua hàm RPC.
-- app     : hàm kiểm tra quyền (không lộ qua API).
-- private : mã băm, đáp án, token dịch vụ. Không vai trò nào của trình duyệt đọc được.
create extension if not exists pgcrypto with schema extensions;
create schema if not exists app;
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;
grant usage on schema app to anon, authenticated, service_role;
grant usage on schema private to service_role;

create sequence app.student_code_seq;
create sequence app.teacher_code_seq;

-- ===== Tài khoản =====
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default '' check (length(display_name) <= 120),
  email text,
  status text not null default 'active' check (status in ('active','locked')),
  last_seen_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table public.user_roles (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  role text not null check (role in ('admin','teacher')),
  granted_by uuid references public.profiles(id) on delete set null,
  granted_at timestamptz not null default now()
);
-- Toàn hệ thống chỉ có đúng một Admin.
create unique index only_one_admin on public.user_roles ((role)) where role = 'admin';

create table public.teachers (
  id uuid primary key default gen_random_uuid(),
  code text not null unique default 'GV' || lpad(nextval('app.teacher_code_seq')::text, 4, '0'),
  user_id uuid unique references public.profiles(id) on delete set null,
  full_name text not null check (length(full_name) between 1 and 120),
  invited_email text,
  permissions text[] not null default array['assignments','submissions','grade_translation','grade_writing','return','export','reports'],
  status text not null default 'active' check (status in ('active','locked')),
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table public.students (
  id uuid primary key default gen_random_uuid(),
  code text not null unique default 'HS' || lpad(nextval('app.student_code_seq')::text, 6, '0'),
  auth_user_id uuid unique references public.profiles(id) on delete set null,
  full_name text not null check (length(full_name) between 1 and 120),
  email text,
  status text not null default 'active' check (status in ('active','locked','archived')),
  level text not null default '',
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on public.students (lower(full_name));
-- Ghi chú nội bộ tách riêng để học sinh không đọc được.
create table public.student_notes (
  student_id uuid primary key references public.students(id) on delete cascade,
  note text not null default '', updated_by uuid references public.profiles(id) on delete set null, updated_at timestamptz not null default now()
);

-- ===== Lớp =====
create table public.classes (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(name) between 1 and 80),
  program text not null default '',
  starts_on date, ends_on date,
  status text not null default 'active' check (status in ('active','paused','ended','archived')),
  note text not null default '',
  sheet_name text not null default '', -- tên lớp trong Google Sheets cũ, để trống thì dùng tên lớp
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  check (ends_on is null or starts_on is null or ends_on >= starts_on)
);
create unique index classes_name_active on public.classes (lower(name)) where status <> 'archived';
create table public.class_teachers (
  class_id uuid not null references public.classes(id) on delete cascade,
  teacher_id uuid not null references public.teachers(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (class_id, teacher_id)
);
create index on public.class_teachers (teacher_id);
-- Một dòng cho mỗi lần học sinh ở một lớp. Rời lớp thì ghi left_at, không xóa dòng.
create table public.enrollments (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.students(id) on delete restrict,
  class_id uuid not null references public.classes(id) on delete restrict,
  status text not null default 'pending' check (status in ('pending','active','suspended','ended')),
  joined_at timestamptz not null default now(), left_at timestamptz,
  starts_on date not null default (now() at time zone 'Asia/Ho_Chi_Minh')::date,
  expires_on date,
  created_by uuid references public.profiles(id) on delete set null,
  updated_at timestamptz not null default now()
);
create unique index enrollments_current on public.enrollments (student_id, class_id) where left_at is null;
create index on public.enrollments (class_id);

-- ===== Khóa học và bài =====
create table public.courses (id text primary key, title text not null, ord int not null default 0, status text not null default 'open' check (status in ('open','hidden')));
create table public.course_modules (id text primary key, course_id text not null references public.courses(id), title text not null, ord int not null default 0);
create index on public.course_modules (course_id);
create table public.exercises (
  id text primary key, module_id text not null references public.course_modules(id), title text not null, ord int not null default 0,
  kind text not null check (kind in ('lesson','toeic','listening','listening_full','reading','reading_full','writing','nghe')),
  question_count int not null default 0, url text not null, version text not null default '1', active boolean not null default true
);
create index on public.exercises (module_id, ord);
create table public.access_rules (
  id uuid primary key default gen_random_uuid(),
  class_id uuid references public.classes(id) on delete cascade,
  student_id uuid references public.students(id) on delete cascade,
  scope_type text not null check (scope_type in ('all','course','module','exercise')),
  scope_id text not null default '',
  mode text not null default 'open' check (mode in ('open','progressive','assigned')),
  expires_on date,
  created_by uuid references public.profiles(id) on delete set null, created_at timestamptz not null default now(),
  check (num_nonnulls(class_id, student_id) = 1)
);
create unique index access_rules_uniq on public.access_rules (coalesce(class_id, student_id), scope_type, scope_id);
create index on public.access_rules (class_id);
create index on public.access_rules (student_id);

-- Nội dung được bảo vệ. body_locked: bản đã bỏ đáp án; body: bản đầy đủ. Chỉ hàm máy chủ đọc.
create table private.content_docs (
  path text primary key, module_id text not null references public.course_modules(id),
  kind text not null check (kind in ('exam','key','study','media')),
  body jsonb, body_locked jsonb, sha256 text not null, bytes bigint not null default 0, updated_at timestamptz not null default now()
);
create table private.exercise_docs (
  exercise_id text not null references public.exercises(id) on delete cascade,
  path text not null references private.content_docs(path) on delete cascade,
  role text not null default 'doc', ord int not null default 0,
  primary key (exercise_id, path)
);
create index on private.exercise_docs (path);
-- Đáp án khóa theo buổi (nhập từ CSV của giáo viên, không có trong repository).
create table private.lesson_keys (
  exercise_id text not null references public.exercises(id) on delete cascade, question_id text not null,
  accepted jsonb not null, mode text not null default '', correct_text text not null default '', explanation text not null default '', note text not null default '',
  primary key (exercise_id, question_id)
);
create table private.content_log (user_id uuid not null, path text not null, at timestamptz not null default now());
create index on private.content_log (user_id, at);

-- ===== Mã kích hoạt =====
create table private.access_codes (
  id uuid primary key default gen_random_uuid(),
  code_hash bytea not null unique, hint text not null,
  kind text not null default 'student' check (kind in ('student','teacher')),
  student_id uuid references public.students(id) on delete cascade,
  teacher_id uuid references public.teachers(id) on delete cascade,
  grants jsonb not null default '[]',
  intended_email text,
  activation_deadline timestamptz,
  created_by uuid, created_at timestamptz not null default now(),
  activated_by uuid, activated_at timestamptz, revoked_by uuid, revoked_at timestamptz,
  check (num_nonnulls(student_id, teacher_id) = 1), check (activated_at is null or revoked_at is null)
);
create index on private.access_codes (student_id);
create table private.activation_failures (user_id uuid not null, at timestamptz not null default now());
create index on private.activation_failures (user_id, at);
create table public.activation_history (
  id bigint generated always as identity primary key,
  student_id uuid references public.students(id) on delete cascade,
  user_id uuid, action text not null, detail jsonb not null default '{}', at timestamptz not null default now()
);
create index on public.activation_history (student_id);

create table public.audit_logs (
  id bigint generated always as identity primary key, actor uuid, action text not null, target text not null default '', detail jsonb not null default '{}', at timestamptz not null default now()
);
create index on public.audit_logs (at desc);

-- ===== Giao bài =====
create table public.assignments (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references public.classes(id) on delete restrict,
  title text not null check (length(title) between 1 and 200), note text not null default '',
  opens_at timestamptz not null default now(), due_at timestamptz,
  allow_late boolean not null default true, max_attempts int check (max_attempts between 1 and 50),
  time_limit_min int check (time_limit_min between 1 and 300),
  score_policy text not null default 'best' check (score_policy in ('first','best','latest','average')),
  answers_release text not null default 'after_submit' check (answers_release in ('after_submit','after_due','manual')),
  answers_opened boolean not null default false,
  mode text not null default 'practice' check (mode in ('practice','mock')),
  status text not null default 'open' check (status in ('open','closed','archived')),
  created_by uuid references public.profiles(id) on delete set null, created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  check (due_at is null or due_at > opens_at),
  check (answers_release <> 'after_due' or due_at is not null)
);
create index on public.assignments (class_id);
create table public.assignment_items (
  assignment_id uuid not null references public.assignments(id) on delete cascade,
  exercise_id text not null references public.exercises(id), ord int not null default 0,
  primary key (assignment_id, exercise_id)
);
create index on public.assignment_items (exercise_id);
-- Danh sách người nhận được chụp lại lúc giao để đối chiếu chính xác ai chưa nộp.
create table public.assignment_recipients (
  assignment_id uuid not null references public.assignments(id) on delete cascade,
  student_id uuid not null references public.students(id) on delete cascade,
  status text not null default 'assigned' check (status in ('assigned','excused')),
  assigned_at timestamptz not null default now(),
  primary key (assignment_id, student_id)
);
create index on public.assignment_recipients (student_id);

-- ===== Lượt làm và bài nộp =====
create table public.attempts (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.students(id) on delete restrict,
  user_id uuid not null, class_id uuid references public.classes(id) on delete set null,
  exercise_id text not null references public.exercises(id), assignment_id uuid references public.assignments(id) on delete set null,
  status text not null default 'IN_PROGRESS' check (status in ('IN_PROGRESS','PENDING_SUBMISSION','SUBMITTED','ABANDONED')),
  answered int not null default 0, total int not null default 0,
  started_at timestamptz not null default now(), last_seen_at timestamptz not null default now(), submitted_at timestamptz
);
create unique index attempts_open on public.attempts (student_id, exercise_id) where status in ('IN_PROGRESS','PENDING_SUBMISSION');
create index on public.attempts (last_seen_at desc);
create index on public.attempts (class_id);

create table public.submissions (
  id uuid primary key default gen_random_uuid(),
  client_id text not null check (length(client_id) between 6 and 80),
  attempt_id uuid references public.attempts(id) on delete set null,
  student_id uuid not null references public.students(id) on delete restrict, user_id uuid,
  class_id uuid references public.classes(id) on delete set null,
  assignment_id uuid references public.assignments(id) on delete set null,
  exercise_id text references public.exercises(id), exercise_version text not null default '',
  mode text not null default 'practice', attempt_no int not null default 1,
  started_at timestamptz, submitted_at timestamptz not null default now(), duration_seconds int not null default 0, late boolean not null default false,
  status text not null check (status in ('AUTO_GRADED','PENDING_REVIEW','AI_DRAFT_READY','APPROVED','RETURNED')),
  correct numeric, total int, score numeric, scale text not null default 'count' check (scale in ('count','band','ten')), band numeric,
  wrong_count int not null default 0, blank_count int not null default 0, translation_count int not null default 0,
  source text not null default 'web' check (source in ('web','legacy_import')), legacy jsonb,
  graded_at timestamptz, returned_at timestamptz, approved_by uuid,
  created_at timestamptz not null default now(),
  unique (student_id, client_id)
);
create index on public.submissions (class_id, submitted_at desc);
create index on public.submissions (exercise_id);
create index on public.submissions (assignment_id);
create index on public.submissions (submitted_at desc);
create table public.submission_details (
  submission_id uuid primary key references public.submissions(id) on delete cascade,
  answers jsonb not null default '{}', result jsonb not null default '{}', wrong jsonb not null default '[]', blank jsonb not null default '[]'
);
create table public.score_history (
  id bigint generated always as identity primary key, submission_id uuid not null references public.submissions(id) on delete cascade,
  old_score numeric, new_score numeric, reason text not null default '', actor uuid, at timestamptz not null default now()
);
create index on public.score_history (submission_id);
-- Bản nháp, highlight, ghi chú, tiến độ từ vựng… của các module cũ, theo tài khoản. version chống ghi đè giữa hai thiết bị.
create table public.client_state (
  user_id uuid not null references public.profiles(id) on delete cascade, key text not null check (length(key) <= 300),
  value text, version bigint not null default 1, updated_at timestamptz not null default now(),
  primary key (user_id, key), check (value is null or length(value) <= 1000000)
);
create index on public.client_state (user_id, updated_at);

-- ===== Bài dịch =====
create table public.rubrics (
  id uuid primary key default gen_random_uuid(), kind text not null check (kind in ('translation','writing_task1','writing_task2')),
  version int not null, title text not null, body text not null, active boolean not null default false,
  created_by uuid, created_at timestamptz not null default now(), unique (kind, version)
);
create unique index rubrics_active on public.rubrics (kind) where active;
create table public.translation_responses (
  id uuid primary key default gen_random_uuid(),
  submission_id uuid not null references public.submissions(id) on delete cascade,
  question_id text not null, number int, source_vi text not null, reference jsonb not null default '[]', student_answer text not null,
  status text not null default 'pending' check (status in ('pending','ai_draft','needs_review','approved')),
  ai_score numeric check (ai_score between 0 and 1), ai_feedback text, corrected text, error_categories text[] not null default '{}', review_reason text, rubric_version int,
  teacher_score numeric check (teacher_score between 0 and 1), teacher_feedback text, graded_by text, reviewed_by uuid, reviewed_at timestamptz,
  updated_at timestamptz not null default now(), unique (submission_id, question_id)
);
create index on public.translation_responses (status);
create index on public.translation_responses (question_id);
create table public.accepted_translations (
  id uuid primary key default gen_random_uuid(), exercise_id text not null references public.exercises(id), question_id text not null,
  exercise_version text not null default '', grammar_target text not null default '', answer text not null, answer_norm text not null,
  approved_by uuid, approved_at timestamptz not null default now(), unique (exercise_id, question_id, answer_norm)
);

-- ===== Writing =====
create table public.writing_submissions (
  submission_id uuid primary key references public.submissions(id) on delete cascade,
  task text not null check (task in ('task-1','task-2')), prompt text not null, image_path text, essay text not null, word_count int not null,
  status text not null default 'waiting' check (status in ('waiting','processing','ai_draft','needs_review','approved','returned','failed')),
  document_version int not null default 0, document_stale boolean not null default true, updated_at timestamptz not null default now()
);
create table public.writing_reviews (
  id uuid primary key default gen_random_uuid(), submission_id uuid not null references public.writing_submissions(submission_id) on delete cascade,
  version int not null, source text not null check (source in ('ai','teacher')), content jsonb not null, rubric_version int,
  approved boolean not null default false, created_by uuid, created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique (submission_id, version)
);

-- ===== Hàng chờ, đồng bộ, tài liệu =====
create table public.grading_jobs (
  id uuid primary key default gen_random_uuid(), type text not null check (type in ('translation','writing_task1','writing_task2')),
  submission_id uuid not null references public.submissions(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending','processing','draft_ready','needs_review','approved','returned','failed','retry_scheduled')),
  provider text, rubric_version int, prompt_version text, retry_count int not null default 0, error text, lock_id uuid, locked_until timestamptz, run_after timestamptz not null default now(),
  created_at timestamptz not null default now(), started_at timestamptz, finished_at timestamptz
);
create unique index grading_jobs_live on public.grading_jobs (type, submission_id) where status in ('pending','processing','retry_scheduled');
create index on public.grading_jobs (status, run_after);
create index on public.grading_jobs (submission_id);
create table public.sync_jobs (
  id uuid primary key default gen_random_uuid(), submission_id uuid not null unique references public.submissions(id) on delete cascade,
  payload jsonb not null, status text not null default 'pending' check (status in ('pending','sending','sent','failed','off')),
  tries int not null default 0, last_error text, run_after timestamptz not null default now(), sent_at timestamptz, created_at timestamptz not null default now()
);
create index on public.sync_jobs (status, run_after);
create table public.documents (
  id uuid primary key default gen_random_uuid(), kind text not null check (kind in ('writing_docx','class_pdf','student_pdf','xlsx')),
  class_id uuid references public.classes(id) on delete set null, student_id uuid references public.students(id) on delete set null,
  submission_id uuid references public.submissions(id) on delete cascade, version int not null default 1, file_name text not null, drive_id text, storage_path text,
  created_by uuid, created_at timestamptz not null default now()
);
create index on public.documents (submission_id);
create table public.report_runs (
  id uuid primary key default gen_random_uuid(), kind text not null check (kind in ('daily','weekly')), period text not null, status text not null, detail jsonb not null default '{}',
  at timestamptz not null default now(), unique (kind, period)
);
create table public.notifications (
  id uuid primary key default gen_random_uuid(), user_id uuid not null references public.profiles(id) on delete cascade,
  title text not null, body text not null default '', link text not null default '', read_at timestamptz, created_at timestamptz not null default now()
);
create index on public.notifications (user_id, created_at desc);
create table public.settings (key text primary key, value jsonb not null, updated_by uuid, updated_at timestamptz not null default now());
create table public.service_status (service text primary key, status text not null, detail text not null default '', checked_at timestamptz not null default now());
create table private.service_tokens (
  id uuid primary key default gen_random_uuid(), name text not null, token_hash bytea not null unique, scopes text[] not null,
  created_by uuid, created_at timestamptz not null default now(), last_used_at timestamptz, expires_at timestamptz, revoked_at timestamptz
);
