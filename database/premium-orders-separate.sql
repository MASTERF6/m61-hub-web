-- M61 Hub: isolated premium order system.

-- Safe for projects where public.orders already belongs to the legacy store.
-- This migration NEVER alters, renames, or deletes public.orders.
-- Run in Supabase SQL Editor after marketplace.sql, product-delivery.sql,
-- and the profiles/is_admin setup. Voucher schema and coupon functions are included here.

-- Ensure the profile table and admin predicate exist before creating RLS policies.
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  role text not null default 'user',
  created_at timestamptz not null default now()
);

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $m61$
  select exists (
    select 1
    from public.profiles
    where id = auth.uid()
      and role = 'admin'
  );
$m61$;

revoke all on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated;

-- Voucher storage used by the admin voucher page.
create table if not exists public.vouchers (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  discount_type text not null check (discount_type in ('percent','fixed')),
  discount_value integer not null check (discount_value > 0),
  min_subtotal_idr integer not null default 0 check (min_subtotal_idr >= 0),
  max_discount_idr integer,
  max_redemptions integer,
  redemption_count integer not null default 0,
  starts_at timestamptz,
  expires_at timestamptz,
  is_active boolean not null default true,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

alter table public.vouchers
  add column if not exists code text,
  add column if not exists discount_type text not null default 'percent',
  add column if not exists discount_value integer not null default 1,
  add column if not exists min_subtotal_idr integer not null default 0,
  add column if not exists max_discount_idr integer,
  add column if not exists max_redemptions integer,
  add column if not exists redemption_count integer not null default 0,
  add column if not exists starts_at timestamptz,
  add column if not exists expires_at timestamptz,
  add column if not exists is_active boolean not null default true,
  add column if not exists created_by uuid references auth.users(id) on delete set null,
  add column if not exists created_at timestamptz not null default now();

create unique index if not exists vouchers_code_unique_idx
  on public.vouchers (upper(code));

alter table public.vouchers enable row level security;
drop policy if exists "M61 admins manage vouchers" on public.vouchers;
create policy "M61 admins manage vouchers"
  on public.vouchers for all to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));
grant select, insert, update, delete on public.vouchers to authenticated;

-- Recalculate vouchers on the server; the browser never supplies a discount amount.
create or replace function public.preview_cart_coupon(
  p_product_ids uuid[],
  p_coupon_code text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $m61$
declare
  v_voucher public.vouchers%rowtype;
  v_count integer;
  v_subtotal integer;
  v_discount integer;
begin
  if p_product_ids is null or cardinality(p_product_ids) < 1 or cardinality(p_product_ids) > 20 then
    raise exception 'Keranjang harus berisi 1 sampai 20 produk.';
  end if;
  if nullif(btrim(p_coupon_code), '') is null then
    raise exception 'Masukkan kode voucher.';
  end if;

  select count(*), coalesce(sum(p.price_idr),0)
    into v_count, v_subtotal
  from public.products p
  where p.id = any(p_product_ids)
    and p.status = 'published'
    and p.access_type = 'premium';

  if v_count <> cardinality(p_product_ids) then
    raise exception 'Produk dalam keranjang tidak valid.';
  end if;

  select * into v_voucher
  from public.vouchers
  where upper(code) = upper(btrim(p_coupon_code))
    and is_active = true;

  if not found then raise exception 'Voucher tidak ditemukan atau tidak aktif.'; end if;
  if v_voucher.starts_at is not null and v_voucher.starts_at > now() then
    raise exception 'Voucher belum mulai berlaku.';
  end if;
  if v_voucher.expires_at is not null and v_voucher.expires_at <= now() then
    raise exception 'Masa berlaku voucher sudah berakhir.';
  end if;
  if v_voucher.max_redemptions is not null
     and v_voucher.redemption_count >= v_voucher.max_redemptions then
    raise exception 'Kuota voucher sudah habis.';
  end if;
  if v_subtotal < v_voucher.min_subtotal_idr then
    raise exception 'Subtotal belum memenuhi minimum belanja voucher.';
  end if;

  if v_voucher.discount_type = 'percent' then
    v_discount := round(v_subtotal::numeric * v_voucher.discount_value / 100)::integer;
  else
    v_discount := v_voucher.discount_value;
  end if;
  if v_voucher.max_discount_idr is not null then
    v_discount := least(v_discount, v_voucher.max_discount_idr);
  end if;
  v_discount := least(v_subtotal, greatest(0, v_discount));

  return jsonb_build_object(
    'coupon_code', upper(btrim(p_coupon_code)),
    'subtotal_idr', v_subtotal,
    'discount_idr', v_discount,
    'total_after_discount_idr', v_subtotal - v_discount
  );
end;
$m61$;

revoke all on function public.preview_cart_coupon(uuid[], text) from public;
grant execute on function public.preview_cart_coupon(uuid[], text) to anon, authenticated;

create table if not exists public.premium_orders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete restrict,
  buyer_email text not null,
  amount_idr integer not null check (amount_idr >= 0),
  discount_idr integer not null default 0 check (discount_idr >= 0),
  coupon_code text,
  cart_group_id uuid not null,
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  created_at timestamptz not null default now(),
  reviewed_by uuid references auth.users(id) on delete set null,
  reviewed_at timestamptz
);

alter table public.premium_orders
  add column if not exists discount_idr integer not null default 0,
  add column if not exists coupon_code text,
  add column if not exists cart_group_id uuid;

update public.premium_orders
set cart_group_id = id
where cart_group_id is null;

alter table public.premium_orders
  alter column cart_group_id set default gen_random_uuid(),
  alter column cart_group_id set not null;

create index if not exists premium_orders_user_created_idx
  on public.premium_orders(user_id, created_at desc);
create index if not exists premium_orders_status_created_idx
  on public.premium_orders(status, created_at desc);
create index if not exists premium_orders_group_idx
  on public.premium_orders(cart_group_id);
create index if not exists premium_orders_buyer_email_idx
  on public.premium_orders using btree (lower(buyer_email));

-- Enable Realtime for buyer order-history updates when the project publication exists.
do $m61$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (
       select 1 from pg_publication_tables
       where pubname = 'supabase_realtime'
         and schemaname = 'public'
         and tablename = 'premium_orders'
     ) then
    alter publication supabase_realtime add table public.premium_orders;
  end if;
end;
$m61$;

create table if not exists public.product_entitlements (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete cascade,
  source_order_id uuid unique references public.premium_orders(id) on delete set null,
  granted_by uuid references auth.users(id) on delete set null,
  granted_at timestamptz not null default now(),
  expires_at timestamptz,
  unique(user_id, product_id)
);

alter table public.product_entitlements
  add column if not exists expires_at timestamptz;

create index if not exists premium_entitlements_user_idx
  on public.product_entitlements(user_id, granted_at desc);
create index if not exists premium_entitlements_active_lookup_idx
  on public.product_entitlements(user_id, product_id, expires_at);

alter table public.premium_orders enable row level security;
alter table public.product_entitlements enable row level security;

drop policy if exists "Premium users read own orders" on public.premium_orders;
create policy "Premium users read own orders"
  on public.premium_orders for select to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists "Premium admins manage orders" on public.premium_orders;
create policy "Premium admins manage orders"
  on public.premium_orders for all to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

drop policy if exists "Users read own entitlements" on public.product_entitlements;
create policy "Users read own entitlements"
  on public.product_entitlements for select to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists "Admins manage entitlements" on public.product_entitlements;
create policy "Admins manage entitlements"
  on public.product_entitlements for all to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

grant select on public.premium_orders to authenticated;
grant insert, update, delete on public.premium_orders to authenticated;
grant select on public.product_entitlements to authenticated;
grant insert, update, delete on public.product_entitlements to authenticated;

-- Checkout trusts neither browser prices nor browser discount amounts.
-- Voucher validation/discount calculation is delegated to the existing
-- preview_cart_coupon(uuid[], text) function.
create or replace function public.create_premium_cart_orders_with_coupon(
  p_product_ids uuid[],
  p_coupon_code text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_email text := auth.jwt() ->> 'email';
  v_group_id uuid := gen_random_uuid();
  v_preview jsonb;
  v_voucher public.vouchers%rowtype;
  v_subtotal integer := 0;
  v_discount integer := 0;
  v_remaining_discount integer := 0;
  v_line_discount integer := 0;
  v_line_amount integer := 0;
  v_order_id uuid;
  v_order_ids uuid[] := array[]::uuid[];
  v_count integer := 0;
  v_product record;
  v_position integer := 0;
begin
  if v_user_id is null then
    raise exception 'Silakan login sebelum checkout.';
  end if;
  if coalesce(v_email, '') = '' then
    raise exception 'Email akun tidak tersedia.';
  end if;
  if p_product_ids is null or cardinality(p_product_ids) < 1 or cardinality(p_product_ids) > 20 then
    raise exception 'Keranjang harus berisi 1 sampai 20 produk.';
  end if;
  if cardinality(p_product_ids) <> (
    select count(distinct x) from unnest(p_product_ids) as x
  ) then
    raise exception 'Keranjang berisi produk duplikat.';
  end if;

  select count(*), coalesce(sum(p.price_idr),0)
    into v_count, v_subtotal
  from public.products p
  where p.id = any(p_product_ids)
    and p.status = 'published'
    and p.access_type = 'premium';

  if v_count <> cardinality(p_product_ids) then
    raise exception 'Ada produk yang tidak tersedia untuk checkout.';
  end if;

  if exists (
    select 1
    from public.product_entitlements e
    where e.user_id = v_user_id
      and e.product_id = any(p_product_ids)
      and (e.expires_at is null or e.expires_at > now())
  ) then
    raise exception 'Salah satu produk sudah memiliki akses aktif.';
  end if;

  if nullif(btrim(p_coupon_code), '') is not null then
    -- Serialize redemptions so simultaneous checkouts cannot exceed the voucher quota.
    select * into v_voucher
    from public.vouchers
    where upper(code) = upper(btrim(p_coupon_code))
    for update;
    if not found then raise exception 'Voucher tidak ditemukan.'; end if;
    if not v_voucher.is_active then raise exception 'Voucher tidak aktif.'; end if;
    if v_voucher.starts_at is not null and v_voucher.starts_at > now() then
      raise exception 'Voucher belum mulai berlaku.';
    end if;
    if v_voucher.expires_at is not null and v_voucher.expires_at <= now() then
      raise exception 'Masa berlaku voucher sudah berakhir.';
    end if;
    if v_voucher.max_redemptions is not null
       and v_voucher.redemption_count >= v_voucher.max_redemptions then
      raise exception 'Kuota voucher sudah habis.';
    end if;

    v_preview := public.preview_cart_coupon(p_product_ids, upper(btrim(p_coupon_code)));
    v_discount := coalesce((v_preview ->> 'discount_idr')::integer, 0);
    if coalesce((v_preview ->> 'subtotal_idr')::integer, -1) <> v_subtotal then
      raise exception 'Perhitungan voucher tidak cocok dengan subtotal keranjang. Muat ulang keranjang.';
    end if;
    if v_discount < 0 or v_discount > v_subtotal then
      raise exception 'Nilai diskon voucher tidak valid.';
    end if;
  end if;

  v_remaining_discount := v_discount;
  for v_product in
    select p.id, p.price_idr
    from public.products p
    where p.id = any(p_product_ids)
    order by array_position(p_product_ids, p.id)
  loop
    v_position := v_position + 1;
    if v_position = v_count then
      v_line_discount := v_remaining_discount;
    elsif v_subtotal > 0 then
      v_line_discount := least(
        v_remaining_discount,
        round(v_discount::numeric * v_product.price_idr / v_subtotal)::integer
      );
    else
      v_line_discount := 0;
    end if;
    v_remaining_discount := v_remaining_discount - v_line_discount;
    v_line_amount := greatest(0, v_product.price_idr - v_line_discount);

    insert into public.premium_orders(
      user_id, product_id, buyer_email, amount_idr, discount_idr,
      coupon_code, cart_group_id
    )
    values (
      v_user_id, v_product.id, lower(v_email), v_line_amount, v_line_discount,
      nullif(upper(btrim(p_coupon_code)), ''), v_group_id
    )
    returning id into v_order_id;
    v_order_ids := array_append(v_order_ids, v_order_id);
  end loop;

  if v_voucher.id is not null then
    update public.vouchers
    set redemption_count = redemption_count + 1
    where id = v_voucher.id;
  end if;

  return jsonb_build_object(
    'cart_group_id', v_group_id,
    'order_ids', to_jsonb(v_order_ids),
    'item_count', v_count,
    'subtotal_idr', v_subtotal,
    'discount_idr', v_discount,
    'total_idr', v_subtotal - v_discount,
    'coupon_code', nullif(upper(btrim(p_coupon_code)), '')
  );
end;
$$;

create or replace function public.create_premium_order(p_product_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_result jsonb;
begin
  v_result := public.create_premium_cart_orders_with_coupon(array[p_product_id], null);
  return (v_result -> 'order_ids' ->> 0)::uuid;
end;
$$;

create or replace function public.admin_approve_order(
  p_order_id uuid,
  p_duration_minutes integer
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.premium_orders%rowtype;
begin
  if not coalesce(public.is_admin(), false) then
    raise exception 'Administrator access required.';
  end if;
  if p_duration_minutes is null or p_duration_minutes < 1 or p_duration_minutes > 525600 then
    raise exception 'Durasi akses harus 1 sampai 525600 menit.';
  end if;

  select * into v_order
  from public.premium_orders
  where id = p_order_id
  for update;
  if not found then raise exception 'Order not found.'; end if;
  if v_order.status <> 'pending' then raise exception 'Only pending orders can be approved.'; end if;

  insert into public.product_entitlements(
    user_id, product_id, source_order_id, granted_by, granted_at, expires_at
  )
  values (
    v_order.user_id, v_order.product_id, v_order.id, auth.uid(), now(),
    now() + make_interval(mins => p_duration_minutes)
  )
  on conflict (user_id, product_id) do update
    set source_order_id = excluded.source_order_id,
        granted_by = excluded.granted_by,
        granted_at = excluded.granted_at,
        expires_at = excluded.expires_at;

  update public.premium_orders
  set status = 'approved', reviewed_by = auth.uid(), reviewed_at = now()
  where id = v_order.id;
end;
$$;

create or replace function public.admin_reject_order(p_order_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not coalesce(public.is_admin(), false) then
    raise exception 'Administrator access required.';
  end if;
  update public.premium_orders
  set status = 'rejected', reviewed_by = auth.uid(), reviewed_at = now()
  where id = p_order_id and status = 'pending';
  if not found then raise exception 'Order not found or no longer pending.'; end if;
end;
$$;

create or replace function public.admin_approve_order_batch(
  p_cart_group_id uuid,
  p_duration_minutes integer
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.premium_orders%rowtype;
  v_count integer := 0;
begin
  if not coalesce(public.is_admin(), false) then raise exception 'Administrator access required.'; end if;
  if p_duration_minutes is null or p_duration_minutes < 1 or p_duration_minutes > 525600 then
    raise exception 'Durasi akses harus 1 sampai 525600 menit.';
  end if;

  perform 1 from public.premium_orders
  where cart_group_id = p_cart_group_id and status = 'pending'
  for update;
  if not exists (select 1 from public.premium_orders where cart_group_id = p_cart_group_id) then
    raise exception 'Checkout not found.';
  end if;
  if exists (select 1 from public.premium_orders where cart_group_id = p_cart_group_id and status <> 'pending') then
    raise exception 'Semua pesanan dalam checkout harus berstatus pending.';
  end if;

  for v_order in
    select * from public.premium_orders
    where cart_group_id = p_cart_group_id
    for update
  loop
    insert into public.product_entitlements(
      user_id, product_id, source_order_id, granted_by, granted_at, expires_at
    )
    values (
      v_order.user_id, v_order.product_id, v_order.id, auth.uid(), now(),
      now() + make_interval(mins => p_duration_minutes)
    )
    on conflict (user_id, product_id) do update
      set source_order_id = excluded.source_order_id,
          granted_by = excluded.granted_by,
          granted_at = excluded.granted_at,
          expires_at = excluded.expires_at;

    update public.premium_orders
    set status = 'approved', reviewed_by = auth.uid(), reviewed_at = now()
    where id = v_order.id;
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;

create or replace function public.admin_reject_order_batch(p_cart_group_id uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count integer;
begin
  if not coalesce(public.is_admin(), false) then raise exception 'Administrator access required.'; end if;
  update public.premium_orders
  set status = 'rejected', reviewed_by = auth.uid(), reviewed_at = now()
  where cart_group_id = p_cart_group_id and status = 'pending';
  get diagnostics v_count = row_count;
  if v_count = 0 then raise exception 'Checkout not found or no longer pending.'; end if;
  return v_count;
end;
$$;

revoke all on function public.create_premium_cart_orders_with_coupon(uuid[], text) from public, anon;
revoke all on function public.create_premium_order(uuid) from public, anon;
revoke all on function public.admin_approve_order(uuid, integer) from public, anon;
revoke all on function public.admin_reject_order(uuid) from public, anon;
revoke all on function public.admin_approve_order_batch(uuid, integer) from public, anon;
revoke all on function public.admin_reject_order_batch(uuid) from public, anon;

grant execute on function public.create_premium_cart_orders_with_coupon(uuid[], text) to authenticated;
grant execute on function public.create_premium_order(uuid) to authenticated;
grant execute on function public.admin_approve_order(uuid, integer) to authenticated;
grant execute on function public.admin_reject_order(uuid) to authenticated;
grant execute on function public.admin_approve_order_batch(uuid, integer) to authenticated;
grant execute on function public.admin_reject_order_batch(uuid) to authenticated;

-- Delivery content is visible to free-product visitors, active premium owners,
-- and admins. Expired premium access is not sufficient.
drop policy if exists "Public can read published free product content" on public.product_deliveries;
drop policy if exists "Owners can read entitled product content" on public.product_deliveries;
create policy "Owners can read entitled product content"
  on public.product_deliveries for select to authenticated
  using (
    exists (
      select 1 from public.products p
      where p.id = product_deliveries.product_id
        and p.status = 'published'
        and (
          p.access_type = 'free'
          or (select public.is_admin())
          or exists (
            select 1 from public.product_entitlements e
            where e.product_id = p.id
              and e.user_id = (select auth.uid())
              and (e.expires_at is null or e.expires_at > now())
          )
        )
    )
  );

create policy "Public can read published free product content"
  on public.product_deliveries for select to anon
  using (
    exists (
      select 1 from public.products p
      where p.id = product_deliveries.product_id
        and p.status = 'published'
        and p.access_type = 'free'
    )
  );
