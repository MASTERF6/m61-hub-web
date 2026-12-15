-- Fix missing SQL table privileges for payment proof access.
-- Row Level Security policies continue to enforce per-user/admin access.
grant select, insert, update, delete on table public.payment_proofs to authenticated;
