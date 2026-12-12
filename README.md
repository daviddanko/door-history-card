# Door History Card

A Home Assistant Lovelace card that shows how long a door stayed **closed between openings**. Leave with the dog at 12:04 and come back at 12:44, and the card shows `12:04 → 12:44 · 40 minutes`. Rows are grouped by day, newest first. Set `mode: open` to list how long the door was open instead.

Pick your door contact sensor (a `binary_sensor`) and you're done. The card reads that sensor's history straight from Home Assistant's recorder. You don't need a helper sensor, template or YAML.

A closed period starts when the door closes (`on` → `off`) and ends when it next opens (`off` → `on`). Periods that start or end with `unavailable`/`unknown` are skipped, because those ends aren't real door movements. So is one that was already running when the look-back window started, and the current one, until the door opens again.

## Installation

### HACS (custom repository)

1. HACS → ⋮ → **Custom repositories**.
2. Add this repository's URL with type **Dashboard**.
3. Find **Door History Card** in HACS, download it and reload the browser.

### Manual

1. Copy `dist/door-history-card.js` to `<config>/www/door-history-card.js`.
2. Settings → Dashboards → ⋮ → **Resources** → **Add resource**:
   - URL: `/local/door-history-card.js`
   - Type: **JavaScript module**
3. Hard-reload the browser.

## Usage

Add the card from the dashboard editor (search for "Door history card") and pick your door sensor. Everything else is optional. In YAML:

```yaml
type: custom:door-history-card
entity: binary_sensor.corridor_door_contact
title: Corridor door
mode: closed
max_items: 20
max_height: 400
icon: mdi:door-closed
icon_color: "#FFD363"
hours_to_show: 168
```

| Option       | Default         | Description                                  |
|--------------|-----------------|----------------------------------------------|
| `entity`     | **required**    | The door contact `binary_sensor` (`on` = open) |
| `title`      | `Door history`  | Card header                                  |
| `max_items`  | `20`            | Number of rows shown                         |
| `mode`       | `closed`        | `closed`: time shut between openings. `open`: time the door was open |
| `label`      | `Closed` / `Opened` | Small text under each time range         |
| `icon`       | `mdi:door-closed` / `mdi:door-open` | Row icon (default depends on `mode`) |
| `icon_color` | `#FFD363`       | Accent color for the icon, timeline and duration (any CSS color) |
| `max_height` | `400`           | List height in px before it scrolls (`0` = no limit) |
| `hours_to_show` | `168`        | How far back to look, in hours (7 days)      |

Times use the language, time format (24 h unless you chose 12 h) and time zone (browser or server) from your HA profile. Rows are grouped under day headings (Today, Yesterday, then the date). Each row goes under the day its period ended. If the period began on an earlier day, the start time gets a weekday prefix, as in `Fri 21:24 → 07:34`. Durations are rounded: `9 seconds`, `13 minutes`, `2 hours`.

The list can only go back as far as the recorder keeps history (`purge_keep_days`, 10 days by default). Setting `hours_to_show` higher than that shows nothing extra.

## Preview without Home Assistant

Open `preview.html` in a browser (from the repo root). It renders the card with sample data and stand-ins for HA's `ha-card`/`ha-icon`.

## Releasing

1. Bump `CARD_VERSION` in `dist/door-history-card.js` and add an entry to `CHANGELOG.md`.
2. Commit, then tag and publish a GitHub release:
   ```sh
   git tag v1.1.1 && git push --follow-tags
   gh release create v1.1.1 --title v1.1.1 --notes "…"
   ```
HACS shows the new release as an update.
