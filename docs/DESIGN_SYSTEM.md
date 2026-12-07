# Subah — Design System

Fresh, trustworthy, calm. Flat surfaces with thin borders, one brand green, a warm off-white canvas, and colour used for meaning rather than decoration. No gradients and no decorative animation; motion is limited to state feedback (pressed, loading).

The same tokens are defined in two places and must be kept in sync:

| Platform | Location |
|---|---|
| Flutter | `mobile_app/lib/app/core/theme/` (`app_colors.dart`, `app_typography.dart`, `app_dimensions.dart`, `app_theme.dart`) |
| React | `web_panel/src/styles/tokens.css` (Tailwind v4 `@theme`) |

## Colour

| Token | Hex | Flutter | Tailwind | Use |
|---|---|---|---|---|
| Primary | `#2F9E5B` | `AppColors.primary` | `primary` | Primary actions, active states, links |
| Primary hover | `#27874D` | — | `primary-hover` | Web hover |
| Primary dark | `#1E4D36` | `AppColors.primaryDark` | `primary-dark` | Headings on brand surfaces, secondary button text, snackbars |
| Primary light | `#E3F3E9` | `AppColors.primaryLight` | `primary-light` | Selected nav, brand badges, icon backgrounds |
| Accent | `#DCE8A0` | `AppColors.accent` | `accent` | Rare highlights (streaks, offers) |
| Accent warm | `#F3DE8A` | `AppColors.accentWarm` | `accent-warm` | Morning or reward highlights |
| Background | `#FAF8F3` | `AppColors.background` | `canvas` | App / page background |
| Surface | `#FFFFFF` | `AppColors.surface` | `surface` | Cards, inputs, sheets |
| Surface muted | `#F3F1EA` | `AppColors.surfaceMuted` | `surface-muted` | Table headers, hovers, neutral chips |
| Border | `#E5E1D6` | `AppColors.border` | `line` | Card and input borders |
| Divider | `#EDEAE2` | `AppColors.divider` | `line-soft` | Row separators |
| Text primary | `#1F2421` | `AppColors.textPrimary` | `ink` | Body and headings |
| Text secondary | `#5C635E` | `AppColors.textSecondary` | `ink-secondary` | Descriptions, labels |
| Text muted | `#8A908B` | `AppColors.textMuted` | `ink-muted` | Placeholders, hints |
| Success | `#2E7D32` / `#E6F4E7` | `success` / `successLight` | `success` / `success-light` | Delivered, paid |
| Warning | `#B7791F` / `#FDF3DC` | `warning` / `warningLight` | `warning` / `warning-light` | Low balance, paused |
| Error | `#C0392B` / `#FBE9E7` | `error` / `errorLight` | `danger` / `danger-light` | Failed, destructive |
| Info | `#2B6CB0` / `#E6F0FA` | `info` / `infoLight` | `info` / `info-light` | Neutral notices |

Text on the brand colours uses white (`textOnPrimary`). Status colours always come in a pair: a light background with dark foreground text.

## Typography

Platform sans-serif on mobile (Roboto / SF Pro); Inter with a system fallback on web. To ship a brand font, add the files to `mobile_app/assets/fonts/`, declare them in `pubspec.yaml`, and set `AppTypography.fontFamily`.

| Style | Size / line height | Weight | Use |
|---|---|---|---|
| displayLarge | 32 / 1.25 | 700 | Rare hero numbers (wallet balance) |
| headlineLarge | 24 / 1.3 | 700 | Screen titles; web `PageHeader` uses `text-2xl` |
| headlineMedium | 20 / 1.3 | 600 | Section heroes |
| titleLarge | 18 / 1.35 | 600 | App bar titles |
| titleMedium | 16 / 1.4 | 600 | Card and section titles |
| bodyLarge | 16 / 1.5 | 400 | Inputs, primary body |
| bodyMedium | 14 / 1.5 | 400 | Default body; web base size is `text-sm` |
| bodySmall | 12 / 1.45 | 400 | Helper and error text |
| labelLarge | 15 / 1.3 | 600 | Buttons |
| labelMedium | 13 / 1.3 | 500 | Field labels, chips |
| labelSmall | 11 / 1.3 | 600 | Badges |

## Spacing, radius, sizing

4-point scale: `xxs 2 · xs 4 · sm 8 · md 12 · lg 16 · xl 24 · xxl 32 · xxxl 48` (`AppSpacing`). The web uses Tailwind's default spacing, which is on the same 4px grid (`p-4` = 16).

| Radius | Value | Use |
|---|---|---|
| sm | 6 | Small chips, nav brand mark |
| md | 10 | Buttons, inputs |
| lg | 16 | Cards, sheets |
| pill | 999 | Badges |

Sizes (`AppSizes`): buttons 52 (compact 40), inputs 52, minimum tap target 48, icons 16/20/24/48. Web buttons are 40 (`md`) and 32 (`sm`).

Elevation: cards are flat (border, no shadow on mobile; `shadow-card` hairline on web). `shadow-popover` is used only for drawers and menus.

## Components

| Concept | Flutter (`core/widgets/`) | React (`components/ui/`) |
|---|---|---|
| Button | `AppButton` — `primary`, `secondary`, `text`, `danger`; `isLoading`, `icon`, `compact`, `expand` | `Button` — `primary`, `secondary`, `ghost`, `danger`; `size`, `isLoading`, `leftIcon` |
| Text field | `AppTextField` — label above, hint, helper/error, prefix icon | `Input` — label, hint, error (wired to `aria-describedby`), `leftIcon` |
| Card | `AppCard` — bordered surface, optional `onTap` | `Card`, `CardHeader`, `CardBody` |
| Status | `AppStatusBadge` with `AppBadgeTone` | `Badge` with `BadgeTone` |
| Loading | `AppLoadingView` | `Spinner` |
| Empty / error | `AppMessageView.empty`, `AppMessageView.error` | `EmptyState` |
| Section title | `AppSectionHeader` | `PageHeader` |
| Data table | — | `Table<T>` with typed columns, built-in loading and empty states, horizontal scroll on small screens |
| Layout | — | `AdminLayout`: fixed 240px sidebar at `lg` and up, drawer below |

Imports: `package:subah/app/core/theme/theme.dart` and `.../widgets/widgets.dart` in Flutter; `components/ui` (barrel) in React.

## Rules

1. Never hard-code a colour, radius or font size in a feature. Use the tokens or add one here first.
2. Status meaning maps to tone consistently on both platforms: Delivered → success, Scheduled → info, Paused / Low balance → warning, Failed / Cancelled → error, Skipped → neutral.
3. One primary button per screen or section.
4. Show money with the ₹ symbol and two decimals; dates in IST.
5. Every async view handles loading, empty and error states with the shared components.
6. Web layouts must work from 360px wide; tables scroll horizontally instead of wrapping.
