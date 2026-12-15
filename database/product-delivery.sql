-- M61 Hub: private product delivery content
-- Run after database/marketplace.sql in Supabase SQL Editor.
-- Product reference links shown on the public product detail page.
alter table public.products
  add column if not exists game_url text,
  add column if not exists item_url text;

-- Only published FREE product content is readable by the public.
-- Premium delivery remains private until a verified entitlement system is added.

create table if not exists public.product_deliveries (
  product_id uuid primary key references public.products(id) on delete cascade,
  content text not null,
  updated_at timestamptz not null default now()
);

alter table public.product_deliveries enable row level security;

drop policy if exists "Public can read published free product content" on public.product_deliveries;
create policy "Public can read published free product content"
  on public.product_deliveries
  for select
  to anon, authenticated
  using (
    exists (
      select 1
      from public.products p
      where p.id = product_deliveries.product_id
        and p.status = 'published'
        and p.access_type = 'free'
    )
  );

drop policy if exists "Admins can manage product delivery content" on public.product_deliveries;
create policy "Admins can manage product delivery content"
  on public.product_deliveries
  for all
  to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

grant select on public.product_deliveries to anon, authenticated;
grant insert, update, delete on public.product_deliveries to authenticated;

create or replace function public.set_product_deliveries_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists product_deliveries_set_updated_at on public.product_deliveries;
create trigger product_deliveries_set_updated_at
before update on public.product_deliveries
for each row
execute function public.set_product_deliveries_updated_at();
