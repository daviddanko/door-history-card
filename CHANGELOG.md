# Changelog

This project uses [semantic versioning](https://semver.org/). Each version is a git tag (`vX.Y.Z`) with a GitHub release, which is what HACS uses to offer updates.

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
