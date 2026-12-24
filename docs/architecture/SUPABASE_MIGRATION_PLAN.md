# Supabase migration plan (additive only)

Plan for the genuinely missing pieces found by comparing the live schema with the sync needs of
the desktop app. **Nothing in this document has been applied.**

> **WARNING: Requires explicit owner approval before applying to production.**
> These statements are additive and backward-compatible, but they change the production
> database. Review the pre-flight checks, run them in a branch project first, and get written
> owner approval before executing anything here.

## Ground rules used

- Only new tables, new indexes and (if chosen) new nullable columns. No existing column is
  renamed, retyped, dropped, or made NOT NULL.
- No data backfills that rewrite existing rows, no triggers that change existing write behavior.
- The change-log table is populated by the backend application, not by database triggers, so
  existing inserts/updates keep their current cost and semantics.
- Every new `public` table will automatically get RLS enabled by the existing `ensure_rls`
  event trigger, and will have **no policy** (same posture as the current 71 tables). Only
  `service_role`/`postgres` can use them until policies are written deliberately.
- New tables may inherit the default grants that give `anon`/`authenticated` access. Check
  default privileges after creation and revoke client grants if a table must stay
  backend-only (see `SUPABASE_SECURITY_AUDIT.md`).

## 1. Durable cloud change log / outbox for the inbound feed

**Why:** the cloud has no outbox/change log, and many tables lack `updatedAt` or tombstones, so
the desktop cannot pull changes reliably (see `SCHEMA_COMPATIBILITY.md`, drift risks 6 and 8).

**Status:** genuinely missing (verified: no `sync_*` table exists in `public`).

```sql
CREATE TABLE IF NOT EXISTS "SyncChangeLog" (
  seq bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  "entityType" text NOT NULL,
  "entityId" text NOT NULL,
  operation text NOT NULL,
  version integer NOT NULL DEFAULT 1,
  payload jsonb,
  "branchId" text,
  "actorId" text,
  "deviceId" text,
  "createdAt" timestamp(3) without time zone NOT NULL DEFAULT CURRENT_TIMESTAMP
);
```

Indexes (each optional but recommended for cursor and reconciliation queries):

```sql
CREATE INDEX IF NOT EXISTS "SyncChangeLog_entity_seq_idx"
  ON "SyncChangeLog" ("entityType", "entityId", seq);
CREATE INDEX IF NOT EXISTS "SyncChangeLog_branch_seq_idx"
  ON "SyncChangeLog" ("branchId", seq);
CREATE INDEX IF NOT EXISTS "SyncChangeLog_createdAt_idx"
  ON "SyncChangeLog" ("createdAt");
```

- `seq` is a monotonic bigint identity: a stable cursor that survives clock skew. `operation`
  holds `INSERT`/`UPDATE`/`DELETE`; `payload` is the row snapshot (or `null` for deletes).
- No foreign keys: `entityId` is polymorphic across the 71 business tables.
- Retention is an application concern (archive/prune old rows); pruning is not part of this
  plan because it deletes data.
- **Backward compatible:** new table, nothing references it, no existing query changes.
- **Rollback:** if no code was deployed against it, the new table and its indexes can be
  removed. If it has started receiving rows, keep it until consumers are switched off.

## 2. Per-device sync checkpoint

**Why:** `RegisteredDevice.lastSeenAt` is a timestamp, not a change cursor; there is no
per-device acknowledgement of the change log.

```sql
CREATE TABLE IF NOT EXISTS "SyncDeviceCheckpoint" (
  "deviceId" text PRIMARY KEY
    REFERENCES "RegisteredDevice"(id) ON UPDATE CASCADE ON DELETE CASCADE,
  "lastAckedSeq" bigint NOT NULL DEFAULT 0,
  "lastPullAt" timestamp(3) without time zone,
  "lastPushAt" timestamp(3) without time zone,
  "updatedAt" timestamp(3) without time zone NOT NULL DEFAULT CURRENT_TIMESTAMP
);
```

- One row per registered device; `deviceId` stores `RegisteredDevice.id`.
- **Backward compatible:** new table with a FK to an existing table; existing rows in
  `RegisteredDevice` are untouched and need no checkpoint row.
- **Rollback:** remove the new table if no consumer uses it.

## 3. Device registry uniqueness

**Why:** `RegisteredDevice` has no unique index on its natural key. Verified today: 1 row,
`deviceId` already distinct, so the index is safe on current data.

Pre-flight check:

```sql
SELECT "tenantId", "deviceId", count(*)
FROM "RegisteredDevice"
GROUP BY 1, 2
HAVING count(*) > 1;
```

(Expected: zero rows.)

```sql
CREATE UNIQUE INDEX IF NOT EXISTS "RegisteredDevice_tenantId_deviceId_key"
  ON "RegisteredDevice" ("tenantId", "deviceId");
```

- **Backward compatible:** adds an index only. It would fail (and change nothing) if
  duplicates appeared after the pre-check.
- On a large live table prefer `CREATE UNIQUE INDEX CONCURRENTLY ...` outside a transaction;
  the `IF NOT EXISTS` form above is fine for the current data size.
- **Rollback:** drop the new index only.

## 4. Payment idempotency unique index

**Why:** `Payment` has no idempotency key and no unique index on `reference`; a replayed
offline payment can create a duplicate row. Verified today: 5 rows, all `reference` values
NULL, so a partial unique index is safe.

Pre-flight check:

```sql
SELECT reference, count(*)
FROM "Payment"
WHERE reference IS NOT NULL
GROUP BY 1
HAVING count(*) > 1;
```

(Expected: zero rows.)

```sql
CREATE UNIQUE INDEX IF NOT EXISTS "Payment_reference_key"
  ON "Payment" (reference)
  WHERE reference IS NOT NULL;
```

- NULL references are unaffected (PostgreSQL partial index), so current rows and any payment
  without an external reference keep working.
- If the application intentionally reuses one `reference` across split payments, use
  `("orderId", reference)` instead; that is an owner decision, do not apply both.
- Optional alternative (new nullable column, then index) if payments need a client-generated
  idempotency key rather than the gateway reference:
  `ALTER TABLE "Payment" ADD COLUMN IF NOT EXISTS "clientId" text;` followed by a partial
  unique index on `"clientId"`. Adding a nullable column is backward-compatible.
- **Rollback:** drop the new index (and the optional column only if nothing reads it).

## 5. Optional small uniqueness gaps (apply only if the owner wants them)

Both are safe on current data (verified: `UsageRecord` 1 row, `Tenant` 1 row with distinct
values), but each needs its own duplicate pre-check like the ones above.

```sql
CREATE UNIQUE INDEX IF NOT EXISTS "UsageRecord_idempotencyKey_key"
  ON "UsageRecord" ("idempotencyKey");

CREATE UNIQUE INDEX IF NOT EXISTS "Tenant_slug_key"
  ON "Tenant" (slug);
```

Skip either one if the application relies on duplicates.

## Verification after applying (read-only)

```sql
SELECT c.relname, c.relrowsecurity
FROM pg_class c
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public' AND c.relname IN ('SyncChangeLog', 'SyncDeviceCheckpoint');
```

Then confirm the new tables have RLS enabled (expected, via the `ensure_rls` event trigger),
zero policies (expected until written), and the grants you intend.

## Not proposed here

- No destructive statements: no drops, renames, type changes, or NOT NULL tightening on existing
  objects.
- No RLS policies: they change access semantics and need a reviewed policy design per table.
- No triggers on existing business tables (would change their write behavior and cost).
- No data backfill of historical changes into `SyncChangeLog` (a full initial snapshot from the
  desktop's first pull is the compatible alternative).
