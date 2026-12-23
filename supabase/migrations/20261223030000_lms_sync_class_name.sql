-- Mỗi lần gửi sang Google Sheets đều lấy tên lớp hiện tại. Trước đây tên lớp bị giữ từ lúc nộp,
-- nên sửa ô "Tên lớp trong Google Sheets" rồi bấm Gửi lại vẫn bị từ chối.
create or replace function public.svc_claim_sync(p_limit int) returns setof public.sync_jobs language sql security definer set search_path = '' as $$
  update public.sync_jobs j set status = 'sending', tries = tries + 1, run_after = now() + interval '5 minutes',
    payload = coalesce((select case when j.payload ? 'student' then jsonb_set(j.payload, '{student,className}', to_jsonb(n.v)) when j.payload ? 'className' then jsonb_set(j.payload, '{className}', to_jsonb(n.v)) when j.payload ? 'classCode' then jsonb_set(j.payload, '{classCode}', to_jsonb(n.v)) end
      from public.submissions s join public.classes c on c.id = s.class_id cross join lateral (select coalesce(nullif(c.sheet_name, ''), c.name) v) n where s.id = j.submission_id), j.payload)
    where app.setting('sheet_sync') = '"live"' and j.id in (select id from public.sync_jobs where (status in ('pending','sending') and run_after <= now()) order by created_at limit least(p_limit, 20) for update skip locked) returning j.* $$;
