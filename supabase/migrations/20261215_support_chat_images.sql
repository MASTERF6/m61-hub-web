-- M61 Hub: image attachments for support ticket chat
alter table public.support_ticket_messages
  add column if not exists attachment_path text,
  add column if not exists attachment_mime text;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('m61-support-attachments', 'm61-support-attachments', false, 5242880, array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set
  public = false,
  file_size_limit = 5242880,
  allowed_mime_types = array['image/jpeg','image/png','image/webp'];

drop policy if exists "Ticket members upload support images" on storage.objects;
create policy "Ticket members upload support images"
on storage.objects for insert to authenticated
with check (
  bucket_id = 'm61-support-attachments'
  and (storage.foldername(name))[1] is not null
  and exists (
    select 1 from public.support_tickets t
    where t.id::text = (storage.foldername(name))[1]
      and (t.user_id = auth.uid() or public.is_admin())
      and t.status <> 'closed'
  )
);

drop policy if exists "Ticket members read support images" on storage.objects;
create policy "Ticket members read support images"
on storage.objects for select to authenticated
using (
  bucket_id = 'm61-support-attachments'
  and exists (
    select 1 from public.support_tickets t
    where t.id::text = (storage.foldername(name))[1]
      and (t.user_id = auth.uid() or public.is_admin())
  )
);
