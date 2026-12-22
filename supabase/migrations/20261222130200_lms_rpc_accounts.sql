-- Tài khoản, mã kích hoạt, học sinh, giáo viên, lớp, quyền truy cập.
create function app.audit(p_action text, p_target text default '', p_detail jsonb default '{}') returns void language sql security definer set search_path = '' as $$
  insert into public.audit_logs (actor, action, target, detail) values (auth.uid(), p_action, coalesce(p_target, ''), coalesce(p_detail, '{}')) $$;
create function app.fail(p_msg text) returns void language plpgsql set search_path = '' as $$ begin raise exception '%', p_msg using errcode = 'P0001'; end $$;
create function app.need(p_ok boolean, p_msg text default 'Bạn không có quyền thực hiện thao tác này.') returns void language plpgsql set search_path = '' as $$
begin if p_ok is not true then raise exception '%', p_msg using errcode = '42501'; end if; end $$;

create function app.on_auth_user() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, display_name, email) values (new.id, left(coalesce(new.raw_user_meta_data->>'full_name', new.raw_user_meta_data->>'name', ''), 120), new.email)
  on conflict (id) do update set email = excluded.email, updated_at = now();
  return new;
end $$;
create trigger lms_auth_user after insert or update of email on auth.users for each row execute function app.on_auth_user();

create function public.me() returns jsonb language plpgsql security definer set search_path = '' as $$
declare u uuid := auth.uid(); p public.profiles; s public.students; t public.teachers; r text; mfa boolean := coalesce(app.setting('require_admin_mfa')::boolean, false);
begin
  if u is null then return null; end if;
  update public.profiles set last_seen_at = now() where id = u and (last_seen_at is null or last_seen_at < now() - interval '1 minute');
  select * into p from public.profiles where id = u; if not found then return null; end if;
  select role into r from public.user_roles where user_id = u;
  select * into s from public.students where auth_user_id = u;
  select * into t from public.teachers where user_id = u;
  return jsonb_build_object('id', u, 'name', p.display_name, 'email', p.email, 'status', p.status, 'role', r,
    'admin', app.is_admin(), 'needs_mfa', r = 'admin' and mfa and coalesce(auth.jwt()->>'aal','') <> 'aal2',
    'teacher', case when app.my_teacher() is not null then jsonb_build_object('id', t.id, 'code', t.code, 'name', t.full_name, 'permissions', t.permissions) end,
    'student', case when s.id is not null then jsonb_build_object('id', s.id, 'code', s.code, 'name', s.full_name, 'status', s.status, 'active', app.my_student() is not null,
      'classes', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name, 'program', c.program, 'status', e.status, 'expires_on', e.expires_on, 'joined_at', e.joined_at, 'ok', app.enrolled(s.id, c.id)) order by e.joined_at desc)
        from public.enrollments e join public.classes c on c.id = e.class_id where e.student_id = s.id and e.left_at is null), '[]')) end);
end $$;
create function public.update_my_name(p_name text) returns void language plpgsql security definer set search_path = '' as $$
begin perform app.need(auth.uid() is not null); perform app.need(length(btrim(p_name)) between 1 and 120, 'Tên cần từ 1 đến 120 ký tự.');
  update public.profiles set display_name = btrim(p_name), updated_at = now() where id = auth.uid(); end $$;

-- ===== Admin duy nhất: chạy bằng SQL Editor hoặc service role, không có đường gọi từ trình duyệt =====
create function private.bootstrap_admin(p_user uuid, p_email text) returns text language plpgsql security definer set search_path = '' as $$
declare u record; cur uuid;
begin
  select * into u from auth.users where id = p_user; if not found then raise exception 'Không có tài khoản với UUID này.'; end if;
  if lower(u.email) is distinct from lower(btrim(p_email)) then raise exception 'Email không khớp với UUID. Không cấp quyền.'; end if;
  if u.email_confirmed_at is null then raise exception 'Email chưa được xác minh.'; end if;
  if not exists (select 1 from auth.identities i where i.user_id = p_user and i.provider = 'google' and lower(i.identity_data->>'email') = lower(btrim(p_email))) then raise exception 'Tài khoản chưa đăng nhập bằng Google với email này.'; end if;
  select user_id into cur from public.user_roles where role = 'admin';
  if cur = p_user then return 'Tài khoản này đã là Admin.'; end if;
  if cur is not null then raise exception 'Hệ thống đã có Admin. Dùng private.transfer_admin để chuyển quyền.'; end if;
  insert into public.user_roles (user_id, role) values (p_user, 'admin') on conflict (user_id) do update set role = 'admin';
  insert into public.audit_logs (actor, action, target) values (p_user, 'admin.bootstrap', p_user::text);
  return 'Đã cấp quyền Admin.';
end $$;
/** Khôi phục khi mất tài khoản cũ. Vẫn kiểm tra tài khoản mới như lúc cấp lần đầu. */
create function private.transfer_admin(p_from uuid, p_to uuid, p_to_email text) returns text language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.user_roles where role = 'admin' and user_id = p_from) then raise exception 'UUID Admin hiện tại không đúng.'; end if;
  delete from public.user_roles where user_id = p_from;
  perform private.bootstrap_admin(p_to, p_to_email);
  insert into public.audit_logs (actor, action, target, detail) values (null, 'admin.transfer', p_to::text, jsonb_build_object('from', p_from));
  return 'Đã chuyển quyền Admin.';
end $$;
revoke all on all functions in schema private from public, anon, authenticated;

-- ===== Mã kích hoạt =====
create function private.norm_code(p text) returns text language sql immutable set search_path = '' as $$
  select case when length(x) = 18 and x like 'TB%' then substr(x, 3) else x end from (select regexp_replace(upper(coalesce(p, '')), '[^A-Z0-9]', '', 'g') x) q $$;
create function private.new_code() returns text language plpgsql volatile set search_path = '' as $$
declare b bytea := extensions.gen_random_bytes(16); a constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; o text := '';
begin for i in 0..15 loop if i % 4 = 0 then o := o || '-'; end if; o := o || substr(a, (get_byte(b, i) & 31) + 1, 1); end loop; return 'TB' || o; end $$;
create function private.hash_code(p text) returns bytea language sql immutable set search_path = '' as $$ select extensions.digest(private.norm_code(p), 'sha256') $$;

create function app.grants_ok(p_grants jsonb, p_perm text) returns boolean language sql stable security definer set search_path = '' as $$
  select app.is_admin() or (jsonb_array_length(p_grants) > 0 and not exists (select 1 from jsonb_array_elements(p_grants) g where app.can((g->>'class_id')::uuid, p_perm) is not true)) $$;

/** Tạo mã cho học sinh. Mã gốc chỉ trả về đúng một lần tại đây; cơ sở dữ liệu chỉ lưu mã băm. */
create function app.issue_code(p_student uuid, p_teacher uuid, p_grants jsonb, p_deadline timestamptz, p_email text) returns jsonb language plpgsql security definer set search_path = '' as $$
declare raw text; cid uuid; g jsonb;
begin
  update private.access_codes set revoked_at = now(), revoked_by = auth.uid()
    where activated_at is null and revoked_at is null and ((p_student is not null and student_id = p_student) or (p_teacher is not null and teacher_id = p_teacher));
  raw := private.new_code();
  insert into private.access_codes (code_hash, hint, kind, student_id, teacher_id, grants, intended_email, activation_deadline, created_by)
    values (private.hash_code(raw), 'TB-****-****-****-' || right(raw, 4), case when p_student is null then 'teacher' else 'student' end, p_student, p_teacher, coalesce(p_grants, '[]'), nullif(lower(btrim(p_email)), ''), p_deadline, auth.uid()) returning id into cid;
  if p_student is not null then
    for g in select * from jsonb_array_elements(coalesce(p_grants, '[]')) loop
      insert into public.enrollments (student_id, class_id, status, expires_on, created_by) values (p_student, (g->>'class_id')::uuid, 'pending', (g->>'expires_on')::date, auth.uid())
        on conflict (student_id, class_id) where left_at is null do nothing;
    end loop;
    insert into public.activation_history (student_id, action, detail) values (p_student, 'code_created', jsonb_build_object('code_id', cid));
  end if;
  perform app.audit('code.create', cid::text, jsonb_build_object('student', p_student, 'teacher', p_teacher));
  return jsonb_build_object('id', cid, 'code', raw);
end $$;
/** grants: [{class_id, expires_on?, days?, scopes?:[{scope_type,scope_id,mode}]}] */
create function public.create_code(p_student uuid, p_grants jsonb, p_deadline timestamptz default null, p_email text default null) returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  perform app.need(app.grants_ok(p_grants, 'codes') and (app.is_admin() or app.sees_student(p_student) or not exists (select 1 from public.enrollments where student_id = p_student)));
  perform app.need(p_deadline is null or p_deadline > now(), 'Hạn kích hoạt phải ở tương lai.');
  perform app.need(jsonb_array_length(p_grants) > 0, 'Cần chọn ít nhất một lớp.');
  return app.issue_code(p_student, null, p_grants, p_deadline, p_email);
end $$;
create function public.revoke_code(p_id uuid) returns void language plpgsql security definer set search_path = '' as $$
declare c private.access_codes;
begin
  select * into c from private.access_codes where id = p_id for update; perform app.need(found and (app.is_admin() or (c.student_id is not null and app.grants_ok(c.grants, 'codes'))));
  perform app.need(c.activated_at is null, 'Mã đã được dùng, không thể thu hồi. Hãy khóa học sinh nếu cần.');
  update private.access_codes set revoked_at = coalesce(revoked_at, now()), revoked_by = auth.uid() where id = p_id; perform app.audit('code.revoke', p_id::text);
end $$;
/** Cấp lại: thu hồi mã cũ chưa dùng và sinh mã mới với cùng quyền. Không thể xem lại mã cũ. */
create function public.regenerate_code(p_id uuid, p_deadline timestamptz default null) returns jsonb language plpgsql security definer set search_path = '' as $$
declare c private.access_codes;
begin
  select * into c from private.access_codes where id = p_id for update; perform app.need(found and (app.is_admin() or (c.student_id is not null and app.grants_ok(c.grants, 'codes'))));
  perform app.need(c.activated_at is null, 'Mã đã được dùng.');
  return app.issue_code(c.student_id, c.teacher_id, c.grants, p_deadline, c.intended_email);
end $$;
create function public.list_codes() returns table (id uuid, hint text, kind text, student_id uuid, teacher_id uuid, owner_code text, owner_name text, grants jsonb, intended_email text, activation_deadline timestamptz, created_at timestamptz, activated_at timestamptz, activated_email text, revoked_at timestamptz, status text)
language sql stable security definer set search_path = '' as $$
  select c.id, c.hint, c.kind, c.student_id, c.teacher_id, coalesce(s.code, t.code), coalesce(s.full_name, t.full_name), c.grants, c.intended_email, c.activation_deadline, c.created_at, c.activated_at, p.email, c.revoked_at,
    case when c.activated_at is not null then 'activated' when c.revoked_at is not null then 'revoked' when c.activation_deadline < now() then 'expired' else 'unused' end
  from private.access_codes c left join public.students s on s.id = c.student_id left join public.teachers t on t.id = c.teacher_id left join public.profiles p on p.id = c.activated_by
  where app.is_admin() or (c.student_id is not null and app.my_teacher() is not null and app.grants_ok(c.grants, 'codes')) order by c.created_at desc $$;

create function public.activate_code(p_code text) returns jsonb language plpgsql security definer set search_path = '' as $$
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
      ex := coalesce((g->>'expires_on')::date, app.today() + (g->>'days')::int);
      insert into public.enrollments (student_id, class_id, status, starts_on, expires_on, created_by) values (s.id, (g->>'class_id')::uuid, 'active', app.today(), ex, c.created_by)
        on conflict (student_id, class_id) where left_at is null do update set status = case when enrollments.status = 'suspended' then 'suspended' else 'active' end, expires_on = excluded.expires_on, updated_at = now();
      for x in select * from jsonb_array_elements(coalesce(g->'scopes', '[]')) loop
        insert into public.access_rules (student_id, scope_type, scope_id, mode, expires_on, created_by) values (s.id, x->>'scope_type', coalesce(x->>'scope_id', ''), coalesce(x->>'mode', 'open'), ex, c.created_by) on conflict do nothing;
      end loop;
    end loop;
    insert into public.activation_history (student_id, user_id, action, detail) values (s.id, u, 'activated', jsonb_build_object('code_id', c.id));
  end if;
  update private.access_codes set activated_by = u, activated_at = now() where id = c.id;
  delete from private.activation_failures where user_id = u;
  perform app.audit('code.activate', c.id::text);
  return jsonb_build_object('ok', true, 'kind', c.kind);
end $$;

-- ===== Học sinh =====
create function public.save_student(p jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare sid uuid := (p->>'id')::uuid; cls uuid := (p->>'class_id')::uuid;
begin
  if sid is null then
    perform app.need(app.is_admin() or (cls is not null and app.can(cls, 'students')));
    perform app.need(length(btrim(coalesce(p->>'full_name', ''))) between 1 and 120, 'Họ tên cần từ 1 đến 120 ký tự.');
    insert into public.students (full_name, email, level, created_by) values (btrim(p->>'full_name'), nullif(lower(btrim(p->>'email')), ''), coalesce(p->>'level', ''), auth.uid()) returning id into sid;
    if cls is not null then insert into public.enrollments (student_id, class_id, status, expires_on, created_by) values (sid, cls, 'pending', (p->>'expires_on')::date, auth.uid()); end if;
    perform app.audit('student.create', sid::text);
  else
    perform app.need(app.is_admin() or exists (select 1 from public.enrollments e where e.student_id = sid and e.left_at is null and app.can(e.class_id, 'students')));
    update public.students set full_name = coalesce(nullif(btrim(p->>'full_name'), ''), full_name), email = case when p ? 'email' then nullif(lower(btrim(p->>'email')), '') else email end, level = coalesce(p->>'level', level), updated_at = now() where id = sid;
    perform app.audit('student.update', sid::text, p - 'note');
  end if;
  if p ? 'note' then insert into public.student_notes values (sid, coalesce(p->>'note', ''), auth.uid(), now()) on conflict (student_id) do update set note = excluded.note, updated_by = excluded.updated_by, updated_at = now(); end if;
  return sid;
end $$;
create function public.set_student_status(p_student uuid, p_status text) returns void language plpgsql security definer set search_path = '' as $$
begin perform app.need(app.is_admin()); update public.students set status = p_status, updated_at = now() where id = p_student; perform app.audit('student.' || p_status, p_student::text); end $$;
/** Gỡ hoặc gắn lại tài khoản đăng nhập khi học sinh đổi Gmail. Lịch sử học nằm ở hồ sơ học sinh nên được giữ nguyên. */
create function public.link_student(p_student uuid, p_email text) returns void language plpgsql security definer set search_path = '' as $$
declare u uuid; n int;
begin
  perform app.need(app.is_admin());
  if nullif(btrim(p_email), '') is not null then
    select count(*), min(id::text)::uuid into n, u from public.profiles where lower(email) = lower(btrim(p_email));
    perform app.need(n = 1, 'Chưa có đúng một tài khoản đăng nhập với email này. Học sinh cần đăng nhập một lần trước.');
    perform app.need(not exists (select 1 from public.students where auth_user_id = u and id <> p_student), 'Tài khoản này đã gắn với học sinh khác.');
  end if;
  update public.students set auth_user_id = u, updated_at = now() where id = p_student;
  insert into public.activation_history (student_id, user_id, action) values (p_student, u, case when u is null then 'unlinked' else 'relinked' end);
  perform app.audit('student.link', p_student::text, jsonb_build_object('user', u));
end $$;
/** p: {status?, expires_on?, leave?}. Tạo ghi danh nếu chưa có. */
create function public.set_enrollment(p_student uuid, p_class uuid, p jsonb) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform app.need(app.is_admin() or (app.can(p_class, 'students') and app.sees_student(p_student)));
  if (p->>'leave')::boolean then update public.enrollments set status = 'ended', left_at = now(), updated_at = now() where student_id = p_student and class_id = p_class and left_at is null;
  else
    insert into public.enrollments (student_id, class_id, status, expires_on, created_by) values (p_student, p_class, coalesce(p->>'status', 'active'), (p->>'expires_on')::date, auth.uid())
    on conflict (student_id, class_id) where left_at is null do update set status = coalesce(p->>'status', enrollments.status), expires_on = case when p ? 'expires_on' then (p->>'expires_on')::date else enrollments.expires_on end, updated_at = now();
    insert into public.assignment_recipients (assignment_id, student_id) select a.id, p_student from public.assignments a where a.class_id = p_class and a.status = 'open' and (p->>'join_open_assignments')::boolean on conflict do nothing;
  end if;
  perform app.audit('enrollment.set', p_student::text, p || jsonb_build_object('class', p_class));
end $$;
create function public.move_student(p_student uuid, p_from uuid, p_to uuid) returns void language plpgsql security definer set search_path = '' as $$
declare e public.enrollments;
begin
  perform app.need(app.is_admin() or (app.can(p_from, 'students') and app.can(p_to, 'students')));
  select * into e from public.enrollments where student_id = p_student and class_id = p_from and left_at is null for update; perform app.need(found, 'Học sinh không ở lớp này.');
  update public.enrollments set status = 'ended', left_at = now(), updated_at = now() where id = e.id;
  insert into public.enrollments (student_id, class_id, status, expires_on, created_by) values (p_student, p_to, e.status, e.expires_on, auth.uid()) on conflict (student_id, class_id) where left_at is null do nothing;
  perform app.audit('enrollment.move', p_student::text, jsonb_build_object('from', p_from, 'to', p_to));
end $$;
/** Nhập danh sách. rows: [{full_name,email,class_name,level,expires_on,note}]. Có một dòng lỗi thì không ghi dòng nào. */
create function public.import_students(p_rows jsonb, p_deadline timestamptz, p_commit boolean) returns jsonb language plpgsql security definer set search_path = '' as $$
declare r jsonb; i int := 0; outp jsonb := '[]'; err text; warn text; c uuid; sid uuid; bad int := 0; code jsonb; em text; seen text[] := '{}';
begin
  perform app.need(app.is_admin()); perform app.need(jsonb_array_length(p_rows) between 1 and 500, 'Mỗi lần nhập từ 1 đến 500 dòng.');
  for pass in 1..2 loop
    exit when pass = 2 and (not p_commit or bad > 0); outp := '[]'; i := 0; seen := '{}';
    for r in select * from jsonb_array_elements(p_rows) loop
      i := i + 1; err := null; warn := null; code := null; em := nullif(lower(btrim(r->>'email')), '');
      select id into c from public.classes where lower(name) = lower(btrim(r->>'class_name')) and status <> 'archived';
      if length(btrim(coalesce(r->>'full_name', ''))) not between 1 and 120 then err := 'Thiếu họ tên'; elsif c is null then err := 'Không có lớp "' || coalesce(r->>'class_name', '') || '"';
      elsif em is not null and em !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then err := 'Email không đúng dạng'; elsif em = any(seen) then err := 'Trùng email trong tệp';
      elsif em is not null and exists (select 1 from public.students where lower(email) = em and status <> 'archived') and pass = 1 then err := 'Email đã có trong hệ thống';
      elsif nullif(r->>'expires_on', '') is not null and r->>'expires_on' !~ '^\d{4}-\d\d-\d\d$' then err := 'Ngày hết hạn không đúng dạng năm-tháng-ngày'; end if;
      if err is null and exists (select 1 from public.students s join public.enrollments e on e.student_id = s.id and e.left_at is null where lower(s.full_name) = lower(btrim(r->>'full_name')) and e.class_id = c) then warn := 'Trùng tên với học sinh đã có trong lớp'; end if;
      seen := seen || em;
      if err is not null then bad := bad + 1; elsif pass = 2 then
        sid := public.save_student(jsonb_build_object('full_name', r->>'full_name', 'email', em, 'level', coalesce(r->>'level', ''), 'note', coalesce(r->>'note', '')));
        code := app.issue_code(sid, null, jsonb_build_array(jsonb_strip_nulls(jsonb_build_object('class_id', c, 'expires_on', nullif(r->>'expires_on', '')))), p_deadline, null);
      end if;
      outp := outp || jsonb_build_object('row', i, 'error', err, 'warning', warn, 'full_name', btrim(r->>'full_name'), 'class_name', r->>'class_name', 'student_id', case when pass = 2 then sid end, 'student_code', case when pass = 2 then (select s.code from public.students s where s.id = sid) end, 'code', code->>'code');
    end loop;
  end loop;
  return jsonb_build_object('committed', p_commit and bad = 0, 'errors', bad, 'rows', outp);
end $$;

-- ===== Giáo viên và lớp: chỉ Admin =====
create function public.save_teacher(p jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare tid uuid := (p->>'id')::uuid; isnew boolean := tid is null; code jsonb;
begin
  perform app.need(app.is_admin());
  if isnew then insert into public.teachers (full_name, invited_email, created_by) values (btrim(p->>'full_name'), nullif(lower(btrim(p->>'email')), ''), auth.uid()) returning id into tid; end if;
  update public.teachers set full_name = coalesce(nullif(btrim(p->>'full_name'), ''), full_name), status = coalesce(p->>'status', status), updated_at = now(),
    permissions = case when p ? 'permissions' then array(select jsonb_array_elements_text(p->'permissions') intersect select unnest(array['students','codes','access','assignments','submissions','grade_translation','grade_writing','return','export','reports'])) else permissions end where id = tid;
  if p ? 'class_ids' then
    delete from public.class_teachers where teacher_id = tid and class_id not in (select v::uuid from jsonb_array_elements_text(p->'class_ids') v);
    insert into public.class_teachers (teacher_id, class_id) select tid, v::uuid from jsonb_array_elements_text(p->'class_ids') v on conflict do nothing;
  end if;
  if isnew or (p->>'new_code')::boolean then
    perform app.need((select user_id is null from public.teachers where id = tid), 'Giáo viên đã liên kết tài khoản.');
    code := app.issue_code(null, tid, '[]', now() + interval '14 days', (select invited_email from public.teachers where id = tid)); end if;
  perform app.audit('teacher.save', tid::text, p); return jsonb_build_object('id', tid, 'code', code->>'code');
end $$;
/** Thu hồi quyền giáo viên và gỡ tài khoản. Hồ sơ cùng lịch sử chấm được giữ. */
create function public.unlink_teacher(p_teacher uuid) returns void language plpgsql security definer set search_path = '' as $$
begin perform app.need(app.is_admin()); delete from public.user_roles where role = 'teacher' and user_id = (select user_id from public.teachers where id = p_teacher);
  update public.teachers set user_id = null, updated_at = now() where id = p_teacher; perform app.audit('teacher.unlink', p_teacher::text); end $$;
create function public.set_account_status(p_user uuid, p_status text) returns void language plpgsql security definer set search_path = '' as $$
begin perform app.need(app.is_admin()); perform app.need(p_user <> auth.uid(), 'Không thể tự khóa tài khoản Admin.');
  update public.profiles set status = p_status, updated_at = now() where id = p_user; perform app.audit('account.' || p_status, p_user::text); end $$;
create function public.save_class(p jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare cid uuid := (p->>'id')::uuid;
begin
  perform app.need(app.is_admin());
  if cid is null then insert into public.classes (name, created_by) values (btrim(p->>'name'), auth.uid()) returning id into cid; end if;
  update public.classes set name = coalesce(nullif(btrim(p->>'name'), ''), name), program = coalesce(p->>'program', program), note = coalesce(p->>'note', note), sheet_name = coalesce(btrim(p->>'sheet_name'), sheet_name), status = coalesce(p->>'status', status),
    starts_on = case when p ? 'starts_on' then nullif(p->>'starts_on', '')::date else starts_on end, ends_on = case when p ? 'ends_on' then nullif(p->>'ends_on', '')::date else ends_on end, updated_at = now() where id = cid;
  if p ? 'teacher_ids' then
    delete from public.class_teachers where class_id = cid and teacher_id not in (select v::uuid from jsonb_array_elements_text(p->'teacher_ids') v);
    insert into public.class_teachers (class_id, teacher_id) select cid, v::uuid from jsonb_array_elements_text(p->'teacher_ids') v on conflict do nothing;
  end if;
  perform app.audit('class.save', cid::text, p); return cid;
exception when unique_violation then raise exception 'Đã có lớp trùng tên.' using errcode = 'P0001';
end $$;
/** Thay toàn bộ ma trận quyền của một lớp hoặc một học sinh. rules: [{scope_type,scope_id,mode,expires_on}] */
create function public.save_access(p_class uuid, p_student uuid, p_rules jsonb) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform app.need(app.is_admin() or (p_class is not null and p_student is null and app.can(p_class, 'access')));
  delete from public.access_rules where (p_class is not null and class_id = p_class) or (p_student is not null and student_id = p_student);
  insert into public.access_rules (class_id, student_id, scope_type, scope_id, mode, expires_on, created_by)
    select p_class, p_student, r->>'scope_type', coalesce(r->>'scope_id', ''), coalesce(r->>'mode', 'open'), nullif(r->>'expires_on', '')::date, auth.uid() from jsonb_array_elements(p_rules) r;
  perform app.audit('access.save', coalesce(p_class, p_student)::text, jsonb_build_object('rules', p_rules));
end $$;
create function public.save_setting(p_key text, p_value jsonb) returns void language plpgsql security definer set search_path = '' as $$
begin perform app.need(app.is_admin()); perform app.need(p_key in ('require_admin_mfa','sheet_sync','ai_provider','ai_enabled','email_enabled','report_email','facebook_enabled','classes_note'), 'Cài đặt không hợp lệ.');
  perform app.need(p_key <> 'require_admin_mfa' or p_value <> 'true' or coalesce(auth.jwt()->>'aal','') = 'aal2', 'Hãy đăng ký và nhập mã xác thực hai lớp trước khi bật bắt buộc.');
  insert into public.settings values (p_key, p_value, auth.uid(), now()) on conflict (key) do update set value = excluded.value, updated_by = excluded.updated_by, updated_at = now(); perform app.audit('setting.save', p_key); end $$;
insert into public.settings (key, value) values ('require_admin_mfa','false'),('sheet_sync','"off"'),('ai_provider','"manual"'),('ai_enabled','false'),('email_enabled','false'),('facebook_enabled','false');
/** Token giới hạn cho Claude chấm nháp và Apps Script xuất báo cáo. Trả về đúng một lần. */
create function public.create_service_token(p_name text, p_scopes text[], p_days int) returns text language plpgsql security definer set search_path = '' as $$
declare raw text := 'lms_' || encode(extensions.gen_random_bytes(32), 'hex');
begin perform app.need(app.is_admin()); perform app.need(p_scopes <@ array['grade','report'] and cardinality(p_scopes) > 0 and p_days between 1 and 366, 'Phạm vi hoặc thời hạn không hợp lệ.');
  insert into private.service_tokens (name, token_hash, scopes, created_by, expires_at) values (p_name, extensions.digest(raw, 'sha256'), p_scopes, auth.uid(), now() + make_interval(days => p_days)); perform app.audit('token.create', p_name); return raw; end $$;
create function public.list_service_tokens() returns table (id uuid, name text, scopes text[], created_at timestamptz, last_used_at timestamptz, expires_at timestamptz, revoked_at timestamptz) language sql stable security definer set search_path = '' as $$
  select id, name, scopes, created_at, last_used_at, expires_at, revoked_at from private.service_tokens where app.is_admin() order by created_at desc $$;
create function public.revoke_service_token(p_id uuid) returns void language plpgsql security definer set search_path = '' as $$
begin perform app.need(app.is_admin()); update private.service_tokens set revoked_at = now() where id = p_id; perform app.audit('token.revoke', p_id::text); end $$;
