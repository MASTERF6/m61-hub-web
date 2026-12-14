-- M61 Hub: account registry + authorized private product-file downloads
-- Run once in Supabase SQL Editor after the existing M61 Hub database setup.
-- This does NOT expose passwords, auth tokens, or private auth metadata.

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  role text not null default 'user',
  created_at timestamptz not null default now()
);

alter table public.profiles
  add column if not exists email text,
  add column if not exists role text not null default 'user',
  add column if not exists created_at timestamptz not null default now();

create or replace function public.handle_new_auth_user_profile()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, email, role, created_at)
  values (new.id, lower(new.email), 'user', coalesce(new.created_at, now()))
  on conflict (id) do update
    set email = excluded.email;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created_profile on auth.users;
create trigger on_auth_user_created_profile
after insert on auth.users
for each row execute function public.handle_new_auth_user_profile();

insert into public.profiles (id, email, role, created_at)
select id, lower(email), 'user', coalesce(created_at, now())
from auth.users
on conflict (id) do update
  set email = excluded.email;

alter table public.profiles enable row level security;

drop policy if exists "Admins can read registered account profiles" on public.profiles;
create policy "Admins can read registered account profiles"
  on public.profiles
  for select
  to authenticated
  using ((select public.is_admin()));

grant select on public.profiles to authenticated;

-- The bucket remains private. Free published files can be read publicly;
-- premium files require an active entitlement, while admins can manage files.
drop policy if exists "Public can download published free product files" on storage.objects;
create policy "Public can download published free product files"
  on storage.objects
  for select
  to anon
  using (
    bucket_id = 'm61-product-files'
    and exists (
      select 1 from public.products p
      where p.id::text = split_part(storage.objects.name, '/', 1)
        and p.status = 'published'
        and p.access_type = 'free'
    )
  );

drop policy if exists "Authorized users can download product files" on storage.objects;
create policy "Authorized users can download product files"
  on storage.objects
  for select
  to authenticated
  using (
    bucket_id = 'm61-product-files'
    and (
      (select public.is_admin())
      or exists (
        select 1 from public.products p
        where p.id::text = split_part(storage.objects.name, '/', 1)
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
    )
  );
