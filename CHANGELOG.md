# Changelog

This project uses [semantic versioning](https://semver.org/). Each version is a git tag (`vX.Y.Z`) with a GitHub release, which is what HACS uses to offer updates.

## 1.2.7

- New `show_title` option (on by default): set `show_title: false` to drop the card header. The card then starts with the "now" panel, and "5 today" moves into the panel's "since" line.

## 1.2.6

- `open_alert: 0` turns the "now" panel red as soon as the door opens (it says "Open now"). Any other number still waits that many minutes and then says "Left open".

## 1.2.5

- **Colour styles** (`colors`, shared with robovac-card): `icons` (new default) keeps surfaces and text grey and puts the accent colour on the door icons and timeline; `minimal` is grey everywhere; `full` is the previous look. `panel: accent` / `panel: neutral` still override the "now" panel.
- **Door left open** (`open_alert`, in minutes, off by default): when the door has been open longer, the "now" panel turns red and says "Left open".
- The card's code now runs in its own scope, so it can't clash with other cards when loaded as a plain script instead of a module.

## 1.2.4

- New theme `bubble` ("Match Bubble Card"): uses Bubble Card's background color (`--bubble-main-background-color`, else the theme's `secondary-background-color`), so the card matches Bubble Cards next to it.

## 1.2.3

- Fix: with "follow HA theme", accent text looked dull on dark themes that don't tell HA they are dark (many custom themes). The card now checks the theme's real text color.
- New `panel` option: `accent` (default) or `neutral` for a grey "now" panel.

## 1.2.2

- New `shape` option: `rounded` (default, the HA theme's corners) or `pill` (rounder card, panel and badges). Same look and options as the new [robovac-card](https://github.com/daviddanko/robovac-card).
- Tap the header or the "now" panel to open the door sensor's details.
- `accent` works as another name for `icon_color`.

## 1.2.1

- Removed the `graphite` theme: with a dark HA theme, `auto` already looks almost the same. A card set to `theme: graphite` now shows as `black`.

## 1.2.0

- **Themes:** new `theme` option. `auto` (the new default) follows the active Home Assistant theme, light or dark, so the card no longer stays dark when the rest of the dashboard changes. Fixed looks: `graphite` (the previous look; set it to keep it), `black` and `white`.
- **Accent picker:** the visual editor has a color picker for the accent (`icon_color`). YAML still takes any CSS color.
- Accent text is lightened or darkened to stay readable on light and dark backgrounds, and the icon on the "now" panel switches between dark and white to suit the accent.

## 1.1.2

- Shorter README with a screenshot.
- Added an MIT license and a HACS validation workflow. No changes to the card itself.

## 1.1.1

- New look: a "Closed now · 12 min · since 19:34" panel at the top (the duration counts up while the card is open; turn it off with `show_current: false`). Plain door icons joined by a thin line within each day, blue accent (`#4FC3F7`) by default, colored duration bubbles. Rows show only the time range: the "Closed" label is gone.
- Fix: periods were missing when the sensor briefly went `unavailable`/`unknown` (common with Zigbee). If the door comes back in the same state, the period now carries on. If it comes back in the other state, the periods on either side of the gap are still dropped, because the time of the real change is unknown.
- Removed the `label` option (rows no longer have a label).

## 1.1.0

- **Changed default:** rows show how long the door stayed closed between two openings (for example, out with the dog 12:04 → 12:44, 40 minutes). The old behaviour is still there as `mode: open`.
- New look: rows grouped under sticky day headings, a tinted icon badge with a timeline, `start → end` times as the main text, and the duration in a colored pill. The header shows how many periods ended today.
- New options `mode` and `label`. The default icon depends on the mode (`mdi:door-closed` / `mdi:door-open`).
- Periods that start or end with `unavailable`/`unknown` are skipped.

## 1.0.1

- The card reads the door `binary_sensor`'s history directly from Home Assistant. You don't need a template sensor or YAML.
- New option `hours_to_show` (default 168 = 7 days).
- The visual editor picks a `binary_sensor`.

## 1.0.0

- First version: logbook-style list of door openings, read from a template sensor's `history` attribute.
