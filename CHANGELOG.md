# Changelog

This project uses [semantic versioning](https://semver.org/). Each version is a git tag (`vX.Y.Z`) with a GitHub release, which is what HACS uses to offer updates.

## 1.0.1

**Changed default:** rows show how long the door stayed **closed** between two openings (for example, out with the dog 12:04 → 12:44, 40 minutes). The old behaviour is still there as `mode: open`.

**New look**
- A "Closed now · 12 min · since 19:34" panel at the top that counts up while the card is open (`show_current: false` hides it).
- Rows grouped under sticky day headings, door icons joined by a thin line within each day, `start → end` times and the duration in a pill. The header shows how many periods ended today.
- Tap the header or the "now" panel to open the door sensor's details.

**New options**
- `theme`: `auto` (default, follows the Home Assistant theme, light or dark), `bubble` (matches Bubble Card's background), `black` or `white`.
- `shape`: `rounded` (default, the theme's corners) or `pill`. Same looks and options as [robovac-card](https://github.com/daviddanko/robovac-card).
- `icon_color` (or `accent`): the accent colour, with a colour picker in the visual editor. Accent text is lightened or darkened to stay readable.
- `colors`: `icons` (default: grey surfaces and text, accent colour on the door icons and timeline), `minimal` (grey everywhere) or `full` (accent on the panel, headings and pills too).
- `panel`: `accent` or `neutral` to override the colour style for the "now" panel.
- `open_alert` (minutes, off by default): when the door has been open longer, the "now" panel turns red and says "Left open". `0` turns it red as soon as the door opens.
- `show_title: false` drops the header; "5 today" then moves into the "now" panel.
- `mode` (`closed` / `open`); the default icon follows it.
- `compact` (toggle in the visual editor): smaller rows (34px instead of 48px), a slimmer "now" panel and tighter headings, and the list scrolls after 260px instead of 400px (unless `max_height` is set). The card ends up about a third shorter (588px → 400px in the preview).

**Fixes**
- In the visual editor, "Show the title" and "Show the current state panel" showed as unticked while they were on, so ticking "Show the title" seemed to do nothing.
- Periods were missing when the sensor briefly went `unavailable`/`unknown` (common with Zigbee). If the door comes back in the same state, the period now carries on.
- Accent text looked dull on dark themes that don't tell Home Assistant they are dark (many custom themes).
- The card's code runs in its own scope, so it can't clash with other cards.

Also: a shorter README with a screenshot, an MIT license and a HACS validation workflow.

## 1.0.0

- First version: a logbook-style list of door periods, read directly from the door `binary_sensor`'s history in Home Assistant. No template sensor or YAML needed.
- Option `hours_to_show` (default 168 = 7 days).
- The visual editor picks a `binary_sensor`.
