-- M61 Hub: wishlist / favorite products
-- Run once in Supabase SQL Editor after reviewing the migration.

CREATE TABLE IF NOT EXISTS public.wishlist_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT wishlist_items_user_product_unique UNIQUE (user_id, product_id)
);

ALTER TABLE public.wishlist_items ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users read own wishlist" ON public.wishlist_items;
CREATE POLICY "Users read own wishlist"
ON public.wishlist_items FOR SELECT TO authenticated
USING (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS "Users add to own wishlist" ON public.wishlist_items;
CREATE POLICY "Users add to own wishlist"
ON public.wishlist_items FOR INSERT TO authenticated
WITH CHECK (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS "Users remove from own wishlist" ON public.wishlist_items;
CREATE POLICY "Users remove from own wishlist"
ON public.wishlist_items FOR DELETE TO authenticated
USING (user_id = (SELECT auth.uid()));

GRANT SELECT, INSERT, DELETE ON public.wishlist_items TO authenticated;
REVOKE ALL ON public.wishlist_items FROM anon;
