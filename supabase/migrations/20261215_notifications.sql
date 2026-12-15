-- M61 Hub notifications
create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  notification_type text not null check (notification_type in ('order_approved','order_rejected','access_expiring')),
  title text not null,
  message text not null,
  link text not null default '/library.html',
  dedupe_key text not null,
  created_at timestamptz not null default now(),
  read_at timestamptz,
  unique(user_id,dedupe_key)
);

alter table public.notifications enable row level security;
revoke all on public.notifications from anon;
grant select on public.notifications to authenticated;
grant update (read_at) on public.notifications to authenticated;

drop policy if exists "Users read own notifications" on public.notifications;
create policy "Users read own notifications"
on public.notifications for select to authenticated
using (user_id = (select auth.uid()));

drop policy if exists "Users mark own notifications read" on public.notifications;
create policy "Users mark own notifications read"
on public.notifications for update to authenticated
using (user_id = (select auth.uid()))
with check (user_id = (select auth.uid()));

create or replace function public.notify_order_status_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_title text;
  v_message text;
  v_type text;
begin
  if old.status is not distinct from new.status then
    return new;
  end if;

  if new.status = 'approved' then
    v_type := 'order_approved';
    v_title := 'Pesanan disetujui';
    v_message := 'Pesananmu telah disetujui. Produk sekarang tersedia di My Library selama masa akses masih aktif.';
  elsif new.status = 'rejected' then
    v_type := 'order_rejected';
    v_title := 'Pesanan ditolak';
    v_message := 'Pesananmu ditolak. Buka riwayat pesanan atau hubungi admin jika perlu bantuan.';
  else
    return new;
  end if;

  insert into public.notifications(user_id,notification_type,title,message,link,dedupe_key)
  values (
    new.user_id,
    v_type,
    v_title,
    v_message,
    '/library.html',
    'order:' || new.id::text || ':' || new.status
  )
  on conflict (user_id,dedupe_key) do nothing;

  return new;
end;
$$;

revoke all on function public.notify_order_status_change() from public, anon, authenticated;

drop trigger if exists orders_notify_status_change on public.orders;
create trigger orders_notify_status_change
after update of status on public.orders
for each row
execute function public.notify_order_status_change();

create or replace function public.create_access_expiry_notifications()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_count integer := 0;
begin
  if v_user_id is null then
    raise exception 'Authentication required';
  end if;

  insert into public.notifications(user_id,notification_type,title,message,link,dedupe_key)
  select
    e.user_id,
    'access_expiring',
    'Akses hampir berakhir',
    'Akses produk ' || p.title || ' akan berakhir dalam 24 jam atau kurang. Periksa My Library untuk detailnya.',
    '/library.html',
    'entitlement:' || e.id::text || ':expiring'
  from public.product_entitlements e
  join public.products p on p.id = e.product_id
  where e.user_id = v_user_id
    and e.expires_at is not null
    and e.expires_at > now()
    and e.expires_at <= now() + interval '24 hours'
  on conflict (user_id,dedupe_key) do nothing;

  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

revoke all on function public.create_access_expiry_notifications() from public, anon;
grant execute on function public.create_access_expiry_notifications() to authenticated;
