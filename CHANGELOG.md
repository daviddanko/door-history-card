# Changelog

This project uses [semantic versioning](https://semver.org/). Each version is a git tag (`vX.Y.Z`) with a GitHub release, which is what HACS uses to offer updates.

## 1.0.1

- The card reads the door `binary_sensor`'s history directly from Home Assistant. You don't need a template sensor or YAML.
- New option `hours_to_show` (default 168 = 7 days).
- The visual editor picks a `binary_sensor`.

## 1.0.0

- First version: logbook-style list of door openings, read from a template sensor's `history` attribute.
