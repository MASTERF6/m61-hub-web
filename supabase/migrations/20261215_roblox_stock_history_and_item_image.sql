alter table public.products add column if not exists item_image_url text;
alter table public.products drop constraint if exists products_item_image_url_https_check;
alter table public.products add constraint products_item_image_url_https_check
  check (item_image_url is null or item_image_url ~* '^https://');

create table if not exists public.roblox_stock_history (
  id bigint generated always as identity primary key,
  item_id text not null check (item_id ~ '^[0-9]{1,20}$'),
  total_quantity integer not null check (total_quantity >= 0),
  remaining_quantity integer not null check (remaining_quantity >= 0),
  is_off_sale boolean not null default false,
  checked_at timestamptz not null default now(),
  checked_minute timestamptz not null,
  constraint roblox_stock_history_item_minute_unique unique (item_id, checked_minute)
);
create index if not exists roblox_stock_history_item_checked_idx
  on public.roblox_stock_history (item_id, checked_at desc);
alter table public.roblox_stock_history enable row level security;
drop policy if exists "Public can read Roblox stock history" on public.roblox_stock_history;
create policy "Public can read Roblox stock history" on public.roblox_stock_history
  for select to anon, authenticated using (true);
grant select on public.roblox_stock_history to anon, authenticated;
