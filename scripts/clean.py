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
MIN_HOURS_FOR_DAILY = 18  # 75% of 24 hours, same rule the site uses for validity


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
        values = pd.to_numeric(body[col].replace("NoData", pd.NA), errors="coerce")
        frames.append(pd.DataFrame({
            "station_id": name_to_id.get(name, name),
            "station_name": name,
            "pollutant": str(pollutants[col]).strip(),
            "unit": str(units[col]).strip(),
            "time_end": body["time_end"].values,
            "value": values.values,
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
    df.loc[df["is_cal"].eq(True), "flag"] = "calibration"
    neg = df["value"] < 0
    df.loc[neg & df["pollutant"].str.startswith("PM"), "flag"] = "negative"
    df.loc[df["value"].isna(), "flag"] = "missing"
    return df.drop(columns=["is_cal"])


def longest_gap(missing: pd.Series) -> int:
    run = best = 0
    for m in missing:
        run = run + 1 if m else 0
        best = max(best, run)
    return best


def quality_report(df: pd.DataFrame) -> str:
    lines = [
        "# Data quality report",
        "",
        f"Times: hour-ending labels, {TZ_NOTE}.",
        "Flags: `missing` (NoData), `calibration` (fixed daily hours, see config/calibration_hours.csv),",
        "`negative` (PM below 0). Trailing NoData after the last observation is dropped.",
        "",
        "| station | pollutant | hours | first | last | missing % | longest gap (h) | calibration h | negative | median | p95 | max |",
        "|---|---|---|---|---|---|---|---|---|---|---|---|",
    ]
    for (st, pol), g in df.groupby(["station_id", "pollutant"], sort=True):
        g = g.sort_values("time_end")
        ok = g.loc[g.flag == "ok", "value"]
        lines.append(
            f"| {st} | {pol} | {len(g)} | {g.time_end.min():%Y-%m-%d} | {g.time_end.max():%Y-%m-%d} "
            f"| {100 * g.flag.eq('missing').mean():.1f} | {longest_gap(g.flag.eq('missing'))} "
            f"| {g.flag.eq('calibration').sum()} | {g.flag.eq('negative').sum()} "
            f"| {ok.median():.1f} | {ok.quantile(0.95):.1f} | {ok.max():.1f} |"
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

    # Same station/pollutant/hour can appear in two overlapping exports: keep one.
    df = df.sort_values("source_file").drop_duplicates(
        ["station_id", "pollutant", "time_end"], keep="last")

    # Drop the empty tail after each series' last real value (future hours in the current year).
    last = df[df.value.notna()].groupby(["station_id", "pollutant"]).time_end.max().rename("last_obs")
    df = df.join(last, on=["station_id", "pollutant"])
    df = df[df.time_end <= df.last_obs].drop(columns="last_obs")

    df = add_flags(df).sort_values(["station_id", "pollutant", "time_end"])
    df["time_start"] = df["time_end"] - pd.Timedelta(hours=1)
    df["date"] = df["time_start"].dt.date

    cols = ["station_id", "pollutant", "unit", "time_start", "time_end", "date", "hour_end",
            "value", "flag", "source_file"]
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
