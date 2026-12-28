UPDATE orders
SET is_payment_held = FALSE,
    payment_hold_note = NULL,
    payment_held_at = NULL,
    payment_held_by_user_id = NULL
WHERE status = 'partially_paid'
  AND paid_amount > 0
  AND is_payment_held = TRUE;
