UPDATE invoices
SET status = 'partially_paid'
WHERE status = 'refunded'
  AND due_amount > 0.01
  AND paid_amount > 0;
