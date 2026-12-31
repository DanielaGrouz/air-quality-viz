# Design space exploration (stage 2)

> **Status.** The task sections below are the exploration of mid-December 2026 (five stations, data of 2025) and are kept as they were argued then.
> The site has since changed: seven stations, and other choices for T3 and T5. See [Final decisions](#final-decisions-31-december-2026).

For each analytical task we drew 2–3 meaningfully different idioms from the **real data** (`scripts/sketches.py`).
The sketches are static prototypes for comparison, not the final interactive views.
Choices are argued with **expressiveness** (does the encoding show exactly the data's structure, no more?) and
**effectiveness** (is the most important attribute on the most accurate channel?).

Channel ranking we rely on (Munzner): position on a common scale > length > angle/area > colour luminance/saturation.
Colour is used where we need a dense overview of two dimensions at once and precise values are secondary.

---

## T1 - When is a pollutant highest during the day? (Discover → cyclic trend)

![T1](T1_cycles.png)

| | Idiom | Strengths | Weaknesses |
|---|---|---|---|
| A | Hour × day heatmap (colour = concentration) | Shows the daily cycle **and** how it changes across the year in one view; individual days and gaps stay visible | Colour is a weak channel for exact comparison; needs a good sequential scale and a clipped maximum |
| B | Median daily profile per season (line) | Position on a common scale: exact comparison of peak hour and height between seasons | Aggregates away individual days and events; seasons are a fixed, arbitrary grouping |
| C | Radial daily profile | Makes the 24-hour wrap-around explicit | Radius and angle are weaker than position; small values crowd the centre; hard to read differences |

**What the sketch already shows (NO2, Be'er Sheva 2025):** a morning peak around 06:00–07:00 and a second rise in the
late evening; winter medians reach ~25–28 µg/m³ against ~5–8 in summer.

**Preliminary choice:** A as the main view, with B as the linked detail for the brushed period.
C rejected: the cyclic structure is already expressed by the hour axis, and the radial form makes the key comparison
(heights between seasons) less accurate.

---

## T2 - When were dust events, how long and how severe? (Locate / Identify → outliers)

![T2](T2_events.png)

| | Idiom | Strengths | Weaknesses |
|---|---|---|---|
| A | Calendar heatmap of daily means, outline above a threshold | Weeks align, so runs of consecutive event days and weekday effects stand out; a whole year fits in one strip | Daily mean hides the hour an event starts; colour hides exact magnitude |
| B | Linear timeline with threshold line, log scale | Exact magnitude and duration; log scale keeps both normal days and extreme events readable | Weekly structure is lost; a year of daily values is dense |

**What the sketch already shows (PM10, Be'er Sheva 2025):** only a handful of days exceed the threshold, clustered
in March–April and late in the year; the June 2025 data gap is visible as an empty column.
(The 130 µg/m³ daily value used for marking still has to be confirmed against the regulations.)

**Preliminary choice:** A as the event overview; clicking a day opens it in the hour × day view (T1-A) and the timeline.

---

## T3 - How do stations differ? (Compare → similarity)

![T3](T3_compare.png)

| | Idiom | Strengths | Weaknesses |
|---|---|---|---|
| A | Small multiples, shared y-scale, median + IQR band | Each station readable on its own; spread visible; scales comparable | Comparing peak hours across panels needs eye movement |
| B | Overlay of medians | Direct same-axis comparison of shape and timing | Becomes cluttered beyond ~3 series; no spread |
| C | Horizon graphs of daily means (one row per station) | Very compact; shared events line up vertically across stations | Layered bands must be learned; exact values hard to read |

**What the sketch already shows (PM2.5, 2025):** Be'er Sheva and Arad dip at midday; Kuseife has the highest evening
peak (around 19:00–20:00); Ketura is almost flat, as expected from a remote background station.

**Preliminary choice:** A for profiles (with B available when ≤ 3 stations are selected); C as an "all stations" strip
to see whether an event is regional or local. To check with the observed user whether horizon graphs are understood.

---

## T4 - Is the pollutant related to weather? (Summarize → correlation)

![T4](T4_weather.png)

| | Idiom | Strengths | Weaknesses |
|---|---|---|---|
| A | Scatter, colour = hour (cyclic map) | Shows the relationship and that it depends on time of day | ~8,000 points overplot; cyclic colour map is hard to decode |
| B | Hexbin density | Solves overplotting; shows where most hours lie | Loses individual hours and the time-of-day dimension |
| C | Aligned standardised time series | Shows co-movement and possible lag in time | Only short windows are readable; standardisation hides units |

**What the sketch already shows:** O3 and temperature are positively related in Be'er Sheva 2025 (r = 0.57), with
night hours at the low end. This is association, not causation (both follow the sun).

**Preliminary choice:** B linked to the time brush, with A for small selections (< ~1,000 hours).

---

## T5 - Where are values missing, and why? (Locate → features: gaps)

![T5](T5_gaps.png)

| | Idiom | Strengths | Weaknesses |
|---|---|---|---|
| A | Availability strip per station × day, colour = worst flag | Compares coverage across stations and periods at a glance; separates missing / invalid / few samples | Daily summary hides partial days |
| B | Gaps inside the heatmap (empty cells, calibration marked) | Gaps appear exactly where they distort the pattern | Gaps compete with the concentration colour |

**What the sketch already shows:** Neot Hovav has no valid PM10 in 2025; a long invalid NO2 block at Neot Hovav in
autumn 2025; calibration hours form a regular stripe at 02:00–04:00 in Be'er Sheva NO2.

**Preliminary choice:** A as a thin strip above the timeline (shared x-axis), B inside the heatmap. Missing values are
never drawn as zero and lines are never connected across gaps.

---

## T6 - Which kinds of days exist? (Derive + Summarize → features: patterns)

![T6](T6_day_types.png)

| | Idiom | Strengths | Weaknesses |
|---|---|---|---|
| A | Cluster profiles: all days thin, median thick | Defines each type by its shape; shows how tight the cluster is | Does not show *when* the types occur |
| B | Calendar coloured by day type (van Wijk & van Selow, 1999) | Shows when each type occurs: season, weekday, holidays | Categorical colours limit k to ~6; depends on A for meaning |
| C | Days in 2D (PCA), coloured by type | Shows whether clusters are separated or a continuum | Axes have no domain meaning; harder for the target user |

**What the sketch already shows (NO2, Be'er Sheva 2025, k = 4, silhouette 0.35):**
type 1 low and flat (167 days, 41% Fridays/Saturdays, mostly summer); type 2 morning peak (18% Fri/Sat);
type 3 evening peak; type 4 high morning and evening (47 days, 9% Fri/Sat, winter weekdays).
With random spread, Fri/Sat would be ~29% of each type, so the deviation suggests weekday traffic.
The silhouette of 0.35 means the types overlap: they describe a continuum, not sharp classes.

**Preliminary choice:** A + B together (this is our reference example); C kept for the report as a check of
cluster separation, not in the tool. The user chooses pollutant and k; silhouette is shown next to the result.

---

## Decisions that apply to all views

- Concentration: one sequential hue (light = low, dark = high), clipped at the 98th percentile and shown in the legend.
- Stations: one fixed categorical colour each, the same in every view (final palette: based on the I Want Hue method, then Arad and Kuseife adjusted; checked for deuteranopia and protanopia). Heatmaps show one station at a time.
- Missing, flagged and zero are three different states with three different marks (empty, hollow/marked, normal colour).
- Times are labelled as UTC+2 (the site's year-round winter time).

## Final decisions (31 December 2026)

| Task | In the site | Change from the preliminary choice, and why |
|---|---|---|
| T1 | A: hour × time heatmap (panel 4), by month (default) or by day | *By month* was added so that two years fit in one view. B (a profile per season) became the profile per station in panel 2 for any chosen period |
| T2 | A: calendar with an outline above the standard (panel 3), with a timeline and a dashed standard line (panel 1) | The timeline moved from overlaid lines to one aligned row per station: overlaid peaks hid each other |
| T3 | A: small multiples with a shared scale (panel 2) and aligned rows (panel 1) | Horizon graphs (C) were not built. They fold part of the value from position to luminance and must be learned; aligned rows keep position on one scale |
| T4 | B: binned density with r (panel 6) | The option of A for small selections was dropped. Panel 6 is available only where temperature is measured (Be'er Sheva, Ashdod, Ashkelon) |
| T5 | B: gaps inside the heatmap (panel 4), and a broken line on a grey background in panel 1 | The availability strip (A) was built and then removed after the lecturer's feedback to reduce clutter and duplication. It also coloured each day by its worst hour, so one flagged hour coloured a whole day. Cost: panel 1 shows that a day is missing, but not why |
| T6 | A + B: profile cards (panel 5) and the calendar by day type (panel 3) | As planned. Clusters are computed per station and pollutant; not available for SO2. Types are ordered by level, so they use a sequential palette (ColorBrewer YlGnBu), cool so that it is not mistaken for the concentration scale |

**What the rejected idioms could have solved.** Horizon graphs would use the low rows of panel 1 better. An availability strip would show the
reason of a gap for all stations at once. Neither solves extreme hours that disappear in *By month*, because both are built on daily summaries;
a mark on months that contain an extreme hour is the more promising fix.

## Open questions and how they were closed

- Confirm the daily PM10 environmental value used as threshold (T2). **Closed:** 130 µg/m³ for PM10 and 37.5 µg/m³ for PM2.5, daily environmental values.
- Test whether the target user understands horizon graphs (T3) during the observed session. **Dropped:** horizon graphs are not in the site.
- Decide whether the clustering is computed per station or on all stations together (T6). **Closed:** per station and pollutant.
