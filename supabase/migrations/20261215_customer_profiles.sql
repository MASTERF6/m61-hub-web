-- M61 Hub: editable customer profile fields
alter table public.profiles
  add column if not exists display_name text,
  add column if not exists whatsapp text,
  add column if not exists updated_at timestamptz not null default now();

alter table public.profiles
  drop constraint if exists profiles_display_name_length,
  add constraint profiles_display_name_length
    check (display_name is null or char_length(display_name) between 1 and 60),
  drop constraint if exists profiles_whatsapp_length,
  add constraint profiles_whatsapp_length
    check (whatsapp is null or char_length(whatsapp) between 8 and 24);

drop policy if exists "Users update own customer profile" on public.profiles;
create policy "Users update own customer profile"
on public.profiles for update to authenticated
using (id = auth.uid())
with check (id = auth.uid());

revoke update on public.profiles from anon, authenticated;
grant update (display_name, whatsapp, updated_at) on public.profiles to authenticated;
