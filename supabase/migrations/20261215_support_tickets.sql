-- M61 Hub support tickets
create table if not exists public.support_tickets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  subject text not null check (char_length(trim(subject)) between 5 and 140),
  category text not null default 'general' check (category in ('account','payment','product_access','voucher','technical','general')),
  status text not null default 'open' check (status in ('open','in_progress','answered','closed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.support_ticket_messages (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null references public.support_tickets(id) on delete cascade,
  sender_id uuid not null references auth.users(id) on delete cascade,
  sender_role text not null check (sender_role in ('user','admin')),
  message text not null check (char_length(trim(message)) between 1 and 5000),
  created_at timestamptz not null default now()
);

create index if not exists support_tickets_user_updated_idx
  on public.support_tickets(user_id, updated_at desc);
create index if not exists support_tickets_status_updated_idx
  on public.support_tickets(status, updated_at desc);
create index if not exists support_ticket_messages_ticket_created_idx
  on public.support_ticket_messages(ticket_id, created_at asc);

alter table public.support_tickets enable row level security;
alter table public.support_ticket_messages enable row level security;

revoke all on public.support_tickets from anon;
revoke all on public.support_ticket_messages from anon;
grant select, insert, update on public.support_tickets to authenticated;
grant select, insert on public.support_ticket_messages to authenticated;

drop policy if exists "Users and admins read support tickets" on public.support_tickets;
create policy "Users and admins read support tickets"
on public.support_tickets for select to authenticated
using (user_id = auth.uid() or public.is_admin());

drop policy if exists "Users create own support tickets" on public.support_tickets;
create policy "Users create own support tickets"
on public.support_tickets for insert to authenticated
with check (user_id = auth.uid() and status = 'open');

drop policy if exists "Admins update support tickets" on public.support_tickets;
create policy "Admins update support tickets"
on public.support_tickets for update to authenticated
using (public.is_admin())
with check (public.is_admin());

drop policy if exists "Users and admins read ticket messages" on public.support_ticket_messages;
create policy "Users and admins read ticket messages"
on public.support_ticket_messages for select to authenticated
using (
  public.is_admin()
  or exists (
    select 1 from public.support_tickets t
    where t.id = ticket_id and t.user_id = auth.uid()
  )
);

drop policy if exists "Users create messages in own open tickets" on public.support_ticket_messages;
create policy "Users create messages in own open tickets"
on public.support_ticket_messages for insert to authenticated
with check (
  sender_id = auth.uid()
  and sender_role = 'user'
  and exists (
    select 1 from public.support_tickets t
    where t.id = ticket_id and t.user_id = auth.uid() and t.status <> 'closed'
  )
);

drop policy if exists "Admins create ticket replies" on public.support_ticket_messages;
create policy "Admins create ticket replies"
on public.support_ticket_messages for insert to authenticated
with check (public.is_admin() and sender_id = auth.uid() and sender_role = 'admin');

create or replace function public.touch_support_ticket_updated_at()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.support_tickets
  set updated_at = now()
  where id = new.ticket_id;
  return new;
end;
$$;

revoke all on function public.touch_support_ticket_updated_at() from public, anon, authenticated;
drop trigger if exists support_message_touch_ticket on public.support_ticket_messages;
create trigger support_message_touch_ticket
after insert on public.support_ticket_messages
for each row execute function public.touch_support_ticket_updated_at();
