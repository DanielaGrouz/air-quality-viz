"""Clean the hourly air-quality exports from air.sviva.gov.il.

Input : data/raw/*.xlsx  -- "דוח רב תחנתי" exports (Excel), hourly averages,
        one or more stations per file.
Output: data/processed/hourly.csv   tidy table, one row per station x pollutant x hour
        data/processed/daily.csv    daily means per station x pollutant
        data/processed/quality_report.md

Run from the project root:  python scripts/clean.py
"""

from __future__ import annotations

import re
from pathlib import Path

import pandas as pd

ROOT = Path(__file__).resolve().parent.parent
RAW = ROOT / "data" / "raw"
OUT = ROOT / "data" / "processed"
CONFIG = ROOT / "config"

# The site shows all times in Israel standard time (UTC+2) all year, no DST.
TZ_NOTE = "UTC+2 all year (site uses winter time year-round)"
TIME_RE = re.compile(r"^(\d{2}):(\d{2}) (\d{2})/(\d{2})/(\d{4})$")

# Text the site writes instead of a value. Mapped to our flag names.
STATUS_TOKENS = {
    "NoData": "missing",          # no measurement
    "InVld": "invalid",           # measurement marked invalid by the site
    "<Samp": "low_samples",       # too few valid sub-hourly samples for an hourly mean
    "Calib": "calibration",       # instrument in calibration (reported by the site)
    "Down": "down",               # instrument or station down
    "רוגע רוח": "calm",           # wind calm (wind speed/direction only)
}
MIN_HOURS_FOR_DAILY = 18  # 75% of 24 hours, same rule the site uses for validity
PERIOD_START = pd.Timestamp("2025-01-01 01:00")  # first hour-ending label of the study period


def parse_end_time(label: str) -> pd.Timestamp | None:
    """'01:00 01/01/2026' -> end of the averaging hour. '24:00 d' means midnight after day d."""
    m = TIME_RE.match(str(label).strip())
    if not m:
        return None
    hh, mm, dd, mo, yy = map(int, m.groups())
    day = pd.Timestamp(year=yy, month=mo, day=dd)
    return day + pd.Timedelta(hours=hh, minutes=mm)


def read_export(path: Path, name_to_id: dict[str, str]) -> pd.DataFrame:
    """Read one export file into a tidy frame."""
    sheet = pd.read_excel(path, sheet_name=0, header=None, dtype=object)
    # Row 2: station names (one cell per station, blank for its other columns)
    # Row 3: pollutant names, row 4: units, data from row 5 on.
    stations = sheet.iloc[2, 1:].ffill()
    pollutants = sheet.iloc[3, 1:]
    units = sheet.iloc[4, 1:]

    body = sheet.iloc[5:].copy()
    body["time_end"] = body[0].map(parse_end_time)
    body = body[body["time_end"].notna()]  # drops the summary rows at the bottom

    frames = []
    for col in sheet.columns[1:]:
        name = str(stations[col]).strip()
        raw = body[col]
        values = pd.to_numeric(raw, errors="coerce")
        token = raw.where(values.isna()).map(lambda v: STATUS_TOKENS.get(str(v).strip(), "missing") if pd.notna(v) else "missing")
        frames.append(pd.DataFrame({
            "station_id": name_to_id.get(name, name),
            "station_name": name,
            "pollutant": str(pollutants[col]).strip(),
            "unit": str(units[col]).strip(),
            "time_end": body["time_end"].values,
            "value": values.values,
            "site_status": token.where(values.isna()).values,
            "source_file": path.name,
        }))
    return pd.concat(frames, ignore_index=True)


def load_calibration() -> pd.DataFrame:
    cal = pd.read_csv(CONFIG / "calibration_hours.csv")
    rows = []
    for _, r in cal.iterrows():
        for p in str(r.pollutants).split(";"):
            for h in str(r.hours_end).split(";"):
                rows.append({"station_id": r.station_id, "pollutant": p, "hour_end": int(h) % 24})
    return pd.DataFrame(rows)


def add_flags(df: pd.DataFrame) -> pd.DataFrame:
    df["hour_end"] = df["time_end"].dt.hour
    cal = load_calibration()
    cal["is_cal"] = True
    df = df.merge(cal, on=["station_id", "pollutant", "hour_end"], how="left")
    df["flag"] = "ok"
    # Daily calibration hours: the export keeps their values, so we flag them by hour
    # (hours read from the status codes in the site's table view, see config).
    df.loc[df["is_cal"].eq(True), "flag"] = "calibration"
    neg = df["value"] < 0
    df.loc[neg & df["pollutant"].str.startswith("PM"), "flag"] = "negative"
    no_value = df["value"].isna()
    df.loc[no_value, "flag"] = df.loc[no_value, "site_status"].fillna("missing")
    return df.drop(columns=["is_cal"])


def longest_gap(missing: pd.Series) -> int:
    run = best = 0
    for m in missing:
        run = run + 1 if m else 0
        best = max(best, run)
    return best


def fmt(x) -> str:
    return "" if pd.isna(x) else f"{x:.1f}"


def quality_report(df: pd.DataFrame) -> str:
    lines = [
        "# Data quality report",
        "",
        f"Times: hour-ending labels, {TZ_NOTE}.",
        "Flags: `ok`; `missing` (NoData); `invalid`, `low_samples`, `calibration`, `down`, `calm` (status text in the export);",
        "`calibration` also covers the fixed daily calibration hours in config/calibration_hours.csv; `negative` (PM below 0).",
        "Trailing hours after the last observation are dropped. Only `ok` values enter daily means.",
        "",
        "| station | pollutant | hours | first | last | ok % | missing % | invalid/low/down % | calibration h | longest gap (h) | median | p95 | max |",
        "|---|---|---|---|---|---|---|---|---|---|---|---|---|",
    ]
    for (st, pol), g in df.groupby(["station_id", "pollutant"], sort=True):
        g = g.sort_values("time_end")
        ok = g.loc[g.flag == "ok", "value"]
        lines.append(
            f"| {st} | {pol} | {len(g)} | {g.time_end.min():%Y-%m-%d} | {g.time_end.max():%Y-%m-%d} "
            f"| {100 * g.flag.eq('ok').mean():.1f} | {100 * g.flag.eq('missing').mean():.1f} "
            f"| {100 * g.flag.isin(['invalid', 'low_samples', 'down']).mean():.1f} "
            f"| {g.flag.eq('calibration').sum()} | {longest_gap(g.flag.ne('ok') & g.flag.ne('calibration'))} "
            f"| {fmt(ok.median())} | {fmt(ok.quantile(0.95))} | {fmt(ok.max())} |"
        )
    return "\n".join(lines) + "\n"


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    stations = pd.read_csv(CONFIG / "stations.csv")
    name_to_id = dict(zip(stations.name_he.str.strip(), stations.station_id))

    files = sorted(RAW.glob("*.xlsx"))
    if not files:
        raise SystemExit(f"No .xlsx files in {RAW}")
    df = pd.concat([read_export(f, name_to_id) for f in files], ignore_index=True)

    # Exports overlap by a few days (each yearly file starts a little earlier so the
    # site gives it a unique file name). Keep one row per station/pollutant/hour,
    # preferring a row with a value.
    df = (df.assign(_has=df.value.notna())
            .sort_values(["_has", "source_file"])
            .drop_duplicates(["station_id", "pollutant", "time_end"], keep="last")
            .drop(columns="_has"))
    unknown = sorted(set(df.station_id) - set(name_to_id.values()))
    if unknown:
        print("WARNING: stations missing from config/stations.csv:", unknown)

    # Some exports start a few days early (see README); keep the study period only.
    df = df[df.time_end >= PERIOD_START]

    # Drop the empty tail after each series' last real value (future hours in the current year).
    observed = df.value.notna() | (df.site_status.notna() & df.site_status.ne("missing"))
    last = df[observed].groupby(["station_id", "pollutant"]).time_end.max().rename("last_obs")
    df = df.join(last, on=["station_id", "pollutant"])
    df = df[df.time_end <= df.last_obs].drop(columns="last_obs")

    df = add_flags(df).sort_values(["station_id", "pollutant", "time_end"])
    df["time_start"] = df["time_end"] - pd.Timedelta(hours=1)
    df["date"] = df["time_start"].dt.date

    cols = ["station_id", "pollutant", "unit", "time_start", "time_end", "date", "hour_end",
            "value", "flag"]
    df[cols].to_csv(OUT / "hourly.csv", index=False, date_format="%Y-%m-%d %H:%M")

    ok = df[df.flag == "ok"]
    daily = (ok.groupby(["station_id", "pollutant", "date"])
               .value.agg(mean="mean", max="max", n_hours="count").reset_index())
    daily.loc[daily.n_hours < MIN_HOURS_FOR_DAILY, ["mean", "max"]] = pd.NA
    daily.round(2).to_csv(OUT / "daily.csv", index=False)

    (OUT / "quality_report.md").write_text(quality_report(df), encoding="utf-8")
    print(f"{len(files)} file(s), {len(df):,} hourly rows, {len(daily):,} daily rows -> {OUT}")


if __name__ == "__main__":
    main()
