-- M61 Hub: realtime support chat (instant messages + typing indicators)
-- Enable Postgres Changes for support messages and ticket list updates.
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'support_ticket_messages'
  ) then
    alter publication supabase_realtime add table public.support_ticket_messages;
  end if;
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'support_tickets'
  ) then
    alter publication supabase_realtime add table public.support_tickets;
  end if;
end $$;

-- Private Broadcast channels: only the ticket owner and admins can exchange typing events.
drop policy if exists "Ticket members receive support typing" on realtime.messages;
create policy "Ticket members receive support typing"
on realtime.messages for select to authenticated
using (
  realtime.messages.extension = 'broadcast'
  and split_part(realtime.topic(), ':', 1) = 'support-ticket'
  and case
    when split_part(realtime.topic(), ':', 2) ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    then exists (
      select 1 from public.support_tickets t
      where t.id = split_part(realtime.topic(), ':', 2)::uuid
        and (t.user_id = auth.uid() or public.is_admin())
    )
    else false
  end
);

drop policy if exists "Ticket members send support typing" on realtime.messages;
create policy "Ticket members send support typing"
on realtime.messages for insert to authenticated
with check (
  realtime.messages.extension = 'broadcast'
  and split_part(realtime.topic(), ':', 1) = 'support-ticket'
  and case
    when split_part(realtime.topic(), ':', 2) ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    then exists (
      select 1 from public.support_tickets t
      where t.id = split_part(realtime.topic(), ':', 2)::uuid
        and (t.user_id = auth.uid() or public.is_admin())
    )
    else false
  end
);
