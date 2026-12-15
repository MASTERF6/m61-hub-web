-- M61 Hub: private payment proof uploads for pending orders
create table if not exists public.payment_proofs (
  order_id uuid primary key references public.orders(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  storage_path text not null,
  mime_type text not null check (mime_type in ('image/jpeg','image/png','image/webp')),
  uploaded_at timestamptz not null default now()
);

create index if not exists payment_proofs_user_id_idx on public.payment_proofs(user_id);
alter table public.payment_proofs enable row level security;

drop policy if exists "Users read own payment proofs" on public.payment_proofs;
create policy "Users read own payment proofs" on public.payment_proofs
for select to authenticated using (user_id = auth.uid() or public.is_admin());

drop policy if exists "Users add own pending payment proofs" on public.payment_proofs;
create policy "Users add own pending payment proofs" on public.payment_proofs
for insert to authenticated with check (
  user_id = auth.uid()
  and exists (select 1 from public.orders o where o.id = order_id and o.user_id = auth.uid() and o.status = 'pending')
);

drop policy if exists "Users update own pending payment proofs" on public.payment_proofs;
create policy "Users update own pending payment proofs" on public.payment_proofs
for update to authenticated using (
  user_id = auth.uid()
  and exists (select 1 from public.orders o where o.id = order_id and o.user_id = auth.uid() and o.status = 'pending')
) with check (
  user_id = auth.uid()
  and exists (select 1 from public.orders o where o.id = order_id and o.user_id = auth.uid() and o.status = 'pending')
);

drop policy if exists "Admins manage payment proofs" on public.payment_proofs;
create policy "Admins manage payment proofs" on public.payment_proofs
for all to authenticated using (public.is_admin()) with check (public.is_admin());

insert into storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
values ('m61-payment-proofs','m61-payment-proofs',false,5242880,array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set
  public=false,
  file_size_limit=5242880,
  allowed_mime_types=array['image/jpeg','image/png','image/webp'];

drop policy if exists "Users upload own pending payment proof files" on storage.objects;
create policy "Users upload own pending payment proof files" on storage.objects
for insert to authenticated with check (
  bucket_id='m61-payment-proofs'
  and (storage.foldername(name))[1]=auth.uid()::text
  and exists (
    select 1 from public.orders o
    where o.id::text=(storage.foldername(name))[2]
      and o.user_id=auth.uid() and o.status='pending'
  )
);

drop policy if exists "Users update own pending payment proof files" on storage.objects;
create policy "Users update own pending payment proof files" on storage.objects
for update to authenticated using (
  bucket_id='m61-payment-proofs'
  and (storage.foldername(name))[1]=auth.uid()::text
  and exists (
    select 1 from public.orders o
    where o.id::text=(storage.foldername(name))[2]
      and o.user_id=auth.uid() and o.status='pending'
  )
) with check (
  bucket_id='m61-payment-proofs'
  and (storage.foldername(name))[1]=auth.uid()::text
  and exists (
    select 1 from public.orders o
    where o.id::text=(storage.foldername(name))[2]
      and o.user_id=auth.uid() and o.status='pending'
  )
);

drop policy if exists "Users and admins read payment proof files" on storage.objects;
create policy "Users and admins read payment proof files" on storage.objects
for select to authenticated using (
  bucket_id='m61-payment-proofs'
  and (
    (storage.foldername(name))[1]=auth.uid()::text
    or public.is_admin()
  )
);
