# MyPOS design system

This document is the product-wide visual and interaction contract for MyPOS web, Android and desktop surfaces. It is intentionally independent of restaurant data, API contracts and transaction rules.

## Product identity

- Product: **MyPOS**
- Category: restaurant management and point of sale SaaS.
- Positioning: one operating workspace for POS, tables, orders, kitchen, inventory, procurement, staff, reporting and multi-location administration.
- Primary UI language: English, with equivalent Tamil coverage.
- Do not display the previous Skyview / Sky View identity or the retired Service Deck name in user-facing UI.

The canonical brand configuration is `brand/brand.config.json`. The SVG wordmark and monogram are maintained under `brand/svg/`; generated platform assets must remain compatible with the documented app paths. Keep package identifiers, URL schemes, API hosts and other compatibility-sensitive identifiers stable unless a migration is separately designed.

## Product principles

1. Optimize operational clarity and transaction accuracy over decoration.
2. Keep POS and kitchen workflows information-dense and immediately legible.
3. Use real backend data. Do not invent metrics, counts, statuses, integrations or transactions.
4. Design each workflow around its actual user task; do not reuse dashboard layouts as universal templates.
5. Preserve existing permissions, tenant/branch scoping, API payloads, calculations, offline queues, synchronization and printing.
6. Keep the web design system authoritative for web primitives; native clients consume equivalent semantic values using platform-native components.

## Colour tokens

### Light mode

| Token | Value | Meaning |
|---|---|---|
| Ink | `#10141A` | Primary text, primary actions, active navigation and selected tiles |
| Background start | `#E4E4E4` | Main background |
| Background end | `#BAC6E0` | Background lower tone |
| Panel | `rgba(255,255,255,0.45)` | Main translucent panels |
| Card | `rgba(255,255,255,0.70)` | Elevated content surfaces |
| Solid | `#FFFFFF` | Inputs, dialogs, tables and dense operational grids |
| Muted | `#4B515C` | Secondary text |
| Blue | `#83A2DB` | Done, ready, paid and informational states |
| Coral | `#CE6969` | Active, urgent, late and destructive states |
| Amber | `#E2A857` | Warning, on-hold and low-stock states |

### Dark mode

| Token | Value |
|---|---|
| Background start | `#10141A` |
| Background end | `#1A2233` |
| Card | `#1A1F27` |
| Raised surface | `#232A34` |
| Primary text | `#FFFFFF` |
| Muted text | `#A9B0BC` |
| Primary action | White pill with ink text |

### Semantic colour rules

- Use ink text and iconography on blue, coral and amber status fills.
- Never use white text on blue, coral or amber.
- Never communicate status by colour alone; add a visible label and/or icon.
- Validate contrast on the final foreground/background pair. Text must meet WCAG 2.2 AA; non-text controls and input borders must meet the applicable 3:1 contrast requirement.
- Do not scatter raw hex values through feature components. Add or change semantic values in the shared token source first.

## Typography

Use licensed local Lufga 400/500/600 only when those files already exist. Otherwise use the repository's Urbanist fallback. Tamil uses Noto Sans Tamil. Monetary values must render the rupee symbol and use tabular numerals; use a glyph-safe fallback where required.

| Role | Size | Weight |
|---|---:|---:|
| Page title | 32px | 600 |
| Panel title | 18px | 500 |
| Body | 14px | 400 |
| Caption | 12px | 400 |
| Metric | 36px | 500 |

Use sentence case, readable line heights and avoid ornamental uppercase labels.

## Shape, spacing and depth

- Panels: 32px radius.
- Cards and tiles: 24px radius.
- Inputs: 16px radius.
- Buttons, pills and icon buttons: fully rounded.
- Use the existing 4px base spacing scale and consistent 8px rhythm.
- Prefer subtle hairlines and tonal surface changes to heavy shadows.
- Use backdrop blur only for overlays.
- Animate state changes only; honour `prefers-reduced-motion`.

## Tailwind CSS

The web workspace uses Tailwind CSS v4 and the `@tailwindcss/postcss` integration already present in `apps/web`. Do not add a second Tailwind version or combine v3 and v4 configuration conventions.

- `apps/web/src/app/globals.css` is the web entry point.
- `packages/configuration/src/tokens.ts` and `palette.ts` define shared semantic values.
- `packages/configuration/src/tailwind-preset.ts` supplies the workspace vocabulary.
- `packages/ui/src/styles/tokens.css` exposes CSS variables and component aliases.
- Keep Tailwind source detection configured for `packages/ui/src` and all shared web component packages.
- Use semantic utilities and shared class helpers; do not add parallel component CSS systems or repeated arbitrary colour values.

Native Android components use NativeWind and native layout primitives. They consume equivalent semantic values from `apps/mobile/src/theme/tokens.ts`; browser-only CSS assumptions must not be forced into React Native.

## Component architecture

Shared web primitives live in `packages/ui`. Their public contracts must remain typed and accessible. Reusable patterns include:

- Panel and notched panel for content grouping.
- Flow board and step row for actual sequential workflows.
- Tile grid for selectable operational entities.
- Data table for searchable, sortable, filterable and paginated records.
- Half-donut chart for real quantitative summaries.
- Buttons, inputs, form fields, dialogs, sheets, drawers, tabs, dropdowns, alerts, toasts, tooltips, pagination, skeletons and explicit empty/error states.

Each component must expose accessible states, keyboard interaction, disabled/loading handling and responsive behaviour. Do not duplicate an existing primitive merely to change its appearance.

## Application shell and navigation

Navigation is driven from `apps/web/src/config/navigation.ts` and existing permission data; no independent hardcoded feature catalogue may be added.

- Desktop: MyPOS top bar, task-oriented navigation, branch and locale controls, connectivity/sync status, search, notifications and account actions.
- Tablet: section navigation may become a drawer when space is constrained.
- Mobile: a role-filtered bottom navigation with safe-area spacing and bottom sheets for actions that do not fit the viewport.
- The More destination must search and group the actual permission-filtered product sections.
- Preserve branch switching, deep links, command search and notification behaviour while changing presentation.

## Responsive behaviour

Verify layouts at 360, 390, 430, 768, 1024, 1366 and 1920 CSS pixels. No accidental horizontal overflow, clipped controls, overlapping actions or unusable POS cart. Tables must have an accessible labelled scroll region or a purpose-built compact representation.

## Accessibility and localization

Target WCAG 2.2 AA. Use semantic HTML, heading hierarchy, visible form labels, accessible icon-button names, keyboard support, focus management in dialogs, visible focus rings and at least 44px web / 48dp native operational touch targets.

English and Tamil must have equivalent workflow coverage. Check Tamil font availability, line wrapping, labels, number/currency formatting and truncation at every supported viewport.

## Theme persistence and print separation

Light/dark appearance is a user preference and must persist without being overwritten by feature state. Existing compatible preference values should be migrated rather than discarded. Retired visual theme-builder screens must not control the product identity.

Receipts, invoices, KOT and thermal print output remain plain black on white and independent of app theme, gradients, translucency and card shadows.
