# Skyview POS design direction

This file is the single visual direction for web, desktop, and Android. Do not introduce a second visual system.

Reading this as: a restaurant operations product with a calm, premium, light-glass service feel on admin surfaces and dense, high-clarity controls on POS/kitchen/table workflows. Dial: ENERGY 1 / RHYTHM 1 / MOTION 1.

## Identity

The product is Skyview POS. Keep the existing Skyview logo/mark assets in `brand/` and app brand components. Do not use SugarCRM branding, RON Design marks, stock portraits, or mockup copy/typos.

## Palette and tokens

The active UI tokens live in `@restaurant-pos/configuration` (`packages/configuration/src/tokens.ts`, `palette.ts`, `tailwind-preset.ts`) and CSS variables in `packages/ui/src/styles/tokens.css`. Components must not contain raw hex values.

### Light
- Ink `#10141A`: primary text, primary buttons, active nav, selected tile.
- App background: vertical gradient `#E4E4E4` to `#BAC6E0`.
- Panel: white 45%. Card: white 70%. Solid `#FFFFFF` for tables, POS grid, inputs, dialogs.
- Muted text: `#4B515C`.
- Blue `#83A2DB`: done/ready/paid/info.
- Coral `#CE6969`: active/needs action/late/destructive.
- Amber `#E2A857`: warning/on hold/low stock.

### Dark
- Background: `#10141A` to `#1A2233`.
- Cards: `#1A1F27`. Raised surfaces: `#232A34`.
- Text: `#FFFFFF`. Muted: `#A9B0BC`.
- Primary pill in dark mode becomes white with ink text.

### Status and contrast
- Text on blue, coral, or amber is ink, never white.
- No small blue or coral text on light surfaces.
- Every status uses a word or icon in addition to color.
- Visible focus ring everywhere. Input borders at least 3:1 against adjacent surfaces.

## Typography

- Primary UI family: Lufga 400/500/600 via `next/font/local` only when licensed files already exist in the repo. If not present, use self-hosted Urbanist (licensed/local files only) and keep the family behind one token.
- Tamil: Noto Sans Tamil.
- Check ₹ and tabular figures; if the primary family lacks them, money uses a fallback that has them.
- Scale: page title 32/600, panel title 18/500, body 14/400, caption 12/400, metric 36/500.
- Sentence case. No uppercase tracked labels as decoration.

## Shape, depth, iconography

- Panels 32px radius, cards/tiles 24px, inputs 16px.
- Buttons, pills, and icon buttons fully round.
- Separate layers with translucency and 1px hairlines, not heavy shadows.
- Lucide icons, 1.5 stroke.
- Backdrop blur on overlays only.
- Motion for state changes only; respect `prefers-reduced-motion`.

## Layout

- App shell: top bar (logo left; centred nav Dashboard/POS/Tables/Orders/Kitchen/Inventory/Reports/More; active item solid ink pill; right side branch, EN/TA, sync/offline, round search, round notifications with coral dot, avatar menu). Overflow goes into More.
- More contains all 13 sections, grouped and searchable.
- Left rail: round icon buttons for current section screens with tooltips; back at top; light/dark toggle at bottom; active is an ink circle.
- Large page title under the top bar.
- Tablet: rail becomes a drawer. Phone: bottom bar (Dashboard, POS, Orders, Kitchen, More) with safe-area padding.
- `config/navigation.ts` and permissions decide what appears.

## Components

- Reuse `@restaurant-pos/ui` primitives and existing app components before adding new ones.
- Signature components: Panel, Notched panel, Flow board, Step row, Tile grid, Data table, Half-donut chart.
- Every interactive element is a native button/link with visible label, hover, active, focus, disabled states.
- Data views provide empty, loading, and error states with a next action.
- Tables show only decision-relevant columns and paginate server-side.
- Dialogs are closable with Escape and return focus to the trigger.
- No fabricated numbers. Use real data or an explicit empty state.

## Responsive

Layouts must work at 360, 390, 430, 768, 1024, 1366, and 1920 px with no horizontal overflow or clipped controls. Tables become labelled scroll regions on narrow screens. POS cart actions stay reachable with offline banners/nav present.

## Platform differences

- Web: full administration, reports, and POS.
- Desktop: same web UI with keyboard/touch terminal behavior; renderer uses validated IPC client.
- Android: same tokens/components; bottom bar and bottom sheets replace top nav/rail; flow steps stack vertically without connectors.

## Accessibility

WCAG AA contrast in light and dark themes. Keyboard and screen-reader friendly. Visible labels, accessible names for icon-only buttons, Tamil/English parity.
