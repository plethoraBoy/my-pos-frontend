# Existing Supabase schema (live inspection)

Read-only introspection of the live Supabase PostgreSQL database through the Supabase MCP
tools on 2026-12-06. Nothing in this document was inferred from migration files: every
table, column, key and index below is what the live database actually contains.

## Summary

| Item | Verified value |
|---|---|
| Schema | `public` |
| Tables | 71 (all regular tables, `relkind = 'r'`) |
| Columns | 599 |
| Primary keys | 71 (one per table) |
| Foreign keys | 88 |
| Unique constraints | 0 (uniqueness is enforced by unique indexes) |
| CHECK constraints | 0 |
| Exclusion / other constraints | 0 |
| Indexes | 173 (71 primary-key + 23 unique + 79 non-unique) |
| RLS enabled | 71 of 71 tables |
| RLS policies | 0 |
| Views / materialized views | 0 |
| Enum types | 0 |
| Triggers on public tables | 0 |
| Functions in `public` | 1 (`rls_auto_enable`, event-trigger function) |
| Table owner | `postgres` |
| Migration version | Tracked history contains `skyview_005_additive_schema`, `skyview_006_seed_business_data`, `skyview_007_revoke_rls_auto_enable`, `skyview_008_notifications`, `20261130_role_user_lookup_indexes`. Migrations 001-004 are applied to the database but are not recorded in the migration history table. |

Other schemas present: `auth`, `extensions`, `graphql`, `graphql_public`, `realtime`, `storage`,
`supabase_migrations`, `vault`. Installed extensions in use: `plpgsql`, `pgcrypto`,
`uuid-ossp`, `pg_stat_statements`, `supabase_vault`.

### Type conventions in this schema

- **IDs are `text`**, not `uuid` (cuid-style strings).
- **Timestamps are `timestamp(3) without time zone`** (written below as `timestamp(3)`), not
  `timestamptz`. There is no timezone information in the values.
- **Money is `numeric(65,30)`** everywhere except `LoyaltyConfig.earnRate/redeemRate`
  (`numeric(12,2)`) and `OrderSplit.totalMinor` (`bigint`, minor units).
- **`jsonb`** is used by `EnterpriseRecord.payload`, `OrderSplit.splits`,
  `TableMergeGroup.tableIds`, `WorkflowApproval.payload`.
- **No arrays, no enum types, no `uuid` columns, no generated/identity columns.**

## Table inventory

Legend: `[PK]` marks primary-key columns. The Foreign Keys cell lists only the foreign keys
**owned by that table** (`source column -> target table(column)`); inbound references are
visible from the referencing table's row. RLS is enabled on every table.

### Identity, access and tenancy

| Schema | Table | Primary Key | Columns | Foreign Keys | RLS |
|---|---|---|---|---|---|
| public | User | id | id text [PK], email text, username text, name text, passwordHash text, phone text, monthlySalary numeric(65,30), roleId text, branchId text, active boolean, avatarUrl text, createdAt timestamp(3), updatedAt timestamp(3), lastLoginAt timestamp(3), deletedAt timestamp(3), pinHash text, tenantId text | roleId -> Role(id); branchId -> Branch(id) | enabled |
| public | Role | id | id text [PK], name text, description text, createdAt timestamp(3), updatedAt timestamp(3) | — | enabled |
| public | Permission | id | id text [PK], key text, label text | — | enabled |
| public | RolePermission | roleId, permissionId | roleId text [PK], permissionId text [PK] | roleId -> Role(id); permissionId -> Permission(id) | enabled |
| public | PageAccessGrant | id | id text [PK], pageKey text, permissionKey text, subjectType text, subjectId text, effect text, createdById text, updatedById text, createdAt timestamp(3), updatedAt timestamp(3) | createdById -> User(id); updatedById -> User(id) | enabled |
| public | Tenant | id | id text [PK], slug text, name text, status text, ownerUserId text, billingEmail text, createdAt timestamp(3), updatedAt timestamp(3) | — | enabled |
| public | RefreshToken | id | id text [PK], userId text, jti text, tokenHash text, familyId text, expiresAt timestamp(3), revokedAt timestamp(3), ip text, userAgent text, createdAt timestamp(3) | userId -> User(id) | enabled |
| public | PasswordResetOtp | id | id text [PK], userId text, email text, codeHash text, expiresAt timestamp(3), attempts integer, usedAt timestamp(3), createdAt timestamp(3) | userId -> User(id) | enabled |
| public | RegisteredDevice | id | id text [PK], tenantId text, deviceId text, label text, role text, active boolean, lastSeenAt timestamp(3), createdAt timestamp(3), updatedAt timestamp(3) | — | enabled |

### Restaurant, branch, floor and kitchen

| Schema | Table | Primary Key | Columns | Foreign Keys | RLS |
|---|---|---|---|---|---|
| public | Restaurant | id | id text [PK], name text, logoUrl text, address text, phone text, email text, gstin text, createdAt timestamp(3), updatedAt timestamp(3), deletedAt timestamp(3) | — | enabled |
| public | Branch | id | id text [PK], restaurantId text, name text, code text, address text, phone text, createdAt timestamp(3), updatedAt timestamp(3), deletedAt timestamp(3) | restaurantId -> Restaurant(id) | enabled |
| public | Floor | id | id text [PK], branchId text, name text, sortOrder integer | branchId -> Branch(id) | enabled |
| public | DiningTable | id | id text [PK], floorId text, number text, capacity integer, status text, posX integer, posY integer, shape text | floorId -> Floor(id) | enabled |
| public | TableMergeGroup | id | id text [PK], branchId text, floorId text, tableIds jsonb, primaryTableId text, createdAt timestamp(3) | — | enabled |
| public | KitchenStation | id | id text [PK], name text, code text, active boolean, sortOrder integer, createdAt timestamp(3), updatedAt timestamp(3) | — | enabled |

### Menu and catalogue

| Schema | Table | Primary Key | Columns | Foreign Keys | RLS |
|---|---|---|---|---|---|
| public | MenuCategory | id | id text [PK], name text, nameTa text, parentId text, sortOrder integer, imageUrl text, imageAlt text, imageCredit text, active boolean, createdAt timestamp(3), updatedAt timestamp(3), deletedAt timestamp(3) | parentId -> MenuCategory(id) | enabled |
| public | MenuItem | id | id text [PK], categoryId text, name text, nameTa text, description text, descriptionTa text, imageUrl text, imageAlt text, imageCredit text, price numeric(65,30), cost numeric(65,30), isVeg boolean, isBestseller boolean, available boolean, taxRate numeric(65,30), prepTime integer, station text, hasVariants boolean, createdAt timestamp(3), updatedAt timestamp(3), deletedAt timestamp(3) | categoryId -> MenuCategory(id) | enabled |
| public | MenuVariant | id | id text [PK], menuItemId text, name text, nameTa text, priceDelta numeric(65,30), available boolean, sku text | menuItemId -> MenuItem(id) | enabled |
| public | AddonGroup | id | id text [PK], name text, nameTa text, required boolean, minSelect integer, maxSelect integer | — | enabled |
| public | Addon | id | id text [PK], groupId text, name text, nameTa text, price numeric(65,30), available boolean | groupId -> AddonGroup(id) | enabled |
| public | MenuItemAddonGroup | menuItemId, addonGroupId | menuItemId text [PK], addonGroupId text [PK] | menuItemId -> MenuItem(id); addonGroupId -> AddonGroup(id) | enabled |
| public | MenuAvailabilitySchedule | id | id text [PK], menuItemId text, branchId text, dayOfWeek integer, startMinute integer, endMinute integer, enabled boolean, createdAt timestamp(3), updatedAt timestamp(3) | menuItemId -> MenuItem(id); branchId -> Branch(id) | enabled |
| public | BranchMenuPrice | id | id text [PK], branchId text, menuItemId text, price numeric(65,30), active boolean, createdAt timestamp(3), updatedAt timestamp(3) | branchId -> Branch(id); menuItemId -> MenuItem(id) | enabled |

### Orders, payments and kitchen tickets

| Schema | Table | Primary Key | Columns | Foreign Keys | RLS |
|---|---|---|---|---|---|
| public | Order | id | id text [PK], orderNumber text, branchId text, tableId text, customerId text, type text, status text, subtotal numeric(65,30), discount numeric(65,30), tax numeric(65,30), serviceCharge numeric(65,30), deliveryCharge numeric(65,30), total numeric(65,30), notes text, createdById text, createdAt timestamp(3), updatedAt timestamp(3), deletedAt timestamp(3), clientId text | branchId -> Branch(id); tableId -> DiningTable(id); customerId -> Customer(id); createdById -> User(id) | enabled |
| public | OrderItem | id | id text [PK], orderId text, menuItemId text, variantName text, quantity integer, unitPrice numeric(65,30), discount numeric(65,30), tax numeric(65,30), total numeric(65,30), notes text, status text | orderId -> Order(id); menuItemId -> MenuItem(id) | enabled |
| public | OrderItemAddon | id | id text [PK], orderItemId text, addonName text, price numeric(65,30), quantity integer | orderItemId -> OrderItem(id) | enabled |
| public | OrderSplit | id | id text [PK], orderId text, totalMinor bigint, splits jsonb, createdAt timestamp(3), updatedAt timestamp(3) | — | enabled |
| public | Payment | id | id text [PK], orderId text, method text, amount numeric(65,30), reference text, status text, createdAt timestamp(3) | orderId -> Order(id) | enabled |
| public | Invoice | id | id text [PK], orderId text, invoiceNumber text, cgst numeric(65,30), sgst numeric(65,30), igst numeric(65,30), subtotal numeric(65,30), total numeric(65,30), pdfUrl text, createdAt timestamp(3) | orderId -> Order(id) | enabled |
| public | Refund | id | id text [PK], orderId text, amount numeric(65,30), reason text, userId text, createdAt timestamp(3) | orderId -> Order(id); userId -> User(id) | enabled |
| public | KitchenTicket | id | id text [PK], orderId text, station text, status text, priority integer, startedAt timestamp(3), readyAt timestamp(3), createdAt timestamp(3) | orderId -> Order(id) | enabled |
| public | PosDraft | id | id text [PK], userId text, key text, payload text, branchId text, updatedAt timestamp(3) | userId -> User(id); branchId -> Branch(id) | enabled |
| public | IdempotencyKey | id | id text [PK], scope text, key text, requestHash text, resourceId text, response text, status text, createdAt timestamp(3), expiresAt timestamp(3) | — | enabled |
| public | Shift | id | id text [PK], userId text, branchId text, startTime timestamp(3), endTime timestamp(3), openingCash numeric(65,30), closingCash numeric(65,30), status text, createdAt timestamp(3) | userId -> User(id); branchId -> Branch(id) | enabled |
| public | Attendance | id | id text [PK], userId text, clockIn timestamp(3), clockOut timestamp(3), date timestamp(3) | userId -> User(id) | enabled |

### Customers, loyalty, discounts and reservations

| Schema | Table | Primary Key | Columns | Foreign Keys | RLS |
|---|---|---|---|---|---|
| public | Customer | id | id text [PK], name text, phone text, email text, address text, birthday timestamp(3), loyaltyPoints numeric(65,30), createdAt timestamp(3), updatedAt timestamp(3), deletedAt timestamp(3) | — | enabled |
| public | Feedback | id | id text [PK], customerId text, orderId text, rating integer, comment text, createdAt timestamp(3) | customerId -> Customer(id); orderId -> Order(id) | enabled |
| public | LoyaltyConfig | id | id text [PK], earnRate numeric(12,2), redeemRate numeric(12,2), minRedeemPoints integer, expiryDays integer, active boolean, updatedAt timestamp(3) | — | enabled |
| public | LoyaltyProgramConfig | id | id text [PK], restaurantId text, earnRate numeric(65,30), redeemRate numeric(65,30), minRedeemPoints integer, expiryDays integer, active boolean, updatedAt timestamp(3) | — | enabled |
| public | LoyaltyTransaction | id | id text [PK], customerId text, points numeric(65,30), type text, orderId text, createdAt timestamp(3) | orderId -> Order(id) | enabled |
| public | Discount | id | id text [PK], name text, type text, value numeric(65,30), active boolean, createdAt timestamp(3) | — | enabled |
| public | TaxConfig | id | id text [PK], name text, cgst numeric(65,30), sgst numeric(65,30), igst numeric(65,30), serviceCharge numeric(65,30), active boolean, createdAt timestamp(3), updatedAt timestamp(3) | — | enabled |
| public | Reservation | id | id text [PK], tableId text, customerName text, phone text, partySize integer, time timestamp(3), status text, notes text, createdAt timestamp(3) | — | enabled |

### Inventory and purchasing

| Schema | Table | Primary Key | Columns | Foreign Keys | RLS |
|---|---|---|---|---|---|
| public | Ingredient | id | id text [PK], name text, nameTa text, unit text, minStock numeric(65,30), costPerUnit numeric(65,30), reorderPoint numeric(65,30), leadTimeDays integer, createdAt timestamp(3), updatedAt timestamp(3) | — | enabled |
| public | Inventory | id | id text [PK], branchId text, ingredientId text, quantity numeric(65,30), updatedAt timestamp(3) | branchId -> Branch(id); ingredientId -> Ingredient(id) | enabled |
| public | IngredientBatch | id | id text [PK], batchCode text, branchId text, ingredientId text, quantity numeric(65,30), expiryDate timestamp(3), supplierId text, purchaseOrderId text, purchaseOrderItemId text, unitCost numeric(65,30), receivedAt timestamp(3), notes text, createdAt timestamp(3), updatedAt timestamp(3) | branchId -> Branch(id); ingredientId -> Ingredient(id); supplierId -> Supplier(id); purchaseOrderId -> PurchaseOrder(id); purchaseOrderItemId -> PurchaseOrderItem(id) | enabled |
| public | BatchUsage | id | id text [PK], batchId text, quantity numeric(65,30), usageType text, reason text, userId text, createdAt timestamp(3) | batchId -> IngredientBatch(id) | enabled |
| public | PurchaseOrder | id | id text [PK], supplierId text, branchId text, status text, total numeric(65,30), createdAt timestamp(3), updatedAt timestamp(3) | supplierId -> Supplier(id); branchId -> Branch(id) | enabled |
| public | PurchaseOrderItem | id | id text [PK], purchaseOrderId text, ingredientId text, quantity numeric(65,30), unitCost numeric(65,30), receivedQty numeric(65,30) | purchaseOrderId -> PurchaseOrder(id); ingredientId -> Ingredient(id) | enabled |
| public | StockAdjustment | id | id text [PK], branchId text, ingredientId text, type text, quantity numeric(65,30), reason text, userId text, createdAt timestamp(3) | branchId -> Branch(id); ingredientId -> Ingredient(id); userId -> User(id) | enabled |
| public | WasteRecord | id | id text [PK], branchId text, ingredientId text, batchId text, quantity numeric(65,30), unitCost numeric(65,30), reason text, userId text, createdAt timestamp(3) | branchId -> Branch(id); ingredientId -> Ingredient(id); batchId -> IngredientBatch(id); userId -> User(id) | enabled |
| public | Supplier | id | id text [PK], name text, contact text, email text, phone text, address text, leadTimeDays integer, createdAt timestamp(3), updatedAt timestamp(3) | — | enabled |
| public | Recipe | id | id text [PK], menuItemId text, name text | menuItemId -> MenuItem(id) | enabled |
| public | RecipeItem | id | id text [PK], recipeId text, ingredientId text, quantity numeric(65,30), unit text | recipeId -> Recipe(id); ingredientId -> Ingredient(id) | enabled |

### Audit, settings and notifications

| Schema | Table | Primary Key | Columns | Foreign Keys | RLS |
|---|---|---|---|---|---|
| public | AuditLog | id | id text [PK], userId text, branchId text, action text, entity text, entityId text, transactionRef text, details text, before text, after text, ip text, userAgent text, createdAt timestamp(3) | userId -> User(id); branchId -> Branch(id) | enabled |
| public | Notification | id | id text [PK], userId text, branchId text, type text, title text, body text, channel text, status text, reference text, readAt timestamp(3), createdAt timestamp(3), updatedAt timestamp(3) | — | enabled |
| public | Setting | id | id text [PK], key text, value text, createdAt timestamp(3), updatedAt timestamp(3), createdById text, updatedById text | createdById -> User(id); updatedById -> User(id) | enabled |

### Enterprise, SaaS, workflows and integrations

| Schema | Table | Primary Key | Columns | Foreign Keys | RLS |
|---|---|---|---|---|---|
| public | EnterpriseRecord | id | id text [PK], key text, name text, branchId text, status text, payload jsonb, createdById text, updatedById text, deletedAt timestamp(3), createdAt timestamp(3), updatedAt timestamp(3) | branchId -> Branch(id); createdById -> User(id); updatedById -> User(id) | enabled |
| public | FeatureGrant | id | id text [PK], tenantId text, featureKey text, effect text, limitValue integer, createdAt timestamp(3), updatedAt timestamp(3) | — | enabled |
| public | CreditBalance | id | id text [PK], tenantId text, metric text, balance integer, updatedAt timestamp(3) | — | enabled |
| public | Plan | id | id text [PK], code text, name text, description text, priceMinor integer, currency text, interval text, trialDays integer, active boolean, createdAt timestamp(3), updatedAt timestamp(3) | — | enabled |
| public | PlanFeature | id | id text [PK], planId text, featureKey text, limitValue integer, createdAt timestamp(3), updatedAt timestamp(3) | — | enabled |
| public | Subscription | id | id text [PK], tenantId text, planId text, status text, currentPeriodStart timestamp(3), currentPeriodEnd timestamp(3), cancelAtPeriodEnd boolean, trialEndsAt timestamp(3), createdAt timestamp(3), updatedAt timestamp(3) | — | enabled |
| public | UsageRecord | id | id text [PK], tenantId text, metric text, quantity integer, idempotencyKey text, createdAt timestamp(3) | — | enabled |
| public | WorkflowRule | id | id text [PK], name text, description text, trigger text, conditions text, actions text, enabled boolean, branchId text, createdById text, updatedById text, createdAt timestamp(3), updatedAt timestamp(3) | branchId -> Branch(id); createdById -> User(id); updatedById -> User(id) | enabled |
| public | WorkflowRun | id | id text [PK], ruleId text, branchId text, status text, matched integer, details text, error text, actorId text, triggeredBy text, runKey text, retryOfRunId text, createdAt timestamp(3), finishedAt timestamp(3) | ruleId -> WorkflowRule(id); branchId -> Branch(id); actorId -> User(id) | enabled |
| public | WorkflowApproval | id | id text [PK], title text, reason text, status text, decision text, payload jsonb, createdAt timestamp(3), updatedAt timestamp(3) | — | enabled |
| public | ApprovalRequest | id | id text [PK], subject text, description text, status text, requestedById text, approverId text, ruleId text, decision text, comment text, decidedAt timestamp(3), branchId text, createdAt timestamp(3), updatedAt timestamp(3) | requestedById -> User(id); approverId -> User(id); ruleId -> WorkflowRule(id); branchId -> Branch(id) | enabled |
| public | ScheduledTask | id | id text [PK], name text, ruleId text, cadence text, nextRunAt timestamp(3), enabled boolean, lastRunAt timestamp(3), lastStatus text, branchId text, createdById text, createdAt timestamp(3), updatedAt timestamp(3) | ruleId -> WorkflowRule(id); branchId -> Branch(id); createdById -> User(id) | enabled |
| public | IntegrationConnection | id | id text [PK], provider text, displayName text, enabled boolean, status text, endpoint text, secretRef text, lastSyncAt timestamp(3), lastError text, branchId text, createdById text, createdAt timestamp(3), updatedAt timestamp(3) | branchId -> Branch(id); createdById -> User(id) | enabled |
| public | IntegrationLog | id | id text [PK], provider text, event text, status text, message text, actorId text, branchId text, connectionId text, createdAt timestamp(3) | actorId -> User(id); branchId -> Branch(id); connectionId -> IntegrationConnection(id) | enabled |

## Constraints

### Primary keys
Every one of the 71 tables has a primary key (71 constraints). Two are composite:
`RolePermission (roleId, permissionId)` and `MenuItemAddonGroup (menuItemId, addonGroupId)`.
All others are a single `id text` column.

### Foreign keys
88 foreign keys exist (see the inventory for each table's own FKs). Delete actions:

- **ON DELETE CASCADE (22):** `Addon.groupId`, `BatchUsage.batchId`, `BranchMenuPrice.branchId`,
  `BranchMenuPrice.menuItemId`, `KitchenTicket.orderId`, `MenuAvailabilitySchedule.branchId`,
  `MenuAvailabilitySchedule.menuItemId`, `MenuItemAddonGroup.addonGroupId`,
  `MenuItemAddonGroup.menuItemId`, `MenuVariant.menuItemId`, `OrderItem.orderId`,
  `OrderItemAddon.orderItemId`, `PasswordResetOtp.userId`, `PosDraft.userId`,
  `PurchaseOrderItem.purchaseOrderId`, `Recipe.menuItemId`, `RecipeItem.recipeId`,
  `RefreshToken.userId`, `RolePermission.permissionId`, `RolePermission.roleId`,
  `ScheduledTask.ruleId`, `WorkflowRun.ruleId`.
- **ON DELETE SET NULL (35):** `ApprovalRequest.approverId`, `ApprovalRequest.ruleId`,
  `AuditLog.branchId`, `AuditLog.userId`, `EnterpriseRecord.branchId`,
  `EnterpriseRecord.createdById`, `EnterpriseRecord.updatedById`, `Feedback.customerId`,
  `Feedback.orderId`, `IngredientBatch.purchaseOrderId`, `IngredientBatch.purchaseOrderItemId`,
  `IngredientBatch.supplierId`, `IntegrationConnection.createdById`, `IntegrationLog.actorId`,
  `IntegrationLog.branchId`, `IntegrationLog.connectionId`, `LoyaltyTransaction.orderId`,
  `MenuCategory.parentId`, `Order.createdById`, `Order.customerId`, `Order.tableId`,
  `PageAccessGrant.createdById`, `PageAccessGrant.updatedById`, `PosDraft.branchId`,
  `Refund.userId`, `ScheduledTask.createdById`, `Setting.createdById`, `Setting.updatedById`,
  `StockAdjustment.userId`, `User.branchId`, `WasteRecord.batchId`, `WasteRecord.userId`,
  `WorkflowRule.createdById`, `WorkflowRule.updatedById`, `WorkflowRun.actorId`.
- **ON DELETE RESTRICT (remaining 31):** all other FKs (e.g. `Order.branchId`, `Shift.userId`,
  `User.roleId`, `PurchaseOrder.supplierId`).

Columns that look like references but have **no FK constraint**: `Notification.userId`,
`Notification.branchId`, `OrderSplit.orderId`, `Reservation.tableId`, `Subscription.tenantId`,
`Subscription.planId`, `PlanFeature.planId`, `UsageRecord.tenantId`, `FeatureGrant.tenantId`,
`CreditBalance.tenantId`, `Tenant.ownerUserId`, `User.tenantId`, `RegisteredDevice.tenantId`,
`TableMergeGroup.branchId/floorId/primaryTableId`, `KitchenTicket.station`,
`MenuItem.station`, `BatchUsage.userId`, `LoyaltyTransaction.customerId`,
`PageAccessGrant.subjectId`.

### Unique indexes (23 non-PK)
`Branch(code)`, `BranchMenuPrice(branchId, menuItemId)`, `Customer(phone)`,
`DiningTable(floorId, number)`, `IdempotencyKey(scope, key)`,
`IngredientBatch(branchId, ingredientId, batchCode)`, `Inventory(branchId, ingredientId)`,
`Invoice(invoiceNumber)`, `Invoice(orderId)`, `KitchenStation(code)`,
`LoyaltyProgramConfig(restaurantId)`, `Order(clientId)`, `Order(orderNumber)`,
`PageAccessGrant(pageKey, permissionKey, subjectType, subjectId)`, `Permission(key)`,
`PosDraft(userId, key)`, `RefreshToken(jti)`, `RefreshToken(tokenHash)`, `Role(name)`,
`Setting(key)`, `User(email)`, `User(username)`, `WorkflowRun(runKey)`.

The `Order(clientId)` unique index is the only offline/idempotency aid on a business table
besides `IdempotencyKey`. There is **no unique index on `Payment.reference`**, on
`RegisteredDevice.deviceId`, on `UsageRecord.idempotencyKey` or on `Tenant.slug`.

### CHECK constraints
None exist in the `public` schema.

## Indexes by table

Only tables with indexes beyond their primary key are listed; all other tables have a
primary-key index only.

| Table | Non-PK indexes |
|---|---|
| ApprovalRequest | approverId_idx; branchId_status_createdAt_idx; requestedById_idx |
| AuditLog | action_createdAt_idx; branchId_createdAt_idx; createdAt_idx; entity_entityId_idx; transactionRef_idx; userId_createdAt_idx |
| BatchUsage | batchId_createdAt_idx |
| Branch | code_idx; code_key (unique); restaurantId_idx |
| BranchMenuPrice | branchId_menuItemId_key (unique); menuItemId_idx |
| Customer | phone_idx; phone_key (unique) |
| DiningTable | floorId_number_key (unique) |
| EnterpriseRecord | branchId_deletedAt_idx; key_branchId_idx; key_name_branchId_deletedAt_idx; key_status_idx |
| Feedback | orderId_idx |
| IdempotencyKey | expiresAt_idx; scope_key_key (unique) |
| IngredientBatch | branchId_expiryDate_idx; branchId_ingredientId_batchCode_key (unique); ingredientId_expiryDate_idx; purchaseOrderId_idx; supplierId_idx |
| IntegrationConnection | branchId_provider_idx; provider_status_idx |
| IntegrationLog | branchId_createdAt_idx; connectionId_createdAt_idx; provider_createdAt_idx |
| Inventory | branchId_idx; branchId_ingredientId_key (unique) |
| Invoice | invoiceNumber_key (unique); orderId_key (unique) |
| KitchenStation | active_sortOrder_idx; code_key (unique) |
| KitchenTicket | orderId_idx; status_station_idx |
| LoyaltyProgramConfig | restaurantId_key (unique) |
| LoyaltyTransaction | orderId_idx |
| MenuAvailabilitySchedule | branchId_idx; menuItemId_dayOfWeek_idx |
| MenuCategory | active_idx; parentId_idx |
| MenuItem | available_idx; categoryId_idx; station_idx |
| Notification | branchId_status_idx; userId_createdAt_idx (DESC) |
| Order | branchId_createdAt_idx; clientId_key (unique); customerId_idx; orderNumber_key (unique); status_idx; tableId_idx |
| OrderItem | menuItemId_idx; orderId_idx |
| PageAccessGrant | pageKey_idx; pageKey_permissionKey_subjectType_subjectId_key (unique); subjectType_subjectId_idx |
| PasswordResetOtp | expiresAt_idx; userId_usedAt_idx |
| Payment | method_createdAt_idx; orderId_idx |
| Permission | key_key (unique) |
| PosDraft | userId_key_key (unique) |
| PurchaseOrder | branchId_idx |
| RefreshToken | expiresAt_idx; familyId_idx; jti_key (unique); tokenHash_key (unique); userId_idx |
| Refund | orderId_idx; userId_createdAt_idx |
| Reservation | tableId_idx; time_status_idx |
| Role | name_key (unique) |
| RolePermission | permissionId_lookup_idx |
| ScheduledTask | branchId_enabled_nextRunAt_idx; ruleId_idx |
| Setting | key_key (unique) |
| StockAdjustment | branchId_createdAt_idx; ingredientId_idx; userId_idx |
| User | active_deletedAt_idx; branchId_idx; email_key (unique); roleId_lookup_idx; username_key (unique) |
| WasteRecord | branchId_createdAt_idx; ingredientId_idx |
| WorkflowRule | branchId_enabled_idx; branchId_trigger_idx |
| WorkflowRun | branchId_createdAt_idx; ruleId_createdAt_idx; runKey_key (unique); status_idx |

Advisor-reported unindexed FKs (34) and unused indexes (36) are covered in
`SUPABASE_SECURITY_AUDIT.md`.

## Triggers

No triggers exist on any `public` table (`pg_trigger` returns none for user triggers).

Database-level event triggers (not table triggers): `ensure_rls` (event `ddl_command_end`,
calls `public.rls_auto_enable`) is enabled, together with Supabase platform event triggers
`pgrst_ddl_watch`, `pgrst_drop_watch`, `issue_graphql_placeholder`, `issue_pg_cron_access`,
`issue_pg_graphql_access`, `issue_pg_net_access`. `ensure_rls` only auto-enables RLS on newly
created tables in `public`; it does not create policies.

## Functions

| Function | Signature | Returns | Notes |
|---|---|---|---|
| rls_auto_enable | `rls_auto_enable()` | `event_trigger` | `SECURITY DEFINER`, `search_path = pg_catalog`. ACL: `postgres`, `service_role` only (revoked from `anon`/`authenticated`/`PUBLIC` by migration 007). |

No other user functions exist in `public`. No functions are exposed through RPC beyond this one
(an event-trigger function is not callable through PostgREST RPC).

## Views

None in `public`.

## Enum types

None in `public`. Status-like columns (`Order.status`, `Order.type`, `Payment.method`,
`Payment.status`, `KitchenTicket.status`, `Shift.status`, etc.) are plain `text` with defaults,
not enums, and there are no CHECK constraints limiting their values.

## Policies

None. `pg_policies` returns zero rows for `public`, and the Supabase advisor reports
`rls_enabled_no_policy` on all 71 tables. RLS is enabled but no policy grants access:
`anon` and `authenticated` therefore get default-deny on rows, while `service_role` and
`postgres` bypass RLS (they have `rolbypassrls`). Details and recommendations are in
`SUPABASE_SECURITY_AUDIT.md`.

## Migration history

Tracked in `supabase_migrations` (returned by `list_migrations`):

| Version | Name |
|---|---|
| 20261129194641 | skyview_005_additive_schema |
| 20261129194740 | skyview_006_seed_business_data |
| 20261129194929 | skyview_007_revoke_rls_auto_enable |
| 20261129234009 | skyview_008_notifications |
| 20261130020351 | 20261130_role_user_lookup_indexes |

Migrations 001-004 (`001_auth.sql`, `002_core.sql`, `003_web_support.sql`, `004_seed.sql`)
are present in the database (their objects exist) but are not recorded in this history. This
document does not restate their SQL; the live schema above is authoritative.

## Not verified / unverifiable here

- Supabase Auth configuration (JWT expiry, providers, whether `auth.users` is used at all).
  The application's `public.User`/`RefreshToken`/`PasswordResetOtp` tables and the backend's
  custom JWT code suggest Supabase Auth is not the primary auth path, but this cannot be
  confirmed from the database alone.
- Realtime publication membership, storage buckets, edge functions and API gateway settings.
- Row-level data semantics and application-level invariants (no policies or CHECK constraints
  encode them).
- Column-level privileges (only table-level grants were inspected).
