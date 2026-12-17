-- Run in the approved test project after migration 002. All fixtures roll back.
BEGIN;
SET LOCAL ROLE service_role;

INSERT INTO public.orders (
  id, customer_name, customer_email, customer_phone, shipping_address,
  subtotal, total_amount, razorpay_order_id
) VALUES ('phase2c-sql-fixture', 'Test Fixture', 'phase2c@example.invalid', '0000000000',
  '{}', 100, 100, 'order_phase2cfixture');

DO $$
DECLARE state text;
BEGIN
  IF has_function_privilege('anon', 'public.apply_razorpay_payment(text,text,text,bigint,text,text)', 'EXECUTE')
    OR has_function_privilege('authenticated', 'public.apply_razorpay_payment(text,text,text,bigint,text,text)', 'EXECUTE')
    OR has_function_privilege('anon', 'public.take_payment_slot(text,integer)', 'EXECUTE')
    OR has_function_privilege('authenticated', 'public.take_payment_slot(text,integer)', 'EXECUTE') THEN
    RAISE EXCEPTION 'A public role can execute a payment RPC';
  END IF;

  IF public.take_payment_slot('phase2c-sql-fixture', 1) IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'Rate limit rejected the first request';
  END IF;
  IF public.take_payment_slot('phase2c-sql-fixture', 1) IS TRUE THEN
    RAISE EXCEPTION 'Rate limit did not enforce its budget';
  END IF;

  SELECT public.apply_razorpay_payment('order_phase2cfixture', 'pay_first', 'failed', 10000, 'INR', 'evt_fixture_failed') INTO state;
  IF state IS DISTINCT FROM 'failed' THEN RAISE EXCEPTION 'Failed attempt was not recorded'; END IF;
  SELECT public.apply_razorpay_payment('order_phase2cfixture', 'pay_second', 'authorized', 10000, 'INR', 'evt_fixture_auth') INTO state;
  IF state IS DISTINCT FROM 'pending' THEN RAISE EXCEPTION 'Authorization must remain pending'; END IF;
  SELECT public.apply_razorpay_payment('order_phase2cfixture', 'pay_second', 'captured', 9900, 'INR', 'evt_fixture_mismatch') INTO state;
  IF state IS DISTINCT FROM 'mismatch' THEN RAISE EXCEPTION 'Wrong amount was accepted'; END IF;
  SELECT public.apply_razorpay_payment('order_phase2cfixture', 'pay_second', 'captured', 10000, 'INR', 'evt_fixture_capture') INTO state;
  IF state IS DISTINCT FROM 'paid' THEN RAISE EXCEPTION 'Matching capture was not applied'; END IF;
  SELECT public.apply_razorpay_payment('order_phase2cfixture', 'pay_second', 'captured', 10000, 'INR', 'evt_fixture_capture') INTO state;
  IF state IS DISTINCT FROM 'duplicate' THEN RAISE EXCEPTION 'Duplicate event was reapplied'; END IF;
  SELECT public.apply_razorpay_payment('order_phase2cfixture', 'pay_first', 'failed', 10000, 'INR', 'evt_fixture_delayed') INTO state;
  IF state IS DISTINCT FROM 'paid' THEN RAISE EXCEPTION 'Delayed failure changed the capture'; END IF;
  SELECT public.apply_razorpay_payment('order_phase2cfixture', 'pay_unexpected', 'captured', 10000, 'INR', NULL) INTO state;
  IF state IS DISTINCT FROM 'conflict' THEN RAISE EXCEPTION 'A different capture replaced payment'; END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.orders WHERE id = 'phase2c-sql-fixture'
      AND status = 'processing' AND payment_status = 'paid' AND payment_id = 'pay_second' AND paid_at IS NOT NULL
  ) THEN RAISE EXCEPTION 'Capture state was not persisted correctly'; END IF;
END;
$$;

ROLLBACK;
SELECT 'Phase 2C database checks passed; fixtures rolled back' AS result;
