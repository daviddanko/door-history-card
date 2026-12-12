# Door History Card

A Home Assistant Lovelace card that lists door openings in the logbook style: a yellow door icon, "Opened", the start–end time underneath and the duration on the right.

Pick your door contact sensor (a `binary_sensor`) and you're done. The card reads that sensor's history straight from Home Assistant's recorder. You don't need a helper sensor, template or YAML.

An opening is counted when the sensor goes `on` (open) and then directly `off` (closed). Openings that end in `unavailable`/`unknown` are skipped, and so is one that was already open when the look-back window started.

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
max_items: 20
max_height: 400
icon: mdi:door-open
icon_color: "#FFD363"
hours_to_show: 168
```

| Option       | Default         | Description                                  |
|--------------|-----------------|----------------------------------------------|
| `entity`     | **required**    | The door contact `binary_sensor` (`on` = open) |
| `title`      | `Door history`  | Card header                                  |
| `max_items`  | `20`            | Number of rows shown                         |
| `icon`       | `mdi:door-open` | Row icon                                     |
| `icon_color` | `#FFD363`       | Any CSS color                                |
| `max_height` | `400`           | List height in px before it scrolls (`0` = no limit) |
| `hours_to_show` | `168`        | How far back to look, in hours (7 days)      |

Times use the language, time format (24 h unless you chose 12 h) and time zone (browser or server) from your HA profile. Openings from earlier days show a date prefix: the weekday within the last 6 days (`Fri 14:36`), otherwise the day and month (`3 Dec 14:36`). Durations are rounded: `9 seconds`, `13 minutes`, `2 hours`.

The list can only go back as far as the recorder keeps history (`purge_keep_days`, 10 days by default). Setting `hours_to_show` higher than that shows nothing extra.

## Preview without Home Assistant

Open `preview.html` in a browser (from the repo root). It renders the card with sample data and stand-ins for HA's `ha-card`/`ha-icon`.

## Releasing

1. Bump `CARD_VERSION` in `dist/door-history-card.js` and add an entry to `CHANGELOG.md`.
2. Commit, then tag and publish a GitHub release:
   ```sh
   git tag v1.0.2 && git push --follow-tags
   gh release create v1.0.2 --title v1.0.2 --notes "…"
   ```
HACS shows the new release as an update.
