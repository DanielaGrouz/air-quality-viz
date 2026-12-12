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

Note: the Excel export has values only. Status codes are visible on the site's table view, not in the export.
Calibration hours were read there and recorded in `config/calibration_hours.csv`.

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
