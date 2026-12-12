# Door History Card

A Home Assistant Lovelace card that lists door openings in the logbook style: a yellow door icon, "Opened", the start–end time underneath and the duration on the right.

The card reads the `history` attribute of a trigger-based template sensor (below). Only real open → closed transitions are recorded. Openings that end in `unavailable`/`unknown` are dropped.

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

## The history sensor

Add this to `templates.yaml` (or under `template:` in `configuration.yaml`). Change the door entity to your own.

```yaml
- triggers:
    - trigger: state
      entity_id: binary_sensor.corridor_door_contact
      from: "on"    # open
      to: "off"     # closed: fires once per finished opening
  sensor:
    - name: Corridor door history
      unique_id: corridor_door_history
      device_class: timestamp
      state: "{{ now() }}"
      attributes:
        history: >
          {% set new = {
            'start': trigger.from_state.last_changed.isoformat(),
            'end': trigger.to_state.last_changed.isoformat(),
            'seconds': (trigger.to_state.last_changed - trigger.from_state.last_changed).total_seconds() | int
          } %}
          {{ ([new] + (this.attributes.get('history', []) | list))[:20] }}
```

Each item looks like `{start: ISO string, end: ISO string, seconds: int}`, newest first.

## Usage

Add the card from the dashboard editor (search for "Door history card") and set it up in the visual editor, or use YAML:

```yaml
type: custom:door-history-card
entity: sensor.corridor_door_history
title: Corridor door
max_items: 20
max_height: 400
icon: mdi:door-open
icon_color: "#FFD363"
```

| Option       | Default         | Description                                  |
|--------------|-----------------|----------------------------------------------|
| `entity`     | **required**    | The history sensor                           |
| `title`      | `Door history`  | Card header                                  |
| `max_items`  | `20`            | Number of rows shown                         |
| `icon`       | `mdi:door-open` | Row icon                                     |
| `icon_color` | `#FFD363`       | Any CSS color                                |
| `max_height` | `400`           | List height in px before it scrolls (`0` = no limit) |

Times use the language, time format (24 h unless you chose 12 h) and time zone (browser or server) from your HA profile. Openings from earlier days show a date prefix: the weekday within the last 6 days (`Fri 14:36`), otherwise the day and month (`3 Dec 14:36`). Durations are rounded: `9 seconds`, `13 minutes`, `2 hours`.

## Preview without Home Assistant

Open `preview.html` in a browser (from the repo root). It renders the card with sample data and stand-ins for HA's `ha-card`/`ha-icon`.
