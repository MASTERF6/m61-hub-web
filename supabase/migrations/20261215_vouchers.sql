-- M61 Hub: secure voucher and coupon checkout
-- Run once in Supabase SQL Editor.

CREATE TABLE IF NOT EXISTS public.vouchers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE,
  discount_type text NOT NULL CHECK (discount_type IN ('percent','fixed')),
  discount_value integer NOT NULL CHECK (discount_value > 0),
  min_subtotal_idr integer NOT NULL DEFAULT 0 CHECK (min_subtotal_idr >= 0),
  max_discount_idr integer CHECK (max_discount_idr IS NULL OR max_discount_idr > 0),
  starts_at timestamptz,
  expires_at timestamptz,
  max_redemptions integer CHECK (max_redemptions IS NULL OR max_redemptions > 0),
  redemption_count integer NOT NULL DEFAULT 0 CHECK (redemption_count >= 0),
  is_active boolean NOT NULL DEFAULT true,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT vouchers_code_uppercase CHECK (code = upper(code)),
  CONSTRAINT vouchers_percent_range CHECK (discount_type <> 'percent' OR discount_value <= 100),
  CONSTRAINT vouchers_date_range CHECK (starts_at IS NULL OR expires_at IS NULL OR expires_at > starts_at)
);

CREATE TABLE IF NOT EXISTS public.coupon_redemptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  voucher_id uuid NOT NULL REFERENCES public.vouchers(id) ON DELETE RESTRICT,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  cart_group_id uuid NOT NULL UNIQUE,
  discount_idr integer NOT NULL CHECK (discount_idr > 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (voucher_id, user_id)
);

ALTER TABLE public.vouchers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.coupon_redemptions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins manage vouchers" ON public.vouchers;
CREATE POLICY "Admins manage vouchers" ON public.vouchers
FOR ALL TO authenticated
USING ((SELECT public.is_admin()))
WITH CHECK ((SELECT public.is_admin()));

DROP POLICY IF EXISTS "Admins read coupon redemptions" ON public.coupon_redemptions;
CREATE POLICY "Admins read coupon redemptions" ON public.coupon_redemptions
FOR SELECT TO authenticated
USING ((SELECT public.is_admin()));

GRANT SELECT, INSERT, UPDATE, DELETE ON public.vouchers TO authenticated;
GRANT SELECT ON public.coupon_redemptions TO authenticated;
REVOKE ALL ON public.vouchers FROM anon;
REVOKE ALL ON public.coupon_redemptions FROM anon;

CREATE OR REPLACE FUNCTION public.preview_cart_coupon(
  p_product_ids uuid[],
  p_coupon_code text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_voucher public.vouchers%rowtype;
  v_subtotal bigint;
  v_discount bigint;
  v_total bigint;
BEGIN
  IF v_user_id IS NULL THEN RAISE EXCEPTION 'Login diperlukan.'; END IF;
  IF p_product_ids IS NULL OR pg_catalog.cardinality(p_product_ids) < 1 OR pg_catalog.cardinality(p_product_ids) > 20 THEN
    RAISE EXCEPTION 'Keranjang tidak valid.';
  END IF;

  SELECT count(*), COALESCE(sum(p.price_idr),0)
  INTO v_total, v_subtotal
  FROM public.products p
  WHERE p.id = ANY(p_product_ids) AND p.status='published'
    AND p.access_type='premium' AND p.price_idr > 0;
  IF v_total <> pg_catalog.cardinality(p_product_ids) THEN
    RAISE EXCEPTION 'Ada produk yang tidak tersedia.';
  END IF;

  SELECT * INTO v_voucher
  FROM public.vouchers v
  WHERE v.code = pg_catalog.upper(pg_catalog.btrim(p_coupon_code))
  LIMIT 1;

  IF NOT FOUND OR NOT v_voucher.is_active THEN RAISE EXCEPTION 'Kode voucher tidak ditemukan atau tidak aktif.'; END IF;
  IF v_voucher.starts_at IS NOT NULL AND v_voucher.starts_at > pg_catalog.now() THEN RAISE EXCEPTION 'Voucher belum mulai berlaku.'; END IF;
  IF v_voucher.expires_at IS NOT NULL AND v_voucher.expires_at <= pg_catalog.now() THEN RAISE EXCEPTION 'Voucher sudah kedaluwarsa.'; END IF;
  IF v_voucher.max_redemptions IS NOT NULL AND v_voucher.redemption_count >= v_voucher.max_redemptions THEN RAISE EXCEPTION 'Kuota voucher sudah habis.'; END IF;
  IF v_subtotal < v_voucher.min_subtotal_idr THEN RAISE EXCEPTION 'Minimum belanja belum terpenuhi.'; END IF;
  IF EXISTS (SELECT 1 FROM public.coupon_redemptions r WHERE r.voucher_id=v_voucher.id AND r.user_id=v_user_id) THEN
    RAISE EXCEPTION 'Voucher ini sudah pernah digunakan oleh akun kamu.';
  END IF;

  IF v_voucher.discount_type='percent' THEN
    v_discount := pg_catalog.floor(v_subtotal * v_voucher.discount_value / 100.0);
  ELSE
    v_discount := v_voucher.discount_value;
  END IF;
  IF v_voucher.max_discount_idr IS NOT NULL THEN v_discount := LEAST(v_discount,v_voucher.max_discount_idr); END IF;
  v_discount := LEAST(v_discount,v_subtotal - v_total);
  IF v_discount <= 0 THEN RAISE EXCEPTION 'Voucher tidak menghasilkan diskon untuk keranjang ini.'; END IF;
  v_total := v_subtotal - v_discount;

  RETURN pg_catalog.jsonb_build_object(
    'coupon_code',v_voucher.code,
    'subtotal_idr',v_subtotal,
    'discount_idr',v_discount,
    'total_after_discount_idr',v_total
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.create_premium_cart_orders_with_coupon(
  p_product_ids uuid[],
  p_coupon_code text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_email text := auth.jwt() ->> 'email';
  v_group_id uuid := pg_catalog.gen_random_uuid();
  v_voucher public.vouchers%rowtype;
  v_subtotal bigint;
  v_discount bigint := 0;
  v_remaining bigint := 0;
  v_total bigint;
  v_count integer;
  v_inserted integer := 0;
  v_order_ids uuid[] := ARRAY[]::uuid[];
  v_product record;
  v_amount integer;
  v_used_discount integer;
BEGIN
  IF v_user_id IS NULL THEN RAISE EXCEPTION 'Login diperlukan untuk checkout.'; END IF;
  IF v_email IS NULL OR pg_catalog.btrim(v_email)='' THEN RAISE EXCEPTION 'Email akun tidak tersedia.'; END IF;
  IF p_product_ids IS NULL OR pg_catalog.cardinality(p_product_ids)<1 OR pg_catalog.cardinality(p_product_ids)>20 THEN
    RAISE EXCEPTION 'Keranjang harus berisi 1 sampai 20 produk premium.';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_catalog.unnest(p_product_ids) x WHERE x IS NULL)
     OR (SELECT count(DISTINCT x) FROM pg_catalog.unnest(p_product_ids) x) <> pg_catalog.cardinality(p_product_ids) THEN
    RAISE EXCEPTION 'Keranjang berisi produk duplikat atau tidak valid.';
  END IF;

  SELECT count(*),COALESCE(sum(p.price_idr),0)
  INTO v_count,v_subtotal
  FROM public.products p
  WHERE p.id=ANY(p_product_ids) AND p.status='published' AND p.access_type='premium' AND p.price_idr>0;
  IF v_count<>pg_catalog.cardinality(p_product_ids) THEN RAISE EXCEPTION 'Ada produk yang tidak tersedia atau bukan premium.'; END IF;
  IF EXISTS (SELECT 1 FROM public.orders o WHERE o.user_id=v_user_id AND o.product_id=ANY(p_product_ids) AND o.status='pending') THEN
    RAISE EXCEPTION 'Masih ada pesanan pending untuk salah satu produk di keranjang.';
  END IF;

  IF p_coupon_code IS NOT NULL AND pg_catalog.btrim(p_coupon_code)<>'' THEN
    SELECT * INTO v_voucher FROM public.vouchers v
    WHERE v.code=pg_catalog.upper(pg_catalog.btrim(p_coupon_code))
    FOR UPDATE;
    IF NOT FOUND OR NOT v_voucher.is_active THEN RAISE EXCEPTION 'Kode voucher tidak ditemukan atau tidak aktif.'; END IF;
    IF v_voucher.starts_at IS NOT NULL AND v_voucher.starts_at>pg_catalog.now() THEN RAISE EXCEPTION 'Voucher belum mulai berlaku.'; END IF;
    IF v_voucher.expires_at IS NOT NULL AND v_voucher.expires_at<=pg_catalog.now() THEN RAISE EXCEPTION 'Voucher sudah kedaluwarsa.'; END IF;
    IF v_voucher.max_redemptions IS NOT NULL AND v_voucher.redemption_count>=v_voucher.max_redemptions THEN RAISE EXCEPTION 'Kuota voucher sudah habis.'; END IF;
    IF v_subtotal<v_voucher.min_subtotal_idr THEN RAISE EXCEPTION 'Minimum belanja belum terpenuhi.'; END IF;
    IF EXISTS (SELECT 1 FROM public.coupon_redemptions r WHERE r.voucher_id=v_voucher.id AND r.user_id=v_user_id) THEN
      RAISE EXCEPTION 'Voucher ini sudah pernah digunakan oleh akun kamu.';
    END IF;
    IF v_voucher.discount_type='percent' THEN v_discount:=pg_catalog.floor(v_subtotal*v_voucher.discount_value/100.0);
    ELSE v_discount:=v_voucher.discount_value; END IF;
    IF v_voucher.max_discount_idr IS NOT NULL THEN v_discount:=LEAST(v_discount,v_voucher.max_discount_idr); END IF;
    v_discount:=LEAST(v_discount,v_subtotal-v_count);
    IF v_discount<=0 THEN RAISE EXCEPTION 'Voucher tidak menghasilkan diskon.'; END IF;
  END IF;

  v_total:=v_subtotal-v_discount;
  v_remaining:=v_discount;

  FOR v_product IN
    SELECT p.id,p.price_idr FROM public.products p
    WHERE p.id=ANY(p_product_ids) AND p.status='published' AND p.access_type='premium'
    ORDER BY p.id
  LOOP
    v_used_discount:=LEAST(v_product.price_idr,v_remaining)::integer;
    v_amount:=v_product.price_idr-v_used_discount;
    INSERT INTO public.orders(user_id,product_id,buyer_email,amount_idr,status,cart_group_id)
    VALUES(v_user_id,v_product.id,pg_catalog.lower(v_email),v_amount,'pending',v_group_id)
    RETURNING id INTO STRICT v_product.id;
    v_order_ids:=pg_catalog.array_append(v_order_ids,v_product.id);
    v_remaining:=v_remaining-v_used_discount;
    v_inserted:=v_inserted+1;
  END LOOP;

  IF v_inserted<>v_count THEN RAISE EXCEPTION 'Checkout tidak dapat dibuat lengkap.'; END IF;

  IF v_discount>0 THEN
    INSERT INTO public.coupon_redemptions(voucher_id,user_id,cart_group_id,discount_idr)
    VALUES(v_voucher.id,v_user_id,v_group_id,v_discount);
    UPDATE public.vouchers SET redemption_count=redemption_count+1 WHERE id=v_voucher.id;
  END IF;

  RETURN pg_catalog.jsonb_build_object(
    'cart_group_id',v_group_id,'order_ids',v_order_ids,'item_count',v_inserted,
    'coupon_code',CASE WHEN v_discount>0 THEN v_voucher.code ELSE NULL END,
    'subtotal_idr',v_subtotal,'discount_idr',v_discount,'total_idr',v_total
  );
END;
$$;

REVOKE ALL ON FUNCTION public.preview_cart_coupon(uuid[],text) FROM PUBLIC,anon;
REVOKE ALL ON FUNCTION public.create_premium_cart_orders_with_coupon(uuid[],text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.preview_cart_coupon(uuid[],text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.create_premium_cart_orders_with_coupon(uuid[],text) TO authenticated;
