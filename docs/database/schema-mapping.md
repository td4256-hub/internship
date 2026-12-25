# Database schema mapping — SETUP-06 Round 1

Source keys: **P1** = `ERP-Phase-1.pdf` page; **P2** = `ERP-Phase-2.pptx` slide. The P2 schema diagrams on slides 49–53 show selected fields, not exhaustive SQL definitions. They were inspected visually. Latest confirmed requirements in the SETUP-06 brief take precedence. All 24 tables are in `public`; migration history is in `vhir_migrations` and is excluded from the count.

| Table | Original selected fields and source | Confirmed additions / technical decisions |
| --- | --- | --- |
| `roles` | `role_id`, unique `role_name`, `description`, `created_at` (P2 53) | Restrict names to six confirmed roles (P2 3; P1 4). |
| `permissions` | `permission_id`, unique `permission_name`, `module`, `description` (P2 53) | No default grants or speculative permission seed. |
| `role_permissions` | `(role_id, permission_id)` composite PK/FKs (P2 53) | Empty until privilege policy is approved. |
| `users` | `user_id`, `role_id`, `full_name`, unique `email`, `is_active` (P2 53) | `user_id` is also FK to `auth.users.id`; omit copied email to avoid duplicate identity state. One role per user. Account status defaults active; account provisioning is restricted. |
| `customers` | `customer_id`, `customer_name`, `email`, `phone`, `billing_address` (P2 49) | Creation timestamp. |
| `suppliers` | `supplier_id`, `supplier_name`, `email`, `phone`, `address` (P2 50, 52) | Creation timestamp. |
| `categories` | `category_id`, `category_name`, `parent_category_id`, `is_active` (P2 51) | Self-parent check; recursive cycle policy remains to be specified. |
| `products` | `product_id`, `category_id`, unique `sku`, `product_name`, `selling_price`, `is_stock_item` (P2 49, 51) | Remove `is_stock_item`: latest scope is products only, with physical stock for all products. Add `reorder_level`, `is_active`; nonnegative price and reorder level. |
| `warehouses` | `warehouse_id`, `warehouse_name`, `location`, `is_active` (P2 50, 51) | No additional business fields. |
| `invoices` | `invoice_id`, unique `invoice_number`, `customer_id`, `invoice_date`, `grand_total`, `invoice_status` (P2 49) | Add subtotal, discount, tax, separate approval/payment/fulfillment states, handover mode, creator/submission/issuance actors and timestamps (P1 5, 11–14; P2 4, 7). Grand total generated from components. Issued state requires approval and issuance metadata. |
| `invoice_items` | `invoice_item_id`, `invoice_id`, `product_id`, positive `quantity`, `unit_price`, `line_total` (P2 49) | Historical unit price; generated line total and indexed FKs. Cross-row subtotal reconciliation is a future transactional operation. |
| `payments` | `payment_id`, `invoice_id`, `amount`, `payment_date`, `payment_status`, unique `idempotency_key` (P2 49) | Add recording actor; positive amount, status check, read-only outstanding view and serialized payment guard (P2 7). No inventory link. |
| `purchase_orders` | `purchase_order_id`, unique `po_number`, `supplier_id`, `order_date`, `approval_status`, `order_status` (P2 50, 52) | Add creator, submission actor/time; approval required for receiving (P1 5; P2 5). |
| `purchase_order_items` | `po_item_id`, `purchase_order_id`, `product_id`, `quantity`, `unit_price`, `closed_short_quantity` (P2 50) | Positive order quantity; short-close column preserved but no close workflow yet. |
| `goods_receipts` | `receipt_id`, `purchase_order_id`, `warehouse_id`, `received_date`, `receipt_status`, unique `idempotency_key` (P2 50) | Add receiving/confirmation actors and time; confirmation guard enforces approved order and open quantity (P1 14; P2 5). |
| `goods_receipt_items` | `receipt_item_id`, `receipt_id`, `po_item_id`, `received_quantity`, `accepted_quantity`, `rejected_quantity` (P2 50, 51) | Add `purchase_order_id` solely for composite FKs that prove the ordered line belongs to the receipt's PO; quantities nonnegative, received = accepted + rejected. |
| `supplier_invoices` | `supplier_invoice_id`, `supplier_id`, optional `purchase_order_id`, `invoice_number`, `total_amount`, `payable_status` (P2 52) | Add invoice date and recording actor. Unique supplier/number pair (P2 52); composite FK ensures optional PO belongs to supplier. |
| `supplier_payments` | `supplier_payment_id`, `supplier_invoice_id`, `amount`, `payment_date`, `payment_status`, unique `idempotency_key` (P2 52) | Add recording actor, positive amount, serialized payable guard and read-only outstanding view. Latest requirement includes this table despite P2 52 note that scope awaited approval. |
| `draft_inventory` | Not in original 22 tables; separate view required (P1 7, 12; P2 36) | Product/warehouse planning quantity, unique pair, owner update actor/time. Never feeds actual balance. |
| `inventory_balances` | `inventory_id`, `product_id`, `warehouse_id`, `quantity_on_hand`, `quantity_reserved`, `updated_at` (P2 51) | Unique product/warehouse pair; nonnegative balances and generated available quantity. Reserved quantity preserved from diagram but reservation workflow remains pending. |
| `stock_movements` | `movement_id`, `product_id`, `warehouse_id`, optional `receipt_item_id`, optional `invoice_item_id`, `quantity_delta` (P2 51) | Source type, actor, time, correction reason and unique action key (P1 12, 14; P2 6). Insert trigger checks source and updates balance atomically; receipt line posts once. No payment source. |
| `approval_history` | Not in original 22 tables; decision history required (P1 5, 12; latest requirement) | Exactly one invoice or PO FK, submission number/event, submission and decision actors/times, mandatory rejection reason. Append-only and one decision per submission. |
| `audit_logs` | `audit_id`, optional `user_id`, `action`, `entity_type`, optional `record_id`, `created_at` (P2 53) | Previous/new JSON values and reason (P1 14); append-only. Generic record reference cannot be an FK across heterogeneous targets. |
| `notifications` | `notification_id`, `user_id`, `title`, `message`, `is_read`, `created_at` (P2 53) | Type restricted to approval/rejection/low stock, optional target reference (P1 5, 12; P2 6). |

## Relationships, integrity and access

- Every original 1:N line in P2 49–53 is represented by a foreign key. The receipt-to-order-item relationship uses **two** composite FKs to enforce the correct PO. Supplier invoice/PO uses a composite FK to enforce one supplier.
- Financial amounts use `numeric(14,2)`; physical quantities use `numeric(14,3)`; event times use `timestamptz`. Required fields, unique document numbers, idempotency keys, checks, deletion restrictions and FK indexes are in migrations 001–009.
- Owner-only approval/inventory correction is checked for approval decisions and manual stock movements. RLS grants owner/admin visibility of draft inventory, owner draft edits, and active-user visibility of actual balances. No other direct table access is granted to `authenticated`, `anon`, or `service_role`.
- All tables have RLS enabled. The migration connection bypasses RLS and is maintenance-only. `vhir_runtime` was created with NOLOGIN and NOBYPASSRLS and no business grants. Future business APIs require a separate login with narrowly reviewed grants, caller verification and server-side authorization.
- `public.users.user_id` references `auth.users.id` with `ON DELETE RESTRICT`; accounts with application history must be deactivated rather than silently deleted. Email remains in Auth. Ordinary application roles have no direct `auth.users` SELECT; future authorized management must use a trusted backend Auth Admin path or reviewed narrow function.
- Stock movements apply balance changes atomically through a trigger; forward-only migration 011 corrected negative-delta posting after the original ten were applied. Invoice or PO drafts and approvals have no stock trigger. Future issuance/dispatch and receipt confirmation operations must post source record, movement and audit event in **one transaction**; they are not implemented here.

## Unresolved policies

- Whether an owner-created draft requires a separate approver; no automatic exemption is assumed.
- Exact role-permission matrix, authorized receiving users, and runtime database role/grants.
- Tax jurisdiction/rates, discount rules, invoice numbering, cancellation and accounting posting.
- Customer credit, refunds, overpayment and supplier payment reversal. Current payment guard rejects overpayment and terminal payment edits.
- Excess delivery, short closure and damaged-goods handling. Current confirmation rejects accepted quantity above open order quantity.
- Reservation workflow and stock-allocation rules; `quantity_reserved` is retained but no reservation operation is built.
- Supplier invoice matching and payable reconciliation details. Financial views show confirmed payments only.
- Hierarchical category cycle policy beyond self-parent prohibition.
