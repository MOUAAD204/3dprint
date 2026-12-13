-- Return the created order and its confirmed line items in one transaction.
-- This prevents a post-insert lookup failure from making checkout appear to fail.
CREATE OR REPLACE FUNCTION public.create_order_with_confirmation(
  p_payload JSONB,
  p_customer_id UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_order JSONB;
  v_items JSONB;
BEGIN
  v_order := public.create_order(p_payload, p_customer_id);

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'product_name_ar', product_name_ar,
    'quantity', quantity,
    'unit_price_mad', unit_price_mad,
    'selected_material', selected_material,
    'selected_color', selected_color
  ) ORDER BY id), '[]'::jsonb)
  INTO v_items
  FROM public.order_items
  WHERE order_id = (v_order ->> 'id')::UUID;

  RETURN v_order || jsonb_build_object('items', v_items);
END;
$$;

REVOKE ALL ON FUNCTION public.create_order_with_confirmation(JSONB, UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_order_with_confirmation(JSONB, UUID) TO service_role;
GRANT SELECT ON public.order_items TO service_role;
