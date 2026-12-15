# Air-quality time patterns in southern Israel

Interactive visualization project, course 237.1.4962 (Visualization, Peter Bak, BGU).

- **Website:** _(GitHub Pages link, after the first deploy)_
- **Data source:** national air-monitoring network, Israel Ministry of Environmental Protection — https://air.sviva.gov.il

## Repository layout

| Path | What it holds |
|---|---|
| `data/raw/` | Excel exports from the site, unchanged. One file per station-year, named `<station_id>_<year>.xlsx` |
| `config/stations.csv` | Station ids, Hebrew names as they appear in the exports, station type |
| `config/calibration_hours.csv` | Daily calibration hours per station and pollutant (status code 85 on the site) |
| `scripts/clean.py` | Turns the raw exports into the processed tables |
| `data/processed/` | `hourly.csv`, `daily.csv`, `quality_report.md` (generated, do not edit by hand) |
| `site/` | The website (HTML + D3, no build step) |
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

Stations in `data/raw` (2025-01-01 to 2026-12-15): Be'er Sheva (urban), Arad (town), Kuseife (town, PM only),
Ketura (remote background), Neot Hovav central (industrial; PM only from 2026).

## Running

```bash
python -m venv .venv
.venv\Scripts\activate          # Windows  (macOS/Linux: source .venv/bin/activate)
pip install -r requirements.txt
python scripts/clean.py
```

## Data conventions

- Times are **hour-ending** labels in **UTC+2 all year** (the site does not switch to summer time).
  `time_start` = `time_end` − 1 hour; `date` is the date of `time_start`.
- `flag`: `ok`, `missing` (NoData), `calibration` (fixed daily calibration hour), `negative` (PM below zero).
  Only `ok` values enter daily means.
- A daily mean needs at least 18 valid hours (75%), the same rule the site uses.
