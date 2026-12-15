# AI use log

The course requires documenting AI use: tools, key prompts, what was accepted, changed or rejected, and how it was checked.

**Tool:** Claude (Anthropic), in Claude Cowork.

| Date | Stage | What we asked | What we got | Accepted / changed / rejected | How we checked it |
|---|---|---|---|---|---|
| 2026-11-21 | Planning | Translate the project and presentation instructions; propose project ideas | Hebrew translation, list of data sources | Chose air quality after first trying bus punctuality | Read the original PDFs |
| 2026-11-21 | Feasibility | Check access to bus data (Open Bus Stride) and estimate effort | Working queries, found a one-day offset in the API's GTFS link | Rejected the topic: too much data preparation for the schedule | Re-ran the matching on one day and compared counts |
| 2026-11-21 | Feasibility | Check access to air-quality data | Export path through the site's multi-station report; first quality numbers for Be'er Sheva 2026 | Accepted | Compared with the site's own summary rows (count, max, dates of max) |
| 2026-11-21 | Data | Explain status code 85 | Pattern: fixed daily hours per instrument (O3 24:00–01:00, NOx 03:00–04:00) → likely calibration | Accepted as a hypothesis, to confirm with the ministry | Counted the hours of code 85 in the site table |
| 2026-12-12 | Data | Write the cleaning script | `scripts/clean.py`, config files, quality report | _(team to review)_ | Output counts match the export's summary rows (e.g. NO2 7,700 records, PM10 max 1,610.1 on 14/02/2026) |
| 2026-12-15 | Data | Download the selected southern stations | Claude ran the site's multi-station report in the browser (one station per export, hourly, 2025 and 2026); we saved each Excel file | Accepted | Row counts per file (8,760 for 2025); the clean script's counts per station and pollutant; checked status codes per station in the site's table view |
| 2026-12-15 | Data | Update the cleaning script for the new export format | Status text (`InVld`, `<Samp`, `Calib`, `Down`) mapped to flags; overlap between files removed; per-station calibration hours | _(team to review)_ | Compared the Be'er Sheva 2026 overlap with the November export: 61,619 hours, all within 0.1 (rounding vs truncation) |
| 2026-12-15 | Design | Draw 2–3 alternative idioms per task from the real data and argue the choice | `scripts/sketches.py`, six sketch sheets and `docs/design/DESIGN_SPACE.md` with strengths, weaknesses and a preliminary choice per task | _(team to review and decide)_ | Looked at every sheet; numbers quoted in the text (r = 0.57, silhouette 0.35, cluster sizes) come from the script output |
| 2026-12-15 | Prototype | Build the interactive website from the chosen designs | `site/` (D3 v7, coordinated views: timeline with brush and availability strip, calendar with concentration / day-type modes, hour × day heatmap, day types, station profiles, temperature density), `scripts/build_site_data.py`, root `index.html` forwarding to `site/` for GitHub Pages | _(team to review)_ | Opened the page in a headless browser, no console errors; checked a deep link (PM10, Feb–May 2025, day 2025-04-16) reopens the same view |
