/*
 * door-history-card — a Lovelace card that lists door openings.
 * Reads the door binary_sensor's own history from Home Assistant's recorder:
 * no helper sensors or YAML needed.
 * No build step: plain custom elements, single file.
 */
const CARD_VERSION = "1.0.1";

const DEFAULTS = {
  title: "Door history",
  max_items: 20,
  icon: "mdi:door-open",
  icon_color: "#FFD363",
  max_height: 400,
  hours_to_show: 168,
};

const OPEN = "on";
const CLOSED = "off";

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
    dayMonth: safe({ day: "numeric", month: "short", timeZone }),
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

/*
 * Turn a state history (oldest first) into finished openings: an "on" period
 * that ends directly in "off". Openings that end in unavailable/unknown are
 * dropped, and so is one that was already open when the time window started
 * (its real start time is unknown).
 */
function openingsFromStates(states, windowStartMs) {
  const out = [];
  let prev = null;
  let openSince = null;
  for (const st of states || []) {
    const state = st.s ?? st.state;
    const t = 1000 * (st.lc ?? st.lu) || Date.parse(st.last_changed);
    if (!Number.isFinite(t) || state === prev) continue; // attribute-only update
    if (state === OPEN) {
      openSince = prev === null && t <= windowStartMs + 1000 ? null : t;
    } else if (state === CLOSED && prev === OPEN && openSince !== null) {
      out.push({ start: new Date(openSince), end: new Date(t), seconds: (t - openSince) / 1000 });
      openSince = null;
    } else {
      openSince = null;
    }
    prev = state;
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
    this._config = { ...DEFAULTS, ...config };
    if (prevEntity !== this._config.entity || prevHours !== this._config.hours_to_show) {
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
    const fetchKey = `${this._config.entity}|${this._config.hours_to_show}|${st?.last_changed}`;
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
      this._openings = openingsFromStates(res?.[entity], windowStart);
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

  _dateLabel(date, f, todayKey, now) {
    if (f.dayKey.format(date) === todayKey) return "";
    if (now - date < 6 * DAY_MS) return f.weekday.format(date) + " ";
    return f.dayMonth.format(date) + " ";
  }

  _render() {
    if (!this._config) return;
    const c = this._config;
    const f = makeFormatters(this._hass);
    const now = new Date();
    const todayKey = f.dayKey.format(now);
    const stateObj = this._hass?.states?.[c.entity];
    const maxItems = Math.max(1, Number(c.max_items) || DEFAULTS.max_items);
    const items = this._openings.slice(0, maxItems);
    const maxHeight = Number(c.max_height) > 0 ? `${Number(c.max_height)}px` : "none";

    let body;
    if (this._hass && !stateObj) {
      body = `<div class="empty warn">Entity not found: ${escapeHtml(c.entity)}</div>`;
    } else if (this._error) {
      body = `<div class="empty warn">Could not load history: ${escapeHtml(this._error)}</div>`;
    } else if (!this._loaded) {
      body = `<div class="empty">Loading…</div>`;
    } else if (!items.length) {
      body = `<div class="empty">No openings recorded yet</div>`;
    } else {
      body = items
        .map((it) => {
          const startTxt = this._dateLabel(it.start, f, todayKey, now) + f.time.format(it.start);
          let endTxt = "";
          if (it.end) {
            const sameDay = f.dayKey.format(it.end) === f.dayKey.format(it.start);
            endTxt = (sameDay ? "" : this._dateLabel(it.end, f, todayKey, now)) + f.time.format(it.end);
          }
          const range = endTxt ? `${startTxt} - ${endTxt}` : startTxt;
          const dur = Number.isFinite(it.seconds) ? formatDuration(it.seconds, f.lang) : "";
          return `
            <div class="row">
              <div class="icon"><ha-icon icon="${escapeHtml(c.icon)}"></ha-icon></div>
              <div class="text">
                <div class="primary">Opened</div>
                <div class="secondary">${escapeHtml(range)}</div>
              </div>
              <div class="duration">${escapeHtml(dur)}</div>
            </div>`;
        })
        .join("");
    }

    const header = c.title ? `<div class="header">${escapeHtml(c.title)}</div>` : "";

    this.shadowRoot.innerHTML = `
      <style>
        :host { display: block; }
        ha-card {
          background: #1c1d21;
          color: var(--primary-text-color, #e1e1e1);
          overflow: hidden;
        }
        .header {
          font-size: 24px;
          font-weight: 400;
          line-height: 32px;
          padding: 16px 16px 8px;
          letter-spacing: -0.012em;
        }
        .list {
          max-height: ${maxHeight};
          overflow-y: auto;
          padding: ${c.title ? "0" : "8px"} 16px 12px;
          scrollbar-width: thin;
          scrollbar-color: #4a4b50 transparent;
        }
        .row {
          display: flex;
          align-items: center;
          gap: 16px;
          padding: 8px 0;
        }
        .icon {
          flex: 0 0 40px;
          display: flex;
          justify-content: center;
          color: ${escapeHtml(c.icon_color)};
          --mdc-icon-size: 24px;
        }
        .text { flex: 1 1 auto; min-width: 0; }
        .primary {
          font-size: 14px;
          line-height: 20px;
          color: var(--primary-text-color, #e1e1e1);
        }
        .secondary {
          font-size: 13px;
          line-height: 18px;
          color: var(--secondary-text-color, #9b9b9b);
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
        }
        .duration {
          flex: 0 0 auto;
          font-style: italic;
          font-size: 14px;
          color: var(--primary-text-color, #e1e1e1);
        }
        .empty {
          padding: 16px 0;
          color: var(--secondary-text-color, #9b9b9b);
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
    type: "grid",
    name: "",
    schema: [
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
  icon: "Icon (default mdi:door-open)",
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
    description: "List of door openings with time range and duration.",
    preview: true,
  });
}

console.info(`%c DOOR-HISTORY-CARD %c v${CARD_VERSION} `, "color:#1c1d21;background:#FFD363;font-weight:700", "color:#FFD363;background:#1c1d21");
