-- M61 Hub: public product cover images
-- Run once in Supabase SQL Editor. The bucket is public for image display;
-- only admins can upload, replace, or remove cover files.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'm61-product-covers',
  'm61-product-covers',
  true,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update set
  public = true,
  file_size_limit = 5242880,
  allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp'];

drop policy if exists "Public can view product covers" on storage.objects;
create policy "Public can view product covers"
  on storage.objects for select
  to anon, authenticated
  using (bucket_id = 'm61-product-covers');

drop policy if exists "Admins can upload product covers" on storage.objects;
create policy "Admins can upload product covers"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'm61-product-covers'
    and (select public.is_admin())
  );

drop policy if exists "Admins can update product covers" on storage.objects;
create policy "Admins can update product covers"
  on storage.objects for update
  to authenticated
  using (
    bucket_id = 'm61-product-covers'
    and (select public.is_admin())
  )
  with check (
    bucket_id = 'm61-product-covers'
    and (select public.is_admin())
  );

drop policy if exists "Admins can delete product covers" on storage.objects;
create policy "Admins can delete product covers"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'm61-product-covers'
    and (select public.is_admin())
  );
