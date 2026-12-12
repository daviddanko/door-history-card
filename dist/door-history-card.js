/*
 * door-history-card — a Lovelace card that lists how long a door stayed
 * closed between openings (or, with mode: open, how long it was open).
 * Reads the door binary_sensor's own history from Home Assistant's recorder:
 * no helper sensors or YAML needed.
 * No build step: plain custom elements, single file.
 */
const CARD_VERSION = "1.1.0";

const DEFAULTS = {
  title: "Door history",
  max_items: 20,
  mode: "closed",
  icon_color: "#FFD363",
  max_height: 400,
  hours_to_show: 168,
};

const OPEN = "on";
const CLOSED = "off";

// Per-mode defaults: which state the period is in, and how it is labelled.
const MODES = {
  closed: { state: CLOSED, next: OPEN, label: "Closed", icon: "mdi:door-closed" },
  open: { state: OPEN, next: CLOSED, label: "Opened", icon: "mdi:door-open" },
};

const DAY_MS = 86400000;

/* ---------- formatting helpers ---------- */

function timeZoneFor(hass) {
  // HA lets the user choose browser ("local") or server time zone.
  if (hass?.locale?.time_zone === "local") return undefined;
  return hass?.config?.time_zone || undefined;
}

function languageFor(hass) {
  return hass?.locale?.language || hass?.language || navigator.language || "en";
}

function makeFormatters(hass) {
  const lang = languageFor(hass);
  const timeZone = timeZoneFor(hass);
  const tf = hass?.locale?.time_format; // "language" | "system" | "12" | "24"
  const timeOpts = { hour: "2-digit", minute: "2-digit", timeZone };
  if (tf === "12") timeOpts.hour12 = true;
  else timeOpts.hourCycle = "h23"; // HH:mm by default
  const safe = (opts) => {
    try {
      return new Intl.DateTimeFormat(lang, opts);
    } catch (_) {
      return new Intl.DateTimeFormat("en", opts);
    }
  };
  return {
    lang,
    time: safe(timeOpts),
    weekday: safe({ weekday: "short", timeZone }),
    dayHeader: safe({ weekday: "long", day: "numeric", month: "short", timeZone }),
    dayKey: safe({ year: "numeric", month: "2-digit", day: "2-digit", timeZone }),
  };
}

// Rounded (not floored) duration, logbook style: "9 seconds", "13 minutes", "2 hours".
function formatDuration(seconds, lang) {
  const s = Math.max(0, Math.round(Number(seconds) || 0));
  let value;
  let unit;
  if (s < 60) {
    [value, unit] = [s, "second"];
  } else if (Math.round(s / 60) < 60) {
    [value, unit] = [Math.round(s / 60), "minute"];
  } else if (Math.round(s / 3600) < 24) {
    [value, unit] = [Math.round(s / 3600), "hour"];
  } else {
    [value, unit] = [Math.round(s / 86400), "day"];
  }
  try {
    return new Intl.NumberFormat(lang, { style: "unit", unit, unitDisplay: "long" }).format(value);
  } catch (_) {
    return `${value} ${unit}${value === 1 ? "" : "s"}`;
  }
}

function escapeHtml(str) {
  return String(str).replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[c]);
}

function relativeDay(offset, lang) {
  try {
    const txt = new Intl.RelativeTimeFormat(lang, { numeric: "auto" }).format(offset, "day");
    return txt.charAt(0).toUpperCase() + txt.slice(1);
  } catch (_) {
    return offset === 0 ? "Today" : "Yesterday";
  }
}

/*
 * Turn a state history (oldest first) into finished periods in `state` that
 * is bracketed by real door changes: `next` -> `state` -> `next`. With the
 * defaults that is "closed, then opened": the time the door stayed shut
 * between two openings. Periods touching unavailable/unknown are dropped, and
 * so is one already running when the time window started: either end of
 * those is not a real door change.
 */
function periodsFromStates(states, state = CLOSED, next = OPEN) {
  const out = [];
  let prev = null;
  let since = null;
  for (const st of states || []) {
    const s = st.s ?? st.state;
    const ts = st.lc ?? st.lu; // compressed format: seconds
    const t = ts != null ? ts * 1000 : Date.parse(st.last_changed);
    if (!Number.isFinite(t) || s === prev) continue; // attribute-only update
    if (s === state) {
      since = prev === next ? t : null;
    } else if (s === next && prev === state && since !== null) {
      out.push({ start: new Date(since), end: new Date(t), seconds: (t - since) / 1000 });
      since = null;
    } else {
      since = null;
    }
    prev = s;
  }
  return out.reverse(); // newest first
}

/* ---------- the card ---------- */

class DoorHistoryCard extends HTMLElement {
  static getConfigElement() {
    return document.createElement("door-history-card-editor");
  }

  static getStubConfig(hass) {
    const states = hass?.states || {};
    const ids = Object.keys(states).filter((id) => id.startsWith("binary_sensor."));
    const entity =
      ids.find((id) => ["door", "garage_door", "opening"].includes(states[id]?.attributes?.device_class)) ||
      ids.find((id) => id.includes("door")) ||
      "";
    return { entity };
  }

  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this._openings = [];
    this._loaded = false;
    this._error = null;
    this._fetchedFor = null;
    this._lastKey = null;
  }

  setConfig(config) {
    if (!config || !config.entity) throw new Error("Please choose the door sensor (a binary_sensor).");
    const prevEntity = this._config?.entity;
    const prevHours = this._config?.hours_to_show;
    const prevMode = this._config?.mode;
    this._config = { ...DEFAULTS, ...config };
    if (prevEntity !== this._config.entity || prevHours !== this._config.hours_to_show || prevMode !== this._config.mode) {
      this._fetchedFor = null;
      this._loaded = false;
      this._openings = [];
    }
    this._lastKey = null;
    if (this._hass) this.hass = this._hass;
    else this._render();
  }

  set hass(hass) {
    this._hass = hass;
    if (!this._config) return;
    const st = hass?.states?.[this._config.entity];
    // Refetch whenever the door changes state (each closing adds a row).
    const fetchKey = `${this._config.entity}|${this._config.hours_to_show}|${this._config.mode}|${st?.last_changed}`;
    if (st && fetchKey !== this._fetchedFor) {
      this._fetchedFor = fetchKey;
      this._fetch();
    }
    // Only re-render when something we show actually changed.
    const key = [
      fetchKey,
      !!st,
      hass?.locale?.language,
      hass?.locale?.time_zone,
      hass?.locale?.time_format,
      new Date().toDateString(),
    ].join("|");
    if (key === this._lastKey) return;
    this._lastKey = key;
    this._render();
  }

  async _fetch() {
    const entity = this._config.entity;
    const hours = Math.max(1, Number(this._config.hours_to_show) || DEFAULTS.hours_to_show);
    const now = Date.now();
    const windowStart = now - hours * 3600e3;
    const token = (this._fetchToken = (this._fetchToken || 0) + 1);
    try {
      const res = await this._hass.callWS({
        type: "history/history_during_period",
        start_time: new Date(windowStart).toISOString(),
        end_time: new Date(now + 60e3).toISOString(),
        entity_ids: [entity],
        minimal_response: true,
        no_attributes: true,
        significant_changes_only: false,
      });
      if (token !== this._fetchToken) return; // a newer request superseded this one
      const m = MODES[this._config.mode] || MODES.closed;
      this._openings = periodsFromStates(res?.[entity], m.state, m.next);
      this._error = null;
    } catch (err) {
      if (token !== this._fetchToken) return;
      this._error = err?.message || String(err);
    }
    this._loaded = true;
    this._render();
  }

  getCardSize() {
    const n = Math.min(this._openings.length || 1, Number(this._config?.max_items) || DEFAULTS.max_items);
    return Math.min(1 + n, 8);
  }

  getGridOptions() {
    return { columns: 6, min_columns: 4, rows: "auto" };
  }

  _dayTitle(date, f, now) {
    const key = f.dayKey.format(date);
    if (key === f.dayKey.format(now)) return relativeDay(0, f.lang);
    if (key === f.dayKey.format(new Date(now - DAY_MS))) return relativeDay(-1, f.lang);
    return f.dayHeader.format(date);
  }

  _render() {
    if (!this._config) return;
    const c = this._config;
    const mode = MODES[c.mode] || MODES.closed;
    const label = c.label || mode.label;
    const icon = c.icon || mode.icon;
    const f = makeFormatters(this._hass);
    const now = new Date();
    const todayKey = f.dayKey.format(now);
    const stateObj = this._hass?.states?.[c.entity];
    const maxItems = Math.max(1, Number(c.max_items) || DEFAULTS.max_items);
    const items = this._openings.slice(0, maxItems);
    const maxHeight = Number(c.max_height) > 0 ? `${Number(c.max_height)}px` : "none";
    const color = escapeHtml(c.icon_color);

    let body;
    if (this._hass && !stateObj) {
      body = `<div class="empty warn">Entity not found: ${escapeHtml(c.entity)}</div>`;
    } else if (this._error) {
      body = `<div class="empty warn">Could not load history: ${escapeHtml(this._error)}</div>`;
    } else if (!this._loaded) {
      body = `<div class="empty">Loading…</div>`;
    } else if (!items.length) {
      body = `<div class="empty">Nothing recorded yet</div>`;
    } else {
      // Group by the day each period ended, newest day first.
      const groups = [];
      for (const it of items) {
        const key = f.dayKey.format(it.end);
        let g = groups[groups.length - 1];
        if (!g || g.key !== key) groups.push((g = { key, title: this._dayTitle(it.end, f, now), rows: [] }));
        g.rows.push(it);
      }
      body = groups
        .map((g) => {
          const rows = g.rows
            .map((it) => {
              const startDay = f.dayKey.format(it.start);
              const startTxt = (startDay !== g.key ? f.weekday.format(it.start) + " " : "") + f.time.format(it.start);
              const dur = Number.isFinite(it.seconds) ? formatDuration(it.seconds, f.lang) : "";
              return `
                <div class="row">
                  <div class="badge"><ha-icon icon="${escapeHtml(icon)}"></ha-icon></div>
                  <div class="text">
                    <div class="range">${escapeHtml(startTxt)}<span class="arrow">→</span>${escapeHtml(f.time.format(it.end))}</div>
                    <div class="label">${escapeHtml(label)}</div>
                  </div>
                  <div class="duration">${escapeHtml(dur)}</div>
                </div>`;
            })
            .join("");
          return `<div class="day"><div class="day-title">${escapeHtml(g.title)}</div>${rows}</div>`;
        })
        .join("");
    }

    const todayCount = items.filter((it) => f.dayKey.format(it.end) === todayKey).length;
    const summary = this._loaded && !this._error && todayCount ? `<div class="summary">${todayCount} today</div>` : "";
    const header = c.title || summary
      ? `<div class="header"><div class="title">${escapeHtml(c.title || "")}</div>${summary}</div>`
      : "";

    this.shadowRoot.innerHTML = `
      <style>
        :host { display: block; }
        ha-card {
          background: #1c1d21;
          color: var(--primary-text-color, #e1e1e1);
          overflow: hidden;
          --accent: ${color};
          --muted: var(--secondary-text-color, #9b9b9b);
        }
        .header {
          display: flex;
          align-items: baseline;
          justify-content: space-between;
          gap: 12px;
          padding: 18px 20px 6px;
        }
        .title {
          font-size: 20px;
          font-weight: 500;
          letter-spacing: -0.01em;
        }
        .summary {
          font-size: 13px;
          color: var(--muted);
          font-variant-numeric: tabular-nums;
        }
        .list {
          max-height: ${maxHeight};
          overflow-y: auto;
          padding: 0 12px 12px;
          scrollbar-width: thin;
          scrollbar-color: #3a3b40 transparent;
        }
        .day-title {
          position: sticky;
          top: 0;
          z-index: 1;
          background: #1c1d21;
          padding: 12px 8px 6px;
          font-size: 12px;
          font-weight: 500;
          letter-spacing: 0.06em;
          text-transform: uppercase;
          color: var(--muted);
        }
        .row {
          position: relative;
          display: flex;
          align-items: center;
          gap: 14px;
          padding: 8px;
          border-radius: 12px;
          transition: background 120ms ease;
        }
        .row:hover { background: rgba(255, 255, 255, 0.04); }
        /* thin timeline joining the badges within a day */
        .row + .row::before {
          content: "";
          position: absolute;
          left: 25px;
          top: -10px;
          height: 20px;
          width: 2px;
          border-radius: 1px;
          background: color-mix(in srgb, var(--accent) 22%, transparent);
        }
        .badge {
          position: relative;
          flex: 0 0 36px;
          height: 36px;
          border-radius: 50%;
          display: flex;
          align-items: center;
          justify-content: center;
          color: var(--accent);
          background: color-mix(in srgb, var(--accent) 16%, transparent);
          --mdc-icon-size: 20px;
        }
        .text { flex: 1 1 auto; min-width: 0; }
        .range {
          font-size: 15px;
          font-weight: 500;
          line-height: 20px;
          font-variant-numeric: tabular-nums;
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
        }
        .arrow {
          margin: 0 6px;
          color: var(--muted);
          font-weight: 400;
        }
        .label {
          font-size: 12px;
          line-height: 16px;
          color: var(--muted);
        }
        .duration {
          flex: 0 0 auto;
          font-size: 13px;
          font-weight: 500;
          font-variant-numeric: tabular-nums;
          padding: 4px 10px;
          border-radius: 999px;
          color: var(--accent);
          background: color-mix(in srgb, var(--accent) 12%, transparent);
        }
        .empty {
          padding: 24px 0;
          color: var(--muted);
          text-align: center;
        }
        .warn { color: var(--error-color, #db4437); }
      </style>
      <ha-card>
        ${header}
        <div class="list">${body}</div>
      </ha-card>`;
  }
}

/* ---------- visual editor (uses HA's built-in ha-form) ---------- */

const EDITOR_SCHEMA = [
  { name: "entity", required: true, selector: { entity: { domain: "binary_sensor" } } },
  { name: "title", selector: { text: {} } },
  {
    name: "mode",
    selector: {
      select: {
        mode: "dropdown",
        options: [
          { value: "closed", label: "Time closed between openings" },
          { value: "open", label: "Time the door was open" },
        ],
      },
    },
  },
  {
    type: "grid",
    name: "",
    schema: [
      { name: "label", selector: { text: {} } },
      { name: "icon", selector: { icon: {} } },
      { name: "icon_color", selector: { text: {} } },
      { name: "max_items", selector: { number: { min: 1, max: 100, mode: "box" } } },
      { name: "max_height", selector: { number: { min: 0, max: 2000, step: 10, mode: "box", unit_of_measurement: "px" } } },
      { name: "hours_to_show", selector: { number: { min: 1, max: 2160, mode: "box", unit_of_measurement: "h" } } },
    ],
  },
];

const EDITOR_LABELS = {
  entity: "Door sensor",
  title: "Title (default: Door history)",
  mode: "Show",
  label: "Row label (default Closed / Opened)",
  icon: "Icon (default mdi:door-closed / mdi:door-open)",
  icon_color: "Icon color (default #FFD363)",
  max_items: "Max items (default 20)",
  max_height: "Max height in px (default 400, 0 = no limit)",
  hours_to_show: "Look back (hours, default 168 = 7 days)",
};

class DoorHistoryCardEditor extends HTMLElement {
  setConfig(config) {
    this._config = { ...config };
    this._update();
  }

  set hass(hass) {
    this._hass = hass;
    this._update();
  }

  _update() {
    if (!this._config || !this._hass) return;
    if (!this._form) {
      this._form = document.createElement("ha-form");
      this._form.schema = EDITOR_SCHEMA;
      this._form.computeLabel = (s) => EDITOR_LABELS[s.name] ?? s.name;
      this._form.addEventListener("value-changed", (ev) => {
        ev.stopPropagation();
        const config = { ...ev.detail.value };
        // Drop empty values so defaults apply and YAML stays tidy.
        for (const k of Object.keys(config)) {
          if (config[k] === "" || config[k] === undefined || config[k] === null) delete config[k];
        }
        this._config = config;
        this.dispatchEvent(new CustomEvent("config-changed", { detail: { config }, bubbles: true, composed: true }));
      });
      this.appendChild(this._form);
    }
    this._form.hass = this._hass;
    this._form.data = this._config;
  }
}

if (!customElements.get("door-history-card")) customElements.define("door-history-card", DoorHistoryCard);
if (!customElements.get("door-history-card-editor")) customElements.define("door-history-card-editor", DoorHistoryCardEditor);

window.customCards = window.customCards || [];
if (!window.customCards.some((c) => c.type === "door-history-card")) {
  window.customCards.push({
    type: "door-history-card",
    name: "Door history card",
    description: "How long a door stayed closed between openings (or was open).",
    preview: true,
  });
}

console.info(`%c DOOR-HISTORY-CARD %c v${CARD_VERSION} `, "color:#1c1d21;background:#FFD363;font-weight:700", "color:#FFD363;background:#1c1d21");
