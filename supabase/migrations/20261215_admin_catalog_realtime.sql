-- Enable Realtime for remaining M61 Hub live-update tables.
-- Safe to run more than once.
do $$
declare t text;
begin
  foreach t in array array['products','profiles','issue_reports','product_reviews','support_tickets'] loop
    if to_regclass('public.' || t) is not null
      and not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename=t)
    then execute format('alter publication supabase_realtime add table public.%I',t);
    end if;
  end loop;
end $$;
