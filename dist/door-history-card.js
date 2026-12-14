/*
 * door-history-card — a Lovelace card that lists how long a door stayed
 * closed between openings (or, with mode: open, how long it was open).
 * Reads the door binary_sensor's own history from Home Assistant's recorder:
 * no helper sensors or YAML needed.
 * No build step: plain custom elements, single file.
 */
(() => {
// Everything lives in this function's scope, so the card can't clash with other
// cards on the page even when it is loaded as a plain script, not a module.
const CARD_VERSION = "1.0.1";

const DEFAULTS = {
  title: "Door history",
  max_items: 20,
  mode: "closed",
  show_current: true,
  show_title: true,
  // compact: tighter rows, panel and headings, for busy dashboards.
  compact: false,
  icon_color: "#4FC3F7",
  max_height: 400,
  hours_to_show: 168,
  theme: "auto",
  shape: "rounded",
  // icons: grey surfaces, accent colour on icons. minimal: grey everywhere.
  // full: accent colour on the panel, headings and pills too (the earlier look).
  colors: "icons",
};

/*
 * Card looks. `auto` follows the active Home Assistant theme (light or dark);
 * the others are fixed. `dark` says whether accent text needs to be lighter
 * or darker to stay readable on the background.
 */
const THEMES = {
  auto: {
    bg: "var(--ha-card-background, var(--card-background-color, #fff))",
    text: "var(--primary-text-color, #212121)",
    muted: "var(--secondary-text-color, #727272)",
    scroll: "var(--divider-color, rgba(127, 127, 127, 0.3))",
  },
  // Bubble Card's background: its own variable, else the theme's secondary
  // background (Bubble Card's default), so the card sits flush with them.
  bubble: {
    bg: "var(--bubble-main-background-color, var(--secondary-background-color, var(--ha-card-background, var(--card-background-color, #fff))))",
    text: "var(--primary-text-color, #212121)",
    muted: "var(--secondary-text-color, #727272)",
    scroll: "var(--divider-color, rgba(127, 127, 127, 0.3))",
  },
  black: { bg: "#000000", text: "#f2f2f2", muted: "#8e8e93", scroll: "#2c2c2e", dark: true },
  white: { bg: "#ffffff", text: "#1c1c1e", muted: "#6e6e73", scroll: "#d1d1d6", dark: false },
};

// Corner shapes (shared with robovac-card). `rounded` keeps the HA theme's card corners.
const SHAPES = {
  rounded: { card: null, panel: "14px" },
  pill: { card: "28px", panel: "22px" },
};

// `graphite` was a theme in an earlier build; it now shows as `black`.
function themeName(name) {
  if (name === "graphite") return "black";
  return THEMES[name] ? name : "auto";
}

function hexToRgb(hex) {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(hex ?? "").trim());
  if (!m) return null;
  let h = m[1];
  if (h.length === 3) h = [...h].map((c) => c + c).join("");
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
}

// Is the theme dark? Read it from the text color the theme really uses (light
// text = dark theme): HA's darkMode flag is false for many custom dark themes.
function isDarkTheme(el, hass) {
  const v = el ? getComputedStyle(el).getPropertyValue("--primary-text-color").trim() : "";
  let rgb = hexToRgb(v);
  if (!rgb) {
    const m = /rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)/i.exec(v);
    if (m) rgb = [m[1], m[2], m[3]].map(Number);
  }
  if (rgb) return 0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2] > 128;
  return !!hass?.themes?.darkMode;
}

function rgbToHex(rgb) {
  return "#" + rgb.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0")).join("").toUpperCase();
}

const OPEN = "on";
const CLOSED = "off";

// Per-mode settings: which state a listed period is in, and its default icon.
const MODES = {
  closed: { state: CLOSED, next: OPEN, icon: "mdi:door-closed" },
  open: { state: OPEN, next: CLOSED, icon: "mdi:door-open" },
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

function formatShort(seconds, lang) {
  const s = Math.max(0, Math.round(Number(seconds) || 0));
  const fmt = (value, unit) => {
    try {
      return new Intl.NumberFormat(lang, { style: "unit", unit, unitDisplay: "short" }).format(value);
    } catch (_) {
      return `${value} ${unit}`;
    }
  };
  if (s < 60) return fmt(s, "second");
  const m = Math.floor(s / 60);
  if (m < 60) return fmt(m, "minute");
  const h = Math.floor(m / 60);
  if (h < 24) return m % 60 ? `${fmt(h, "hour")} ${fmt(m % 60, "minute")}` : fmt(h, "hour");
  return fmt(Math.floor(h / 24), "day");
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
 * Walk a state history (oldest first) and return:
 * - periods: finished periods in `state` bracketed by real door changes
 *   (`next` -> `state` -> `next`), newest first. With the defaults that is
 *   "closed, then opened": the time the door stayed shut between openings.
 * - current: the door's latest real state and when it entered it.
 *
 * unavailable/unknown is a gap in what we know. If the door comes back in
 * the same state it was in, the door did not move and the period carries on.
 * If it comes back in the other state, it moved at an unknown time, so the
 * periods on either side of the gap are dropped. A period already running when
 * the time window started is dropped too: its start is not a real change.
 */
function analyzeStates(states, state = CLOSED, next = OPEN) {
  const periods = [];
  let prev = null; // last real (on/off) state
  let since = null; // start of the running `state` period, if known
  let changed = null; // when the door entered `prev`, if known
  let gap = false;
  for (const st of states || []) {
    const s = st.s ?? st.state;
    const ts = st.lc ?? st.lu; // compressed format: seconds
    const t = ts != null ? ts * 1000 : Date.parse(st.last_changed);
    if (!Number.isFinite(t)) continue;
    if (s !== OPEN && s !== CLOSED) {
      gap = true;
      continue;
    }
    if (s === prev) {
      gap = false; // same state after a gap, or an attribute-only update
      continue;
    }
    if (gap && prev !== null) {
      // The door moved while unavailable: we don't know when.
      since = null;
      changed = null;
    } else {
      changed = prev === null ? null : t;
      if (s === state) {
        since = prev === next ? t : null;
      } else if (prev === state && since !== null) {
        periods.push({ start: new Date(since), end: new Date(t), seconds: (t - since) / 1000 });
        since = null;
      }
    }
    gap = false;
    prev = s;
  }
  return { periods: periods.reverse(), current: prev === null ? null : { state: prev, since: changed } };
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
    this._current = null;
    this._loaded = false;
    this._error = null;
    this._fetchedFor = null;
    this._lastKey = null;
  }

  connectedCallback() {
    // Keep the "now" panel's duration ticking.
    this._timer = setInterval(() => {
      if (this._config?.show_current !== false && this._loaded) this._render();
    }, 30000);
  }

  disconnectedCallback() {
    clearInterval(this._timer);
  }

  setConfig(config) {
    if (!config || !config.entity) throw new Error("Please choose the door sensor (a binary_sensor).");
    const prevEntity = this._config?.entity;
    const prevHours = this._config?.hours_to_show;
    const prevMode = this._config?.mode;
    this._config = { ...DEFAULTS, ...config };
    // Compact also shortens the list, unless max_height is set.
    if (config.compact && (config.max_height === undefined || config.max_height === null || config.max_height === "")) this._config.max_height = 260;
    if (prevEntity !== this._config.entity || prevHours !== this._config.hours_to_show || prevMode !== this._config.mode) {
      this._fetchedFor = null;
      this._loaded = false;
      this._openings = [];
      this._current = null;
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
      hass?.themes?.darkMode,
      hass?.themes?.theme,
      isDarkTheme(this, hass),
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
      const result = analyzeStates(res?.[entity], m.state, m.next);
      this._openings = result.periods;
      this._current = result.current;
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

  // The door's state right now and since when: from history when it agrees
  // with the live state, else (history not refreshed yet) the live state.
  _now(stateObj) {
    const s = stateObj?.state;
    if (s !== OPEN && s !== CLOSED) return null;
    if (this._current?.state === s && this._current.since) return { state: s, since: this._current.since };
    const lc = Date.parse(stateObj.last_changed);
    return { state: s, since: Number.isFinite(lc) ? lc : null };
  }

  _render() {
    if (!this._config) return;
    const c = this._config;
    const mode = MODES[c.mode] || MODES.closed;
    const icon = c.icon || mode.icon;
    const f = makeFormatters(this._hass);
    const now = new Date();
    const todayKey = f.dayKey.format(now);
    const stateObj = this._hass?.states?.[c.entity];
    const maxItems = Math.max(1, Number(c.max_items) || DEFAULTS.max_items);
    const items = this._openings.slice(0, maxItems);
    const maxHeight = Number(c.max_height) > 0 ? `${Number(c.max_height)}px` : "none";
    // `accent` is the same option under robovac-card's name.
    const accentHex = c.icon_color || c.accent || DEFAULTS.icon_color;
    const color = escapeHtml(accentHex);
    const shape = SHAPES[c.shape] || SHAPES.rounded;
    const theme = THEMES[themeName(c.theme)];
    const dark = theme.dark ?? isDarkTheme(this, this._hass);
    // Icon on the solid accent circle: dark on light accents, white on dark ones.
    const rgb = hexToRgb(accentHex);
    const onAccent = rgb && 0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2] < 150 ? "#ffffff" : "#1c1d21";
    const colors = ["icons", "minimal", "full"].includes(c.colors) ? c.colors : DEFAULTS.colors;
    // The panel is grey unless asked for (`panel: accent`) or in the full colour style.
    const neutralPanel = c.panel ? c.panel === "neutral" : colors !== "full";
    const doorIcon = (name) => `<ha-icon icon="${escapeHtml(name)}"></ha-icon>`;

    // `show_title: false` drops the header; "5 today" moves into the panel.
    const noTitle = c.show_title === false;
    const todayCount = items.filter((it) => f.dayKey.format(it.end) === todayKey).length;

    // "Closed now · 12 min · since 19:34"
    let panel = "";
    const cur = c.show_current !== false && this._loaded && !this._error ? this._now(stateObj) : null;
    if (cur) {
      const isOpen = cur.state === OPEN;
      const since = cur.since ? new Date(cur.since) : null;
      // Door left open longer than `open_alert` minutes: the panel turns red.
      // `open_alert: 0` turns it red as soon as the door opens.
      const alertSet = c.open_alert !== undefined && c.open_alert !== null && c.open_alert !== "";
      const alertMin = alertSet ? Number(c.open_alert) : NaN;
      const alertNow = alertMin === 0;
      const alert = isOpen && (alertNow || (since && alertMin > 0 && now - since >= alertMin * 60e3));
      const sinceTxt = since
        ? "since " + (f.dayKey.format(since) !== todayKey ? f.weekday.format(since) + " " : "") + f.time.format(since)
        : "";
      panel = `
        <div class="now ${neutralPanel ? "neutral" : ""} ${alert ? "alert" : ""}" data-more>
          <div class="now-text">
            <div class="now-label">${alert && !alertNow ? "Left open" : isOpen ? "Open now" : "Closed now"}</div>
            <div class="now-dur">${since ? escapeHtml(formatShort((now - since) / 1000, f.lang)) : isOpen ? "Open" : "Closed"}</div>
            <div class="now-since">${escapeHtml([sinceTxt, noTitle && todayCount ? `${todayCount} today` : ""].filter(Boolean).join(" · "))}</div>
          </div>
          <div class="now-icon">${doorIcon(isOpen ? "mdi:door-open" : "mdi:door-closed")}</div>
        </div>`;
    }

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
                  <div class="rail"><span class="line"></span><span class="icon">${doorIcon(icon)}</span><span class="line"></span></div>
                  <div class="range">${escapeHtml(startTxt)}<span class="arrow">→</span>${escapeHtml(f.time.format(it.end))}</div>
                  <div class="duration">${escapeHtml(dur)}</div>
                </div>`;
            })
            .join("");
          return `<div class="day"><div class="day-title">${escapeHtml(g.title)}</div>${rows}</div>`;
        })
        .join("");
    }

    const summary = this._loaded && !this._error && todayCount ? `<div class="summary">${todayCount} today</div>` : "";
    const header = !noTitle && (c.title || summary)
      ? `<div class="header" data-more><div class="title">${escapeHtml(c.title || "")}</div>${summary}</div>`
      : "";

    this.shadowRoot.innerHTML = `
      <style>
        :host { display: block; }
        ha-card {
          --bg: ${theme.bg};
          background: var(--bg);
          color: ${theme.text};
          overflow: hidden;
          padding-bottom: 8px;
          ${shape.card ? `border-radius: ${shape.card};` : ""}
          --accent: ${color};
          /* accent as text: nudged toward white/black so it stays readable */
          --accent-text: color-mix(in srgb, var(--accent) ${dark ? "85%, white" : "65%, black"});
          --tint: color-mix(in srgb, var(--accent) ${dark ? 14 : 16}%, transparent);
          --muted: ${theme.muted};
        }
        .header {
          display: flex;
          align-items: baseline;
          justify-content: space-between;
          gap: 12px;
          padding: 18px 20px 12px;
        }
        .title { font-size: 22px; font-weight: 400; }
        .summary { font-size: 13px; color: var(--muted); }
        .no-title { padding-top: 14px; }
        .now {
          margin: 0 14px 4px;
          padding: 16px 18px;
          border-radius: ${shape.panel};
          background: var(--tint);
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 12px;
        }
        [data-more] { cursor: pointer; }
        .now-label { font-size: 13px; font-weight: 500; color: var(--accent-text); }
        .now-dur {
          font-size: 36px;
          font-weight: 500;
          line-height: 42px;
          font-variant-numeric: tabular-nums;
        }
        .now-since { font-size: 13px; color: var(--muted); }
        .now-icon {
          flex: 0 0 52px;
          height: 52px;
          border-radius: 50%;
          display: flex;
          align-items: center;
          justify-content: center;
          color: ${onAccent};
          background: var(--accent);
          --mdc-icon-size: 26px;
        }
        .now.neutral { background: color-mix(in srgb, currentColor 7%, transparent); }
        .neutral .now-label { color: var(--muted); }
        .neutral .now-icon { background: color-mix(in srgb, currentColor 12%, transparent); color: inherit; }
        .now.alert { background: color-mix(in srgb, var(--error-color, #db4437) 16%, transparent); }
        .alert .now-label { color: var(--error-color, #db4437); }
        .alert .now-icon { background: var(--error-color, #db4437); color: #1c1d21; }
        /* colour styles */
        .c-icons .neutral:not(.alert) .now-icon { color: var(--accent); }
        .c-icons .day-title, .c-minimal .day-title { color: var(--muted); }
        .c-icons .duration, .c-minimal .duration { color: inherit; background: color-mix(in srgb, currentColor 7%, transparent); }
        .c-minimal .icon { color: var(--muted); }
        .c-minimal .line { background: color-mix(in srgb, currentColor 14%, transparent); }
        .list {
          max-height: ${maxHeight};
          overflow-y: auto;
          padding: 0 0 4px;
          scrollbar-width: thin;
          scrollbar-color: ${theme.scroll} transparent;
        }
        .day-title {
          position: sticky;
          top: 0;
          z-index: 1;
          background: var(--bg);
          padding: 14px 20px 4px;
          font-size: 13px;
          font-weight: 500;
          color: var(--accent-text);
        }
        .row {
          display: flex;
          align-items: center;
          gap: 16px;
          height: 48px;
          padding: 0 20px;
        }
        /* icon with a thin line to the icons above and below, within a day */
        .rail {
          flex: 0 0 32px;
          align-self: stretch;
          display: flex;
          flex-direction: column;
          align-items: center;
        }
        .line {
          flex: 1;
          width: 2px;
          background: color-mix(in srgb, var(--accent) 35%, transparent);
        }
        .day-title + .row .line:first-child,
        .row:last-child .line:last-child { visibility: hidden; }
        .icon {
          display: flex;
          padding: 3px 0;
          color: var(--accent);
          --mdc-icon-size: 28px;
        }
        .range {
          flex: 1 1 auto;
          min-width: 0;
          font-size: 15px;
          font-variant-numeric: tabular-nums;
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
        }
        .arrow { margin: 0 6px; color: var(--muted); }
        .duration {
          flex: 0 0 auto;
          font-size: 13px;
          font-weight: 500;
          padding: 4px 10px;
          border-radius: 999px;
          color: var(--accent-text);
          background: var(--tint);
        }
        .empty {
          padding: 24px 0;
          color: var(--muted);
          text-align: center;
        }
        .warn { color: var(--error-color, #db4437); }
        /* compact: same content, about a third shorter */
        .compact { padding-bottom: 4px; }
        .compact .header { padding: 12px 16px 8px; }
        .compact .title { font-size: 18px; }
        .compact.no-title { padding-top: 10px; }
        .compact .now { margin: 0 10px 2px; padding: 10px 14px; }
        .compact .now-label, .compact .now-since { font-size: 12px; }
        .compact .now-dur { font-size: 24px; line-height: 30px; }
        .compact .now-icon { flex-basis: 38px; height: 38px; --mdc-icon-size: 20px; }
        .compact .day-title { padding: 8px 16px 2px; font-size: 12px; }
        .compact .row { height: 34px; gap: 12px; padding: 0 16px; }
        .compact .rail { flex-basis: 24px; }
        .compact .icon { padding: 2px 0; --mdc-icon-size: 20px; }
        .compact .range { font-size: 14px; }
        .compact .duration { font-size: 12px; padding: 2px 8px; }
        .compact .empty { padding: 14px 0; }
      </style>
      <ha-card class="c-${colors} ${!header && panel ? "no-title" : ""} ${c.compact ? "compact" : ""}">
        ${header}
        ${panel}
        <div class="list">${body}</div>
      </ha-card>`;

    // Tap the header or the "now" panel for the sensor's details.
    for (const el of this.shadowRoot.querySelectorAll("[data-more]")) {
      el.addEventListener("click", () => {
        this.dispatchEvent(new CustomEvent("hass-more-info", { detail: { entityId: c.entity }, bubbles: true, composed: true }));
      });
    }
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
      { name: "show_title", selector: { boolean: {} } },
      { name: "show_current", selector: { boolean: {} } },
      { name: "compact", selector: { boolean: {} } },
    ],
  },
  {
    type: "grid",
    name: "",
    schema: [
      {
        name: "theme",
        selector: {
          select: {
            mode: "dropdown",
            options: [
              { value: "auto", label: "Follow Home Assistant theme" },
              { value: "bubble", label: "Match Bubble Card" },
              { value: "black", label: "Black" },
              { value: "white", label: "White" },
            ],
          },
        },
      },
      {
        name: "shape",
        selector: {
          select: {
            mode: "dropdown",
            options: [
              { value: "rounded", label: "Rounded" },
              { value: "pill", label: "Pill" },
            ],
          },
        },
      },
      { name: "icon_color", selector: { color_rgb: {} } },
      {
        name: "colors",
        selector: {
          select: {
            mode: "dropdown",
            options: [
              { value: "icons", label: "Accent on icons" },
              { value: "minimal", label: "Minimal (grey)" },
              { value: "full", label: "Full accent" },
            ],
          },
        },
      },
    ],
  },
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
      { name: "icon", selector: { icon: {} } },
      { name: "max_items", selector: { number: { min: 1, max: 100, mode: "box" } } },
      { name: "max_height", selector: { number: { min: 0, max: 2000, step: 10, mode: "box", unit_of_measurement: "px" } } },
      { name: "open_alert", selector: { number: { min: 0, max: 1440, mode: "box", unit_of_measurement: "min" } } },
      { name: "hours_to_show", selector: { number: { min: 1, max: 2160, mode: "box", unit_of_measurement: "h" } } },
    ],
  },
];

const EDITOR_LABELS = {
  entity: "Door sensor",
  title: "Title (default: Door history)",
  mode: "Show",
  icon: "Icon (default mdi:door-closed / mdi:door-open)",
  show_title: "Show the title",
  show_current: "Show the current state panel (Closed now · 12 min)",
  compact: "Compact (smaller rows and panel)",
  icon_color: "Accent color (default #4FC3F7)",
  theme: "Theme",
  shape: "Shape",
  colors: "Colour style",
  open_alert: "Turn red when open longer than (minutes, 0 = as soon as it opens, empty = off)",
  max_items: "Max items (default 20)",
  max_height: "Max height in px (default 400, compact 260, 0 = no limit)",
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
        // The color picker works in [r, g, b]; the config keeps a hex string.
        // A non-hex color set in YAML (e.g. "red") is kept unless picked over.
        if (Array.isArray(config.icon_color)) config.icon_color = rgbToHex(config.icon_color);
        else if (config.icon_color === undefined && this._config.icon_color && !hexToRgb(this._config.icon_color)) {
          config.icon_color = this._config.icon_color;
        }
        // Drop empty values so defaults apply and YAML stays tidy.
        for (const k of Object.keys(config)) {
          if (config[k] === "" || config[k] === undefined || config[k] === null) delete config[k];
        }
        for (const k of ["theme", "icon_color", "shape", "colors", "show_title", "show_current", "compact"]) {
          if (config[k] === DEFAULTS[k]) delete config[k];
        }
        this._config = config;
        this.dispatchEvent(new CustomEvent("config-changed", { detail: { config }, bubbles: true, composed: true }));
      });
      this.appendChild(this._form);
    }
    this._form.hass = this._hass;
    this._form.data = {
      ...this._config,
      // Toggles that are on by default must show as ticked when not set.
      show_title: this._config.show_title !== false,
      show_current: this._config.show_current !== false,
      theme: themeName(this._config.theme),
      shape: this._config.shape || DEFAULTS.shape,
      colors: this._config.colors || DEFAULTS.colors,
      icon_color: hexToRgb(this._config.icon_color || this._config.accent || DEFAULTS.icon_color) || undefined,
    };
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
})();
