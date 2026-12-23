-- Bucket riêng tư cho audio và hình. Tên object = đường dẫn tệp trong repository.
insert into storage.buckets (id, name, public) values ('lms-media', 'lms-media', false) on conflict (id) do nothing;
create policy lms_media_read on storage.objects for select to authenticated using (bucket_id = 'lms-media' and app.can_read_media(name));
