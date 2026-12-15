-- M61 Hub: optional game/item links and product showcase video
alter table public.products
  add column if not exists game_url text,
  add column if not exists item_url text,
  add column if not exists showcase_video_url text;

alter table public.products
  drop constraint if exists products_game_url_https_check,
  drop constraint if exists products_item_url_https_check,
  drop constraint if exists products_showcase_video_url_https_check;

alter table public.products
  add constraint products_game_url_https_check
    check (game_url is null or game_url ~* '^https://'),
  add constraint products_item_url_https_check
    check (item_url is null or item_url ~* '^https://'),
  add constraint products_showcase_video_url_https_check
    check (showcase_video_url is null or showcase_video_url ~* '^https://');

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'm61-product-showcases',
  'm61-product-showcases',
  true,
  52428800,
  array['video/mp4','video/webm','video/quicktime']
)
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Public can view product showcase videos" on storage.objects;
create policy "Public can view product showcase videos"
on storage.objects for select
to public
using (bucket_id = 'm61-product-showcases');

drop policy if exists "Admins upload product showcase videos" on storage.objects;
create policy "Admins upload product showcase videos"
on storage.objects for insert
to authenticated
with check (
  bucket_id = 'm61-product-showcases'
  and public.is_admin()
);

drop policy if exists "Admins update product showcase videos" on storage.objects;
create policy "Admins update product showcase videos"
on storage.objects for update
to authenticated
using (
  bucket_id = 'm61-product-showcases'
  and public.is_admin()
)
with check (
  bucket_id = 'm61-product-showcases'
  and public.is_admin()
);

drop policy if exists "Admins delete product showcase videos" on storage.objects;
create policy "Admins delete product showcase videos"
on storage.objects for delete
to authenticated
using (
  bucket_id = 'm61-product-showcases'
  and public.is_admin()
);
