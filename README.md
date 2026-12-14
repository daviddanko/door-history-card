# Door History Card

A Home Assistant card that shows how long a door stayed closed between openings, grouped by day. Leave at 12:04, come back at 12:44, and it shows `12:04 → 12:44 · 40 minutes`. Pick a door contact sensor and you're done: no helpers, templates or YAML needed.

<img src="https://raw.githubusercontent.com/daviddanko/door-history-card/main/images/screenshot.png" alt="Door History Card" width="400">

## Installation

**HACS:** HACS → ⋮ → **Custom repositories** → add this repo's URL as type **Dashboard**. Then download **Door History Card** and reload the browser.

**Manual:** copy `dist/door-history-card.js` to `<config>/www/` and add `/local/door-history-card.js` as a **JavaScript module** under Settings → Dashboards → ⋮ → **Resources**.

## Configuration

Add it from the dashboard editor (search "Door history card"), or in YAML:

```yaml
type: custom:door-history-card
entity: binary_sensor.front_door
```

| Option          | Default           | Description                                              |
|-----------------|-------------------|----------------------------------------------------------|
| `entity`        | **required**      | Door contact `binary_sensor` (`on` = open)               |
| `title`         | `Door history`    | Card header                                              |
| `mode`          | `closed`          | `closed`: time shut between openings. `open`: time open  |
| `show_title`    | `true`            | Card header (title and "5 today"). With `false` the card starts with the "now" panel, and "5 today" moves into it |
| `show_current`  | `true`            | Panel showing the current state and how long it has lasted |
| `compact`       | `false`           | Tighter rows, "now" panel and headings: about a third shorter, and the list defaults to 260px instead of 400 |
| `max_items`     | `20`              | Number of rows                                           |
| `max_height`    | `400`             | List height in px before scrolling (`0` = no limit). `260` with `compact` |
| `hours_to_show` | `168`             | How far back to look (limited by the recorder's `purge_keep_days`) |
| `icon`          | `mdi:door-closed` | Row icon (`mdi:door-open` in `open` mode)                |
| `theme`         | `auto`            | `auto` follows your HA theme (light or dark). `bubble` uses Bubble Card's background so it sits flush with Bubble Cards. Fixed looks: `black`, `white` |
| `shape`         | `rounded`         | `rounded` or `pill`                                      |
| `colors`        | `icons`           | `icons`: grey surfaces, the accent color on icons. `minimal`: grey everywhere. `full`: accent-colored panel, headings and pills |
| `open_alert`    | off               | Minutes: when the door has been open longer, the "now" panel turns red ("Left open"). `0` turns it red as soon as the door opens |
| `icon_color`    | `#4FC3F7`         | Accent color (any CSS color; the editor has a color picker). `accent` works too |

Times follow your HA profile's language, time format and time zone. Brief `unavailable` blips don't break a period if the door comes back in the same state.

Tap the header or the "now" panel for the sensor's details. To preview the card without Home Assistant, open `preview.html` in a browser.
