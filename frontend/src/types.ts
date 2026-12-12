export type Language = "ar" | "fr" | "en";
export type Material = "PLA" | "PLA+" | "PETG" | "ASA" | "ABS" | "TPU";
export type TestStatus = "tested" | "needs_review";
export type OrderStatus =
  | "received"
  | "confirmed"
  | "designing"
  | "queued_for_print"
  | "printing"
  | "quality_check"
  | "packing"
  | "shipped"
  | "delivered"
  | "cancelled";

export interface Product {
  id: string;
  sku: string;
  slug: string;
  name_ar: string;
  name_fr: string;
  name_en: string;
  category_slug: string;
  short_desc_ar: string;
  full_desc_ar: string;
  material_code: Material;
  filament_grams: number;
  print_hours: number;
  dimensions_mm: string;
  price_mad: number;
  internal_cost?: number;
  labor_cost_mad?: number;
  packaging_cost_mad?: number;
  prep_days: number;
  compatibility?: string;
  test_status: TestStatus;
  is_customizable: boolean;
  custom_img?: string | null;
  hidden?: boolean;
  is_active?: boolean;
}

export interface CartLine {
  product: Product;
  quantity: number;
  material: Material;
  color: string;
  size: "standard" | "large";
}

export interface ShippingZone {
  id?: number;
  city_ar: string;
  city_fr: string;
  city_en: string;
  shipping_fee_mad: number;
  free_shipping_threshold_mad: number;
  estimated_days: string;
  is_active: boolean;
}

export interface StoreSettings {
  whatsapp_number: string;
  free_shipping_threshold_mad: number;
  hero_title_ar: string;
  hero_title_fr: string;
  hero_title_en: string;
}

export interface OrderSummary {
  id: string;
  order_number: string;
  customer_name: string;
  customer_phone: string;
  city: string;
  shipping_address: string;
  subtotal_mad: number;
  shipping_fee_mad: number;
  discount_mad: number;
  total_mad: number;
  items: Array<{
    product_name_ar: string;
    quantity: number;
    unit_price_mad: number;
    selected_material: string;
    selected_color: string;
  }>;
}

export interface OrderTracking extends Partial<OrderSummary> {
  status: OrderStatus;
  tracking_number?: string | null;
  created_at?: string;
  status_history?: Array<{ status: OrderStatus; created_at: string }>;
}
