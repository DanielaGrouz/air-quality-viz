# Data quality report

Times: hour-ending labels, UTC+2 all year (site uses winter time year-round).
Flags: `missing` (NoData), `calibration` (fixed daily hours, see config/calibration_hours.csv),
`negative` (PM below 0). Trailing NoData after the last observation is dropped.

| station | pollutant | hours | first | last | missing % | longest gap (h) | calibration h | negative | median | p95 | max |
|---|---|---|---|---|---|---|---|---|---|---|---|
| beer-sheva | NO | 7797 | 2026-01-01 | 2026-11-21 | 1.2 | 32 | 643 | 0 | 1.2 | 4.2 | 75.3 |
| beer-sheva | NO2 | 7797 | 2026-01-01 | 2026-11-21 | 1.2 | 32 | 643 | 0 | 9.4 | 34.5 | 83.0 |
| beer-sheva | NOX | 7797 | 2026-01-01 | 2026-11-21 | 1.2 | 32 | 643 | 0 | 11.4 | 40.6 | 180.8 |
| beer-sheva | O3 | 7797 | 2026-01-01 | 2026-11-21 | 1.3 | 32 | 630 | 0 | 77.1 | 115.2 | 167.2 |
| beer-sheva | PM10 | 7797 | 2026-01-01 | 2026-11-21 | 1.6 | 43 | 0 | 2 | 33.4 | 172.1 | 1610.1 |
| beer-sheva | PM2.5 | 7797 | 2026-01-01 | 2026-11-21 | 1.7 | 42 | 0 | 10 | 12.9 | 35.2 | 269.1 |
| beer-sheva | RH | 7797 | 2026-01-01 | 2026-11-21 | 0.7 | 32 | 0 | 0 | 63.0 | 92.0 | 100.0 |
| beer-sheva | Temp | 7797 | 2026-01-01 | 2026-11-21 | 0.7 | 32 | 0 | 0 | 21.9 | 32.7 | 38.0 |
