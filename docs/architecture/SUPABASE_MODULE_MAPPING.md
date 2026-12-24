# Supabase module mapping

Maps the business modules of Skyview POS to the **actual tables and columns** of the live
Supabase schema (71 tables, inspected read-only on 2026-12-06). Column names are quoted exactly
as they appear in PostgreSQL (camelCase).

Classification legend:

| Class | Meaning |
|---|---|
| EXISTING fully supported | The module's data model exists and no schema change is needed. |
| EXISTING requires additional columns | A table exists but important fields are missing. |
| EXISTING requires additional relationships | Tables exist but links (FKs / join tables) are missing or incomplete. |
| PARTIALLY SUPPORTED | Some of the module is modelled; important parts are absent. |
| MISSING requires new table | No table models the module. |
| NOT APPLICABLE | The module is not a stored concern (e.g. derived only). |

## Module mapping

| Module | Classification | Existing table(s) | Supporting columns | Gap / note |
|---|---|---|---|---|
| Restaurants | EXISTING fully supported | `Restaurant` | `id`, `name`, `logoUrl`, `address`, `phone`, `email`, `gstin`, `createdAt`, `updatedAt`, `deletedAt` | No `tenantId`; a `Tenant` table exists but `Restaurant` is not linked to it. |
| Branches | EXISTING fully supported | `Branch` | `id`, `restaurantId` -> `Restaurant`, `name`, `code` (unique), `address`, `phone`, `deletedAt` | — |
| Users | EXISTING fully supported | `User` | `id`, `email` (unique), `username` (unique), `name`, `passwordHash`, `pinHash`, `phone`, `monthlySalary`, `roleId` -> `Role`, `branchId` -> `Branch`, `active`, `avatarUrl`, `lastLoginAt`, `deletedAt`, `tenantId` | `tenantId` has no FK to `Tenant`. |
| Roles | EXISTING fully supported | `Role`, `User`, `RolePermission` | `Role.id/name` (unique)/`description`; `User.roleId`; `RolePermission.roleId` | — |
| Permissions | EXISTING fully supported | `Permission`, `RolePermission`, `PageAccessGrant` | `Permission.id/key` (unique)/`label`; `RolePermission.permissionId`; `PageAccessGrant.pageKey/permissionKey/subjectType/subjectId/effect` | `PageAccessGrant.subjectId` is polymorphic, no FK. |
| Devices | EXISTING requires additional columns | `RegisteredDevice` | `id`, `tenantId`, `deviceId`, `label`, `role`, `active`, `lastSeenAt`, `createdAt`, `updatedAt` | No unique index on `deviceId` (or `tenantId, deviceId`), no branch link, no device secret/fingerprint, no sync cursor/checkpoint. |
| Products | EXISTING fully supported | `MenuItem` | `id`, `categoryId`, `name`, `nameTa`, `description`, `descriptionTa`, `imageUrl`, `price`, `cost`, `isVeg`, `isBestseller`, `available`, `taxRate`, `prepTime`, `station`, `hasVariants`, `deletedAt` | No SKU/barcode on the product itself; `MenuVariant.sku` is the only SKU field. |
| Categories | EXISTING fully supported | `MenuCategory` | `id`, `name`, `nameTa`, `parentId` -> `MenuCategory`, `sortOrder`, `imageUrl`, `active`, `deletedAt` | Self-referencing hierarchy supported. |
| Variants | EXISTING fully supported | `MenuVariant` | `id`, `menuItemId` -> `MenuItem`, `name`, `nameTa`, `priceDelta`, `available`, `sku` | — |
| Modifiers | EXISTING fully supported | `AddonGroup`, `Addon`, `MenuItemAddonGroup`, `OrderItemAddon` | `AddonGroup.required/minSelect/maxSelect`; `Addon.groupId/name/price/available`; `MenuItemAddonGroup.menuItemId/addonGroupId`; `OrderItemAddon.orderItemId/addonName/price/quantity` | `OrderItemAddon` stores a denormalised name/price, not an `addonId`. |
| Pricing | EXISTING fully supported | `MenuItem`, `MenuVariant`, `BranchMenuPrice`, `Discount`, `OrderSplit` | `MenuItem.price/cost`; `MenuVariant.priceDelta`; `BranchMenuPrice.branchId/menuItemId/price/active` (unique pair); `Discount.name/type/value`; `OrderSplit.totalMinor/splits` | Branch override exists; no price history table. |
| Taxes | EXISTING fully supported | `TaxConfig`, `MenuItem`, `Order`, `OrderItem`, `Invoice` | `TaxConfig.name/cgst/sgst/igst/serviceCharge/active`; `MenuItem.taxRate`; `Order.tax/serviceCharge`; `OrderItem.tax`; `Invoice.cgst/sgst/igst` | No FK from `MenuItem`/`Order` to `TaxConfig`; tax is copied numerically. |
| Orders | EXISTING fully supported | `Order`, `OrderSplit` | `Order.orderNumber` (unique), `branchId`, `tableId`, `customerId`, `type`, `status`, `subtotal`, `discount`, `tax`, `serviceCharge`, `deliveryCharge`, `total`, `notes`, `createdById`, `clientId` (unique), `deletedAt`; `OrderSplit.orderId/totalMinor/splits` | `OrderSplit.orderId` has no FK. `clientId` is the only offline idempotency key. |
| Order items | EXISTING fully supported | `OrderItem`, `OrderItemAddon` | `OrderItem.orderId/menuItemId/variantName/quantity/unitPrice/discount/tax/total/notes/status`; `OrderItemAddon.orderItemId/addonName/price/quantity` | `OrderItem.variantName` is text, no `variantId`. |
| Payments | EXISTING requires additional columns | `Payment`, `IdempotencyKey` | `Payment.id/orderId/method/amount/reference/status/createdAt`; `IdempotencyKey.scope/key/requestHash/resourceId/response/status/expiresAt` | No idempotency column on `Payment` and no unique index on `Payment.reference`; nothing links a `Payment` row to `IdempotencyKey`. Multiple payments per order are possible. |
| Refunds | EXISTING fully supported | `Refund` | `id`, `orderId` -> `Order`, `amount`, `reason`, `userId` -> `User`, `createdAt` | No refund status or payment link (refund is against the order, not a specific payment). |
| KOT | PARTIALLY SUPPORTED | `KitchenTicket`, `KitchenStation` | `KitchenTicket.orderId/station/status/priority/startedAt/readyAt/createdAt`; `KitchenStation.name/code` (unique)/`active/sortOrder` | Tickets are per order, not per item: there is no ticket-line table, `KitchenTicket.station` is free text with no FK to `KitchenStation`, and item-level ready/void state is not modelled. |
| Customers | EXISTING fully supported | `Customer`, `Feedback`, `LoyaltyTransaction`, `LoyaltyConfig`, `LoyaltyProgramConfig` | `Customer.name/phone` (unique)/`email/address/birthday/loyaltyPoints`; `Feedback.customerId/orderId/rating/comment`; `LoyaltyTransaction.customerId/points/type/orderId`; loyalty rates in the two config tables | Two parallel loyalty config tables (`LoyaltyConfig` and `LoyaltyProgramConfig`). `LoyaltyTransaction.customerId` has no FK. |
| Reservations | EXISTING requires additional relationships | `Reservation` | `id`, `tableId`, `customerName`, `phone`, `partySize`, `time`, `status`, `notes`, `createdAt` | `tableId` has no FK to `DiningTable`; no `branchId`, no customer link, no table-hold/merge handling. |
| Inventory | EXISTING fully supported | `Ingredient`, `Inventory`, `IngredientBatch`, `BatchUsage`, `StockAdjustment`, `WasteRecord` | `Ingredient.unit/minStock/costPerUnit/reorderPoint/leadTimeDays`; `Inventory.branchId/ingredientId` (unique)/`quantity`; `IngredientBatch.batchCode/expiryDate/quantity/supplierId/purchaseOrderId/unitCost`; `BatchUsage.batchId/quantity/usageType`; `StockAdjustment.type/quantity/reason`; `WasteRecord.quantity/unitCost/reason` | `Inventory` has only `updatedAt` (no `createdAt`). No unified movement ledger. |
| Stock movements | PARTIALLY SUPPORTED | `StockAdjustment`, `BatchUsage`, `WasteRecord`, `IngredientBatch` | `StockAdjustment.type/quantity/reason/userId/createdAt`; `BatchUsage.usageType/quantity/reason/userId/createdAt`; `WasteRecord.quantity/unitCost/reason/userId/createdAt`; `IngredientBatch.quantity/receivedAt` | Movements are split across three tables with different shapes; none references the order/recipe that caused the movement, and `BatchUsage.userId` has no FK. |
| Recipes | EXISTING fully supported | `Recipe`, `RecipeItem` | `Recipe.menuItemId` -> `MenuItem`, `Recipe.name`; `RecipeItem.recipeId/ingredientId/quantity/unit` | One recipe per menu item is not enforced (no unique on `Recipe.menuItemId`). |
| Purchase orders | EXISTING fully supported | `PurchaseOrder`, `PurchaseOrderItem` | `PurchaseOrder.supplierId/branchId/status/total`; `PurchaseOrderItem.ingredientId/quantity/unitCost/receivedQty`; `IngredientBatch.purchaseOrderId/purchaseOrderItemId` | No PO number, expected delivery date, or approval link (`ApprovalRequest` is generic). |
| Suppliers | EXISTING fully supported | `Supplier` | `id`, `name`, `contact`, `email`, `phone`, `address`, `leadTimeDays`, `createdAt`, `updatedAt` | No supplier-branch link. |
| Cash registers | PARTIALLY SUPPORTED | `Shift` (closest) | `Shift.openingCash`, `closingCash`, `status`, `startTime`, `endTime`, `userId`, `branchId` | There is no cash-register/drawer table, no denomination count, no register session independent of a user shift. |
| Shifts | EXISTING fully supported | `Shift`, `Attendance` | `Shift.userId/branchId/startTime/endTime/openingCash/closingCash/status`; `Attendance.userId/clockIn/clockOut/date` | No unique constraint preventing two open shifts for one user. |
| Reports | PARTIALLY SUPPORTED | None stored (derived from `Order`, `OrderItem`, `Payment`, `Refund`, `Invoice`, `AuditLog`, `Shift`) | Report inputs exist in the transactional tables | No report, snapshot or aggregation table. Reports must be computed on demand; `ScheduledTask`/`EnterpriseRecord` are not report stores. |
| Audit logs | EXISTING fully supported | `AuditLog` | `id`, `userId`, `branchId`, `action`, `entity`, `entityId`, `transactionRef`, `details`, `before`, `after`, `ip`, `userAgent`, `createdAt` | Well indexed. `details`/`before`/`after` are `text`, not `jsonb`; nothing prevents updates/deletes of audit rows. |
| Synchronization | PARTIALLY SUPPORTED | `IdempotencyKey`, `RegisteredDevice`, `Order.clientId`, `AuditLog`, `IntegrationLog` | `IdempotencyKey.scope/key` (unique)/`requestHash/resourceId/response/status/expiresAt`; `Order.clientId` (unique); `RegisteredDevice.deviceId/lastSeenAt`; `IntegrationLog.provider/event/status` | No cloud outbox/change log, no per-device cursor, no conflict table, no batch history. `IntegrationLog` records external integrations, not POS sync. See below. |

## Explicit search for sync tables

Searched the live `public` schema (71 tables) for `sync_outbox`, `sync_inbox`, `sync_events`,
`sync_history`, `sync_logs`, `sync_conflicts`, `sync_devices`, `sync_checkpoints`,
`sync_batches`, `sync_jobs`, `audit_logs`. A `pg_class` name search for `%sync%`, `%outbox%`,
`%inbox%`, `%checkpoint%`, `%conflict%`, `%batch%`, `%job%`, `%audit%`, `%device%`, `%event%`,
`%idempot%` returned only: `AuditLog`, `BatchUsage`, `IdempotencyKey`, `IngredientBatch`,
`RegisteredDevice`.

| Searched table | Exists in cloud? | Closest existing equivalent |
|---|---|---|
| sync_outbox | MISSING | None. `IdempotencyKey` stores request dedupe, not outbound changes. |
| sync_inbox | MISSING | None. |
| sync_events | MISSING | None. |
| sync_history | MISSING | None. `AuditLog` records user/business actions, not sync events. |
| sync_logs | MISSING | `IntegrationLog` (external provider events only); `AuditLog`. |
| sync_conflicts | MISSING | None. |
| sync_devices | MISSING as a table | `RegisteredDevice` (`deviceId`, `tenantId`, `label`, `role`, `active`, `lastSeenAt`) is the device registry, but it has no sync cursor or unique device key. |
| sync_checkpoints | MISSING | None. `RegisteredDevice.lastSeenAt` is a timestamp, not a change cursor. |
| sync_batches | MISSING | None. |
| sync_jobs | MISSING | `ScheduledTask` (workflow scheduling) is unrelated. |
| audit_logs | EXISTS as `AuditLog` | `AuditLog` (PascalCase singular name; same concept). |

The desktop app already implements these locally
(`apps/tauri/src-tauri/migrations/002_sync.sql`: `sync_inbox`, `sync_event_attempts`,
`sync_worker_status`, `sync_checkpoints`, `sync_conflicts`, `sync_health_history`,
`sync_audit_logs`, `sync_reconciliation_jobs`, `sync_devices`, `sync_batches`, `sync_settings`,
`local_entities`). The cloud side has none of them.

## Notes

- Every module table is branch-scoped only where the column exists: `Branch`, `Floor`,
  `DiningTable`, `Order`, `Inventory`, `PurchaseOrder`, `StockAdjustment`, `IngredientBatch`,
  `Shift`, `AuditLog`, `WasteRecord`, `PosDraft`, `WorkflowRule`, `WorkflowRun`,
  `ApprovalRequest`, `ScheduledTask`, `IntegrationConnection`, `IntegrationLog`,
  `EnterpriseRecord`, `MenuAvailabilitySchedule`, `BranchMenuPrice`, `User`. Menu items,
  categories, customers, payments, refunds, invoices, kitchen tickets and devices have no
  `branchId` (they inherit it through their order or are global).
- `Tenant` exists but only `User.tenantId`, `RegisteredDevice.tenantId`, `FeatureGrant.tenantId`,
  `CreditBalance.tenantId`, `UsageRecord.tenantId` and `Subscription.tenantId` reference tenancy
  conceptually; none of them have a FK to `Tenant`.
