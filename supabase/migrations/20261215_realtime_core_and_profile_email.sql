-- Keep the public profile email synchronized with Supabase Auth.
-- The auth.users table remains private; the frontend only reads profiles under RLS.
create or replace function public.sync_profile_email_from_auth()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles(id,email,role)
  values(new.id,new.email,'user')
  on conflict (id) do update set email=excluded.email;
  return new;
end;
$$;

revoke all on function public.sync_profile_email_from_auth() from public, anon, authenticated;
drop trigger if exists sync_profile_email_to_profile on auth.users;
create trigger sync_profile_email_to_profile
after insert or update of email on auth.users
for each row execute function public.sync_profile_email_from_auth();

update public.profiles p set email=u.email
from auth.users u where u.id=p.id and p.email is distinct from u.email;

-- Admins can read profile email addresses for support-ticket identification.
drop policy if exists "Admins read profiles for support" on public.profiles;
create policy "Admins read profiles for support"
on public.profiles for select to authenticated
using (public.is_admin());

-- Enable Postgres Changes for user-facing live updates.
do $$
declare t text;
begin
  foreach t in array array['notifications','orders','product_entitlements'] loop
    if not exists (
      select 1 from pg_publication_tables
      where pubname='supabase_realtime' and schemaname='public' and tablename=t
    ) then
      execute format('alter publication supabase_realtime add table public.%I',t);
    end if;
  end loop;
end $$;
