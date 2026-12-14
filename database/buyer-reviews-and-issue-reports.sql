-- M61 Hub: buyer reviews and issue/bug reports
-- Run once in Supabase SQL Editor after the existing M61 Hub migrations.

create table if not exists public.product_reviews (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  rating integer not null check (rating between 1 and 5),
  comment text not null check (char_length(trim(comment)) between 3 and 1200),
  admin_reply text check (admin_reply is null or char_length(admin_reply) <= 2000),
  replied_at timestamptz,
  created_at timestamptz not null default now(),
  unique (product_id, user_id)
);

create index if not exists product_reviews_product_created_idx
  on public.product_reviews(product_id, created_at desc);

alter table public.product_reviews enable row level security;

drop policy if exists "Public can read reviews for published products" on public.product_reviews;
create policy "Public can read reviews for published products"
  on public.product_reviews
  for select
  to anon, authenticated
  using (
    exists (
      select 1 from public.products p
      where p.id = product_reviews.product_id and p.status = 'published'
    )
  );

drop policy if exists "Verified buyers can write one review" on public.product_reviews;
create policy "Verified buyers can write one review"
  on public.product_reviews
  for insert
  to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.orders o
      where o.user_id = (select auth.uid())
        and o.product_id = product_reviews.product_id
        and o.status = 'approved'
    )
  );

drop policy if exists "Admins can manage product review replies" on public.product_reviews;
create policy "Admins can manage product review replies"
  on public.product_reviews
  for update
  to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

grant select on public.product_reviews to anon, authenticated;
grant insert (product_id, rating, comment) on public.product_reviews to authenticated;
grant update (admin_reply, replied_at) on public.product_reviews to authenticated;

create table if not exists public.issue_reports (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  user_email text not null default lower(coalesce(auth.jwt() ->> 'email', '')),
  product_id uuid references public.products(id) on delete set null,
  category text not null check (category in ('bug','script','download','other')),
  title text not null check (char_length(trim(title)) between 3 and 120),
  description text not null check (char_length(trim(description)) between 5 and 3000),
  status text not null default 'open' check (status in ('open','in_progress','resolved')),
  admin_reply text check (admin_reply is null or char_length(admin_reply) <= 2000),
  replied_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists issue_reports_created_idx
  on public.issue_reports(created_at desc);
create index if not exists issue_reports_user_created_idx
  on public.issue_reports(user_id, created_at desc);

alter table public.issue_reports enable row level security;

drop policy if exists "Users can submit issue reports" on public.issue_reports;
create policy "Users can submit issue reports"
  on public.issue_reports
  for insert
  to authenticated
  with check (user_id = (select auth.uid()));

drop policy if exists "Users can read their own issue reports" on public.issue_reports;
create policy "Users can read their own issue reports"
  on public.issue_reports
  for select
  to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists "Admins can read all issue reports" on public.issue_reports;
create policy "Admins can read all issue reports"
  on public.issue_reports
  for select
  to authenticated
  using ((select public.is_admin()));

drop policy if exists "Admins can reply to issue reports" on public.issue_reports;
create policy "Admins can reply to issue reports"
  on public.issue_reports
  for update
  to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

grant select on public.issue_reports to authenticated;
grant insert (product_id, category, title, description) on public.issue_reports to authenticated;
grant update (status, admin_reply, replied_at) on public.issue_reports to authenticated;
