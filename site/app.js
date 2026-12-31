/* Air-quality time patterns - interactive views.
   All times are the site's labels (UTC+2 all year). They are handled as UTC in the code so that
   no browser time-zone or DST shift is applied. */
"use strict";

const STATION_COLORS = { "beer-sheva": "#2d89fc", arad: "#e06d06", kuseife: "#18795a", ketura: "#3944bd", "neot-hovav": "#b12f09", ashdod: "#fc4088", ashkelon: "#01aca6" };
const STATION_LABEL = { "beer-sheva": "Be'er Sheva", arad: "Arad", kuseife: "Kuseife", ketura: "Ketura", "neot-hovav": "Neot Hovav", ashdod: "Ashdod", ashkelon: "Ashkelon" };
const TEMP_STATIONS = () => META.stations.filter(s => s.pollutants.includes("Temp")).map(s => STATION_LABEL[s.id]);
const FLAG_LABEL = { ok: "valid", calibration: "daily calibration hour", low_samples: "too few samples", invalid: "invalid",
  down: "instrument down", missing: "no data", negative: "negative value (removed)", calm: "calm wind" };
const DAY = 864e5, HOUR = 36e5;
const SEL = "#c026d3";    // the selected day, in every view (black outlines are kept for days above the standard)
// fixed geographic order for the station rows and cards: southern coast, Be'er Sheva area, eastern Negev, Arava
const GEO_ORDER = ["ashdod", "ashkelon", "beer-sheva", "neot-hovav", "kuseife", "arad", "ketura"];
const geoRank = id => (GEO_ORDER.indexOf(id) + 1 || 99);   // a station that is not in the list goes last
const byGeo = (p, q) => geoRank(p) - geoRank(q);
const TYPE_POLS = ["NO2", "O3", "PM10", "PM2.5"];         // day types are computed for these only
// short explanations shown on hover (CSS tooltips via data-tip)
const POL_TIP = {
  NO2: "Nitrogen dioxide - mostly from traffic and fuel burning. Often rises in rush hours and calmer evening air.",
  O3: "Ground-level ozone - formed when sunlight reacts with other pollutants. Typically peaks around midday and in summer.",
  PM10: "Coarse particles (≤10 µm) - strongly driven by dust storms in southern Israel, plus traffic and construction.",
  "PM2.5": "Fine particles (≤2.5 µm) - small enough to reach deeper into the lungs; linked to smoke, traffic, industry, and dust.",
  SO2: "Sulfur dioxide - mainly linked to industry and heavy fuel burning. Often appears as short, sharp spikes.",
};
const TYPE_TIP = {
  background: "Away from cities and industry - serves as a baseline for regional pollution (such as desert dust).",
  urban: "Inside a city - reflects everyday traffic and urban activity.",
  "urban-coastal": "Coastal city - affected by sea breeze and humidity.",
  industrial: "Near an industrial area - sensitive to local emissions and short spikes.",
  town: "Smaller town setting - reflects local activity and regional conditions.",
};
const TIP = {
  unit: "Micrograms per cubic meter of air - measures how concentrated the pollutant is.",
  median: "Half the hours fall below the line and half above - less skewed by rare extreme spikes than an average.",
  log: "Equal steps up multiply the value instead of adding, so both ordinary values and rare extreme spikes stay visible.",
  pearson: "Ranges from -1 (opposite) to +1 (move together). 0 means no straight-line relationship.",
  noPol: "This station does not measure this pollutant.",
  focus: "Make this the focus station (◎) for the Deep Dive panels and the top cards.",
  scale: p => `Each pollutant has its own scale and risk threshold - don't compare the same number across different pollutants.` +
    (p === "PM10" ? " The dashed line is Israel's 24-hour ambient standard for PM10 (130 µg/m³); the health-based target value is 45."
      : p === "PM2.5" ? " The dashed line is Israel's 24-hour ambient standard for PM2.5 (37.5 µg/m³); the health-based target value is 15." : ""),
};
const esc = t => String(t).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
const info = t => `<span class="info" data-tip="${esc(t)}" tabindex="0">ⓘ</span>`;
const fmtDate = d3.utcFormat("%a %d %b %Y");
const fmtISO = d3.utcFormat("%Y-%m-%d");
const parseISO = d3.utcParse("%Y-%m-%d");
/** Short time-axis labels (Jan is shown as the year), so month names never run into each other. */
const fmtAxis = d => d3.utcFormat(d.getUTCHours() ? "%H:00" : d.getUTCDate() !== 1 ? "%-d %b" : d.getUTCMonth() ? "%b" : "%Y")(d);

const S = {               // application state (mirrored in the URL hash)
  pol: "NO2", station: "beer-sheva", compare: ["beer-sheva", "ashdod", "arad", "ketura"], range: null,
  k: 4, mode: "conc", day: null, type: null, showCal: false,
  scTl: "lin", scTypes: "lin", scWx: "lin",   // Linear | Log per panel (linear by default)
  heat: "month",          // panel 4: "month" (hour x month medians) or "day" (hour x day)
};
let META, DAILY;          // loaded once
const cache = new Map();  // fetched json by url

// ---------------------------------------------------------------- data helpers
async function getJSON(url) {
  if (!cache.has(url)) cache.set(url, fetch(url).then(r => (r.ok ? r.json() : null)).catch(() => null));
  return cache.get(url);
}
const stationMeta = id => META.stations.find(s => s.id === id);
const hasPol = (id, p) => stationMeta(id).pollutants.includes(p);
const unit = p => META.units[p] || "";
const hourlyURL = (st, p) => `data/hourly/${st}_${p}.json`;
const clusterURL = (st, p) => `data/clusters/${st}_${p}.json`;
const getClusters = async () => (TYPE_POLS.includes(S.pol) ? getJSON(clusterURL(S.station, S.pol)) : null);
const T0 = () => Date.parse(META.start + "T00:00:00Z");
const fullRange = () => [parseISO(META.start), new Date(parseISO(META.end).getTime() + DAY)];
const curRange = () => S.range || fullRange();

/** Hourly series -> array of {t, v, f} restricted to [a, b). */
function sliceHourly(h, a, b) {
  const t0 = Date.parse(h.start.replace(" ", "T") + "Z");
  const i0 = Math.max(0, Math.floor((a - t0) / HOUR)), i1 = Math.min(h.v.length, Math.ceil((b - t0) / HOUR));
  const out = [];
  for (let i = i0; i < i1; i++) out.push({ t: t0 + i * HOUR, v: h.v[i], f: META.flags[h.f[i]] });
  return out;
}
const usable = (r) => r.v != null && (r.f === "ok" || (S.showCal && r.f === "calibration"));

function colorScale(values) {
  const hi = d3.quantile(values.filter(v => v != null).sort(d3.ascending), 0.98) || 1;
  return d3.scaleSequential(d3.interpolateYlOrRd).domain([0, hi]).clamp(true);
}

// ---------------------------------------------------------------- tooltip
const tip = d3.select("#tooltip");
function showTip(ev, html) {
  tip.html(html).style("display", "block");
  const w = tip.node().offsetWidth;
  tip.style("left", Math.min(ev.clientX + 14, innerWidth - w - 8) + "px").style("top", ev.clientY + 14 + "px");
}
const hideTip = () => tip.style("display", "none");

/** CSS tooltips ([data-tip]) open centred below their element; flip the alignment near the screen edges. */
function initTips() {
  const place = ev => {
    const el = ev.target.closest && ev.target.closest("[data-tip]"); if (!el) return;
    const r = el.getBoundingClientRect(), half = 150;
    el.classList.toggle("tip-r", r.left + r.width / 2 + half > innerWidth - 8);
    el.classList.toggle("tip-l", r.left + r.width / 2 - half < 8);
    el.classList.toggle("tip-up", r.bottom + 120 > innerHeight);
  };
  document.addEventListener("mouseover", place);
  document.addEventListener("focusin", place);
}

// ---------------------------------------------------------------- URL state
function writeHash() {
  const p = new URLSearchParams({ pol: S.pol, st: S.station, cmp: S.compare.join(","), k: S.k, mode: S.mode });
  if (S.range) { p.set("from", fmtISO(S.range[0])); p.set("to", fmtISO(new Date(S.range[1] - DAY))); }
  if (S.day) p.set("day", S.day);
  if (S.type != null) p.set("type", S.type);
  if (S.showCal) p.set("cal", "1");
  if (S.heat === "day") p.set("heat", "day");
  for (const [k, q] of Object.entries(SCALE_KEYS)) if (S[k] === "log") p.set(q, "log");
  history.replaceState(null, "", "#" + p.toString());
}
function readHash() {
  const p = new URLSearchParams(location.hash.slice(1));
  if (p.get("pol")) S.pol = p.get("pol");
  if (p.get("st")) S.station = p.get("st");
  if (p.get("cmp")) S.compare = p.get("cmp").split(",").filter(Boolean);
  if (p.get("k")) S.k = +p.get("k");
  if (p.get("mode")) S.mode = p.get("mode");
  if (p.get("from") && p.get("to")) S.range = [parseISO(p.get("from")), new Date(parseISO(p.get("to")).getTime() + DAY)];
  S.day = p.get("day"); S.type = p.has("type") ? +p.get("type") : null; S.showCal = p.get("cal") === "1";
  S.heat = p.get("heat") === "day" ? "day" : "month";
  for (const [k, q] of Object.entries(SCALE_KEYS)) S[k] = p.get(q) === "log" ? "log" : "lin";
}

// ---------------------------------------------------------------- controls
const POL_INFO = { NO2: "traffic", O3: "sun-made", PM10: "dust", "PM2.5": "fine particles", SO2: "industry" };
function buildControls() {
  const pols = [...new Set(META.stations.flatMap(s => s.pollutants))].filter(p => POL_INFO[p]);
  d3.select("#pol").selectAll("button").data(pols).join("button").attr("class", "pill").attr("role", "radio")
    .attr("data-tip", d => POL_TIP[d] || null)
    .html(d => `<b>${d}</b><span>${POL_INFO[d]}</span>`)
    .on("click", (ev, d) => { S.pol = d; S.type = null; ensureValid(); update(); });

  const chip = d3.select("#stations").selectAll("div.chip").data(META.stations).join("div").attr("class", "chip")
    .style("--c", d => STATION_COLORS[d.id]).attr("tabindex", 0)
    .on("click", (ev, d) => {
      if (!d.pollutants.includes(S.pol)) return;
      S.compare = S.compare.includes(d.id) ? S.compare.filter(x => x !== d.id) : [...S.compare, d.id];
      update();
    });
  chip.append("span").attr("class", "dot").style("background", d => STATION_COLORS[d.id]);
  const txt = chip.append("span");
  txt.append("span").attr("class", "nm").text(d => STATION_LABEL[d.id]);
  txt.append("span").attr("class", "tp").text(d => ` · ${d.type}`);
  chip.append("button").attr("class", "focus").attr("type", "button").attr("aria-label", "Make focus station").attr("data-tip", TIP.focus).text("◎")
    .on("click", (ev, d) => {
      ev.stopPropagation(); if (!d.pollutants.includes(S.pol)) return;
      S.station = d.id; S.type = null; if (!S.compare.includes(d.id)) S.compare.push(d.id); update();
    });

  d3.select("#showCal").on("change", e => { S.showCal = e.target.checked; update(); });
  d3.select("#k").on("change", e => { S.k = +e.target.value; S.type = null; update(); });
  d3.selectAll("#calmode button").on("click", function () { S.mode = this.dataset.mode; update(); });
  d3.selectAll("#heatmode button").on("click", function () { S.heat = this.dataset.heat; update(); });
  d3.selectAll(".seg.scale").each(function () {
    const key = this.dataset.key;
    d3.select(this).selectAll("button").on("click", function () { S[key] = this.dataset.v; update(); })
      .attr("data-tip", function () { return this.dataset.v === "log" ? TIP.log : "Linear scale: equal steps add the same amount. Extreme values can flatten ordinary ones."; });
  });
  d3.select("#reset").on("click", () => { S.range = null; S.day = null; S.type = null; update(); });
  d3.select("#copy").on("click", async () => {
    writeHash();
    try { await navigator.clipboard.writeText(location.href); d3.select("#copy").text("Copied!").classed("done", true); }
    catch { d3.select("#copy").text("Copy the address bar"); }
    clearTimeout(copyTimer);
    copyTimer = setTimeout(() => d3.select("#copy").text("Copy link to this view").classed("done", false), 2000);
  });

  const y0 = +META.start.slice(0, 4), end = new Date(parseISO(META.end).getTime() + DAY);
  PRESETS = [
    { label: "Whole period", r: null },
    { label: `Year ${y0}`, r: [Date.UTC(y0, 0, 1), Date.UTC(y0 + 1, 0, 1)] },
    { label: `Year ${y0 + 1}`, r: [Date.UTC(y0 + 1, 0, 1), +end] },
    { label: `Summer ${y0}`, r: [Date.UTC(y0, 5, 1), Date.UTC(y0, 8, 1)] },
    { label: `Winter ${y0}/${String(y0 + 1).slice(2)}`, r: [Date.UTC(y0, 11, 1), Date.UTC(y0 + 1, 2, 1)] },
    { label: `Summer ${y0 + 1}`, r: [Date.UTC(y0 + 1, 5, 1), Date.UTC(y0 + 1, 8, 1)] },
  ];
  d3.select("#presets").selectAll("button").data(PRESETS).join("button").attr("type", "button").text(d => d.label)
    .on("click", (ev, d) => { S.range = d.r ? d.r.map(t => new Date(t)) : null; update(); });
}
let PRESETS = [], copyTimer;
function ensureValid() {
  if (!stationMeta(S.station)) S.station = "beer-sheva";
  if (!META.stations.some(s => s.pollutants.includes(S.pol))) S.pol = "NO2";
  if (!hasPol(S.station, S.pol)) {
    // prefer a compared station that measures the pollutant, otherwise the first one that does
    const alt = S.compare.find(id => stationMeta(id) && hasPol(id, S.pol)) || META.stations.find(s => s.pollutants.includes(S.pol)).id;
    S.station = alt;
  }
  S.compare = S.compare.filter(id => stationMeta(id));
  if (!TYPE_POLS.includes(S.pol)) { S.mode = "conc"; S.type = null; }
  if (!S.compare.includes(S.station)) S.compare.push(S.station);
}
function syncControls() {
  d3.select("#pol").selectAll("button").classed("on", d => d === S.pol).attr("aria-checked", d => d === S.pol);
  d3.select("#stations").selectAll("div.chip")
    .classed("on", d => S.compare.includes(d.id) && d.pollutants.includes(S.pol))
    .classed("active", d => d.id === S.station)
    .classed("off", d => !d.pollutants.includes(S.pol))
    .attr("aria-label", d => `${STATION_LABEL[d.id]}: measures ${d.pollutants.filter(p => POL_INFO[p]).join(", ")}`);
  d3.select("#stations").selectAll("div.chip").select(".tp")
    .text(d => (d.pollutants.includes(S.pol) ? ` · ${d.type}` : ` · no ${S.pol} here`))
    .attr("data-tip", d => (d.pollutants.includes(S.pol) ? TYPE_TIP[d.type] || null : TIP.noPol));
  d3.select("#deep-station").html(`<span class="focus-mark" style="--c:${STATION_COLORS[S.station]}">◎</span> ${STATION_LABEL[S.station]}`)
    .style("--c", STATION_COLORS[S.station]);
  d3.select("#zone-deep").style("--c", STATION_COLORS[S.station]);
  d3.select("#deep-sub").text(`Panels 3–6 show only the focus station (${STATION_LABEL[S.station]}, ${stationMeta(S.station).type}) for ${S.pol}. ` +
    `Change it with ◎ in the bar above or by clicking a card in panel 2.`);
  d3.select("#k").property("value", S.k);
  d3.selectAll("#calmode button").classed("on", function () { return this.dataset.mode === S.mode; });
  // without day types (SO2) the related controls stay visible but disabled
  const noTypes = !TYPE_POLS.includes(S.pol);
  d3.select("#calmode button[data-mode=types]").property("disabled", noTypes);
  d3.select("#typesTip").attr("data-tip", noTypes ? "Day types are computed for NO2, O3, PM10 and PM2.5 only." : null);
  d3.select("#k").property("disabled", noTypes);
  d3.selectAll("#p-types .seg.scale button").property("disabled", noTypes);
  d3.select("#types-howto").style("display", noTypes ? "none" : null);
  // the same in panel 6 when the focus station has no temperature sensor
  const noTemp = !hasPol(S.station, "Temp");
  d3.selectAll("#p-weather .seg.scale button").property("disabled", noTemp);
  d3.select("#wx-howto").style("display", noTemp ? "none" : null);
  d3.selectAll("#heatmode button").classed("on", function () { return this.dataset.heat === S.heat; });
  d3.selectAll(".seg.scale").each(function () { const key = this.dataset.key; d3.select(this).selectAll("button").classed("on", function () { return this.dataset.v === S[key]; }); });
  d3.selectAll(".station-name").text(`· ${STATION_LABEL[S.station]} · ${S.pol}`);
  const [a, b] = curRange(), nd = Math.round((b - a) / DAY);
  d3.select("#range-readout").html(`<span class="d">${d3.utcFormat("%-d %b %Y")(a)}</span><span class="arrow">→</span>` +
    `<span class="d">${d3.utcFormat("%-d %b %Y")(new Date(b - DAY))}</span><span class="n">${nd} days</span>`);
  d3.select("#presets").selectAll("button").classed("on", d => (d.r == null ? S.range == null : S.range && +S.range[0] === d.r[0] && +S.range[1] === d.r[1]));
}

/** The calibration switch only matters where the export kept values at calibration hours; otherwise it is disabled. */
async function syncCalSwitch() {
  const ids = [...new Set([S.station, ...S.compare])].filter(id => hasPol(id, S.pol)), cal = META.flags.indexOf("calibration");
  const has = (h) => h && h.f.some((f, i) => f === cal && h.v[i] != null);
  const any = (await Promise.all(ids.map(id => getJSON(hourlyURL(id, S.pol))))).some(has);
  let elsewhere = false;
  if (!any) elsewhere = (await Promise.all(META.stations.filter(s => s.pollutants.includes(S.pol)).map(s => getJSON(hourlyURL(s.id, S.pol))))).some(has);
  d3.select("#showCal").property("disabled", !any).property("checked", any && S.showCal);
  d3.select("#calSwitch").classed("disabled", !any);
  d3.select("#calNote").text(any ? "" : `(none for ${S.pol}${elsewhere ? " at these stations" : ""})`);
}

// ---------------------------------------------------------------- KPIs for the current selection
async function drawKPIs() {
  const [a, b] = curRange(), h = await getJSON(hourlyURL(S.station, S.pol));
  const rows = sliceHourly(h, +a, +b), ok = rows.filter(r => r.f === "ok");
  const daily = DAILY.filter(d => d.station_id === S.station && d.pollutant === S.pol && d.date >= a && d.date < b && d.mean != null);
  const thr = META.thresholds[S.pol], top = d3.greatest(ok, r => r.v);
  const peakHour = d3.greatest(d3.rollups(ok, v => d3.median(v, r => r.v), r => new Date(r.t).getUTCHours()), d => d[1]);
  const k = [
    { tag: "Focus", v: STATION_LABEL[S.station], l: `${S.pol} · ${POL_INFO[S.pol] || ""}` },
    { v: ok.length ? d3.median(ok, r => r.v).toFixed(1) : "–", u: unit(S.pol), l: `median hour in period ${info(TIP.median)}` },
    { v: peakHour ? String(peakHour[0]).padStart(2, "0") + ":00" : "–", l: "hour with the highest median" },
    { v: top ? top.v.toFixed(0) : "–", u: unit(S.pol), l: top ? `highest hour · ${d3.utcFormat("%-d %b %Y")(new Date(top.t))}` : "highest hour" },
    thr ? { v: daily.filter(d => d.mean > thr).length, u: `of ${daily.length}`, l: `days above ${thr} (24h standard) ${info(TIP.scale(S.pol))}` }
        : { v: daily.length, l: "days with a valid daily mean" },
    { v: rows.length ? (100 * ok.length / rows.length).toFixed(0) + "%" : "–", l: "valid hours" },
  ];
  const uHtml = u => (u === "µg/m³" ? `<small><span class="term" data-tip="${esc(TIP.unit)}">${u}</span></small>` : `<small>${u}</small>`);
  d3.select("#kpis").selectAll("div.kpi").data(k).join("div").attr("class", d => "kpi" + (d.tag ? " focus" : ""))
    .style("--c", d => (d.tag ? STATION_COLORS[S.station] : null))
    .html(d => `${d.tag ? `<div class="tag">${d.tag}</div>` : ""}<div class="v">${d.v}${d.u ? uHtml(d.u) : ""}</div><div class="l">${d.l}</div>`);
}

// ---------------------------------------------------------------- 1. period: aligned rows + brush + crosshair
let brush, brushG, xTime;
const SCALE_KEYS = { scTl: "tl", scTypes: "ty", scWx: "wx" };
/** y scale for concentrations: linear from 0, or symmetric log (log1p-like, safe for zeros). */
function concScale(mode, max, range) {
  return mode === "log" ? d3.scaleSymlog().constant(1).domain([0, Math.max(1, max)]).range(range)
                        : d3.scaleLinear().domain([0, Math.max(1, max)]).range(range);
}
const LOG_TICKS = [0, 1, 3, 10, 30, 100, 300, 1000, 3000];
/** Drop tick values that would sit closer than minPx to the previous one (keeps labels readable). */
function thin(values, scale, minPx = 12) { const out = []; for (const v of values) if (!out.length || Math.abs(scale(v) - scale(out[out.length - 1])) >= minPx) out.push(v); return out; }
/** Magenta "Selected: ..." tag centred on x, kept between lo and hi (same style in panels 1 and 4). */
function dayTag(g, x, y, lo, hi) {
  const bg = g.append("rect").attr("rx", 4).attr("fill", SEL), tx = g.append("text").style("fill", "#fff").attr("font-weight", 600).attr("y", y)
    .style("font-size", "10.5px").text(`Selected: ${d3.utcFormat("%-d %b %Y")(parseISO(S.day))}`);
  const tw = tx.node().getComputedTextLength(), lx = Math.min(Math.max(x - tw / 2, lo + 5), hi - tw - 5);
  tx.attr("x", lx); bg.attr("x", lx - 5).attr("y", y - 11).attr("width", tw + 10).attr("height", 15);
}
const fmtV = v => (v >= 100 || Number.isInteger(v) ? d3.format(",.0f")(v) : d3.format(".1f")(v));
async function drawTimeline() {
  const svg = d3.select("#timeline");
  const W = svg.node().clientWidth, stations = S.compare.filter(id => hasPol(id, S.pol)).sort(byGeo);
  const isLog = S.scTl === "log", thr = META.thresholds[S.pol];
  const rowH = 54, gap = isLog ? 18 : 12, M = { l: 132, r: 14, t: 34, b: 26 };
  const H = M.t + stations.length * (rowH + gap) - gap + M.b;
  svg.attr("height", Math.max(H, 80)).selectAll("*").remove();
  if (!stations.length) { svg.append("text").attr("x", W / 2).attr("y", 40).attr("text-anchor", "middle").style("fill", "#64748b").text("Select at least one station that measures this pollutant."); return; }
  xTime = d3.scaleUtc().domain(fullRange()).range([M.l, W - M.r]);
  const byStation = d3.group(DAILY.filter(d => d.pollutant === S.pol && stations.includes(d.station_id)), d => d.station_id);
  const ymax = d3.max(stations, id => d3.max(byStation.get(id) || [], d => d.mean)) || 1;
  const showThr = thr && thr <= ymax * 1.04;   // the standard is drawn whenever it is inside the scale
  const yOf = i => concScale(S.scTl, ymax * 1.04, [M.t + i * (rowH + gap) + rowH, M.t + i * (rowH + gap)]);
  // three clean ticks: 0 / threshold or middle / max
  const y0 = yOf(0);
  // three clean labels per row: 0, a middle value (the 24h standard when there is room for it) and the maximum
  const top = +d3.format(".2r")(ymax), far = v => Math.abs(y0(v) - y0(0)) >= 14 && Math.abs(y0(top) - y0(v)) >= 14;
  const logMids = LOG_TICKS.filter(v => v > 0 && v < top && far(v));
  let mid = thr && thr < top && far(thr) ? thr : isLog ? logMids[Math.floor(logMids.length / 2)] : +d3.format(".1r")(top / 2);
  const ticks = [...new Set([0, mid, top].filter(v => v != null))];   // the tick label at the standard is left out when there is no room
  d3.select("#tl-note").html(`${stations.length} station(s), one row each, on the same time axis and the same ${isLog ? `<span class="term" data-tip="${esc(TIP.log)}">log</span>` : "linear"} y-scale (daily mean, <span class="term" data-tip="${esc(TIP.unit)}">${unit(S.pol)}</span>)` +
    `${showThr ? ` · dashed line = <span class="term" data-tip="${esc(TIP.scale(S.pol))}">24h IL standard (${thr})</span>` : ""} · a broken line on a light grey background = no valid daily mean.` +
    `${!isLog && S.pol.startsWith("PM") ? " Dust days dwarf ordinary days: switch to Log to see both." : ""}`);
  const line = d3.line().defined(d => d.mean != null).x(d => xTime(d.date)).y(d => d.y);
  stations.forEach((id, i) => {
    const y = yOf(i), rt = M.t + i * (rowH + gap), g = svg.append("g").attr("class", "row");
    g.append("rect").attr("x", M.l).attr("y", rt).attr("width", W - M.l - M.r).attr("height", rowH).attr("fill", "#fafbfd").attr("stroke", "#eef2f7");
    const data = fillDays(byStation.get(id) || []);
    // no-data runs as a light grey band
    let run = null;
    data.forEach((d, j) => {
      if (d.mean == null && run == null) run = j;
      if ((d.mean != null || j === data.length - 1) && run != null) {
        const end = d.mean != null ? j : j + 1;
        g.append("rect").attr("class", "nodata").attr("x", xTime(data[run].date)).attr("y", rt + 1)
          .attr("width", Math.max(1, xTime(new Date(+data[run].date + (end - run) * DAY)) - xTime(data[run].date))).attr("height", rowH - 2);
        run = null;
      }
    });
    ticks.forEach(v => {
      g.append("line").attr("x1", M.l).attr("x2", W - M.r).attr("y1", y(v)).attr("y2", y(v)).attr("stroke", "#e5e9f0");
      g.append("text").attr("x", M.l - 4).attr("y", y(v)).attr("dy", ".32em").attr("text-anchor", "end").attr("font-size", 9).style("fill", "#94a3b8").text(fmtV(v));
    });
    g.append("path").datum(data.map(d => ({ ...d, y: d.mean != null ? y(Math.max(0, d.mean)) : null }))).attr("fill", "none")
      .attr("stroke", STATION_COLORS[id]).attr("stroke-width", id === S.station ? 1.6 : 1.2).attr("d", line);
    if (showThr) g.append("line").attr("class", "std").attr("x1", M.l).attr("x2", W - M.r).attr("y1", y(thr)).attr("y2", y(thr));
    g.append("text").attr("x", 4).attr("y", rt + 16).style("fill", STATION_COLORS[id]).attr("font-weight", id === S.station ? 800 : 600).attr("font-size", 12)
      .text((id === S.station ? "◎ " : "") + STATION_LABEL[id]);
    g.append("text").attr("class", "rowval").attr("data-id", id).attr("x", 4).attr("y", rt + 33).attr("font-size", 11).text("");
  });
  if (showThr) svg.append("text").attr("x", W - M.r - 4).attr("y", 10).attr("text-anchor", "end").style("fill", "#6b6b70").attr("font-size", 10).text(`- - - daily value ${thr} (24h IL standard)`);
  const bottom = M.t + stations.length * (rowH + gap) - gap;
  svg.append("g").attr("class", "axis").attr("transform", `translate(0,${bottom})`).call(d3.axisBottom(xTime).ticks(W / 90).tickFormat(fmtAxis));
  if (S.day) {
    const xd = xTime(parseISO(S.day)), sg = svg.append("g").attr("class", "selday");
    sg.append("line").attr("x1", xd).attr("x2", xd).attr("y1", M.t - 3).attr("y2", bottom).attr("stroke", SEL).attr("stroke-width", 1.8);
    dayTag(sg, xd, M.t - 8, M.l, W - M.r);
  }
  // brush across all rows
  brush = d3.brushX().extent([[M.l, M.t], [W - M.r, bottom]]).on("end", ev => {
    if (!ev.sourceEvent) return;
    if (!ev.selection) { S.range = null; update(); return; }
    const [a, b] = ev.selection.map(xTime.invert);
    S.range = [d3.utcDay.floor(a), d3.utcDay.ceil(b)];
    update();
  });
  brushG = svg.append("g").attr("class", "brush").call(brush);
  brushG.selectAll(".handle").attr("fill", "none");
  const midY = (M.t + bottom) / 2;
  const hb = brushG.selectAll(".handle-bar").data([{ type: "w" }, { type: "e" }]).join("rect").attr("class", "handle-bar")
    .attr("width", 8).attr("height", 34).attr("rx", 4).attr("y", midY - 17).style("pointer-events", "none");
  const placeHandles = sel => hb.attr("display", sel ? null : "none").attr("x", d => (sel ? (d.type === "w" ? sel[0] : sel[1]) - 4 : 0));
  brush.on("brush.handles", ev => placeHandles(ev.selection));
  if (S.range) brushG.call(brush.move, S.range.map(xTime));
  placeHandles(S.range ? S.range.map(xTime) : null);
  // crosshair: one dashed line through all rows + each station's value next to its name
  const cross = svg.append("g").attr("class", "cross").style("pointer-events", "none").attr("display", "none");
  cross.append("line").attr("y1", M.t - 2).attr("y2", bottom).attr("stroke", "#0f172a").attr("stroke-dasharray", "3 3").attr("stroke-width", 1);
  const cl = cross.append("g"); cl.append("rect").attr("rx", 4).attr("fill", "#0f172a"); cl.append("text").style("fill", "#fff").attr("font-size", 10.5).attr("font-weight", 600);
  const lookup = new Map(stations.map(id => [id, new Map((byStation.get(id) || []).map(d => [fmtISO(d.date), d.mean]))]));
  svg.on("mousemove.cross", ev => {
    const [mx, my] = d3.pointer(ev);
    if (mx < M.l || mx > W - M.r || my < M.t - 4 || my > bottom) { cross.attr("display", "none"); svg.selectAll(".rowval").text(""); return; }
    const day = d3.utcDay.floor(xTime.invert(mx)), key = fmtISO(day), xx = xTime(day);
    cross.attr("display", null).select("line").attr("x1", xx).attr("x2", xx);
    const t = cl.select("text").text(d3.utcFormat("%a %-d %b %Y")(day));
    const tw = t.node().getComputedTextLength(), lx = Math.min(Math.max(xx - tw / 2, M.l), W - M.r - tw);
    t.attr("x", lx).attr("y", M.t - 5); cl.select("rect").attr("x", lx - 5).attr("y", M.t - 16).attr("width", tw + 10).attr("height", 15);
    svg.selectAll(".rowval").text(function () { const v = lookup.get(this.dataset.id).get(key); return v == null ? "no data" : `${fmtV(v)} ${unit(S.pol)}`; })
      .style("fill", function () { return lookup.get(this.dataset.id).get(key) == null ? "#94a3b8" : "#0f172a"; });
  }).on("mouseleave.cross", () => { cross.attr("display", "none"); svg.selectAll(".rowval").text(""); });
  svg.on("dblclick", () => { S.range = null; update(); });
}
function fillDays(rows) {
  const m = new Map(rows.map(r => [+r.date, r]));
  return d3.utcDays(...fullRange()).map(d => m.get(+d) || { date: d, mean: null });
}

// ---------------------------------------------------------------- 3. calendar
async function drawCalendar() {
  const svg = d3.select("#calendar"), W = svg.node().clientWidth;
  const rows = DAILY.filter(d => d.station_id === S.station && d.pollutant === S.pol);
  const byDay = new Map(rows.map(r => [fmtISO(r.date), r]));
  const cl = await getClusters(), kk = cl && cl.k[S.k], TCOL = kk ? typeColors(kk.types.length) : [];
  const years = d3.range(+META.start.slice(0, 4), +META.end.slice(0, 4) + 1);
  const cell = Math.max(8, Math.min(16, Math.floor((W - 80) / 54))), M = { l: 74, t: 18 };
  const yearH = cell * 7 + 26;
  svg.attr("height", M.t + years.length * yearH).selectAll("*").remove();
  const color = colorScale(rows.map(r => r.mean));
  const thr = META.thresholds[S.pol];
  const [ra, rb] = curRange();

  const typesOn = S.mode === "types" && kk, above = r => thr && r && r.mean > thr;
  let note = "";
  if (S.mode === "types" && !kk) note = "Day types are not available for this station and pollutant.";
  else if (S.mode === "types") note = `Each day coloured by its day type (panel 5): light green = low types, dark blue = high types. White with a thin grey border = too few valid hours to classify.`;
  else note = `One square per day. Colour = daily mean; faded squares are outside the selected period.`;
  d3.select("#cal-note").text(note);
  const lg = d3.select("#cal-legend").html("");
  const stdKey = () => {
    if (thr) lg.append("span").html(`<i class="sw" style="background:#fff;border:1.5px solid #000"></i>above ${thr} (24h IL standard)`);
    if (S.day) lg.append("span").html(`<i class="sw" style="background:#fff;outline:2px solid ${SEL}"></i>selected day`);
  };
  if (S.mode === "types" && kk) { kk.types.forEach((t, i) => lg.append("span").html(`<i class="sw" style="background:${TCOL[i]}"></i>Type ${i + 1} (${t.n} days)`));
    lg.append("span").html(`<i class="sw" style="background:#fff;border:1px solid #ddd"></i>not classified`); stdKey(); }
  else {
    const ticks = color.ticks(5);
    lg.append("span").text("daily mean");
    ticks.forEach(v => lg.append("span").html(`<i class="sw" style="background:${color(v)}"></i>${v}`));
    lg.append("span").html(`<i class="sw" style="background:${color(color.domain()[1])}"></i>${color.domain()[1].toFixed(0)}+ ${unit(S.pol)}`);
    stdKey();
    lg.append("span").html(`<i class="sw" style="background:#fff;border:1px solid #ddd"></i>not enough valid hours`);
  }

  years.forEach((yr, yi) => {
    const g = svg.append("g").attr("transform", `translate(${M.l},${M.t + yi * yearH})`);
    g.append("text").attr("x", -70).attr("y", cell * 3.5 + 4).attr("font-weight", 600).attr("font-size", 13).text(yr);
    ["S", "M", "T", "W", "T", "F", "S"].forEach((l, i) => g.append("text").attr("x", -8).attr("y", i * cell + cell * .75).attr("text-anchor", "end").style("fill", "#6b6b70").attr("font-size", 9).text(l));
    const days = d3.utcDays(new Date(Date.UTC(yr, 0, 1)), new Date(Date.UTC(yr + 1, 0, 1))).filter(d => d >= parseISO(META.start) && d <= parseISO(META.end));
    g.selectAll("text.m").data(d3.utcMonths(new Date(Date.UTC(yr, 0, 1)), new Date(Date.UTC(yr + 1, 0, 1)))).join("text").attr("class", "m")
      .attr("x", d => d3.utcSunday.count(d3.utcYear(d), d) * cell).attr("y", -4).style("fill", "#6b6b70").attr("font-size", 10).text(d3.utcFormat("%b"));
    g.selectAll("rect").data(days).join("rect")
      .attr("x", d => d3.utcSunday.count(d3.utcYear(d), d) * cell).attr("y", d => d.getUTCDay() * cell)
      .attr("width", cell - 1.5).attr("height", cell - 1.5).attr("rx", 2)
      .attr("fill", d => {
        const key = fmtISO(d), r = byDay.get(key);
        if (S.mode === "types" && kk) { const c = kk.labels[key]; return c == null ? "#fff" : TCOL[c]; }
        return r && r.mean != null ? color(r.mean) : "#fff";
      })
      .attr("stroke", d => {
        const key = fmtISO(d), r = byDay.get(key);
        if (above(r)) return "#000";
        if (typesOn) return kk.labels[key] == null ? "#d4d4d8" : "none";
        return !(r && r.mean != null) ? "#ddd" : "none";
      })
      .attr("stroke-width", d => (above(byDay.get(fmtISO(d))) ? 1.5 : 1))
      .attr("opacity", d => {
        const inRange = d >= ra && d < rb;
        if (S.mode === "types" && kk && S.type != null) return kk.labels[fmtISO(d)] === S.type ? 1 : .15;
        return inRange ? 1 : .25;
      })
      .style("cursor", "pointer")
      .on("mousemove", (ev, d) => {
        const key = fmtISO(d), r = byDay.get(key);
        const t = kk && kk.labels[key] != null ? `<br>day type ${kk.labels[key] + 1}` : "";
        showTip(ev, `<b>${fmtDate(d)}</b><br>daily mean: ${r && r.mean != null ? r.mean.toFixed(1) + " " + unit(S.pol) : "not enough valid hours"}` +
          (r && r.max != null ? `<br>highest hour: ${r.max.toFixed(1)}` : "") + (r ? `<br>valid hours: ${r.n_hours}` : "") + t);
      })
      .on("mouseleave", hideTip)
      .on("click", (ev, d) => { const key = fmtISO(d); S.day = S.day === key ? null : key; update(); });
    // selected day: magenta frame outside the square, with a thin white gap, so a black outline underneath stays visible
    const sd = S.day && days.find(d => fmtISO(d) === S.day);
    if (sd) {
      const sx = d3.utcSunday.count(d3.utcYear(sd), sd) * cell, sy = sd.getUTCDay() * cell, frame = (off, col, w) => g.append("rect").attr("class", "selday")
        .attr("x", sx - off).attr("y", sy - off).attr("width", cell - 1.5 + 2 * off).attr("height", cell - 1.5 + 2 * off).attr("rx", 3)
        .attr("fill", "none").attr("stroke", col).attr("stroke-width", w).style("pointer-events", "none");
      frame(1.6, "#fff", 1.8); frame(3.4, SEL, 2.5);
    }
  });
}

// ---------------------------------------------------------------- 4. hour x month (medians) or hour x day heatmap (canvas)
const HEAT_FILL = { calibration: "#deebf7", bad: "#ececec" };
async function drawHeat() {
  const wrap = document.querySelector("#p-heat .canvaswrap"), W = wrap.clientWidth;
  const M = { l: 40, r: 78, t: 28, b: 50 }, H = 352;   // the top margin holds the "Selected" tag
  const canvas = d3.select("#heat"), axes = d3.select("#heat-axes");
  axes.attr("height", H).selectAll("*").remove();
  d3.select("#heat-legend").html("");
  const h = await getJSON(hourlyURL(S.station, S.pol));
  if (!h) { d3.select("#heat-note").text("no data"); return; }
  const [a, b] = curRange(), byMonth = S.heat !== "day";
  const rows = sliceHourly(h, +a, +b), pw = W - M.l - M.r, ph = H - M.t - M.b, ch = ph / 24;
  const dpr = devicePixelRatio || 1;
  canvas.attr("width", W * dpr).attr("height", H * dpr).style("width", W + "px").style("height", H + "px");
  const ctx = canvas.node().getContext("2d"); ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, H);
  const all = sliceHourly(h, ...fullRange().map(Number));
  const okShare = (100 * rows.filter(r => r.f === "ok").length / Math.max(1, rows.length)).toFixed(0);

  // columns: one per month or one per day; each cell gets a fill and a tooltip
  let nCols, cells, color, scaleNote;
  if (byMonth) {
    const months = d3.utcMonths(d3.utcMonth.floor(a), b), grouped = monthHourCells(rows);
    nCols = months.length;
    color = colorScale([...monthHourCells(all).values()].map(c => c.median));
    scaleNote = "98th percentile of this station's monthly medians";
    cells = months.map(m => d3.range(24).map(hr => {
      const c = grouped.get(+m + hr * HOUR); if (!c) return null;
      const fill = c.median != null ? color(Math.max(0, c.median)) : c.cal ? HEAT_FILL.calibration : c.bad ? HEAT_FILL.bad : null;
      return { fill, tip: `<b>${d3.utcFormat("%B %Y")(m)}</b> ${hourSpan(hr)}<br>` + (c.median != null
        ? `median ${fmtV(c.median)} ${unit(S.pol)}<br>${c.n} valid hour${c.n === 1 ? "" : "s"} of ${c.total}`
        : `${c.cal ? "daily calibration hour" : c.bad ? "no valid hours" : "no data"} (0 valid hours of ${c.total})`) };
    }));
  } else {
    nCols = Math.round((b - a) / DAY);
    color = colorScale(all.filter(r => r.f === "ok").map(r => r.v));
    scaleNote = "98th percentile of this station; higher hours share the darkest colour";
    cells = d3.range(nCols).map(() => Array(24).fill(null));
    for (const r of rows) {
      const di = Math.floor((r.t - a) / DAY), hr = new Date(r.t).getUTCHours();
      const fill = usable(r) ? color(Math.max(0, r.v)) : r.f === "calibration" ? HEAT_FILL.calibration : r.f !== "missing" ? HEAT_FILL.bad : null;
      cells[di][hr] = { fill, tip: `<b>${fmtDate(new Date(r.t))}</b> ${hourSpan(hr)}<br>` + (r.v != null ? `${r.v} ${unit(S.pol)}<br>` : "") + FLAG_LABEL[r.f] };
    }
  }
  const cw = pw / nCols, pad = byMonth ? 1 : 0;   // a thin white gap between months
  cells.forEach((col, i) => col.forEach((c, hr) => {
    if (!c || !c.fill) return;
    ctx.fillStyle = c.fill;
    const x0 = M.l + i * cw, y0 = M.t + (23 - hr) * ch;
    ctx.fillRect(x0, y0, byMonth ? cw - pad : Math.min(Math.ceil(cw), M.l + pw - x0), Math.ceil(ch));
  }));

  const yh = d3.scaleLinear().domain([0, 24]).range([M.t + ph, M.t]);
  // guide lines at 06, 12, 18 and parts of the day
  [6, 12, 18].forEach(hr => axes.append("line").attr("class", "hguide").attr("x1", M.l).attr("x2", M.l + pw).attr("y1", yh(hr)).attr("y2", yh(hr)));
  [["night", 0, 6], ["morning", 6, 12], ["afternoon", 12, 18], ["evening", 18, 24]].forEach(([l, s, e]) =>
    axes.append("text").attr("x", M.l + pw + 8).attr("y", (yh(s) + yh(e)) / 2).attr("dy", ".32em").attr("font-size", 10).style("fill", "#94a3b8").text(l));
  const xAxis = axes.append("g").attr("class", "axis").attr("transform", `translate(0,${M.t + ph})`);
  if (byMonth) {
    const months = d3.utcMonths(d3.utcMonth.floor(a), b), step = Math.ceil(30 / cw);
    xAxis.append("path").attr("d", `M${M.l},0H${M.l + pw}`).attr("fill", "none");
    months.forEach((m, i) => {
      const cx = M.l + (i + .5) * cw;
      if (i % step === 0) xAxis.append("text").attr("x", cx).attr("y", 14).attr("text-anchor", "middle").style("font-size", "10px").text(d3.utcFormat("%b")(m));
      if (i === 0 || m.getUTCMonth() === 0) xAxis.append("text").attr("x", cx).attr("y", 26).attr("text-anchor", "middle").style("font-size", "10px").attr("font-weight", 700).text(m.getUTCFullYear());
    });
  } else {
    const x = d3.scaleUtc().domain([a, b]).range([M.l, M.l + pw]);
    xAxis.call(d3.axisBottom(x).ticks(W / 90).tickFormat(fmtAxis));
    const d = S.day && parseISO(S.day);
    // a hollow magenta frame just outside the column with a thin white halo around it; thinner in long periods, so it hides less
    if (d && d >= a && d < b) {
      const sg = axes.append("g").attr("class", "selday").style("pointer-events", "none"), bw = nCols > 180 ? 1.3 : 2.2, halo = nCols > 180 ? 1.2 : 1.8;
      const frame = (off, col, w) => sg.append("rect").attr("x", x(d) - off).attr("y", M.t - off).attr("width", cw + 2 * off).attr("height", ph + 2 * off)
        .attr("fill", "none").attr("stroke", col).attr("stroke-width", w);
      frame(bw + halo / 2, "#fff", halo); frame(bw / 2, SEL, bw);
      if (cw >= 5) frame(-.5, "#fff", 1);   // white line inside the frame too, only where the column is wide enough to keep its content
      dayTag(sg, x(d) + cw / 2, M.t - 10, M.l, M.l + pw);
      d3.select("#heat-legend").append("span").html(`<i class="sw" style="background:#fff;outline:2px solid ${SEL}"></i>selected day`);
    }
  }
  axes.append("g").attr("class", "axis").attr("transform", `translate(${M.l},0)`).call(d3.axisLeft(yh).tickValues([0, 6, 12, 18]).tickFormat(d => String(d).padStart(2, "0") + ":00"));
  if (!cells.some(c => c.some(q => q && q.fill))) axes.append("text").attr("class", "nodata-msg").attr("x", M.l + pw / 2).attr("y", M.t + ph / 2 - 8).attr("text-anchor", "middle").text("No data in selected period");
  // legend
  const hi = color.domain()[1], lg = axes.append("g").attr("transform", `translate(${M.l},${H - 4})`), lw = Math.min(200, pw / 3);
  d3.range(0, lw, 2).forEach(px => lg.append("rect").attr("x", px).attr("y", -6).attr("width", 2.5).attr("height", 6).attr("fill", color(px / lw * hi)));
  lg.append("text").attr("x", lw + 12).attr("y", 0).style("fill", "#6b6b70").text(`light = 0, dark = ${hi.toFixed(0)}+ ${unit(S.pol)} (${scaleNote})`);
  const key = `Light blue = calibration hour${S.showCal ? " (values shown)" : ""}, grey = invalid / down, white = no data.`;
  // by month most gaps disappear inside the median, so only the colours that really appear are explained
  const seen = f => cells.some(c => c.some(q => q && q.fill === f)), blank = cells.some(c => c.some(q => !q || !q.fill));
  const mKey = [seen(HEAT_FILL.calibration) && "light blue = calibration hour", seen(HEAT_FILL.bad) && "grey = no valid hours", blank && "white = no data"].filter(Boolean).join(", ");
  d3.select("#heat-note").text(byMonth ? `One column per month, one row per hour; colour = median of that hour in that month (${okShare}% of hours valid).${mKey ? ` ${mKey[0].toUpperCase()}${mKey.slice(1)}.` : ""}`
    : `One column per day, one row per hour (${nCols} days, ${okShare}% valid). ${key}`);
  d3.select("#heat-howto").text(byMonth ? "Hover a cell for the median and the number of valid hours · switch to By day to see and select single days."
    : "Hover a cell for the hourly value and its status (valid / invalid); its hour row and day column light up · click a column to select that day.");

  // hover: highlight the hour row and the column
  const hl = axes.append("g").style("pointer-events", "none").attr("display", "none");
  const hRow = hl.append("rect").attr("class", "hl"), hCol = hl.append("rect").attr("class", "hl"), hCell = hl.append("rect").attr("fill", "none").attr("stroke", "#0f172a").attr("stroke-width", 1.2);
  axes.append("rect").attr("class", "hit").attr("x", M.l).attr("y", M.t).attr("width", pw).attr("height", ph).attr("fill", "transparent").style("cursor", byMonth ? "default" : "pointer")
    .on("mousemove", ev => {
      const [mx, my] = d3.pointer(ev), i = Math.floor((mx - M.l) / cw), hr = 23 - Math.floor((my - M.t) / ch), c = cells[i] && cells[i][hr];
      if (!c) { hl.attr("display", "none"); return hideTip(); }
      const cx = M.l + i * cw, cy = M.t + (23 - hr) * ch;
      hl.attr("display", null);
      hRow.attr("x", M.l).attr("y", cy).attr("width", pw).attr("height", ch);
      hCol.attr("x", cx).attr("y", M.t).attr("width", Math.max(cw - pad, 1.5)).attr("height", ph);
      hCell.attr("x", cx).attr("y", cy).attr("width", Math.max(cw - pad, 1.5)).attr("height", ch);
      showTip(ev, c.tip);
    })
    .on("mouseleave", () => { hl.attr("display", "none"); hideTip(); })
    .on("click", ev => { if (byMonth) return; const di = Math.min(nCols - 1, Math.floor((d3.pointer(ev)[0] - M.l) / cw)); S.day = fmtISO(new Date(+a + di * DAY)); update(); });
}
const hourSpan = hr => `${String(hr).padStart(2, "0")}:00–${String(hr + 1).padStart(2, "0")}:00`;
/** Group hourly rows into month x hour cells (key = month start + hour) with the median of the usable hours. */
function monthHourCells(rows) {
  const g = new Map();
  for (const r of rows) {
    const d = new Date(r.t), key = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1) + d.getUTCHours() * HOUR;
    let c = g.get(key); if (!c) g.set(key, c = { v: [], total: 0, nCal: 0, nBad: 0 });
    c.total++;
    if (usable(r)) c.v.push(r.v); else if (r.f === "calibration") c.nCal++; else if (r.f !== "missing") c.nBad++;
  }
  for (const c of g.values()) { c.n = c.v.length; c.median = c.n ? d3.median(c.v) : null; c.cal = c.nCal > 0 && c.nCal >= c.nBad; c.bad = c.nBad > 0; delete c.v; }
  return g;
}

// ---------------------------------------------------------------- 5. day types
async function drawTypes() {
  const box = d3.select("#types"); box.selectAll("*").remove();
  const cl = await getClusters(), kk = cl && cl.k[S.k];
  if (!kk) { box.style("grid-template-columns", null); box.style("--k", 1); box.append("div").attr("class", "empty").text("Day types are computed for NO2, O3, PM10 and PM2.5 only."); d3.select("#types-note").text(""); return; }
  d3.select("#types-note").text(`k-means splits the ${cl.n_days} days with ≥ 20 valid hours into ${S.k} day types by their 24-hour profile (whole record). Silhouette ${kk.silhouette.toFixed(2)} (1 = clear groups, 0 = overlapping). Fri/Sat would be 29% of a type if spread evenly.`);
  box.style("--k", kk.types.length);
  let dayProfile = null, dayType = null;
  if (S.day) {
    dayType = kk.labels[S.day] ?? null;
    const h = await getJSON(hourlyURL(S.station, S.pol));
    const r = sliceHourly(h, +parseISO(S.day), +parseISO(S.day) + DAY);
    dayProfile = r.map(q => (q.f === "ok" ? q.v : null));
  }
  const ymax = d3.max(kk.types, t => d3.max(t.q75)) * 1.05;
  const isLog = S.scTypes === "log";
  const w = 240, hh = 120, ML = 30;
  const x = d3.scaleLinear().domain([0, 23]).range([ML, w - 6]);
  const y = concScale(S.scTypes, ymax, [hh - 16, 6]).clamp(true);
  const ticks = thin(isLog ? LOG_TICKS.filter(v => v <= ymax) : y.ticks(4), y, 14);
  const cols = typeColors(kk.types.length), tags = typeTags(kk.types), hh00 = i => String(i).padStart(2, "0") + ":00";
  const monthsTxt = m => { const top = d3.range(12).sort((i, j) => m[j] - m[i]).slice(0, 3).filter(i => m[i] > 0); return top.map(i => d3.utcFormat("%b")(new Date(Date.UTC(2025, i, 1)))).join(", "); };
  kk.types.forEach((t, i) => {
    const card = box.append("div").attr("class", "type-card").classed("dim", S.type != null && S.type !== i).classed("sel", S.type === i)
      .on("click", () => { S.type = S.type === i ? null : i; S.mode = "types"; update(); });
    card.append("h3").html(`<span class="swatch" style="background:${cols[i]}"></span>Type ${i + 1}`);
    card.append("div").attr("class", "tagrow").append("span").attr("class", "ttag").text(tags[i].text);
    const svg = card.append("svg").attr("viewBox", `0 0 ${w} ${hh}`).attr("preserveAspectRatio", "xMidYMid meet").style("overflow", "hidden");
    ticks.forEach(v => {
      svg.append("line").attr("x1", ML).attr("x2", w - 6).attr("y1", y(v)).attr("y2", y(v)).attr("stroke", "#e9edf3");
      svg.append("text").attr("x", ML - 4).attr("y", y(v)).attr("dy", ".32em").attr("text-anchor", "end").attr("font-size", 8.5).style("fill", "#94a3b8").text(fmtV(v));
    });
    svg.append("path").attr("d", d3.area().x((d, j) => x(j)).y0((d, j) => y(Math.max(0, t.q25[j]))).y1((d, j) => y(t.q75[j]))(t.median)).attr("fill", cols[i]).attr("opacity", .42);
    svg.append("path").attr("d", d3.line().x((d, j) => x(j)).y(d => y(Math.max(0, d)))(t.median)).attr("fill", "none").attr("stroke", "#475569").attr("stroke-width", 3.2);
    svg.append("path").attr("d", d3.line().x((d, j) => x(j)).y(d => y(Math.max(0, d)))(t.median)).attr("fill", "none").attr("stroke", cols[i]).attr("stroke-width", 1.9);
    if (dayProfile && dayType === i) {
      const dl = d3.line().defined(d => d != null).x((d, j) => x(j)).y(d => y(Math.max(0, d)))(dayProfile);
      svg.append("path").attr("d", dl).attr("fill", "none").attr("stroke", "#fff").attr("stroke-width", 3.6).attr("opacity", .85);
      svg.append("path").attr("class", "dayline").attr("d", dl).attr("fill", "none").attr("stroke", SEL).attr("stroke-width", 2).attr("stroke-dasharray", "5 3");
    }
    [0, 6, 12, 18].forEach(hr => svg.append("text").attr("x", x(hr)).attr("y", hh - 3).attr("text-anchor", "middle").attr("font-size", 8.5).style("fill", "#94a3b8").text(String(hr).padStart(2, "0")));
    card.append("p").text(`${t.n} days · Fri/Sat ${(100 * t.fri_sat).toFixed(0)}% · mostly ${monthsTxt(t.months)}`);
    card.append("p").text(`${tags[i].flat ? "no clear peak" : `peak ${hh00(t.median.indexOf(d3.max(t.median)))}`} · median ${d3.median(t.median).toFixed(0)} ${unit(S.pol)}`);
  });
  // tags have room for two lines (CSS); if one needs more, all of them get its height, so the plots line up
  const tagBoxes = box.selectAll(".ttag"), tagH = Math.ceil(d3.max(tagBoxes.nodes(), n => n.getBoundingClientRect().height));
  tagBoxes.style("height", tagH + "px");
  if (S.type != null && kk.types[S.type]) {
    const row = box.append("div").attr("class", "note selnote").style("grid-column", "1/-1");
    row.append("span").text(`Type ${S.type + 1} selected (${kk.types[S.type].n} days)`);
    row.append("button").attr("type", "button").attr("class", "clear").attr("id", "toCalendar").text("Highlighted in Calendar ↑").on("click", () => {
      if (S.mode !== "types") { S.mode = "types"; update(); }
      const bar = document.querySelector(".selector"), stuck = getComputedStyle(bar).position === "sticky" ? bar.offsetHeight : 0;
      scrollTo({ top: document.querySelector("#p-calendar").getBoundingClientRect().top + scrollY - stuck - 12,
        behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    });
  }
  if (S.day) {
    const over = dayProfile && d3.max(dayProfile) > ymax;
    const row = box.append("div").attr("class", "note selnote").style("grid-column", "1/-1");
    row.append("span").text(dayType != null ? `Selected day ${S.day} (dashed magenta line) vs. its group (Type ${dayType + 1})` +
      (over ? ` · cut at the top: it reaches ${d3.max(dayProfile).toFixed(0)} ${unit(S.pol)}` : "") : `Selected day ${S.day} was not classified (too few valid hours).`);
    row.append("button").attr("type", "button").attr("class", "clear").attr("aria-label", "Clear the selected day").text("Clear").on("click", () => { S.day = null; update(); });
  }
  box.append("div").attr("class", "note").style("grid-column", "1/-1").text(`Shared ${isLog ? "log" : "linear"} y-axis 0–${ymax.toFixed(0)} ${unit(S.pol)}; hours on x. Types are ordered from lowest to highest average level; colour goes from light green to dark blue with the level.`);
}
/** ColorBrewer YlGnBu without its palest yellow, light to dark, so a higher group never looks lighter than a lower one. */
const TYPE_RAMP = ["#c7e9b4", "#7fcdbb", "#41b6c4", "#1d91c0", "#225ea8", "#0c2c84"];
const TYPE_PICK = { 1: [5], 2: [0, 5], 3: [0, 3, 5], 4: [0, 2, 4, 5], 5: [0, 1, 3, 4, 5], 6: [0, 1, 2, 3, 4, 5] };
function typeColors(k) { return TYPE_PICK[k].map(i => TYPE_RAMP[i]); }
/** Short descriptions from each group's own numbers; refined until every group's tag is different. */
function typeTags(types) {
  const n = types.length;
  const LEVELS = { 1: ["typical"], 2: ["low", "high"], 3: ["low", "middle", "high"], 4: ["lowest", "lower", "higher", "highest"],
    5: ["lowest", "lower", "middle", "higher", "highest"], 6: ["lowest", "lower", "mid-low", "mid-high", "higher", "highest"] }[n];
  const band = h => (h >= 5 && h <= 10 ? "morning" : h >= 11 && h <= 15 ? "midday" : h >= 16 && h <= 20 ? "evening" : "night");
  const seasons = { winter: [11, 0, 1], spring: [2, 3, 4], summer: [5, 6, 7], autumn: [8, 9, 10] };
  const ORDER = ["morning", "midday", "evening", "night"];
  const parts = types.map(t => {
    const m = t.median, max = d3.max(m), min = d3.min(m), amp = max - min, rel = amp / (d3.mean(m) || 1), pk = m.indexOf(max);
    // flat only when the whole day stays within 30% of its mean; up to 60% the peak is called slight
    let when, flat = rel < 0.3;
    if (flat) when = "flat day";
    else {
      // a second peak: another part of the day, rises well above the minimum, and a real dip separates it from the main one on both sides
      const dip = (a, b) => { let lo = Infinity; for (let h = a; h !== b; h = (h + 1) % 24) lo = Math.min(lo, m[h]); return lo; };
      const other = d3.range(24).filter(h => band(h) !== band(pk) && Math.min(Math.abs(h - pk), 24 - Math.abs(h - pk)) >= 4 && m[h] - min >= 0.6 * amp &&
        m[h] >= m[(h + 23) % 24] && m[h] >= m[(h + 1) % 24] && Math.max(dip(h, pk), dip(pk, h)) <= m[h] - 0.3 * amp).sort((p, q) => m[q] - m[p]);
      const bs = other.length ? [band(pk), band(other[0])].sort((p, q) => ORDER.indexOf(p) - ORDER.indexOf(q)) : null;
      when = (rel < 0.6 ? "slight " : "") + (bs ? `${bs[0]} + ${bs[1]} peaks` : `${band(pk)} peak`);
    }
    const tot = d3.sum(t.months) || 1;
    const sh = Object.entries(seasons).map(([s, ms]) => [s, d3.sum(ms, i => t.months[i]) / tot]).sort((a, b) => b[1] - a[1]);
    const SO = ["winter", "spring", "summer", "autumn"], i0 = SO.indexOf(sh[0][0]), i1 = SO.indexOf(sh[1][0]);
    const adjacent = (i0 - i1 + 4) % 4 === 1 || (i1 - i0 + 4) % 4 === 1, pair = [sh[0][0], sh[1][0]].sort((p, q) => ((SO.indexOf(p) - SO.indexOf(q) + 4) % 4 === 1 ? 1 : -1));
    const season = sh[0][1] >= 0.45 ? `mostly ${sh[0][0]}` : adjacent && sh[0][1] + sh[1][1] >= 0.7 ? `${pair[0]}–${pair[1]}` : "all year";
    const week = t.fri_sat >= 0.36 ? "often Fri/Sat" : t.fri_sat <= 0.18 ? "work days" : null;
    return { when, flat, season, week };
  });
  return parts.map((p, i) => ({ flat: p.flat, text: [LEVELS[i], p.when, p.season, p.week].filter(Boolean).join(" · ") }));
}

// ---------------------------------------------------------------- 2. profiles (small multiples)
async function drawProfiles() {
  const box = d3.select("#profiles"); box.selectAll("*").remove();
  const stations = S.compare.filter(id => hasPol(id, S.pol)).sort(byGeo);
  if (!stations.length) { box.append("div").attr("class", "empty").text("Select at least one station in the bar above."); return; }
  const [a, b] = curRange();
  const stats = [];
  for (const id of stations) {
    const h = await getJSON(hourlyURL(id, S.pol));
    const rows = sliceHourly(h, +a, +b).filter(usable);
    const by = d3.range(24).map(hr => rows.filter(r => new Date(r.t).getUTCHours() === hr).map(r => r.v).sort(d3.ascending));
    stats.push({ id, n: rows.length, q: by.map(v => v.length ? [d3.quantile(v, .25), d3.quantile(v, .5), d3.quantile(v, .75)] : null) });
  }
  const ymax = d3.max(stats, s => d3.max(s.q, q => q && q[2])) * 1.05 || 1;
  const w = 260, hh = 120, x = d3.scaleLinear().domain([0, 23]).range([30, w - 6]), y = d3.scaleLinear().domain([0, ymax]).range([hh - 16, 6]).nice();
  for (const s of stats) {
    const card = box.append("div").attr("class", "prof").classed("active", s.id === S.station)
      .on("click", () => { if (S.station !== s.id) { S.station = s.id; S.type = null; update(); } });
    card.append("h3").html(`<span class="swatch" style="background:${STATION_COLORS[s.id]}"></span>${STATION_LABEL[s.id]} <span class="note">${s.n} h</span>` +
      (s.id === S.station ? `<span class="is-focus">◎ focus</span>` : `<span class="set-focus">set ◎</span>`));
    const svg = card.append("svg").attr("viewBox", `0 0 ${w} ${hh}`).attr("preserveAspectRatio", "xMidYMid meet");
    y.ticks(4).forEach(v => {
      svg.append("line").attr("x1", 30).attr("x2", w - 6).attr("y1", y(v)).attr("y2", y(v)).attr("stroke", "#e9edf3");
      svg.append("text").attr("x", 26).attr("y", y(v)).attr("dy", ".32em").attr("text-anchor", "end").attr("font-size", 9).style("fill", "#94a3b8").text(v);
    });
    [0, 6, 12, 18].forEach(hr => svg.append("text").attr("x", x(hr)).attr("y", hh - 3).attr("text-anchor", "middle").attr("font-size", 9).style("fill", "#94a3b8").text(String(hr).padStart(2, "0")));
    if (!s.n) { svg.append("text").attr("class", "nodata-msg").attr("x", (30 + w - 6) / 2).attr("y", (hh - 10) / 2).attr("text-anchor", "middle").text("No data in selected period"); continue; }
    const ok = s.q.map((q, i) => ({ i, q })).filter(d => d.q);
    svg.append("path").attr("d", d3.area().x(d => x(d.i)).y0(d => y(d.q[0])).y1(d => y(d.q[2]))(ok)).attr("fill", STATION_COLORS[s.id]).attr("opacity", .25);
    svg.append("path").attr("d", d3.line().x(d => x(d.i)).y(d => y(d.q[1]))(ok)).attr("fill", "none").attr("stroke", STATION_COLORS[s.id]).attr("stroke-width", 1.8);
    svg.append("rect").attr("x", 30).attr("y", 0).attr("width", w - 36).attr("height", hh - 16).attr("fill", "transparent")
      .on("mousemove", ev => {
        const i = Math.round(x.invert(d3.pointer(ev)[0])), q = s.q[i];
        if (q) showTip(ev, `<b>${STATION_LABEL[s.id]}</b> ${String(i).padStart(2, "0")}:00<br>median ${q[1].toFixed(1)} · middle 50%: ${q[0].toFixed(1)}–${q[2].toFixed(1)} ${unit(S.pol)}`);
      }).on("mouseleave", hideTip);
  }
}

// ---------------------------------------------------------------- 6. weather (binned density)
async function drawWeather() {
  const svg = d3.select("#weather"), info = d3.select("#wx-info");
  info.html("");
  const W = svg.node().clientWidth, H = 320, M = { l: 54, r: 14, t: 18, b: 36 };
  svg.attr("height", H).selectAll("*").remove();
  const st = hasPol(S.station, "Temp") ? S.station : null;
  const sensors = `<p class="wx-sensors">Available at: ${TEMP_STATIONS().join(", ")}</p>`;
  if (!st) {
    d3.select("#wx-note").text(`Make one of the stations listed in the box the focus station (◎) to see this view.`);
    svg.attr("height", 90);
    svg.append("text").attr("x", W / 2).attr("y", 45).attr("text-anchor", "middle").style("fill", "#64748b").attr("font-size", 13)
      .text(`${STATION_LABEL[S.station]} has no temperature sensor.`);
    info.html(sensors);
    return;
  }
  d3.select("#wx-note").text("");
  const [a, b] = curRange();
  const hp = await getJSON(hourlyURL(st, S.pol)), ht = await getJSON(hourlyURL(st, "Temp"));
  const P = sliceHourly(hp, +a, +b), T = sliceHourly(ht, +a, +b);
  const pts = P.map((p, i) => ({ v: Math.max(0, p.v), t: T[i] && T[i].v, ok: usable(p) && T[i] && T[i].f === "ok" })).filter(d => d.ok);
  if (pts.length < 20) { svg.append("text").attr("x", W / 2).attr("y", H / 2).attr("text-anchor", "middle").style("fill", "#6b6b70").text("Too few hours with both values in the selected period."); info.html(sensors); return; }
  const isLog = S.scWx === "log";
  const vmax = d3.max(pts, d => d.v), cap = +d3.format(".2r")(d3.quantile(pts.map(d => d.v).sort(d3.ascending), .995));
  const top = isLog ? vmax : cap, clipped = !isLog && vmax > cap;
  const x = d3.scaleLinear().domain(d3.extent(pts, d => d.t)).nice().range([M.l, W - M.r]);
  const y = (isLog ? d3.scaleSymlog().constant(1).domain([0, top]) : d3.scaleLinear().domain([0, top])).range([H - M.b, M.t]);
  const nx = 40, ny = 30, bins = new Map(), py = H - M.b - M.t;
  const bx = d => Math.min(nx - 1, Math.floor((x(d.t) - M.l) / (W - M.l - M.r) * nx));
  const by = d => Math.min(ny - 1, Math.max(0, Math.floor((H - M.b - y(Math.min(d.v, top))) / py * ny)));
  for (const d of pts) { const k = bx(d) + "," + by(d); bins.set(k, (bins.get(k) || 0) + 1); }
  const cmax = d3.max(bins.values()), col = d3.scaleSequentialLog(t => d3.interpolateGreys(0.22 + 0.78 * t)).domain([1, Math.max(2, cmax)]);
  const cw = (W - M.l - M.r) / nx, ch = py / ny;
  const yv = j => y.invert(H - M.b - j * ch);
  svg.append("g").selectAll("rect").data([...bins]).join("rect")
    .attr("x", ([k]) => M.l + +k.split(",")[0] * cw).attr("y", ([k]) => H - M.b - (+k.split(",")[1] + 1) * ch)
    .attr("width", cw + .3).attr("height", ch + .3).attr("fill", ([, c]) => col(c))
    .on("mousemove", (ev, [k, c]) => {
      const [i, j] = k.split(",").map(Number), topRow = clipped && j === ny - 1;
      showTip(ev, `${c} hours<br>${x.invert(M.l + i * cw).toFixed(1)}–${x.invert(M.l + (i + 1) * cw).toFixed(1)} °C<br>` +
        (topRow ? `≥ ${fmtV(yv(j))} ${unit(S.pol)} (grouped top row)` : `${fmtV(yv(j))}–${fmtV(yv(j + 1))} ${unit(S.pol)}`));
    }).on("mouseleave", hideTip);
  svg.append("g").attr("class", "axis").attr("transform", `translate(0,${H - M.b})`).call(d3.axisBottom(x).ticks(6));
  const yt = isLog ? thin(LOG_TICKS.filter(v => v <= top), y, 18) : y.ticks(5).filter(v => v < top * 0.97).concat([top]);
  svg.append("g").attr("class", "axis").attr("transform", `translate(${M.l},0)`).call(d3.axisLeft(y).tickValues(yt).tickFormat(v => (clipped && v === top ? `${fmtV(v)}+` : fmtV(v))));
  svg.append("text").attr("x", (M.l + W - M.r) / 2).attr("y", H - 4).attr("text-anchor", "middle").style("fill", "#6b6b70").text("temperature °C");
  svg.append("text").attr("x", 4).attr("y", M.t - 6).style("fill", "#6b6b70").text(`${unit(S.pol)}${isLog ? " (log)" : ""}`);
  const r = pearson(pts.map(d => d.t), pts.map(d => d.v));
  const legend = [1, Math.max(2, Math.round(Math.sqrt(cmax))), cmax].map(c => `<span><i class="sw" style="background:${col(c)}"></i>${c} h</span>`).join("");
  info.html(`<div class="wx-r"><span class="term" data-tip="${esc(TIP.pearson)}">Pearson r</span><b>${r.toFixed(2)}</b></div>` +
    `<p>${STATION_LABEL[st]} · ${S.pol} · ${pts.length.toLocaleString()} hours with both values in the period. An association, not a cause.</p>` +
    `<div class="wx-leg"><div class="lbl">Hours per cell</div>${legend}</div>` +
    (clipped ? `<p class="wx-clip">Values above ${fmtV(cap)} ${unit(S.pol)} are grouped in the top row - switch to Log to see them spread out.</p>` : "") + sensors);
}
function pearson(a, b) {
  const ma = d3.mean(a), mb = d3.mean(b); let n = 0, da = 0, db = 0;
  for (let i = 0; i < a.length; i++) { n += (a[i] - ma) * (b[i] - mb); da += (a[i] - ma) ** 2; db += (b[i] - mb) ** 2; }
  return n / Math.sqrt(da * db);
}

// ---------------------------------------------------------------- update loop
let busy = Promise.resolve();
function update() {
  ensureValid(); syncControls(); writeHash();
  busy = busy.then(() => Promise.all([syncCalSwitch(), drawKPIs(), drawTimeline(), drawCalendar(), drawHeat(), drawTypes(), drawProfiles(), drawWeather()])).catch(console.error);
}

(async function init() {
  META = await getJSON("data/meta.json");
  DAILY = await d3.csv("data/daily.csv", d => ({ station_id: d.station_id, pollutant: d.pollutant, date: parseISO(d.date),
    mean: d.mean === "" ? null : +d.mean, max: d.max === "" ? null : +d.max, n_hours: +d.n_hours }));
  readHash(); buildControls(); initTips(); update();
  let t; const redraw = () => { clearTimeout(t); t = setTimeout(update, 200); };
  addEventListener("resize", redraw);
  document.fonts?.addEventListener("loadingdone", redraw);   // text sizes change when the web font arrives
})();
