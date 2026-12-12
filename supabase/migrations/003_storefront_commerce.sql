-- Print3D customer storefront and owner operations.
-- Internal production costs are never exposed through the public catalog view.

ALTER TABLE public.users ALTER COLUMN email DROP NOT NULL;
ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS hidden BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS custom_img TEXT,
  ADD COLUMN IF NOT EXISTS internal_cost NUMERIC(10,2),
  ADD COLUMN IF NOT EXISTS labor_cost_mad NUMERIC(10,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS packaging_cost_mad NUMERIC(10,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS test_status TEXT NOT NULL DEFAULT 'needs_review'
    CHECK (test_status IN ('tested', 'needs_review'));
UPDATE public.products
SET internal_cost = COALESCE(internal_cost, internal_cost_mad),
    test_status = CASE WHEN print_test_status = 'tested' THEN 'tested' ELSE 'needs_review' END
WHERE internal_cost IS NULL OR test_status IS DISTINCT FROM
  CASE WHEN print_test_status = 'tested' THEN 'tested' ELSE 'needs_review' END;

ALTER TABLE public.shipping_zones
  ADD COLUMN IF NOT EXISTS city_en TEXT NOT NULL DEFAULT 'Other cities';

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS user_id UUID REFERENCES public.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS tracking_number TEXT,
  ADD COLUMN IF NOT EXISTS coupon_code TEXT,
  ADD COLUMN IF NOT EXISTS customer_notes TEXT,
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();
UPDATE public.orders SET status = 'received' WHERE status = 'awaiting_confirmation';
ALTER TABLE public.orders DROP CONSTRAINT IF EXISTS orders_status_check;
ALTER TABLE public.orders ADD CONSTRAINT orders_status_check CHECK (status IN (
  'received', 'confirmed', 'designing', 'queued_for_print', 'printing',
  'quality_check', 'packing', 'shipped', 'delivered', 'cancelled'
));

CREATE TABLE IF NOT EXISTS public.store_settings (
  key TEXT PRIMARY KEY,
  value JSONB NOT NULL,
  is_public BOOLEAN NOT NULL DEFAULT false,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.custom_pod_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  request_number TEXT NOT NULL UNIQUE,
  user_id UUID REFERENCES public.users(id) ON DELETE SET NULL,
  customer_name TEXT NOT NULL,
  customer_phone TEXT NOT NULL,
  city TEXT NOT NULL,
  project_description TEXT NOT NULL,
  dimensions_mm TEXT NOT NULL,
  material_code TEXT NOT NULL REFERENCES public.materials(code),
  color_name TEXT NOT NULL,
  quantity INTEGER NOT NULL DEFAULT 1 CHECK (quantity BETWEEN 1 AND 100),
  file_path TEXT,
  quoted_price_mad NUMERIC(10,2),
  admin_notes TEXT,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'under_review', 'quoted', 'accepted', 'rejected', 'completed')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.filament_spools (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  material_code TEXT NOT NULL REFERENCES public.materials(code),
  brand TEXT NOT NULL,
  color_name TEXT NOT NULL,
  color_hex TEXT,
  original_weight_g NUMERIC(10,2) NOT NULL DEFAULT 1000 CHECK (original_weight_g > 0),
  remaining_weight_g NUMERIC(10,2) NOT NULL DEFAULT 1000 CHECK (remaining_weight_g >= 0),
  purchase_price_mad NUMERIC(10,2) NOT NULL DEFAULT 0 CHECK (purchase_price_mad >= 0),
  supplier TEXT,
  low_stock_threshold_g NUMERIC(10,2) NOT NULL DEFAULT 200,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.print_jobs
  ADD COLUMN IF NOT EXISTS filament_spool_id UUID REFERENCES public.filament_spools(id);
ALTER TABLE public.printers ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Admins read printers" ON public.printers;
CREATE POLICY "Admins read printers" ON public.printers FOR SELECT TO authenticated
  USING (public.is_admin());
CREATE TABLE IF NOT EXISTS public.filament_spool_movements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  spool_id UUID NOT NULL REFERENCES public.filament_spools(id) ON DELETE CASCADE,
  print_job_id UUID NOT NULL UNIQUE REFERENCES public.print_jobs(id) ON DELETE CASCADE,
  movement_type TEXT NOT NULL CHECK (movement_type IN ('print_deduction', 'adjustment')),
  grams_delta NUMERIC(10,2) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE OR REPLACE FUNCTION public.guard_print_job_start()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF NEW.status = 'printing' AND NOT NEW.filament_deducted THEN
    RAISE EXCEPTION 'Start queued print jobs with the guarded inventory function.';
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS print_job_start_guard ON public.print_jobs;
CREATE TRIGGER print_job_start_guard
  BEFORE INSERT OR UPDATE OF status ON public.print_jobs
  FOR EACH ROW EXECUTE FUNCTION public.guard_print_job_start();
REVOKE ALL ON FUNCTION public.guard_print_job_start() FROM PUBLIC, anon, authenticated;

CREATE TABLE IF NOT EXISTS public.order_status_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  status TEXT NOT NULL CHECK (status IN (
    'received', 'confirmed', 'designing', 'queued_for_print', 'printing',
    'quality_check', 'packing', 'shipped', 'delivered', 'cancelled'
  )),
  note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_products_storefront
  ON public.products (category_slug, is_active, hidden);
CREATE INDEX IF NOT EXISTS idx_orders_user_created
  ON public.orders (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_custom_pod_created
  ON public.custom_pod_requests (created_at DESC);

CREATE OR REPLACE FUNCTION public.handle_new_auth_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_customer_role INTEGER;
  v_phone TEXT;
  v_name TEXT;
BEGIN
  SELECT id INTO v_customer_role FROM public.roles WHERE name = 'customer';
  IF v_customer_role IS NULL THEN
    RAISE EXCEPTION 'Customer role is not configured';
  END IF;
  v_phone := COALESCE(NULLIF(NEW.raw_user_meta_data ->> 'phone', ''), NULLIF(NEW.phone, ''));
  v_name := COALESCE(NULLIF(NEW.raw_user_meta_data ->> 'full_name', ''), NEW.email, v_phone, 'Print3D customer');

  INSERT INTO public.users (id, email, phone)
  VALUES (NEW.id, NEW.email, v_phone)
  ON CONFLICT (id) DO UPDATE SET
    email = EXCLUDED.email,
    phone = COALESCE(EXCLUDED.phone, public.users.phone);

  INSERT INTO public.profiles (id, full_name, phone, role_id)
  VALUES (NEW.id, v_name, v_phone, v_customer_role)
  ON CONFLICT (id) DO UPDATE SET
    full_name = EXCLUDED.full_name,
    phone = COALESCE(EXCLUDED.phone, public.profiles.phone);
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.handle_new_auth_user() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_auth_user();

CREATE TABLE IF NOT EXISTS public.order_status_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  status TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE OR REPLACE FUNCTION public.log_order_status()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM NEW.status THEN
    INSERT INTO public.order_status_events (order_id, status)
    VALUES (NEW.id, NEW.status);
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS orders_status_history ON public.orders;
CREATE TRIGGER orders_status_history
  AFTER INSERT OR UPDATE OF status ON public.orders
  FOR EACH ROW EXECUTE FUNCTION public.log_order_status();
REVOKE ALL ON FUNCTION public.log_order_status() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.get_order_tracking(p_order_number TEXT, p_phone TEXT)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_order public.orders%ROWTYPE;
  v_items JSONB;
  v_events JSONB;
BEGIN
  SELECT * INTO v_order
  FROM public.orders
  WHERE upper(order_number) = upper(trim(p_order_number))
    AND regexp_replace(customer_phone, '\D', '', 'g') = regexp_replace(p_phone, '\D', '', 'g');
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'product_name_ar', product_name_ar, 'quantity', quantity, 'unit_price_mad', unit_price_mad,
    'selected_material', selected_material, 'selected_color', selected_color
  ) ORDER BY id), '[]'::jsonb) INTO v_items
  FROM public.order_items WHERE order_id = v_order.id;

  SELECT COALESCE(jsonb_agg(jsonb_build_object('status', status, 'created_at', created_at)
    ORDER BY created_at), '[]'::jsonb) INTO v_events
  FROM public.order_status_events WHERE order_id = v_order.id;

  RETURN jsonb_build_object(
    'order_number', v_order.order_number,
    'status', v_order.status,
    'tracking_number', v_order.tracking_number,
    'created_at', v_order.created_at,
    'subtotal_mad', v_order.subtotal_mad,
    'shipping_fee_mad', v_order.shipping_fee_mad,
    'discount_mad', v_order.discount_mad,
    'total_mad', v_order.total_mad,
    'items', v_items,
    'status_history', v_events
  );
END;
$$;
GRANT EXECUTE ON FUNCTION public.get_order_tracking(TEXT, TEXT) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.validate_coupon(p_code TEXT, p_subtotal NUMERIC)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_coupon public.coupons%ROWTYPE;
  v_discount NUMERIC(10,2);
BEGIN
  SELECT * INTO v_coupon
  FROM public.coupons
  WHERE upper(code) = upper(trim(p_code))
    AND is_active
    AND (expires_at IS NULL OR expires_at > NOW())
    AND (max_uses IS NULL OR used_count < max_uses)
    AND p_subtotal >= min_order_mad;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('valid', false, 'discount_mad', 0);
  END IF;
  v_discount := CASE WHEN v_coupon.discount_type = 'percent'
    THEN round(p_subtotal * v_coupon.discount_value / 100)
    ELSE LEAST(p_subtotal, v_coupon.discount_value) END;
  RETURN jsonb_build_object('valid', true, 'code', v_coupon.code, 'discount_mad', v_discount);
END;
$$;
GRANT EXECUTE ON FUNCTION public.validate_coupon(TEXT, NUMERIC) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.calculate_product_price(
  p_material_code TEXT,
  p_grams NUMERIC,
  p_print_hours NUMERIC,
  p_labor_mad NUMERIC,
  p_packaging_mad NUMERIC
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_material public.materials%ROWTYPE;
  v_filament_cost NUMERIC;
  v_machine_cost NUMERIC;
  v_internal_raw NUMERIC;
  v_internal_cost NUMERIC(10,2);
  v_price NUMERIC(10,2);
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'غير مخوّل.'; END IF;
  IF p_grams IS NULL OR p_print_hours IS NULL OR p_labor_mad IS NULL OR p_packaging_mad IS NULL
     OR p_grams <= 0 OR p_print_hours <= 0 OR p_labor_mad < 0 OR p_packaging_mad < 0 THEN
    RAISE EXCEPTION 'بيانات التسعير غير صالحة.';
  END IF;
  SELECT * INTO v_material FROM public.materials
  WHERE code = p_material_code AND is_active;
  IF NOT FOUND THEN RAISE EXCEPTION 'مادة الطباعة غير متاحة.'; END IF;

  v_filament_cost := v_material.cost_per_kg_mad * p_grams / 1000
    * (1 + v_material.waste_percent / 100);
  v_machine_cost := p_print_hours * 4;
  v_internal_raw := v_filament_cost + v_machine_cost + p_labor_mad + p_packaging_mad;
  v_internal_cost := round(v_internal_raw, 2);
  v_price := ceil(greatest(45, v_internal_raw / 0.45) / 5) * 5;

  RETURN jsonb_build_object(
    'filament_cost', round(v_filament_cost, 2),
    'machine_cost', round(v_machine_cost, 2),
    'internal_cost', v_internal_cost,
    'price', v_price,
    'margin', round((v_price - v_internal_cost) / v_price * 100, 1)
  );
END;
$$;
REVOKE ALL ON FUNCTION public.calculate_product_price(TEXT, NUMERIC, NUMERIC, NUMERIC, NUMERIC) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.calculate_product_price(TEXT, NUMERIC, NUMERIC, NUMERIC, NUMERIC) TO authenticated;

CREATE OR REPLACE FUNCTION public.recalculate_catalog_prices()
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_product public.products%ROWTYPE;
  v_quote JSONB;
  v_count INTEGER := 0;
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'غير مخوّل.'; END IF;
  FOR v_product IN SELECT * FROM public.products LOOP
    v_quote := public.calculate_product_price(
      v_product.material_code, v_product.filament_grams, v_product.print_hours,
      v_product.labor_cost_mad, v_product.packaging_cost_mad
    );
    UPDATE public.products SET
      price_mad = (v_quote ->> 'price')::NUMERIC,
      internal_cost = (v_quote ->> 'internal_cost')::NUMERIC,
      internal_cost_mad = (v_quote ->> 'internal_cost')::NUMERIC,
      estimated_profit_mad = (v_quote ->> 'price')::NUMERIC - (v_quote ->> 'internal_cost')::NUMERIC,
      target_margin_pct = 55
    WHERE id = v_product.id;
    v_count := v_count + 1;
  END LOOP;
  RETURN v_count;
END;
$$;
REVOKE ALL ON FUNCTION public.recalculate_catalog_prices() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.recalculate_catalog_prices() TO authenticated;

CREATE OR REPLACE FUNCTION public.create_order(p_payload JSONB, p_customer_id UUID DEFAULT NULL)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_item JSONB;
  v_product public.products%ROWTYPE;
  v_coupon public.coupons%ROWTYPE;
  v_order_id UUID := gen_random_uuid();
  v_order_number TEXT := 'P3D-' || to_char(NOW(), 'YYMMDD') || '-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6));
  v_subtotal NUMERIC(10,2) := 0;
  v_shipping NUMERIC(10,2);
  v_discount NUMERIC(10,2) := 0;
  v_total NUMERIC(10,2);
  v_quantity INTEGER;
  v_unit_price NUMERIC(10,2);
  v_city TEXT := trim(p_payload ->> 'city');
  v_name TEXT := trim(p_payload ->> 'customer_name');
  v_phone TEXT := trim(p_payload ->> 'customer_phone');
  v_address TEXT := trim(p_payload ->> 'shipping_address');
  v_coupon_code TEXT := NULLIF(upper(trim(p_payload ->> 'coupon_code')), '');
  v_item_count INTEGER := 0;
  v_verified_items JSONB := '[]'::jsonb;
BEGIN
  IF v_name = '' OR length(v_name) > 100 OR v_phone = '' OR length(v_phone) > 30
     OR v_city = '' OR length(v_city) > 100 OR v_address = '' OR length(v_address) > 300
     OR jsonb_typeof(p_payload -> 'items') <> 'array' THEN
    RAISE EXCEPTION 'راجع بيانات العميل والعنوان والمنتجات.';
  END IF;

  FOR v_item IN SELECT value FROM jsonb_array_elements(p_payload -> 'items') LOOP
    v_item_count := v_item_count + 1;
    IF v_item_count > 50 THEN RAISE EXCEPTION 'عدد المنتجات في الطلب كبير.'; END IF;
    v_quantity := COALESCE((v_item ->> 'quantity')::INTEGER, 0);
    IF v_quantity < 1 OR v_quantity > 99 THEN RAISE EXCEPTION 'كمية المنتج غير صالحة.'; END IF;

    SELECT * INTO v_product FROM public.products
    WHERE id = (v_item ->> 'product_id')::UUID
      AND is_active AND NOT hidden
    FOR SHARE;
    IF NOT FOUND THEN RAISE EXCEPTION 'أحد المنتجات لم يعد متاحاً.'; END IF;
    v_unit_price := v_product.price_mad;
    IF COALESCE(v_item ->> 'selected_size', 'standard') = 'large' THEN
      v_unit_price := ceil((v_unit_price * 1.25) / 5) * 5;
    END IF;
    v_subtotal := v_subtotal + v_unit_price * v_quantity;
    v_verified_items := v_verified_items || jsonb_build_array(jsonb_build_object(
      'product_id', v_product.id,
      'sku', v_product.sku,
      'product_name_ar', v_product.name_ar,
      'quantity', v_quantity,
      'unit_price_mad', v_unit_price,
      'selected_material', v_product.material_code,
      'selected_color', COALESCE(NULLIF(v_item ->> 'selected_color', ''), 'أسود'),
      'selected_size', COALESCE(NULLIF(v_item ->> 'selected_size', ''), 'standard'),
      'custom_text', NULLIF(left(v_item ->> 'custom_text', 120), '')
    ));
  END LOOP;
  IF v_item_count = 0 THEN RAISE EXCEPTION 'أضف منتجاً واحداً على الأقل.'; END IF;

  SELECT COALESCE((
    SELECT shipping_fee_mad FROM public.shipping_zones
    WHERE is_active AND (city_ar = v_city OR city_fr = v_city OR city_en = v_city)
    LIMIT 1
  ), 50) INTO v_shipping;
  IF EXISTS (
    SELECT 1 FROM public.shipping_zones
    WHERE is_active AND (city_ar = v_city OR city_fr = v_city OR city_en = v_city)
      AND free_shipping_threshold_mad IS NOT NULL AND v_subtotal >= free_shipping_threshold_mad
  ) THEN v_shipping := 0; END IF;

  IF v_coupon_code IS NOT NULL THEN
    SELECT * INTO v_coupon FROM public.coupons
    WHERE upper(code) = v_coupon_code AND is_active
      AND (expires_at IS NULL OR expires_at > NOW())
      AND (max_uses IS NULL OR used_count < max_uses)
    FOR UPDATE;
    IF FOUND AND v_subtotal >= v_coupon.min_order_mad THEN
      v_discount := CASE WHEN v_coupon.discount_type = 'percent'
        THEN round(v_subtotal * v_coupon.discount_value / 100)
        ELSE LEAST(v_subtotal, v_coupon.discount_value) END;
      UPDATE public.coupons SET used_count = used_count + 1 WHERE id = v_coupon.id;
    ELSE
      v_coupon_code := NULL;
    END IF;
  END IF;

  v_total := greatest(0, v_subtotal - v_discount + v_shipping);
  INSERT INTO public.orders (
    id, order_number, user_id, customer_name, customer_phone, city, shipping_address,
    customer_notes, payment_method, payment_status, status, subtotal_mad,
    shipping_fee_mad, discount_mad, total_mad, coupon_code
  ) VALUES (
    v_order_id, v_order_number, p_customer_id, v_name, v_phone, v_city, v_address,
    NULLIF(left(p_payload ->> 'customer_notes', 500), ''), 'cod', 'unpaid', 'received',
    v_subtotal, v_shipping, v_discount, v_total, v_coupon_code
  );

  INSERT INTO public.order_items (
    order_id, product_id, sku, product_name_ar, quantity, unit_price_mad,
    selected_material, selected_color, selected_size, custom_text
  )
  SELECT
    v_order_id, (item ->> 'product_id')::UUID, item ->> 'sku',
    item ->> 'product_name_ar', (item ->> 'quantity')::INTEGER,
    (item ->> 'unit_price_mad')::NUMERIC, item ->> 'selected_material',
    item ->> 'selected_color', item ->> 'selected_size', item ->> 'custom_text'
  FROM jsonb_array_elements(v_verified_items) AS item;

  RETURN jsonb_build_object(
    'id', v_order_id, 'order_number', v_order_number, 'customer_name', v_name,
    'customer_phone', v_phone, 'city', v_city, 'shipping_address', v_address,
    'subtotal_mad', v_subtotal, 'shipping_fee_mad', v_shipping,
    'discount_mad', v_discount, 'total_mad', v_total
  );
END;
$$;
REVOKE ALL ON FUNCTION public.create_order(JSONB, UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_order(JSONB, UUID) TO service_role;

CREATE OR REPLACE FUNCTION public.start_print_job(p_job_id UUID, p_spool_id UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_job public.print_jobs%ROWTYPE;
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'غير مخوّل.'; END IF;
  SELECT * INTO v_job FROM public.print_jobs WHERE id = p_job_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'مهمة الطباعة غير موجودة.'; END IF;
  IF v_job.filament_deducted THEN RETURN false; END IF;
  IF v_job.status <> 'queued' THEN RAISE EXCEPTION 'حالة مهمة الطباعة لا تسمح بالبدء.'; END IF;

  UPDATE public.filament_spools
  SET remaining_weight_g = remaining_weight_g - v_job.estimated_grams
  WHERE id = p_spool_id AND is_active AND material_code = v_job.material_code
    AND v_job.estimated_grams > 0 AND remaining_weight_g >= v_job.estimated_grams;
  IF NOT FOUND THEN RAISE EXCEPTION 'المخزون غير كافٍ أو البكرة غير متاحة.'; END IF;

  UPDATE public.print_jobs
  SET filament_spool_id = p_spool_id, filament_deducted = true, status = 'printing', started_at = NOW()
  WHERE id = p_job_id;
  INSERT INTO public.filament_spool_movements (spool_id, print_job_id, movement_type, grams_delta)
  VALUES (p_spool_id, p_job_id, 'print_deduction', -v_job.estimated_grams);
  RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION public.start_print_job(UUID, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.start_print_job(UUID, UUID) TO authenticated;

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.addresses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.favorites ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.materials ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.coupons ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shipping_zones ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.store_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.custom_pod_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.filament_spools ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.print_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inventory_movements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_status_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_status_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.filament_spool_movements ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Customers read own profile" ON public.profiles;
CREATE POLICY "Customers read own profile" ON public.profiles FOR SELECT TO authenticated
  USING (id = auth.uid() OR public.is_admin());
DROP POLICY IF EXISTS "Customers update own profile" ON public.profiles;
CREATE POLICY "Customers update own profile" ON public.profiles FOR UPDATE TO authenticated
  USING (id = auth.uid() OR public.is_admin())
  WITH CHECK (id = auth.uid() OR public.is_admin());
DROP POLICY IF EXISTS "Admins manage profiles" ON public.profiles;
CREATE POLICY "Admins manage profiles" ON public.profiles FOR ALL TO authenticated
  USING (public.is_admin()) WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "Admins full access on products" ON public.products;
DROP POLICY IF EXISTS "Admins manage products" ON public.products;
CREATE POLICY "Admins manage products" ON public.products FOR ALL TO authenticated
  USING (public.is_admin()) WITH CHECK (public.is_admin());
DROP POLICY IF EXISTS "Public read visible products" ON public.products;
CREATE POLICY "Public read visible products" ON public.products FOR SELECT TO anon, authenticated
  USING (is_active = true AND hidden = false);
DROP POLICY IF EXISTS "Admins manage categories" ON public.categories;
CREATE POLICY "Admins manage categories" ON public.categories FOR ALL TO authenticated
  USING (public.is_admin()) WITH CHECK (public.is_admin());
DROP POLICY IF EXISTS "Public read active categories" ON public.categories;
CREATE POLICY "Public read active categories" ON public.categories FOR SELECT TO anon, authenticated
  USING (is_active = true);
DROP POLICY IF EXISTS "Admins manage materials" ON public.materials;
CREATE POLICY "Admins manage materials" ON public.materials FOR ALL TO authenticated
  USING (public.is_admin()) WITH CHECK (public.is_admin());
DROP POLICY IF EXISTS "Public read active materials" ON public.materials;
CREATE POLICY "Public read active materials" ON public.materials FOR SELECT TO anon, authenticated
  USING (is_active = true);

DROP POLICY IF EXISTS "Customers read own orders" ON public.orders;
CREATE POLICY "Customers read own orders" ON public.orders FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.is_admin());
DROP POLICY IF EXISTS "Admins manage orders" ON public.orders;
CREATE POLICY "Admins manage orders" ON public.orders FOR ALL TO authenticated
  USING (public.is_admin()) WITH CHECK (public.is_admin());
DROP POLICY IF EXISTS "Customers read own order items" ON public.order_items;
CREATE POLICY "Customers read own order items" ON public.order_items FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.orders o WHERE o.id = order_id AND (o.user_id = auth.uid() OR public.is_admin())));
DROP POLICY IF EXISTS "Admins manage order items" ON public.order_items;
CREATE POLICY "Admins manage order items" ON public.order_items FOR ALL TO authenticated
  USING (public.is_admin()) WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "Customers manage own addresses" ON public.addresses;
CREATE POLICY "Customers manage own addresses" ON public.addresses FOR ALL TO authenticated
  USING (user_id = auth.uid() OR public.is_admin())
  WITH CHECK (user_id = auth.uid() OR public.is_admin());
DROP POLICY IF EXISTS "Customers manage own favorites" ON public.favorites;
CREATE POLICY "Customers manage own favorites" ON public.favorites FOR ALL TO authenticated
  USING (user_id = auth.uid() OR public.is_admin())
  WITH CHECK (user_id = auth.uid() OR public.is_admin());

DROP POLICY IF EXISTS "Public read active shipping zones" ON public.shipping_zones;
CREATE POLICY "Public read active shipping zones" ON public.shipping_zones FOR SELECT TO anon, authenticated
  USING (is_active);
DROP POLICY IF EXISTS "Admins manage shipping zones" ON public.shipping_zones;
CREATE POLICY "Admins manage shipping zones" ON public.shipping_zones FOR ALL TO authenticated
  USING (public.is_admin()) WITH CHECK (public.is_admin());
DROP POLICY IF EXISTS "Public read storefront settings" ON public.store_settings;
CREATE POLICY "Public read storefront settings" ON public.store_settings FOR SELECT TO anon, authenticated
  USING (is_public);
DROP POLICY IF EXISTS "Admins manage storefront settings" ON public.store_settings;
CREATE POLICY "Admins manage storefront settings" ON public.store_settings FOR ALL TO authenticated
  USING (public.is_admin()) WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "Customers create own POD requests" ON public.custom_pod_requests;
CREATE POLICY "Customers create own POD requests" ON public.custom_pod_requests FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid());
DROP POLICY IF EXISTS "Customers read own POD requests" ON public.custom_pod_requests;
CREATE POLICY "Customers read own POD requests" ON public.custom_pod_requests FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.is_admin());
DROP POLICY IF EXISTS "Admins manage POD requests" ON public.custom_pod_requests;
CREATE POLICY "Admins manage POD requests" ON public.custom_pod_requests FOR ALL TO authenticated
  USING (public.is_admin()) WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "Admins manage coupons" ON public.coupons;
CREATE POLICY "Admins manage coupons" ON public.coupons FOR ALL TO authenticated
  USING (public.is_admin()) WITH CHECK (public.is_admin());
DROP POLICY IF EXISTS "Admins manage filament spools" ON public.filament_spools;
CREATE POLICY "Admins manage filament spools" ON public.filament_spools FOR ALL TO authenticated
  USING (public.is_admin()) WITH CHECK (public.is_admin());
DROP POLICY IF EXISTS "Admins manage print jobs" ON public.print_jobs;
CREATE POLICY "Admins manage print jobs" ON public.print_jobs FOR ALL TO authenticated
  USING (public.is_admin()) WITH CHECK (public.is_admin());
DROP POLICY IF EXISTS "Admins read inventory movements" ON public.inventory_movements;
CREATE POLICY "Admins read inventory movements" ON public.inventory_movements FOR SELECT TO authenticated
  USING (public.is_admin());
DROP POLICY IF EXISTS "Admins manage order status history" ON public.order_status_history;
CREATE POLICY "Admins manage order status history" ON public.order_status_history FOR ALL TO authenticated
  USING (public.is_admin()) WITH CHECK (public.is_admin());
DROP POLICY IF EXISTS "Customers read own order status history" ON public.order_status_history;
CREATE POLICY "Customers read own order status history" ON public.order_status_history FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.orders o WHERE o.id = order_id AND o.user_id = auth.uid()));
DROP POLICY IF EXISTS "Customers read own order status events" ON public.order_status_events;
CREATE POLICY "Customers read own order status events" ON public.order_status_events FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.orders o WHERE o.id = order_id AND o.user_id = auth.uid()));
DROP POLICY IF EXISTS "Admins read order status events" ON public.order_status_events;
CREATE POLICY "Admins read order status events" ON public.order_status_events FOR SELECT TO authenticated
  USING (public.is_admin());
DROP POLICY IF EXISTS "Admins read spool movements" ON public.filament_spool_movements;
CREATE POLICY "Admins read spool movements" ON public.filament_spool_movements FOR SELECT TO authenticated
  USING (public.is_admin());

DROP VIEW IF EXISTS public.public_products_view;
CREATE VIEW public.public_products_view WITH (security_invoker = true) AS
SELECT
  id, sku, slug, name_ar, name_fr, name_en, category_slug, short_desc_ar, full_desc_ar,
  material_code, dimensions_mm, price_mad, prep_days, compatibility,
  test_status, is_customizable, is_featured, custom_img, created_at
FROM public.products
WHERE is_active = true AND hidden = false;
DROP VIEW IF EXISTS public.admin_products_view;
CREATE VIEW public.admin_products_view AS
SELECT p.*
FROM public.products AS p
WHERE public.is_admin();
REVOKE ALL ON public.admin_products_view FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.admin_products_view TO authenticated;

GRANT USAGE ON SCHEMA public TO anon, authenticated;
GRANT SELECT ON public.public_products_view TO anon, authenticated;
REVOKE SELECT ON public.products FROM PUBLIC, anon, authenticated;
GRANT SELECT (id, sku, slug, name_ar, name_fr, name_en, category_slug, short_desc_ar, full_desc_ar,
  material_code, dimensions_mm, price_mad, prep_days, compatibility, test_status,
  is_customizable, is_featured, custom_img, created_at, is_active, hidden)
ON public.products TO anon, authenticated;
REVOKE SELECT ON public.materials FROM PUBLIC, anon, authenticated;
GRANT SELECT (id, code, name_ar, name_fr, name_en, is_active)
ON public.materials TO anon, authenticated;
GRANT SELECT ON public.categories, public.shipping_zones, public.store_settings TO anon, authenticated;
GRANT SELECT, INSERT, DELETE ON public.profiles, public.addresses, public.favorites TO authenticated;
GRANT UPDATE ON public.addresses, public.favorites TO authenticated;
REVOKE UPDATE ON public.profiles FROM authenticated;
GRANT UPDATE (full_name, phone, preferred_lang, city) ON public.profiles TO authenticated;
GRANT SELECT ON public.orders, public.order_items, public.order_status_history, public.order_status_events TO authenticated;
GRANT UPDATE (status, tracking_number, updated_at) ON public.orders TO authenticated;
GRANT SELECT ON public.printers TO authenticated;
GRANT INSERT ON public.custom_pod_requests TO authenticated;
GRANT SELECT ON public.custom_pod_requests TO authenticated;
GRANT INSERT, UPDATE, DELETE ON public.products TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.categories,
  public.coupons, public.shipping_zones, public.store_settings, public.custom_pod_requests,
  public.filament_spools, public.order_status_history TO authenticated;
GRANT INSERT, UPDATE, DELETE ON public.materials TO authenticated;
GRANT SELECT, DELETE ON public.print_jobs TO authenticated;
REVOKE INSERT, UPDATE ON public.print_jobs FROM authenticated;
GRANT INSERT (order_item_id, order_number, product_name, printer_id, file_path, material_code,
  color_name, estimated_hours, estimated_grams, waste_grams, priority, status, failure_reason, filament_spool_id)
ON public.print_jobs TO authenticated;
GRANT UPDATE (order_item_id, order_number, product_name, printer_id, file_path, material_code,
  color_name, estimated_hours, estimated_grams, actual_grams_used, waste_grams,
  priority, status, failure_reason, finished_at)
ON public.print_jobs TO authenticated;
GRANT SELECT ON public.filament_spool_movements TO authenticated;

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES
  ('product-images', 'product-images', true, 5242880, ARRAY['image/jpeg','image/png','image/webp']),
  ('custom-stl-files', 'custom-stl-files', false, 52428800, ARRAY['application/octet-stream','model/stl','model/3mf','application/vnd.ms-package.3dmanufacturing-3dmodel+xml'])
ON CONFLICT (id) DO UPDATE SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS "Public read product images" ON storage.objects;
CREATE POLICY "Public read product images" ON storage.objects FOR SELECT TO anon, authenticated
  USING (bucket_id = 'product-images');
DROP POLICY IF EXISTS "Admins manage product images" ON storage.objects;
CREATE POLICY "Admins manage product images" ON storage.objects FOR ALL TO authenticated
  USING (bucket_id = 'product-images' AND public.is_admin())
  WITH CHECK (bucket_id = 'product-images' AND public.is_admin());
DROP POLICY IF EXISTS "Customers upload own STL files" ON storage.objects;
CREATE POLICY "Customers upload own STL files" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'custom-stl-files' AND (storage.foldername(name))[1] = auth.uid()::text);
DROP POLICY IF EXISTS "Customers read own STL files" ON storage.objects;
CREATE POLICY "Customers read own STL files" ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'custom-stl-files' AND ((storage.foldername(name))[1] = auth.uid()::text OR public.is_admin()));
DROP POLICY IF EXISTS "Admins manage custom STL files" ON storage.objects;
CREATE POLICY "Admins manage custom STL files" ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'custom-stl-files' AND public.is_admin());
