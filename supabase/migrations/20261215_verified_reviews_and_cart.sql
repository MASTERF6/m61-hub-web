-- M61 Hub: verified reviews and grouped premium cart checkout
-- Run once in Supabase SQL Editor. Existing single-order functions remain available.

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS cart_group_id uuid;

CREATE INDEX IF NOT EXISTS orders_cart_group_id_idx
  ON public.orders (cart_group_id)
  WHERE cart_group_id IS NOT NULL;

-- Reviews: require both an approved order and a currently active entitlement.
DROP POLICY IF EXISTS "Verified buyers can write one review" ON public.product_reviews;
DROP POLICY IF EXISTS "Verified active buyers can write one review" ON public.product_reviews;

CREATE POLICY "Verified active buyers can write one review"
ON public.product_reviews
FOR INSERT
TO authenticated
WITH CHECK (
  user_id = (SELECT auth.uid())
  AND admin_reply IS NULL
  AND replied_at IS NULL
  AND EXISTS (
    SELECT 1
    FROM public.orders AS o
    JOIN public.product_entitlements AS e
      ON e.user_id = o.user_id
     AND e.product_id = o.product_id
    WHERE o.user_id = (SELECT auth.uid())
      AND o.product_id = product_reviews.product_id
      AND o.status = 'approved'
      AND (e.expires_at IS NULL OR e.expires_at > pg_catalog.now())
  )
);

-- Owner edit is exposed only through a restricted RPC; admin_reply and ownership
-- fields cannot be changed by this function.
CREATE OR REPLACE FUNCTION public.update_own_product_review(
  p_review_id uuid,
  p_rating integer,
  p_comment text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_product_id uuid;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Login diperlukan.';
  END IF;
  IF p_rating IS NULL OR p_rating < 1 OR p_rating > 5 THEN
    RAISE EXCEPTION 'Rating harus 1 sampai 5.';
  END IF;
  IF p_comment IS NULL OR pg_catalog.length(pg_catalog.btrim(p_comment)) < 3
     OR pg_catalog.length(pg_catalog.btrim(p_comment)) > 1200 THEN
    RAISE EXCEPTION 'Ulasan harus 3 sampai 1.200 karakter.';
  END IF;

  SELECT r.product_id INTO v_product_id
  FROM public.product_reviews AS r
  WHERE r.id = p_review_id AND r.user_id = v_user_id;

  IF v_product_id IS NULL THEN
    RAISE EXCEPTION 'Ulasan tidak ditemukan atau bukan milik akun ini.';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.orders AS o
    JOIN public.product_entitlements AS e
      ON e.user_id = o.user_id AND e.product_id = o.product_id
    WHERE o.user_id = v_user_id
      AND o.product_id = v_product_id
      AND o.status = 'approved'
      AND (e.expires_at IS NULL OR e.expires_at > pg_catalog.now())
  ) THEN
    RAISE EXCEPTION 'Akses produk aktif diperlukan untuk mengubah ulasan.';
  END IF;

  UPDATE public.product_reviews
  SET rating = p_rating, comment = pg_catalog.btrim(p_comment)
  WHERE id = p_review_id AND user_id = v_user_id;
END;
$$;

REVOKE ALL ON FUNCTION public.update_own_product_review(uuid, integer, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_own_product_review(uuid, integer, text) TO authenticated;

-- Creates one pending order per premium product, sharing one checkout group.
-- Prices and product status are read from the database, never from the browser.
CREATE OR REPLACE FUNCTION public.create_premium_cart_orders(p_product_ids uuid[])
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_email text := auth.jwt() ->> 'email';
  v_group_id uuid := pg_catalog.gen_random_uuid();
  v_count integer;
  v_inserted integer;
  v_total bigint;
  v_order_ids uuid[];
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Login diperlukan untuk checkout.';
  END IF;
  IF v_email IS NULL OR pg_catalog.btrim(v_email) = '' THEN
    RAISE EXCEPTION 'Email akun tidak tersedia.';
  END IF;
  IF p_product_ids IS NULL OR pg_catalog.cardinality(p_product_ids) < 1
     OR pg_catalog.cardinality(p_product_ids) > 20 THEN
    RAISE EXCEPTION 'Keranjang harus berisi 1 sampai 20 produk premium.';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_catalog.unnest(p_product_ids) AS x WHERE x IS NULL)
     OR (SELECT pg_catalog.count(DISTINCT x) FROM pg_catalog.unnest(p_product_ids) AS x)
        <> pg_catalog.cardinality(p_product_ids) THEN
    RAISE EXCEPTION 'Keranjang berisi produk duplikat atau tidak valid.';
  END IF;

  SELECT pg_catalog.count(*), COALESCE(pg_catalog.sum(p.price_idr), 0)
  INTO v_count, v_total
  FROM public.products AS p
  WHERE p.id = ANY(p_product_ids)
    AND p.status = 'published'
    AND p.access_type = 'premium'
    AND p.price_idr > 0;

  IF v_count <> pg_catalog.cardinality(p_product_ids) THEN
    RAISE EXCEPTION 'Ada produk yang tidak tersedia atau bukan produk premium.';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.orders AS o
    WHERE o.user_id = v_user_id
      AND o.product_id = ANY(p_product_ids)
      AND o.status = 'pending'
  ) THEN
    RAISE EXCEPTION 'Masih ada pesanan menunggu untuk salah satu produk di keranjang. Hubungi admin untuk memeriksa pesanan tersebut.';
  END IF;

  WITH inserted AS (
    INSERT INTO public.orders
      (user_id, product_id, buyer_email, amount_idr, status, cart_group_id)
    SELECT v_user_id, p.id, v_email, p.price_idr, 'pending', v_group_id
    FROM public.products AS p
    WHERE p.id = ANY(p_product_ids)
      AND p.status = 'published'
      AND p.access_type = 'premium'
    RETURNING id
  )
  SELECT pg_catalog.count(*), pg_catalog.array_agg(id)
  INTO v_inserted, v_order_ids
  FROM inserted;

  IF v_inserted <> v_count THEN
    RAISE EXCEPTION 'Checkout tidak dapat dibuat secara lengkap.';
  END IF;

  RETURN pg_catalog.jsonb_build_object(
    'cart_group_id', v_group_id,
    'order_ids', v_order_ids,
    'item_count', v_inserted,
    'total_idr', v_total
  );
END;
$$;

REVOKE ALL ON FUNCTION public.create_premium_cart_orders(uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_premium_cart_orders(uuid[]) TO authenticated;

-- Admin batch approval: only pending orders in the supplied group are approved.
CREATE OR REPLACE FUNCTION public.admin_approve_order_batch(
  p_cart_group_id uuid,
  p_duration_minutes integer
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_order record;
  v_count integer := 0;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Akses admin diperlukan.';
  END IF;
  IF p_duration_minutes IS NULL OR p_duration_minutes < 1 OR p_duration_minutes > 525600 THEN
    RAISE EXCEPTION 'Durasi akses harus 1 sampai 525.600 menit.';
  END IF;

  FOR v_order IN
    SELECT o.id, o.user_id, o.product_id
    FROM public.orders AS o
    WHERE o.cart_group_id = p_cart_group_id
      AND o.status = 'pending'
    FOR UPDATE
  LOOP
    INSERT INTO public.product_entitlements
      (user_id, product_id, source_order_id, granted_by, granted_at, expires_at)
    VALUES
      (v_order.user_id, v_order.product_id, v_order.id, auth.uid(),
       pg_catalog.now(), pg_catalog.now() + pg_catalog.make_interval(mins => p_duration_minutes))
    ON CONFLICT (user_id, product_id)
    DO UPDATE SET
      source_order_id = EXCLUDED.source_order_id,
      granted_by = EXCLUDED.granted_by,
      granted_at = EXCLUDED.granted_at,
      expires_at = EXCLUDED.expires_at;

    UPDATE public.orders
    SET status = 'approved', reviewed_by = auth.uid(), reviewed_at = pg_catalog.now()
    WHERE id = v_order.id AND status = 'pending';
    v_count := v_count + 1;
  END LOOP;

  IF v_count = 0 THEN
    RAISE EXCEPTION 'Tidak ada pesanan pending pada grup checkout ini.';
  END IF;
  RETURN v_count;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_approve_order_batch(uuid, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_approve_order_batch(uuid, integer) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_reject_order_batch(p_cart_group_id uuid)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_count integer;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Akses admin diperlukan.';
  END IF;
  UPDATE public.orders
  SET status = 'rejected', reviewed_by = auth.uid(), reviewed_at = pg_catalog.now()
  WHERE cart_group_id = p_cart_group_id AND status = 'pending';
  GET DIAGNOSTICS v_count = ROW_COUNT;
  IF v_count = 0 THEN
    RAISE EXCEPTION 'Tidak ada pesanan pending pada grup checkout ini.';
  END IF;
  RETURN v_count;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_reject_order_batch(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_reject_order_batch(uuid) TO authenticated;
