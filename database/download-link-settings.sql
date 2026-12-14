-- M61 Hub: configurable private download-link expiry per product
-- Run once in Supabase SQL Editor.
-- Supabase Storage signed URLs are capped here at 7 days (10,080 minutes).

alter table public.products
  add column if not exists download_link_minutes integer not null default 10;

alter table public.products
  drop constraint if exists products_download_link_minutes_check;

alter table public.products
  add constraint products_download_link_minutes_check
  check (download_link_minutes between 1 and 10080);

comment on column public.products.download_link_minutes is
  'Lifetime in minutes for signed download links generated for this product; range 1-10080.';
