-- Multiple images per product for M61 Hub showcase gallery
create table if not exists public.product_showcase_images (
 id uuid primary key default gen_random_uuid(),
 product_id uuid not null references public.products(id) on delete cascade,
 image_url text not null check (image_url ~* '^https://'),
 sort_order integer not null default 0,
 created_at timestamptz not null default now()
);
create index if not exists product_showcase_images_product_order_idx on public.product_showcase_images(product_id,sort_order,created_at);
alter table public.product_showcase_images enable row level security;
drop policy if exists "Public can view published product showcase images" on public.product_showcase_images;
create policy "Public can view published product showcase images" on public.product_showcase_images for select to anon,authenticated
using (exists(select 1 from public.products p where p.id=product_showcase_images.product_id and p.status='published'));
drop policy if exists "Admins manage product showcase images" on public.product_showcase_images;
create policy "Admins manage product showcase images" on public.product_showcase_images for all to authenticated
using(public.is_admin()) with check(public.is_admin());

update storage.buckets set allowed_mime_types=array['video/mp4','video/webm','video/quicktime','image/jpeg','image/png','image/webp']
where id='m61-product-showcases';
drop policy if exists "Public can view product showcase videos" on storage.objects;
drop policy if exists "Public can view product showcase media" on storage.objects;
create policy "Public can view product showcase media" on storage.objects for select to public using(bucket_id='m61-product-showcases');
drop policy if exists "Admins upload product showcase videos" on storage.objects;
drop policy if exists "Admins upload product showcase media" on storage.objects;
create policy "Admins upload product showcase media" on storage.objects for insert to authenticated with check(bucket_id='m61-product-showcases' and public.is_admin());
drop policy if exists "Admins update product showcase videos" on storage.objects;
drop policy if exists "Admins update product showcase media" on storage.objects;
create policy "Admins update product showcase media" on storage.objects for update to authenticated using(bucket_id='m61-product-showcases' and public.is_admin()) with check(bucket_id='m61-product-showcases' and public.is_admin());
drop policy if exists "Admins delete product showcase videos" on storage.objects;
drop policy if exists "Admins delete product showcase media" on storage.objects;
create policy "Admins delete product showcase media" on storage.objects for delete to authenticated using(bucket_id='m61-product-showcases' and public.is_admin());
