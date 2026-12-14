-- M61 Hub marketplace foundation
-- Run this file in Supabase Dashboard > SQL Editor.
-- Product delivery/code is intentionally NOT stored in this public catalog table.

create table if not exists public.products (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  title text not null,
  short_description text not null default '',
  description text not null default '',
  category text not null default 'other'
    check (category in ('utility', 'gaming', 'development', 'ugc', 'universal_game', 'education', 'other')),
  access_type text not null default 'free'
    check (access_type in ('free', 'premium')),
  price_idr integer not null default 0
    check (price_idr >= 0),
  cover_url text,
  status text not null default 'draft'
    check (status in ('draft', 'published', 'archived')),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint products_price_matches_access
    check (
      (access_type = 'free' and price_idr = 0)
      or (access_type = 'premium' and price_idr > 0)
    )
);

create index if not exists products_public_catalog_idx
  on public.products (status, category, access_type, created_at desc);

alter table public.products enable row level security;

drop policy if exists "Public can view published products" on public.products;
create policy "Public can view published products"
  on public.products
  for select
  to anon, authenticated
  using (status = 'published');

drop policy if exists "Admins can manage products" on public.products;
create policy "Admins can manage products"
  on public.products
  for all
  to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

grant select on public.products to anon, authenticated;
grant insert, update, delete on public.products to authenticated;

create or replace function public.set_products_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists products_set_updated_at on public.products;
create trigger products_set_updated_at
before update on public.products
for each row
execute function public.set_products_updated_at();

-- Optional starter products. They are drafts and will not appear publicly
-- until an admin changes status to 'published'.
insert into public.products
  (slug, title, short_description, description, category, access_type, price_idr, status)
values
  ('m61-studio-utility-kit', 'M61 Studio Utility Kit',
   'Kumpulan utilitas untuk membantu workflow pengembangan di Roblox Studio.',
   'Produk ini ditujukan untuk proses pengembangan dan pengujian di Roblox Studio.',
   'development', 'free', 0, 'draft'),
  ('m61-ui-components', 'M61 UI Components',
   'Komponen antarmuka yang dapat digunakan kembali untuk proyek Roblox Studio.',
   'Koleksi komponen UI untuk proyek yang kamu buat dan kelola sendiri.',
   'development', 'premium', 15000, 'draft')
on conflict (slug) do nothing;
