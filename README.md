# Air-quality time patterns in southern Israel

Interactive visualization project, course 237.1.4962 (Visualization, Peter Bak, BGU).

- **Website:** https://danielagrouz.github.io/air-quality-viz/
- **Data source:** national air-monitoring network, Israel Ministry of Environmental Protection - https://air.sviva.gov.il

## Repository layout

| Path | What it holds |
|---|---|
| `data/raw/` | Excel exports from the site, unchanged. One file per station-year, named `<station_id>_<year>.xlsx` |
| `config/stations.csv` | Station ids, Hebrew names as they appear in the exports, station type |
| `config/calibration_hours.csv` | Daily calibration hours per station and pollutant (status code 85 on the site) |
| `scripts/clean.py` | Turns the raw exports into the processed tables |
| `data/processed/` | `hourly.csv`, `daily.csv`, `quality_report.md` (generated, do not edit by hand) |
| `scripts/sketches.py` | Design-space sketches (stage 2) drawn from the processed data |
| `docs/design/` | `DESIGN_SPACE.md` and the sketch images: 2-3 alternative idioms per task with the reasoning, and the final decisions |
| `scripts/build_site_data.py` | Builds the small data files the website loads, including the k-means day types |
| `site/` | The website: `index.html`, `app.js`, `style.css`, D3 v7 in `site/lib/`, data in `site/data/` |
| `docs/report/` | Final report in Hebrew, `report_final.docx` and `.pdf` (open items are marked `[TODO]`), and the earlier `report_draft` |
| `docs/ai_prompts.md` | Full text of the main AI prompts |
| `tests/scale_test.py` | Scalability test: times the website on the real data and on a synthetic copy with 10× the stations (needs Playwright, see the file header) |
| `AI_LOG.md` | AI use documentation required by the course |

## Getting the raw data

1. Open https://air.sviva.gov.il → menu → **דוח רב תחנתי** (multi-station report).
2. Choose the station, period **שנתי** (yearly), type **ממוצע**, station time base **שעה** (1 hour), view **טבלה**.
3. Press **הצג**, then the Excel icon at the top of the report window.
4. Save the file in `data/raw/` as `<station_id>_<year>.xlsx` and add the station to `config/stations.csv`
   (the Hebrew name must match the station name in row 3 of the export).

Notes on the export (site version of December 2026):

- Hours without a valid value contain the site's status text instead of a number:
  `NoData`, `InVld` (invalid), `<Samp` (too few samples), `Calib`, `Down`. `clean.py` turns these into flags.
- The daily **calibration hours** (status code 85 in the site's table view) keep their numbers in the export,
  so `clean.py` flags them by hour, per station, from `config/calibration_hours.csv`.
- The site names every file `דוח רב תחנתי <start date>.xlsx`. To avoid identical names for the current year,
  the 2026 files were exported with a custom range starting a few days before 1 January (27–31/12/2025).
  `clean.py` removes the overlapping hours.
- Values are given to one decimal. The December 2026 export truncates where the November 2026 export rounded,
  so the same hour can differ by 0.1 (1 for RH) between the two. We use the December files only.

Stations in `data/raw` (2025-01-01 to mid-December 2026): Be'er Sheva (urban), Arad (town), Kuseife (town, PM only),
Ketura (remote background), Neot Hovav central (industrial; NO2 and SO2 for both years, but PM starts only on 4 March 2026), Ashdod light-industry area and
Ashkelon Gan HaVradim (coastal cities, both with temperature). Exports that start a few days before 1 January are trimmed
to the study period by `clean.py`.

## Running

```bash
python -m venv .venv
.venv\Scripts\activate          # Windows  (macOS/Linux: source .venv/bin/activate)
pip install -r requirements.txt
python scripts/clean.py
python scripts/sketches.py      # optional: regenerate the design sketches
python scripts/build_site_data.py   # writes site/data/ (daily table, hourly series, day types)
python -m http.server 8000 -d site  # then open http://localhost:8000
```

`python tests/scale_test.py` repeats the scalability test (needs `pip install playwright` and `playwright install chromium`).

GitHub Pages: Settings → Pages → Source: *Deploy from a branch*, branch `main`, folder `/ (root)`.
The root `index.html` forwards to `site/`, so the address is `https://danielagrouz.github.io/air-quality-viz/`.

## Links to a view

The site keeps its whole state in the URL hash, and **Copy link to this view** copies it. Example:
`site/#pol=O3&st=ashdod&cmp=beer-sheva,ashdod,ashkelon&from=2025-06-01&to=2025-08-31`

| Parameter | Meaning |
|---|---|
| `pol`, `st`, `cmp` | pollutant, focus station, compared stations |
| `from`, `to`, `day` | period and selected day |
| `k`, `type`, `mode=types` | number of day types, highlighted type, calendar coloured by day type |
| `heat=day`, `cal` | heatmap by day, calibration hours |
| `tl`, `ty`, `wx` = `log` | log scale in panels 1, 5 and 6 |

## Data conventions

- The raw exports label each hour by its **end**, in **UTC+2 all year** (the source site does not switch to summer time).
  `time_start` = `time_end` − 1 hour; `date` is the date of `time_start`. The website and the report label hours by their **start** (`time_start`).
- `flag`: `ok`, `missing` (NoData), `invalid` (InVld), `low_samples` (<Samp), `down` (Down),
  `calibration` (Calib, or a fixed daily calibration hour), `calm` (calm wind), `negative` (PM below zero).
  Only `ok` values enter daily means.
- A daily mean needs at least 18 valid hours (75%), the same rule the site uses.
