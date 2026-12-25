# MyPOS redesign audit

Audit source: GitHub `main` at `85ed20a574aece7ddc7fe0b6d0dfce5d4e74ea7d` (2026-12-25).

## Repository findings

- The repository contains separate Next.js web, Expo/React Native mobile and Electron desktop applications plus shared packages.
- Web route inventory: **48 page entry files**, including the dynamic enterprise workspace.
- Mobile route inventory: 14 operational screen files plus onboarding Connect and Login.
- Tailwind CSS v4 and `@tailwindcss/postcss` are already declared in `apps/web/package.json`; PostCSS and the Tailwind v4 CSS entry are already configured. Do not install a duplicate version.
- The current shared light/dark web token values substantially match the requested MyPOS palette. Mobile token values still use the former teal palette and require alignment.
- `apps/web/src/app/globals.css` still imports `service-deck.css`; the current AppLayout depends on a large existing behaviour surface. Removing those styles before the shell has been ported and checked would risk breaking navigation and page layouts.
- `/theme-builder` and `/theme-designer` are still actual routes; retirement requires a safe route/navigation and persisted-preference migration.
- The requested `docs/design/reference/` directory is absent from this branch. Existing QA screenshots are present under `qa/alignment/after/deck/`; they are prior-state evidence, not the supplied reference set.

## Route inventory

Every row below is discovered from the Next.js App Router tree. Permission requirements and page-level API/hook dependencies must be verified in each page implementation before its presentation layer is replaced. The app-group layout currently enforces authentication and checks mapped navigation permissions; do not infer missing grants from the route name.

| Page | Route | Source | Existing capability / redesign focus | Status |
|---|---|---|---|---|
| Dashboard | `/[locale]/` | `apps/web/src/app/[locale]/(app)/page.tsx` | Inspect route-owned data hooks, mutations, permission gates and empty/error states before redesign. | Not yet reworked or visually verified |
| Dashboard alias | `/[locale]/dashboard` | `apps/web/src/app/[locale]/dashboard/page.tsx` | Inspect route-owned data hooks, mutations, permission gates and empty/error states before redesign. | Not yet reworked or visually verified |
| Login | `/[locale]/login` | `apps/web/src/app/[locale]/login/page.tsx` | Inspect route-owned data hooks, mutations, permission gates and empty/error states before redesign. | Not yet reworked or visually verified |
| POS | `/[locale]/pos` | `apps/web/src/app/[locale]/(app)/pos/page.tsx` | Inspect route-owned data hooks, mutations, permission gates and empty/error states before redesign. | Not yet reworked or visually verified |
| Kitchen | `/[locale]/kitchen` | `apps/web/src/app/[locale]/(app)/kitchen/page.tsx` | Inspect route-owned data hooks, mutations, permission gates and empty/error states before redesign. | Not yet reworked or visually verified |
| Stations | `/[locale]/stations` | `apps/web/src/app/[locale]/(app)/stations/page.tsx` | Inspect route-owned data hooks, mutations, permission gates and empty/error states before redesign. | Not yet reworked or visually verified |
| Live tables | `/[locale]/live-tables` | `apps/web/src/app/[locale]/(app)/live-tables/page.tsx` | Inspect route-owned data hooks, mutations, permission gates and empty/error states before redesign. | Not yet reworked or visually verified |
| Tables | `/[locale]/tables` | `apps/web/src/app/[locale]/(app)/tables/page.tsx` | Inspect route-owned data hooks, mutations, permission gates and empty/error states before redesign. | Not yet reworked or visually verified |
| Live table view | `/[locale]/tables/live` | `apps/web/src/app/[locale]/(app)/tables/live/page.tsx` | Inspect route-owned data hooks, mutations, permission gates and empty/error states before redesign. | Not yet reworked or visually verified |
| Reservations | `/[locale]/reservations` | `apps/web/src/app/[locale]/(app)/reservations/page.tsx` | Inspect route-owned data hooks, mutations, permission gates and empty/error states before redesign. | Not yet reworked or visually verified |
| Orders | `/[locale]/orders` | `apps/web/src/app/[locale]/(app)/orders/page.tsx` | Inspect route-owned data hooks, mutations, permission gates and empty/error states before redesign. | Not yet reworked or visually verified |
| Drafts | `/[locale]/drafts` | `apps/web/src/app/[locale]/(app)/drafts/page.tsx` | Inspect route-owned data hooks, mutations, permission gates and empty/error states before redesign. | Not yet reworked or visually verified |
| Refunds | `/[locale]/refunds` | `apps/web/src/app/[locale]/(app)/refunds/page.tsx` | Inspect route-owned data hooks, mutations, permission gates and empty/error states before redesign. | Not yet reworked or visually verified |
| Invoices | `/[locale]/invoices` | `apps/web/src/app/[locale]/(app)/invoices/page.tsx` | Inspect route-owned data hooks, mutations, permission gates and empty/error states before redesign. | Not yet reworked or visually verified |
| Inventory | `/[locale]/inventory` | `apps/web/src/app/[locale]/(app)/inventory/page.tsx` | Inspect route-owned data hooks, mutations, permission gates and empty/error states before redesign. | Not yet reworked or visually verified |
| Purchase orders | `/[locale]/purchase-orders` | `apps/web/src/app/[locale]/(app)/purchase-orders/page.tsx` | Inspect route-owned data hooks, mutations, permission gates and empty/error states before redesign. | Not yet reworked or visually verified |
| Waste | `/[locale]/waste` | `apps/web/src/app/[locale]/(app)/waste/page.tsx` | Inspect route-owned data hooks, mutations, permission gates and empty/error states before redesign. | Not yet reworked or visually verified |
| Recipes | `/[locale]/recipes` | `apps/web/src/app/[locale]/(app)/recipes/page.tsx` | Inspect route-owned data hooks, mutations, permission gates and empty/error states before redesign. | Not yet reworked or visually verified |
| Menu | `/[locale]/menu` | `apps/web/src/app/[locale]/(app)/menu/page.tsx` | Inspect route-owned data hooks, mutations, permission gates and empty/error states before redesign. | Not yet reworked or visually verified |
| Discounts | `/[locale]/discounts` | `apps/web/src/app/[locale]/(app)/discounts/page.tsx` | Inspect route-owned data hooks, mutations, permission gates and empty/error states before redesign. | Not yet reworked or visually verified |
| Taxes | `/[locale]/taxes` | `apps/web/src/app/[locale]/(app)/taxes/page.tsx` | Inspect route-owned data hooks, mutations, permission gates and empty/error states before redesign. | Not yet reworked or visually verified |
| Customers | `/[locale]/customers` | `apps/web/src/app/[locale]/(app)/customers/page.tsx` | Inspect route-owned data hooks, mutations, permission gates and empty/error states before redesign. | Not yet reworked or visually verified |
| Loyalty | `/[locale]/loyalty` | `apps/web/src/app/[locale]/(app)/loyalty/page.tsx` | Inspect route-owned data hooks, mutations, permission gates and empty/error states before redesign. | Not yet reworked or visually verified |
| Staff | `/[locale]/staff` | `apps/web/src/app/[locale]/(app)/staff/page.tsx` | Inspect route-owned data hooks, mutations, permission gates and empty/error states before redesign. | Not yet reworked or visually verified |
| Shifts | `/[locale]/shifts` | `apps/web/src/app/[locale]/(app)/shifts/page.tsx` | Inspect route-owned data hooks, mutations, permission gates and empty/error states before redesign. | Not yet reworked or visually verified |
| Branches | `/[locale]/branches` | `apps/web/src/app/[locale]/(app)/branches/page.tsx` | Inspect route-owned data hooks, mutations, permission gates and empty/error states before redesign. | Not yet reworked or visually verified |
| Analytics | `/[locale]/analytics` | `apps/web/src/app/[locale]/(app)/analytics/page.tsx` | Inspect route-owned data hooks, mutations, permission gates and empty/error states before redesign. | Not yet reworked or visually verified |
| Reports | `/[locale]/reports` | `apps/web/src/app/[locale]/(app)/reports/page.tsx` | Inspect route-owned data hooks, mutations, permission gates and empty/error states before redesign. | Not yet reworked or visually verified |
| Audit | `/[locale]/audit` | `apps/web/src/app/[locale]/(app)/audit/page.tsx` | Inspect route-owned data hooks, mutations, permission gates and empty/error states before redesign. | Not yet reworked or visually verified |
| Automation | `/[locale]/automation` | `apps/web/src/app/[locale]/(app)/automation/page.tsx` | Inspect route-owned data hooks, mutations, permission gates and empty/error states before redesign. | Not yet reworked or visually verified |
| Integrations | `/[locale]/integrations` | `apps/web/src/app/[locale]/(app)/integrations/page.tsx` | Inspect route-owned data hooks, mutations, permission gates and empty/error states before redesign. | Not yet reworked or visually verified |
| Settings | `/[locale]/settings` | `apps/web/src/app/[locale]/(app)/settings/page.tsx` | Inspect route-owned data hooks, mutations, permission gates and empty/error states before redesign. | Not yet reworked or visually verified |
| Business settings | `/[locale]/business-settings` | `apps/web/src/app/[locale]/(app)/business-settings/page.tsx` | Inspect route-owned data hooks, mutations, permission gates and empty/error states before redesign. | Not yet reworked or visually verified |
| Tenant settings | `/[locale]/tenant` | `apps/web/src/app/[locale]/(app)/tenant/page.tsx` | Inspect route-owned data hooks, mutations, permission gates and empty/error states before redesign. | Not yet reworked or visually verified |
| Theme builder (retirement pending) | `/[locale]/theme-builder` | `apps/web/src/app/[locale]/(app)/theme-builder/page.tsx` | Inspect route-owned data hooks, mutations, permission gates and empty/error states before redesign. | Not yet reworked or visually verified |
| Theme designer (retirement pending) | `/[locale]/theme-designer` | `apps/web/src/app/[locale]/(app)/theme-designer/page.tsx` | Inspect route-owned data hooks, mutations, permission gates and empty/error states before redesign. | Not yet reworked or visually verified |
| Components showcase | `/[locale]/components` | `apps/web/src/app/[locale]/(app)/components/page.tsx` | Inspect route-owned data hooks, mutations, permission gates and empty/error states before redesign. | Not yet reworked or visually verified |
| Admin home | `/[locale]/admin` | `apps/web/src/app/[locale]/(app)/admin/page.tsx` | Inspect route-owned data hooks, mutations, permission gates and empty/error states before redesign. | Not yet reworked or visually verified |
| Admin backend | `/[locale]/admin/backend` | `apps/web/src/app/[locale]/(app)/admin/backend/page.tsx` | Inspect route-owned data hooks, mutations, permission gates and empty/error states before redesign. | Not yet reworked or visually verified |
| Admin mobile | `/[locale]/admin/mobile` | `apps/web/src/app/[locale]/(app)/admin/mobile/page.tsx` | Inspect route-owned data hooks, mutations, permission gates and empty/error states before redesign. | Not yet reworked or visually verified |
| Admin mobile server | `/[locale]/admin/mobile-server` | `apps/web/src/app/[locale]/(app)/admin/mobile-server/page.tsx` | Inspect route-owned data hooks, mutations, permission gates and empty/error states before redesign. | Not yet reworked or visually verified |
| Admin subscriptions | `/[locale]/admin/subscriptions` | `apps/web/src/app/[locale]/(app)/admin/subscriptions/page.tsx` | Inspect route-owned data hooks, mutations, permission gates and empty/error states before redesign. | Not yet reworked or visually verified |
| Platform home | `/[locale]/platform` | `apps/web/src/app/[locale]/(app)/platform/page.tsx` | Inspect route-owned data hooks, mutations, permission gates and empty/error states before redesign. | Not yet reworked or visually verified |
| Platform tenants | `/[locale]/platform/tenants` | `apps/web/src/app/[locale]/(app)/platform/tenants/page.tsx` | Inspect route-owned data hooks, mutations, permission gates and empty/error states before redesign. | Not yet reworked or visually verified |
| Platform admins | `/[locale]/platform/admins` | `apps/web/src/app/[locale]/(app)/platform/admins/page.tsx` | Inspect route-owned data hooks, mutations, permission gates and empty/error states before redesign. | Not yet reworked or visually verified |
| Platform features | `/[locale]/platform/features` | `apps/web/src/app/[locale]/(app)/platform/features/page.tsx` | Inspect route-owned data hooks, mutations, permission gates and empty/error states before redesign. | Not yet reworked or visually verified |
| Platform feature flags | `/[locale]/platform/feature-flags` | `apps/web/src/app/[locale]/(app)/platform/feature-flags/page.tsx` | Inspect route-owned data hooks, mutations, permission gates and empty/error states before redesign. | Not yet reworked or visually verified |
| Enterprise resource | `/[locale]/enterprise/[key]` | `apps/web/src/app/[locale]/(app)/enterprise/[key]/page.tsx` | Inspect route-owned data hooks, mutations, permission gates and empty/error states before redesign. | Not yet reworked or visually verified |

## Mobile screen inventory

| Screen | Source | Required preservation | Status |
|---|---|---|---|
| Cart | `apps/mobile/src/app/(app)/cart.tsx` | Existing route, API, permission, offline and sync behaviour. | Not yet visually/functionally reverified |
| Checkout | `apps/mobile/src/app/(app)/checkout.tsx` | Existing route, API, permission, offline and sync behaviour. | Not yet visually/functionally reverified |
| Customers | `apps/mobile/src/app/(app)/customers.tsx` | Existing route, API, permission, offline and sync behaviour. | Not yet visually/functionally reverified |
| Dashboard | `apps/mobile/src/app/(app)/dashboard.tsx` | Existing route, API, permission, offline and sync behaviour. | Not yet visually/functionally reverified |
| Inventory | `apps/mobile/src/app/(app)/inventory.tsx` | Existing route, API, permission, offline and sync behaviour. | Not yet visually/functionally reverified |
| Kitchen | `apps/mobile/src/app/(app)/kitchen.tsx` | Existing route, API, permission, offline and sync behaviour. | Not yet visually/functionally reverified |
| Orders | `apps/mobile/src/app/(app)/orders.tsx` | Existing route, API, permission, offline and sync behaviour. | Not yet visually/functionally reverified |
| POS | `apps/mobile/src/app/(app)/pos.tsx` | Existing route, API, permission, offline and sync behaviour. | Not yet visually/functionally reverified |
| Products | `apps/mobile/src/app/(app)/products.tsx` | Existing route, API, permission, offline and sync behaviour. | Not yet visually/functionally reverified |
| Profile | `apps/mobile/src/app/(app)/profile.tsx` | Existing route, API, permission, offline and sync behaviour. | Not yet visually/functionally reverified |
| Reports | `apps/mobile/src/app/(app)/reports.tsx` | Existing route, API, permission, offline and sync behaviour. | Not yet visually/functionally reverified |
| Settings | `apps/mobile/src/app/(app)/settings.tsx` | Existing route, API, permission, offline and sync behaviour. | Not yet visually/functionally reverified |
| Shift | `apps/mobile/src/app/(app)/shift.tsx` | Existing route, API, permission, offline and sync behaviour. | Not yet visually/functionally reverified |
| Tables | `apps/mobile/src/app/(app)/tables.tsx` | Existing route, API, permission, offline and sync behaviour. | Not yet visually/functionally reverified |
| Connect | `apps/mobile/src/app/(onboarding)/connect.tsx` | Existing route, API, permission, offline and sync behaviour. | Not yet visually/functionally reverified |
| Login | `apps/mobile/src/app/(onboarding)/login.tsx` | Existing route, API, permission, offline and sync behaviour. | Not yet visually/functionally reverified |

## Shared frontend architecture

| Area | Source | Dependencies / constraints to audit | Status |
|---|---|---|---|
| Web shell | `apps/web/src/components/layout/AppLayout.tsx` | Auth store, permission hook, navigation catalog, branch query/socket, search, notifications, theme authority, connectivity and hardware status | Rebuild presentation only after mapping all interactions |
| Navigation catalog | `apps/web/src/config/navigation.ts` | Enterprise section catalog, permission metadata, route matching, mobile primary IDs and breadcrumb generation | Preserve as the source of truth |
| App auth guard | `apps/web/src/app/[locale]/(app)/layout.tsx` | `useAuthMe`, auth store, `usePermissions`, locale-aware router | Preserve |
| Shared web UI | `packages/ui/src/` | Existing public exports and consumer props; retain compatible behaviour while rebuilding markup/styles | Inventory complete; visual review pending |
| Design configuration | `packages/configuration/src/{tokens,palette,tailwind-preset}.ts` | Web Tailwind v4 CSS variables and native consumers | Align mobile values and remove duplicate definitions |
| Web styles | `apps/web/src/app/globals.css`, `service-deck.css`, `packages/ui/src/styles/tokens.css` | Existing selectors are still consumed by routes and shell; do not delete until replacements are migrated | Legacy stylesheet retirement pending |
| Theme authority | `apps/web/src/store/themeStore.ts`, theme builder store and boot script | Preserve `theme` localStorage values and system preference; remove obsolete editor UI without deleting a user's light/dark preference | Migration pending |
| Mobile shell/tokens | `apps/mobile/src/components/design-system/AppShell.tsx`, `apps/mobile/src/theme/` | Expo Router, access guard, locale provider, safe-area, network and session stores | Palette alignment in this pass; screen redesign pending |
| Desktop runtime | `apps/desktop/src/main/`, `src/preload/`, `src/offline/`, `src/hardware/`, `src/storage/` | Window lifecycle, validated IPC, local queue/sync, peripherals, printer and SQLite storage | Native runtime redesign and tests pending |
| Printing | `packages/ui/src/styles/print.css`, desktop hardware printer and receipt/KOT paths | Paper sizing, tax breakdown, plain black-on-white output and hardware commands | Not visually/regression tested in this pass |

## Permission and API audit requirements

For each route, before changing markup, identify: page-specific React Query/query keys; API client calls and request types; mutation handlers; validation schemas; permission checks; tenant and branch scoping; realtime subscriptions; offline queue interactions; and printer/receipt/KOT calls. The current GitHub-only inspection did not execute the application or inspect all page modules deeply enough to certify these dependencies. Keep each row pending until the source is examined and the relevant regression test passes.

## Responsive / visual QA matrix

Required viewport widths: 360, 390, 430, 768, 1024, 1366 and 1920. Each applicable web route must be exercised in light/dark and English/Tamil. Mobile native screens need device-size and safe-area checks in both themes and both locales. Desktop needs packaged and development-runtime verification. No route is marked visually verified by this audit.

## Current status

- [x] Web route file inventory generated.
- [x] Mobile route file inventory generated.
- [x] Main shell, navigation, auth guard, theme entry points and platform runtimes located.
- [x] Tailwind version and existing integration identified.
- [ ] Page-level API/hook/permission mapping for every route.
- [ ] Full component usage/consumer inventory.
- [ ] Supplied reference review (reference directory missing).
- [ ] Complete web, mobile and desktop presentation reconstruction.
- [ ] Route-by-route visual and functional E2E verification.
