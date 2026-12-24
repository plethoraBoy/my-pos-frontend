# Redesign audit (reference UI)

Date: 2026-04-10
Branch: `redesign/reference-ui`
Reference: `docs/design/reference/` (directory missing in this workspace at audit time; audit follows the written brief and existing screen inventory).

## Scope checked
- Web app routes under `apps/web/src/app/[locale]`
- Web shared layout/components under `apps/web/src/components` and `packages/ui/src`
- Mobile app screens under `apps/mobile/src/app` and `apps/mobile/src`
- Desktop renderer surfaces under `apps/desktop/src/renderer`
- Tokens/theme sources in `packages/configuration/src` and `packages/ui/src/styles/tokens.css`

## Screens (web)

1. `login` (`apps/web/src/app/[locale]/login/page.tsx`) — Old split marketing/login layout, teal/line/surface styling, raw utility classes; needs gradient background + single rounded form panel + ink pill CTA per brief while preserving auth/reset/remember-me flows.
2. `/` and `/dashboard` (`(app)/page.tsx`) — Dense KPI/cards/chart/table mix using old card/border/surface tokens; needs airy KPI panels, live order flow board, half-donuts, recent orders table, new typography/spacing.
3. `/pos` (`(app)/pos/page.tsx`) — Functional but visually old (panels/badges/inputs); needs category tiles, menu item tiles, cart panel with round quantity steppers, one ink primary action; must keep shortcuts/offline queue.
4. `/kitchen` (`(app)/kitchen/page.tsx`) — Station/status board exists; needs station strip, New→Preparing→Ready board, elapsed time with coral when late, 2m readability.
5. `/stations` (`(app)/stations/page.tsx`) — Same kitchen/station language; must align with kitchen board/status system.
6. `/live-tables` (`(app)/live-tables/page.tsx`) — Table status view; needs floor tiles by status, selected in ink, order detail side panel.
7. `/tables` and `/tables/live` (`(app)/tables/*`) — Admin/floor management views; restyle tiles/tables/panels, preserve data/actions.
8. `/reservations` (`(app)/reservations/page.tsx`) — Table/reservation workflow; align with tables/status palette and side-panel detail.
9. `/orders` (`(app)/orders/page.tsx`) — Data table + filters/detail; restyle to quiet table, pills, detail sheet.
10. `/drafts` (`(app)/drafts/page.tsx`) — Draft orders table/list; same data-table treatment.
11. `/refunds` (`(app)/refunds/page.tsx`) — Refund workflow; table/forms/detail sheet, destructive/amber states.
12. `/invoices` (`(app)/invoices/page.tsx`) — Invoice list/detail; table + detail sheet, print remains plain black/white.
13. `/inventory` (`(app)/inventory/page.tsx`) — Inventory table/forms; dense but readable, status pills.
14. `/purchase-orders` (`(app)/purchase-orders/page.tsx`) — PO list/forms; needs flow board for PO→receiving where sequence is real.
15. `/waste` (`(app)/waste/page.tsx`) — Table/form screen; align with inventory admin style.
16. `/recipes` (`(app)/recipes/page.tsx`) — Table/form screen; align with inventory/menu admin style.
17. `/menu` (`(app)/menu/page.tsx`) — Catalog management; tiles or table + edit side sheet.
18. `/discounts` (`(app)/discounts/page.tsx`) — Admin table/form; side sheet edit.
19. `/taxes` (`(app)/taxes/page.tsx`) — Admin table/form; side sheet edit.
20. `/customers` (`(app)/customers/page.tsx`) — Table with profile panel.
21. `/loyalty` (`(app)/loyalty/page.tsx`) — Table/profile/rules; align with customer style.
22. `/staff` (`(app)/staff/page.tsx`) — Avatar strip/tables; initials fallback.
23. `/shifts` (`(app)/shifts/page.tsx`) — Table/form; workforce styling.
24. `/branches` (`(app)/branches/page.tsx`) — Table/form; workforce/business styling.
25. `/analytics` (`(app)/analytics/page.tsx`) — Charts/tables/export; blue with coral highlights.
26. `/reports` (`(app)/reports/page.tsx`) — Charts/tables/export; same report language.
27. `/audit` (`(app)/audit/page.tsx`) — Data table/log view; quiet table treatment.
28. `/automation` (`(app)/automation/page.tsx`) — Workflow builder; needs flow board treatment.
29. `/integrations` (`(app)/integrations/page.tsx`) — Connection tiles with status.
30. `/settings` (`(app)/settings/page.tsx`) — Vertical tabs + form panels.
31. `/business-settings` (`(app)/business-settings/page.tsx`) — Form panels.
32. `/tenant` (`(app)/tenant/page.tsx`) — Tenant settings; restyled partially by existing changes, needs full alignment.
33. `/theme-builder` (`(app)/theme-builder/page.tsx`) — Must become/default to new preset; keep custom themes working.
34. `/theme-designer` (`(app)/theme-designer/page.tsx`) — Same theme-system constraints.
35. `/platform/*` (`(app)/platform/page.tsx`, `admin/*`, `feature-registry/*`, `tenants/*`) — Admin/platform screens; vertical tabs/forms/tables.
36. `/admin/*` (`(app)/admin/*`) — Admin screens; same system.
37. `/enterprise/[key]` (`(app)/enterprise/[key]/page.tsx`) — Generic enterprise workspace; restyle EnterprisePageShell/Filters/ResourceWorkspace/ResourceForm/ReportWorkspace/SystemWorkspace.
38. `/components` (`(app)/components/page.tsx`) — Component showcase; must include new signature components.

## Shared web components / systems

39. `AppLayout` (`components/layout/AppLayout.tsx`) — Current shell mixes old sidebar/header patterns; rebuild to top bar + left rail + More + mobile bottom bar per brief; preserve permissions/nav config/socket/branch/locale behavior.
40. `components/layout/*` (BranchSelector, ConnectivityBadge, LocaleSwitcher, NavSearchDialog, NotificationCenterDialog, PagePrimitives, ThemeSwitcher, ThemeToggle) — Restyle to new tokens/radii/icon buttons; keep behavior.
41. `components/deck/*` — Retire deck visual language; replace usages with new panel/primitives.
42. `components/enterprise/*` (EnterprisePageShell/Filters/ResourceWorkspace/ResourceForm/ReportWorkspace/SystemWorkspace) — Must be restyled as core admin primitives.
43. `components/common/LocalizedDataTable.tsx` and table usages — Quiet header, hairline row dividers, no vertical borders, status pills.
44. `packages/ui/src/button.tsx` — Needs fully round/pill variants, ink primary, white/dark primary behavior, focus ring.
45. `packages/ui/src/card.tsx` — Needs panel/card treatment (translucency, hairline, radius rules).
46. `packages/ui/src/form.tsx` / inputs/selects — 16px radius, 3:1 borders, visible labels/errors/focus.
47. `packages/ui/src/dialog.tsx`, `sheet.tsx`, `dropdown.tsx`, `tooltip.tsx`, `toast.tsx` — Overlay styling, blur only on overlays, focus/escape behavior preserved.
48. `packages/ui/src/tabs.tsx`, `vertical-tabs.tsx`, `pagination.tsx`, `numpad.tsx`, `quantity-stepper.tsx`, `skeleton.tsx` — Restyle primitives.
49. `packages/ui/src/data-table.tsx`, `table.tsx` — Quiet table styling.
50. `packages/ui/src/brand.tsx` + web BrandLogo/BrandMark — Keep Skyview logo; adapt surrounding chrome only.
51. `apps/web/src/app/globals.css` — Contains accumulated old `sv-*`/deck/theme styles; needs cleanup/replacement with new system tokens/utilities.
52. `app/manifest.ts` — Update theme/background colors.

## Mobile

53. `apps/mobile/src/app/_layout.tsx` and `(onboarding)/login.tsx`, `connect.tsx` — Apply new tokens/shell/login styling.
54. `apps/mobile/src/app/(app)/_layout.tsx` plus all 14 app screens (`dashboard`, `pos`, `orders`, `kitchen`, `tables`, `menu`, `inventory`, `customers`, `reports`, `more`, `profile`, `settings`, `notifications`, `search`) — Same tokens/components language; bottom bar/bottom sheets; flow steps stack vertically.
55. `apps/mobile/src/theme/*` and `src/components/design-system/*` — Map to shared token direction.

## Desktop

56. `apps/desktop/src/renderer/*` (inherits web UI) — Verify shell/styles after web changes.
57. `apps/desktop/src/renderer/error.tsx` (or desktop error surface) — Restyle to new system.
58. Desktop config/printing surfaces — Keep receipts/invoices/thermal plain black on white.

## Token/system findings

59. `packages/configuration/src/tokens.ts` — Currently teal/Inter/Skyview token set; must be replaced with brief palette/scale/radii.
60. `packages/configuration/src/palette.ts` — Maps old tokens; must map new semantic roles.
61. `packages/configuration/src/tailwind-preset.ts` — Exposes old teal/ink naming and font stack; must expose new system while keeping compatibility aliases where needed.
62. `packages/ui/src/styles/tokens.css` — Old light/dark CSS vars and theme-builder defaults; must be rewritten for new default preset and dark mode.
63. `apps/web/src/store/themeStore.ts`, `themeBuilderStore.ts`, `app/[locale]/layout.tsx` prepaint script — Must default/migrate to new preset without breaking custom themes.
64. Font assets — No Lufga/Urbanist font files found in repo assets (only Next font manifest/build artifacts). Must use self-hosted Urbanist only if licensed files are added; otherwise keep family tokenized and avoid downloading.

## Risks / constraints

65. No reference images present in `docs/design/reference/`; visual match is based on written brief.
66. Existing uncommitted changes on branch; preserve and integrate.
67. Large surface area (40+ web routes, 14+ mobile screens); checkpoint requires shell/login/dashboard/POS first.
68. Must not change API contracts/business logic/offline/GST/print behavior.
