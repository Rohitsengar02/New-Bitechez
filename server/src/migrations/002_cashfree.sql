-- Payments go through Cashfree. Gateway columns get neutral names.
ALTER TABLE payments RENAME COLUMN razorpay_order_id TO gateway_order_id;
ALTER TABLE payments RENAME COLUMN razorpay_payment_id TO gateway_payment_id;
ALTER TABLE payments ALTER COLUMN method SET DEFAULT 'cashfree';
