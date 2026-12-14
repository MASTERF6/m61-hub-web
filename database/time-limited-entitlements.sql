-- M61 Hub: time-limited premium entitlements
-- Run once in Supabase SQL Editor after orders-and-access.sql.
-- Access duration is selected by the admin when approving each order.

alter table public.product_entitlements
  add column if not exists expires_at timestamptz;

create index if not exists entitlements_active_lookup_idx
  on public.product_entitlements(user_id, product_id, expires_at);

drop function if exists public.admin_approve_order(uuid);

create function public.admin_approve_order(
  p_order_id uuid,
  p_duration_minutes integer
)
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

  if p_duration_minutes is null or p_duration_minutes < 1 or p_duration_minutes > 525600 then
    raise exception 'Access duration must be between 1 and 525600 minutes.';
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

  insert into public.product_entitlements(
    user_id, product_id, source_order_id, granted_by, granted_at, expires_at
  )
  values (
    v_order.user_id,
    v_order.product_id,
    v_order.id,
    auth.uid(),
    now(),
    now() + make_interval(mins => p_duration_minutes)
  )
  on conflict (user_id, product_id) do update
    set source_order_id = excluded.source_order_id,
        granted_by = excluded.granted_by,
        granted_at = excluded.granted_at,
        expires_at = excluded.expires_at;

  update public.orders
  set status = 'approved', reviewed_by = auth.uid(), reviewed_at = now()
  where id = v_order.id;
end;
$$;

revoke all on function public.admin_approve_order(uuid, integer) from public, anon;
grant execute on function public.admin_approve_order(uuid, integer) to authenticated;

-- Expired entitlements no longer unlock premium product content.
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
            where e.product_id = p.id
              and e.user_id = (select auth.uid())
              and (e.expires_at is null or e.expires_at > now())
          )
        )
    )
  );
