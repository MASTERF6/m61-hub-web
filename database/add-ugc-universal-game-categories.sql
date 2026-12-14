-- M61 Hub: add UGC and Universal Game product categories.
-- Run once in Supabase Dashboard > SQL Editor.
-- Existing products keep their current category values.

alter table public.products
  drop constraint if exists products_category_check;

alter table public.products
  add constraint products_category_check
  check (category in (
    'utility',
    'gaming',
    'development',
    'ugc',
    'universal_game',
    'education',
    'other'
  ));

create index if not exists products_public_catalog_idx
  on public.products (status, category, access_type, created_at desc);
