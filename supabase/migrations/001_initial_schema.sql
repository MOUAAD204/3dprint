-- Print3D Morocco: Full Production PostgreSQL / Supabase Schema
-- Covers all 27+ tables, foreign keys, indexes, and Row Level Security (RLS)

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. Roles & Profiles
CREATE TABLE IF NOT EXISTS roles (
  id SERIAL PRIMARY KEY,
  name TEXT UNIQUE NOT NULL CHECK (name IN ('customer', 'admin', 'operator'))
);

INSERT INTO roles (name) VALUES ('customer'), ('admin'), ('operator') ON CONFLICT (name) DO NOTHING;

CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email TEXT UNIQUE NOT NULL,
  phone TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS profiles (
  id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  full_name TEXT NOT NULL,
  phone TEXT,
  role_id INTEGER NOT NULL DEFAULT 1 REFERENCES roles(id),
  preferred_lang TEXT NOT NULL DEFAULT 'ar' CHECK (preferred_lang IN ('ar', 'fr', 'en')),
  city TEXT,
  notes_admin TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Categories & Materials
CREATE TABLE IF NOT EXISTS categories (
  id SERIAL PRIMARY KEY,
  slug TEXT UNIQUE NOT NULL,
  name_ar TEXT NOT NULL,
  name_fr TEXT NOT NULL,
  name_en TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT true
);

CREATE TABLE IF NOT EXISTS materials (
  id SERIAL PRIMARY KEY,
  code TEXT UNIQUE NOT NULL,
  name_ar TEXT NOT NULL,
  name_fr TEXT NOT NULL,
  name_en TEXT NOT NULL,
  cost_per_kg_mad NUMERIC(10,2) NOT NULL,
  waste_percent NUMERIC(5,2) NOT NULL DEFAULT 15.00,
  is_active BOOLEAN NOT NULL DEFAULT true
);

-- 3. Products, Images, Variants
CREATE TABLE IF NOT EXISTS products (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sku TEXT UNIQUE NOT NULL,
  slug TEXT UNIQUE NOT NULL,
  name_ar TEXT NOT NULL,
  name_fr TEXT NOT NULL,
  name_en TEXT NOT NULL,
  category_slug TEXT NOT NULL REFERENCES categories(slug),
  subcategory TEXT,
  short_desc_ar TEXT NOT NULL,
  full_desc_ar TEXT NOT NULL,
  material_code TEXT NOT NULL REFERENCES materials(code),
  filament_grams NUMERIC(8,2) NOT NULL CHECK (filament_grams > 0),
  print_hours NUMERIC(6,2) NOT NULL CHECK (print_hours > 0),
  dimensions_mm TEXT NOT NULL,
  price_mad NUMERIC(10,2) NOT NULL CHECK (price_mad >= 45),
  -- Sensitive internal pricing columns (NEVER exposed to public anon/customer views)
  internal_cost_mad NUMERIC(10,2) NOT NULL,
  estimated_profit_mad NUMERIC(10,2) NOT NULL,
  target_margin_pct NUMERIC(5,2) NOT NULL DEFAULT 55.00,
  prep_days INTEGER NOT NULL DEFAULT 2,
  stock_status TEXT NOT NULL DEFAULT 'made_to_order',
  compatibility TEXT,
  design_source TEXT,
  commercial_license_status TEXT NOT NULL DEFAULT 'verified_commercial',
  print_test_status TEXT NOT NULL DEFAULT 'tested' CHECK (print_test_status IN ('tested', 'needs_test')),
  is_customizable BOOLEAN NOT NULL DEFAULT false,
  is_featured BOOLEAN NOT NULL DEFAULT false,
  is_active BOOLEAN NOT NULL DEFAULT true,
  seo_title TEXT,
  seo_description TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_products_category ON products(category_slug);
CREATE INDEX IF NOT EXISTS idx_products_active ON products(is_active);

-- Public safe view hiding internal cost/profit/margin
CREATE OR REPLACE VIEW public_products_view AS
SELECT
  id, sku, slug, name_ar, name_fr, name_en, category_slug, subcategory,
  short_desc_ar, full_desc_ar, material_code, filament_grams, print_hours,
  dimensions_mm, price_mad, prep_days, stock_status, compatibility,
  commercial_license_status, print_test_status, is_customizable, is_featured,
  is_active, seo_title, seo_description, created_at
FROM products WHERE is_active = true;

GRANT USAGE ON SCHEMA public TO anon, authenticated;
GRANT SELECT ON public_products_view TO anon, authenticated;

CREATE TABLE IF NOT EXISTS product_images (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id UUID NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  storage_path TEXT NOT NULL,
  alt_text TEXT,
  is_primary BOOLEAN NOT NULL DEFAULT false,
  is_illustrative BOOLEAN NOT NULL DEFAULT true,
  sort_order INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS product_variants (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id UUID NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  variant_type TEXT NOT NULL CHECK (variant_type IN ('color', 'size', 'material')),
  label_ar TEXT NOT NULL,
  label_fr TEXT,
  label_en TEXT,
  price_delta_mad NUMERIC(10,2) NOT NULL DEFAULT 0,
  is_available BOOLEAN NOT NULL DEFAULT true
);

-- 4. Addresses, Favorites, Reviews, Coupons
CREATE TABLE IF NOT EXISTS addresses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  label TEXT NOT NULL,
  city TEXT NOT NULL,
  street_address TEXT NOT NULL,
  phone TEXT NOT NULL,
  is_default BOOLEAN NOT NULL DEFAULT false
);

CREATE TABLE IF NOT EXISTS favorites (
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  product_id UUID NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, product_id)
);

CREATE TABLE IF NOT EXISTS reviews (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id UUID NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
  comment TEXT NOT NULL,
  is_verified_purchase BOOLEAN NOT NULL DEFAULT false,
  is_approved BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS coupons (
  id SERIAL PRIMARY KEY,
  code TEXT UNIQUE NOT NULL,
  discount_type TEXT NOT NULL CHECK (discount_type IN ('percent', 'fixed')),
  discount_value NUMERIC(10,2) NOT NULL,
  min_order_mad NUMERIC(10,2) NOT NULL DEFAULT 0,
  max_uses INTEGER,
  used_count INTEGER NOT NULL DEFAULT 0,
  expires_at TIMESTAMPTZ,
  is_active BOOLEAN NOT NULL DEFAULT true
);

-- 5. Shipping Zones (Morocco)
CREATE TABLE IF NOT EXISTS shipping_zones (
  id SERIAL PRIMARY KEY,
  city_ar TEXT UNIQUE NOT NULL,
  city_fr TEXT NOT NULL,
  shipping_fee_mad NUMERIC(10,2) NOT NULL DEFAULT 35.00,
  estimated_days TEXT NOT NULL DEFAULT '2-4',
  free_shipping_threshold_mad NUMERIC(10,2) DEFAULT 450.00,
  allow_pickup BOOLEAN NOT NULL DEFAULT false,
  carrier_name TEXT DEFAULT 'Amana / Express Local',
  is_active BOOLEAN NOT NULL DEFAULT true
);

-- 6. Orders & Order Items (11 Moroccan workflow stages)
CREATE TABLE IF NOT EXISTS orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_number TEXT UNIQUE NOT NULL,
  user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  customer_name TEXT NOT NULL,
  customer_phone TEXT NOT NULL,
  city TEXT NOT NULL,
  shipping_address TEXT NOT NULL,
  customer_notes TEXT,
  payment_method TEXT NOT NULL DEFAULT 'cod' CHECK (payment_method IN ('cod', 'card_future')),
  payment_status TEXT NOT NULL DEFAULT 'unpaid' CHECK (payment_status IN ('unpaid', 'paid', 'refunded')),
  status TEXT NOT NULL DEFAULT 'received' CHECK (status IN (
    'received', 'awaiting_confirmation', 'confirmed', 'designing',
    'queued_for_print', 'printing', 'quality_check', 'packing',
    'shipped', 'delivered', 'cancelled'
  )),
  priority INTEGER NOT NULL DEFAULT 2 CHECK (priority BETWEEN 1 AND 5),
  subtotal_mad NUMERIC(10,2) NOT NULL,
  shipping_fee_mad NUMERIC(10,2) NOT NULL,
  discount_mad NUMERIC(10,2) NOT NULL DEFAULT 0,
  total_mad NUMERIC(10,2) NOT NULL,
  actual_mfg_cost_mad NUMERIC(10,2),
  coupon_code TEXT,
  tracking_number TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_orders_number_phone ON orders(order_number, customer_phone);

CREATE TABLE IF NOT EXISTS order_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  product_id UUID REFERENCES products(id) ON DELETE SET NULL,
  sku TEXT NOT NULL,
  product_name_ar TEXT NOT NULL,
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  unit_price_mad NUMERIC(10,2) NOT NULL,
  selected_material TEXT NOT NULL,
  selected_color TEXT NOT NULL,
  selected_size TEXT NOT NULL DEFAULT 'standard',
  custom_text TEXT
);

-- 7. Filament Inventory & Movements (Anti-double-deduction constraint)
CREATE TABLE IF NOT EXISTS filament_inventory (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  material_code TEXT NOT NULL REFERENCES materials(code),
  brand TEXT NOT NULL,
  color_name TEXT NOT NULL,
  color_hex TEXT,
  original_weight_g NUMERIC(10,2) NOT NULL DEFAULT 1000.00,
  remaining_weight_g NUMERIC(10,2) NOT NULL DEFAULT 1000.00,
  purchase_price_mad NUMERIC(10,2) NOT NULL,
  supplier TEXT,
  purchased_at DATE NOT NULL DEFAULT CURRENT_DATE,
  storage_location TEXT,
  low_stock_threshold_g NUMERIC(10,2) NOT NULL DEFAULT 200.00,
  is_active BOOLEAN NOT NULL DEFAULT true
);

-- 8. Printers & Print Jobs (طابعة FDM عالية الدقة + extensible)
CREATE TABLE IF NOT EXISTS printers (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  model TEXT NOT NULL,
  build_volume_mm TEXT NOT NULL DEFAULT '256x256x256',
  has_ams BOOLEAN NOT NULL DEFAULT true,
  status TEXT NOT NULL DEFAULT 'idle' CHECK (status IN ('idle', 'printing', 'maintenance', 'offline')),
  integration_mode TEXT NOT NULL DEFAULT 'manual'
);

INSERT INTO printers (name, model, build_volume_mm, has_ams, status)
VALUES ('PRINTER-Main-01', 'طباعة ثلاثية الأبعاد FDM احترافية', '256x256x256', true, 'idle')
ON CONFLICT DO NOTHING;

CREATE TABLE IF NOT EXISTS print_jobs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_item_id UUID REFERENCES order_items(id) ON DELETE SET NULL,
  order_number TEXT,
  product_name TEXT NOT NULL,
  printer_id INTEGER NOT NULL REFERENCES printers(id),
  spool_id UUID REFERENCES filament_inventory(id),
  file_path TEXT,
  material_code TEXT NOT NULL,
  color_name TEXT NOT NULL,
  estimated_hours NUMERIC(6,2) NOT NULL,
  estimated_grams NUMERIC(8,2) NOT NULL,
  actual_grams_used NUMERIC(8,2),
  waste_grams NUMERIC(8,2) DEFAULT 0,
  priority INTEGER NOT NULL DEFAULT 2,
  status TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'printing', 'qc_pending', 'completed', 'failed')),
  failure_reason TEXT,
  filament_deducted BOOLEAN NOT NULL DEFAULT false,
  started_at TIMESTAMPTZ,
  finished_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS inventory_movements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  spool_id UUID NOT NULL REFERENCES filament_inventory(id) ON DELETE CASCADE,
  print_job_id UUID UNIQUE REFERENCES print_jobs(id) ON DELETE SET NULL,
  movement_type TEXT NOT NULL CHECK (movement_type IN ('purchase', 'print_deduction', 'waste', 'failed_print', 'adjustment')),
  grams_delta NUMERIC(10,2) NOT NULL,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 9. Financials, Invoices, Custom Requests, Audit Logs
CREATE TABLE IF NOT EXISTS production_costs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID REFERENCES orders(id) ON DELETE CASCADE,
  estimated_cost_mad NUMERIC(10,2) NOT NULL,
  actual_cost_mad NUMERIC(10,2),
  electricity_mad NUMERIC(10,2) DEFAULT 0,
  labor_mad NUMERIC(10,2) DEFAULT 0,
  packing_mad NUMERIC(10,2) DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS expenses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  category TEXT NOT NULL CHECK (category IN ('filament', 'electricity', 'maintenance', 'packing', 'shipping', 'marketing', 'other')),
  description TEXT NOT NULL,
  amount_mad NUMERIC(10,2) NOT NULL,
  incurred_at DATE NOT NULL DEFAULT CURRENT_DATE
);

CREATE TABLE IF NOT EXISTS invoices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_number TEXT UNIQUE NOT NULL,
  order_id UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  issued_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  total_mad NUMERIC(10,2) NOT NULL
);

CREATE TABLE IF NOT EXISTS custom_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  request_number TEXT UNIQUE NOT NULL,
  user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  customer_name TEXT NOT NULL,
  customer_phone TEXT NOT NULL,
  city TEXT NOT NULL,
  project_description TEXT NOT NULL,
  dimensions_mm TEXT,
  material_code TEXT NOT NULL,
  color_name TEXT NOT NULL,
  quantity INTEGER NOT NULL DEFAULT 1,
  file_urls TEXT[],
  status TEXT NOT NULL DEFAULT 'pending_slicer_review' CHECK (status IN ('pending_slicer_review', 'quoted', 'accepted', 'rejected')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS quotations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  custom_request_id UUID NOT NULL REFERENCES custom_requests(id) ON DELETE CASCADE,
  quoted_price_mad NUMERIC(10,2) NOT NULL,
  estimated_grams NUMERIC(8,2),
  estimated_hours NUMERIC(6,2),
  admin_notes TEXT,
  status TEXT NOT NULL DEFAULT 'sent' CHECK (status IN ('sent', 'accepted', 'rejected')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  is_read BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id UUID REFERENCES users(id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  target_table TEXT NOT NULL,
  target_id TEXT,
  metadata JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 10. Row Level Security (RLS)
ALTER TABLE products ENABLE ROW LEVEL SECURITY;
ALTER TABLE orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE expenses ENABLE ROW LEVEL SECURITY;
ALTER TABLE production_costs ENABLE ROW LEVEL SECURITY;
ALTER TABLE filament_inventory ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_logs ENABLE ROW LEVEL SECURITY;

-- Example RLS: Only admins can read internal costs, expenses, or all orders
CREATE POLICY "Admins full access on products" ON products
  FOR ALL USING (EXISTS (SELECT 1 FROM profiles p JOIN roles r ON p.role_id = r.id WHERE p.id = auth.uid() AND r.name = 'admin'));

CREATE POLICY "Customers read own orders" ON orders
  FOR SELECT USING (user_id = auth.uid());
