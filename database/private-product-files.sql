-- M61 Hub: private downloadable product files
-- Run in Supabase SQL Editor. Files are private and only downloadable by admins
-- or users with an active product entitlement.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'm61-product-files',
  'm61-product-files',
  false,
  26214400,
  array['text/plain','application/zip','application/octet-stream']
)
on conflict (id) do update set
  public = false,
  file_size_limit = 26214400,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "M61 admins upload product files" on storage.objects;
create policy "M61 admins upload product files"
on storage.objects for insert to authenticated
with check (
  bucket_id = 'm61-product-files'
  and (select public.is_admin())
  and exists (
    select 1 from public.products p
    where p.id::text = (storage.foldername(name))[1]
  )
);

drop policy if exists "M61 admins update product files" on storage.objects;
create policy "M61 admins update product files"
on storage.objects for update to authenticated
using (bucket_id = 'm61-product-files' and (select public.is_admin()))
with check (bucket_id = 'm61-product-files' and (select public.is_admin()));

drop policy if exists "M61 admins delete product files" on storage.objects;
create policy "M61 admins delete product files"
on storage.objects for delete to authenticated
using (bucket_id = 'm61-product-files' and (select public.is_admin()));

drop policy if exists "M61 entitled users read product files" on storage.objects;
create policy "M61 entitled users read product files"
on storage.objects for select to authenticated
using (
  bucket_id = 'm61-product-files'
  and exists (
    select 1
    from public.products p
    where p.id::text = (storage.foldername(name))[1]
      and (
        public.is_admin()
        or (
          p.status = 'published'
          and (
            p.access_type = 'free'
            or exists (
              select 1 from public.product_entitlements e
              where e.product_id = p.id
                and e.user_id = (select auth.uid())
                and (e.expires_at is null or e.expires_at > now())
            )
          )
        )
      )
  )
);

grant select, insert, update, delete on storage.objects to authenticated;
