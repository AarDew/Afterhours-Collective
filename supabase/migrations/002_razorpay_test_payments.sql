BEGIN;

ALTER TABLE public.orders
  ADD COLUMN razorpay_order_id text UNIQUE,
  ADD COLUMN razorpay_creation_started_at timestamptz,
  ADD COLUMN razorpay_attempt_id text,
  ADD COLUMN razorpay_status text CHECK (razorpay_status IN ('authorized', 'failed', 'captured')),
  ADD COLUMN paid_at timestamptz;

CREATE UNIQUE INDEX orders_razorpay_payment_unique
  ON public.orders (payment_id) WHERE razorpay_order_id IS NOT NULL AND payment_id IS NOT NULL;

CREATE TABLE public.payment_events (
  event_id text PRIMARY KEY,
  order_id text NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  received_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX payment_events_order_idx ON public.payment_events (order_id);

CREATE TABLE public.payment_rate_limits (
  scope text PRIMARY KEY,
  window_start timestamptz NOT NULL,
  hits integer NOT NULL
);

ALTER TABLE public.payment_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_rate_limits ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.payment_events, public.payment_rate_limits FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT ON public.payment_events TO service_role;
GRANT SELECT, INSERT, UPDATE ON public.payment_rate_limits TO service_role;

CREATE FUNCTION public.take_payment_slot(p_scope text, p_limit integer)
RETURNS boolean LANGUAGE sql SECURITY INVOKER SET search_path = '' AS $$
  INSERT INTO public.payment_rate_limits AS bucket (scope, window_start, hits)
  VALUES (p_scope, date_trunc('minute', statement_timestamp()), 1)
  ON CONFLICT (scope) DO UPDATE SET
    hits = CASE WHEN bucket.window_start = excluded.window_start THEN bucket.hits + 1 ELSE 1 END,
    window_start = excluded.window_start
  WHERE bucket.window_start <> excluded.window_start OR bucket.hits < p_limit
  RETURNING true;
$$;

CREATE FUNCTION public.apply_razorpay_payment(
  p_gateway_order text, p_payment text, p_state text, p_amount bigint,
  p_currency text, p_event text
)
RETURNS text LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE target public.orders%ROWTYPE;
BEGIN
  IF p_state IS NULL OR p_state NOT IN ('authorized', 'failed', 'captured') THEN
    RAISE EXCEPTION 'Unsupported payment state';
  END IF;
  SELECT * INTO target FROM public.orders WHERE razorpay_order_id = p_gateway_order FOR UPDATE;
  IF NOT FOUND THEN RETURN 'unknown'; END IF;
  IF p_currency IS DISTINCT FROM 'INR' OR p_amount IS DISTINCT FROM target.total_amount * 100 THEN
    RETURN 'mismatch';
  END IF;
  IF (target.payment_status = 'paid' AND p_state = 'captured' AND target.payment_id IS DISTINCT FROM p_payment)
     OR (target.payment_status <> 'paid' AND target.status <> 'pending') THEN
    RETURN 'conflict';
  END IF;
  IF p_event IS NOT NULL THEN
    INSERT INTO public.payment_events (event_id, order_id) VALUES (p_event, target.id)
    ON CONFLICT (event_id) DO NOTHING;
    IF NOT FOUND THEN RETURN 'duplicate'; END IF;
  END IF;
  IF target.payment_status = 'paid' THEN
    RETURN 'paid';
  END IF;

  IF p_state = 'captured' THEN
    UPDATE public.orders SET payment_status = 'paid', status = 'processing', payment_id = p_payment,
      razorpay_attempt_id = p_payment, razorpay_status = p_state, paid_at = now() WHERE id = target.id;
    RETURN 'paid';
  END IF;
  IF p_state = 'authorized' OR target.razorpay_status IS DISTINCT FROM 'authorized' THEN
    UPDATE public.orders SET payment_status = CASE WHEN p_state = 'failed' THEN 'failed' ELSE 'unpaid' END,
      razorpay_attempt_id = p_payment, razorpay_status = p_state WHERE id = target.id;
    IF p_state = 'failed' THEN RETURN 'failed'; END IF;
  END IF;
  RETURN 'pending';
END;
$$;

REVOKE EXECUTE ON FUNCTION public.take_payment_slot(text,integer),
  public.apply_razorpay_payment(text,text,text,bigint,text,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.take_payment_slot(text,integer),
  public.apply_razorpay_payment(text,text,text,bigint,text,text) TO service_role;
NOTIFY pgrst, 'reload schema';
COMMIT;
