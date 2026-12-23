# REST API Documentation (`/api/v1`)

All endpoints return consistent JSON envelopes:
- **Success**: `{ "success": true, "data": ... }`
- **Error**: `{ "success": false, "error": { "code": "...", "message": "...", "details": ... } }`

Protected endpoints require `Authorization: Bearer <accessToken>`. Refresh tokens are managed via `HttpOnly` cookie `vp_refresh_token`.

---

## 1. Public & Authentication (`/api/v1/public`, `/api/v1/auth`)

### `GET /api/v1/public/config`
Returns safe non-secret settings from `config.json` and active subscription plans.

### `POST /api/v1/auth/register`
Registers a new restaurant tenant + owner account in a single database transaction.
```json
{
  "restaurantName": "Spice Garden Kitchen",
  "restaurantCode": "spice-garden",
  "ownerName": "Rajesh Sharma",
  "username": "owner",
  "password": "StrongPassword@123",
  "confirmPassword": "StrongPassword@123",
  "mobile": "9876543210",
  "email": "rajesh@example.com",
  "city": "Bengaluru",
  "state": "Karnataka",
  "businessType": "restaurant",
  "acceptTerms": true
}
```
**Response `201`**: `{ "success": true, "data": { "accessToken": "...", "restaurantCode": "spice-garden", "session": { ... } } }`

### `POST /api/v1/auth/login`
Restaurant Login (`loginType: "restaurant"`) or Super Admin (`loginType: "super_admin"`):
```json
{
  "loginType": "restaurant",
  "restaurantCode": "spice-garden",
  "username": "cashier",
  "password": "Staff@12345"
}
```

### `POST /api/v1/auth/refresh` | `POST /api/v1/auth/logout` | `GET /api/v1/auth/me`
Rotates `vp_refresh_token` cookie, revokes session on logout, or returns active session profile.

### `POST /api/v1/auth/change-password` | `POST /api/v1/auth/forgot-password` | `POST /api/v1/auth/reset-password`
Password update and token-based reset flows.

---

## 2. Restaurant Settings & Files (`/api/v1/restaurant`, `/api/v1/files`)
- `GET /api/v1/restaurant/profile` — Tenant profile, GST settings, branches, tax slabs, and printers.
- `PATCH /api/v1/restaurant/profile` — Update address, GSTIN, FSSAI, invoice prefix, GST mode (`cgst_sgst` / `igst`), service charge, round-off, and print settings.
- `POST /api/v1/restaurant/logo` — Multipart upload (`field: logo`, PNG/JPG/WebP).
- `GET /api/v1/files/:fileId/content` — Tenant-verified file retrieval.
- `GET|POST|PATCH /api/v1/restaurant/tax-rates` — Configurable GST slabs.
- `GET|POST|PATCH /api/v1/restaurant/branches` — Branch management (enforces plan `branch_limit`).
- `GET|POST|DELETE /api/v1/restaurant/printers` — Receipt / KOT / Token printer configuration.

---

## 3. Staff & Configurable Permissions (`/api/v1/staff`)
- `GET|POST|PATCH /api/v1/staff/users` — Staff CRUD (enforces plan `user_limit`).
- `POST /api/v1/staff/users/:id/reset-password` — Owner/Manager password reset for staff.
- `GET|POST|PATCH /api/v1/staff/roles` — Configure permissions and `maxDiscountPercent` / `maxDiscountAmount` per role.

---

## 4. Menu & Tables (`/api/v1/menu`, `/api/v1/tables`)
- `GET|POST|PATCH|DELETE /api/v1/menu/categories`
- `GET|POST|PATCH|DELETE /api/v1/menu/items` (supports variants & modifier group links)
- `PATCH /api/v1/menu/items/:id/availability` — Quick Out-of-Stock toggle
- `POST /api/v1/menu/items/:id/image` — Multipart item image upload
- `GET|POST|PATCH|DELETE /api/v1/menu/modifiers`
- `GET|POST|PATCH|DELETE /api/v1/tables` (enforces plan `table_limit`; blocks setting `available` while unpaid order exists)

---

## 5. Orders & KOT (`/api/v1/orders`, `/api/v1/kot`)

### `POST /api/v1/orders`
Creates a `dine_in`, `takeaway`, or `delivery` order and recalculates totals server-side:
```json
{
  "orderType": "dine_in",
  "tableId": "uuid",
  "items": [
    {
      "menuItemId": "uuid",
      "variantId": null,
      "modifierOptionIds": ["uuid"],
      "quantity": 2,
      "itemNotes": "Less spicy"
    }
  ]
}
```
- `POST /api/v1/orders/:id/items` / `PATCH /api/v1/orders/:id/items/:itemId` / `DELETE /api/v1/orders/:id/items/:itemId`
- `PATCH /api/v1/orders/:id/discount` — Enforces `pos:apply_discount` and role discount limits.
- `POST /api/v1/orders/:id/transfer-table` — Move order to another available table.
- `POST /api/v1/orders/:id/merge` — Merge another open order into this order.
- `POST /api/v1/orders/:id/cancel` — Cancel unpaid order and release table.

### `POST /api/v1/kot/send`
Generates incremental KOT(s) grouped by kitchen station (`{ "orderId": "uuid" }`).
- `GET /api/v1/kot` — Active kitchen tickets (excludes payment totals).
- `PATCH /api/v1/kot/:ticketId/status` — `new` → `preparing` → `ready` → `completed`.
- `POST /api/v1/kot/:ticketId/reprint` — Increments `print_count` and audits reprint.

---

## 6. Billing, Payments & Refunds (`/api/v1/billing`)

### `POST /api/v1/billing/invoices`
Accepts `Idempotency-Key` header and `{ "orderId": "uuid" }`. Freezes item & tax snapshots onto `invoices` and `invoice_items`.

### `POST /api/v1/billing/payments`
Supports single, split, and partial payments atomically inside a DB transaction:
```json
{
  "invoiceId": "uuid",
  "idempotencyKey": "unique-client-uuid",
  "payments": [
    { "paymentMethod": "upi", "amount": 400, "referenceNumber": "UPI12345" },
    { "paymentMethod": "cash", "amount": 230 }
  ]
}
```
Automatically settles invoice/order and frees the dining table when fully paid.
- `POST /api/v1/billing/invoices/:id/reprint`
- `POST /api/v1/billing/refunds`
- `POST /api/v1/billing/invoices/:id/void`

---

## 7. Reports, Subscriptions & Super Admin
- `GET /api/v1/reports/dashboard?from=YYYY-MM-DD&to=YYYY-MM-DD`
- `GET /api/v1/reports/sales?from=...&to=...&groupBy=day|week|month&export=csv`
- `GET /api/v1/reports/items` | `/payments` | `/taxes` | `/discounts` | `/cancellations` | `/cashiers` | `/audit-logs`
- `GET /api/v1/subscriptions/current`
- `GET /api/v1/super-admin/dashboard`
- `GET|POST|PATCH /api/v1/super-admin/tenants`
- `POST /api/v1/super-admin/tenants/:id/reset-owner-login`
- `POST /api/v1/super-admin/tenants/:id/subscriptions`
- `GET|POST|PATCH /api/v1/super-admin/plans`
- `GET|PATCH /api/v1/super-admin/settings`
- `GET /api/v1/super-admin/audit-logs`
