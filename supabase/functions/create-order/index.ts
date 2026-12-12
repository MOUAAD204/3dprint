// Supabase Edge Function: Tamper-proof Order Creation (Server-side pricing)
import { serve } from "https://deno.land/std@0.177.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json",
};

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  if (req.method !== "POST") {
    return new Response(JSON.stringify({ error: "Method not allowed" }), {
      headers: corsHeaders,
      status: 405,
    });
  }
  try {
    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
    );
    const body = await req.json();
    const { items, customer_name, customer_phone, city, shipping_address, customer_notes, coupon_code } = body;

    if (!Array.isArray(items) || items.length === 0 || !customer_name || !customer_phone || !city) {
      return new Response(JSON.stringify({ error: "Missing required order fields" }), {
        headers: corsHeaders,
        status: 400,
      });
    }

    // Fetch real product prices from DB (never trust client-sent prices!)
    const skus = items.map((i: any) => i.sku);
    const { data: dbProducts, error: prodErr } = await supabase
      .from("products")
      .select("id, sku, name_ar, price_mad, internal_cost_mad, is_active")
      .in("sku", skus);

    if (prodErr || !dbProducts) throw prodErr;

    let subtotal = 0;
    let totalCost = 0;
    const verifiedItems = items.map((item: any) => {
      const dbP = dbProducts.find((p) => p.sku === item.sku && p.is_active);
      if (!dbP) throw new Error(`Invalid or inactive SKU: ${item.sku}`);
      const qty = Math.max(1, Math.min(100, Number(item.quantity || 1)));
      const sizeMultiplier = item.selected_size === "large" ? 1.25 : 1.0;
      const unitPrice = Math.ceil((Number(dbP.price_mad) * sizeMultiplier) / 5) * 5;
      subtotal += unitPrice * qty;
      totalCost += Number(dbP.internal_cost_mad) * qty;
      return {
        product_id: dbP.id,
        sku: dbP.sku,
        product_name_ar: dbP.name_ar,
        quantity: qty,
        unit_price_mad: unitPrice,
        selected_material: item.selected_material || "PLA+",
        selected_color: item.selected_color || "أسود مطفي",
        selected_size: item.selected_size || "standard",
        custom_text: item.custom_text || null,
      };
    });

    // Server-side shipping fee lookup
    const { data: zone } = await supabase
      .from("shipping_zones")
      .select("shipping_fee_mad, free_shipping_threshold_mad")
      .eq("city_ar", city)
      .maybeSingle();

    let shippingFee = zone ? Number(zone.shipping_fee_mad) : 35;
    if (zone?.free_shipping_threshold_mad && subtotal >= Number(zone.free_shipping_threshold_mad)) {
      shippingFee = 0;
    }

    // Server-side coupon validation
    let discount = 0;
    if (coupon_code) {
      const { data: coupon } = await supabase
        .from("coupons")
        .select("*")
        .eq("code", coupon_code.trim().toUpperCase())
        .eq("is_active", true)
        .maybeSingle();
      if (coupon && subtotal >= Number(coupon.min_order_mad)) {
        discount = coupon.discount_type === "percent"
          ? Math.round(subtotal * (Number(coupon.discount_value) / 100))
          : Number(coupon.discount_value);
      }
    }

    const total = Math.max(0, subtotal - discount + shippingFee);
    const orderNumber = `P3D-${new Date().toISOString().slice(0, 10).replace(/-/g, "")}-${Math.floor(1000 + Math.random() * 9000)}`;

    const { data: order, error: orderErr } = await supabase
      .from("orders")
      .insert({
        order_number: orderNumber,
        customer_name,
        customer_phone,
        city,
        shipping_address,
        customer_notes,
        subtotal_mad: subtotal,
        shipping_fee_mad: shippingFee,
        discount_mad: discount,
        total_mad: total,
        actual_mfg_cost_mad: totalCost,
        coupon_code: coupon_code || null,
      })
      .select()
      .single();

    if (orderErr) throw orderErr;

    await supabase.from("order_items").insert(
      verifiedItems.map((vi: any) => ({ ...vi, order_id: order.id }))
    );

    return new Response(JSON.stringify({ order_number: orderNumber, total_mad: total }), {
      headers: corsHeaders,
      status: 201,
    });
  } catch (err: any) {
    return new Response(JSON.stringify({ error: err.message }), {
      headers: corsHeaders,
      status: 400,
    });
  }
});
