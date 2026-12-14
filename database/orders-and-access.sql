-- M61 Hub: manual WhatsApp orders and premium access
-- Run once in Supabase SQL Editor after marketplace.sql and product-delivery.sql.

create table if not exists public.orders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete restrict,
  buyer_email text not null,
  amount_idr integer not null check (amount_idr > 0),
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  created_at timestamptz not null default now(),
  reviewed_by uuid references auth.users(id) on delete set null,
  reviewed_at timestamptz
);

create index if not exists orders_user_created_idx on public.orders(user_id, created_at desc);
create index if not exists orders_status_created_idx on public.orders(status, created_at desc);
create index if not exists orders_buyer_email_idx on public.orders using btree (lower(buyer_email));

create table if not exists public.product_entitlements (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete cascade,
  source_order_id uuid unique references public.orders(id) on delete set null,
  granted_by uuid references auth.users(id) on delete set null,
  granted_at timestamptz not null default now(),
  unique(user_id, product_id)
);

create index if not exists entitlements_user_idx on public.product_entitlements(user_id, granted_at desc);

alter table public.orders enable row level security;
alter table public.product_entitlements enable row level security;

drop policy if exists "Users read own orders" on public.orders;
create policy "Users read own orders"
  on public.orders for select to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists "Admins manage orders" on public.orders;
create policy "Admins manage orders"
  on public.orders for all to authenticated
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

grant select on public.orders to authenticated;
grant select on public.product_entitlements to authenticated;
grant insert, update, delete on public.orders to authenticated;
grant insert, update, delete on public.product_entitlements to authenticated;

-- Buyers create orders through this function so price, email, owner and status
-- are derived securely rather than trusted from browser input.
create or replace function public.create_premium_order(p_product_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_email text := auth.jwt() ->> 'email';
  v_product public.products%rowtype;
  v_order_id uuid;
begin
  if v_user_id is null then
    raise exception 'Please sign in before ordering.';
  end if;
  if coalesce(v_email, '') = '' then
    raise exception 'Account email is unavailable.';
  end if;

  select * into v_product
  from public.products
  where id = p_product_id
    and status = 'published'
    and access_type = 'premium';

  if not found then
    raise exception 'This premium product is not available.';
  end if;

  if exists (
    select 1 from public.product_entitlements
    where user_id = v_user_id and product_id = p_product_id
  ) then
    raise exception 'You already have access to this product.';
  end if;

  insert into public.orders(user_id, product_id, buyer_email, amount_idr)
  values (v_user_id, p_product_id, lower(v_email), v_product.price_idr)
  returning id into v_order_id;

  return v_order_id;
end;
$$;

-- Approve and grant access in one database transaction.
create or replace function public.admin_approve_order(p_order_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.orders%rowtype;
begin
  if not coalesce(public.is_admin(), false) then
    raise exception 'Administrator access required.';
  end if;

  select * into v_order
  from public.orders
  where id = p_order_id
  for update;

  if not found then
    raise exception 'Order not found.';
  end if;
  if v_order.status <> 'pending' then
    raise exception 'Only pending orders can be approved.';
  end if;

  insert into public.product_entitlements(user_id, product_id, source_order_id, granted_by)
  values (v_order.user_id, v_order.product_id, v_order.id, auth.uid())
  on conflict (user_id, product_id) do nothing;

  update public.orders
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

  update public.orders
  set status = 'rejected', reviewed_by = auth.uid(), reviewed_at = now()
  where id = p_order_id and status = 'pending';

  if not found then
    raise exception 'Order not found or no longer pending.';
  end if;
end;
$$;

revoke all on function public.create_premium_order(uuid) from public, anon;
revoke all on function public.admin_approve_order(uuid) from public, anon;
revoke all on function public.admin_reject_order(uuid) from public, anon;
grant execute on function public.create_premium_order(uuid) to authenticated;
grant execute on function public.admin_approve_order(uuid) to authenticated;
grant execute on function public.admin_reject_order(uuid) to authenticated;

-- Premium delivery is visible only to its owner with an entitlement, or admin.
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
          or exists (
            select 1 from public.product_entitlements e
            where e.product_id = p.id and e.user_id = (select auth.uid())
          )
        )
    )
  );

-- Anonymous visitors may still read published free delivery content only.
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
