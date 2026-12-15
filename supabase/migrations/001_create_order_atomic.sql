BEGIN;

CREATE OR REPLACE FUNCTION public.create_order_atomic(
  p_order jsonb,
  p_items jsonb,
  p_catalog jsonb
)
RETURNS timestamptz
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  snapshot jsonb;
  current_product public.products%ROWTYPE;
  order_created_at timestamptz;
BEGIN
  IF jsonb_typeof(p_items) IS DISTINCT FROM 'array'
      OR jsonb_typeof(p_catalog) IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'Expected item and catalog arrays' USING ERRCODE = '22023';
  END IF;
  IF jsonb_array_length(p_items) = 0 OR jsonb_array_length(p_catalog) = 0 THEN
    RAISE EXCEPTION 'An order must have items and catalog data' USING ERRCODE = '22023';
  END IF;

  -- Read locks prevent catalog changes between the snapshot check and commit.
  FOR snapshot IN
    SELECT value FROM jsonb_array_elements(p_catalog) ORDER BY value->>'id'
  LOOP
    SELECT * INTO current_product
      FROM public.products WHERE id = snapshot->>'id' FOR SHARE;
    IF NOT FOUND OR current_product.in_stock IS DISTINCT FROM true
        OR jsonb_build_object(
          'id', current_product.id, 'title', current_product.title,
          'price', current_product.price, 'in_stock', current_product.in_stock,
          'sizes', current_product.sizes, 'variants', current_product.variants
        ) IS DISTINCT FROM snapshot THEN
      RAISE EXCEPTION 'Checkout catalog changed' USING ERRCODE = 'P0002';
    END IF;
  END LOOP;

  INSERT INTO public.orders (
    id, customer_name, customer_email, customer_phone, shipping_address,
    subtotal, shipping_cost, total_amount, status, payment_status
  )
  VALUES (
    p_order->>'id', p_order->>'customer_name', p_order->>'customer_email',
    p_order->>'customer_phone', p_order->'shipping_address', (p_order->>'subtotal')::numeric,
    (p_order->>'shipping_cost')::numeric, (p_order->>'total_amount')::numeric, 'pending', 'unpaid'
  )
  RETURNING created_at INTO order_created_at;

  INSERT INTO public.order_items (
    id, order_id, product_id, title, quantity, unit_price, selected_size, selected_variant
  )
  SELECT item.id, p_order->>'id', item.product_id, item.title,
    item.quantity, item.unit_price, item.selected_size, item.selected_variant
  FROM jsonb_to_recordset(p_items) AS item(
    id text, product_id text, title text, quantity integer, unit_price numeric,
    selected_size jsonb, selected_variant jsonb
  );

  RETURN order_created_at;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.create_order_atomic(jsonb, jsonb, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_order_atomic(jsonb, jsonb, jsonb) TO service_role;
NOTIFY pgrst, 'reload schema';

COMMIT;
