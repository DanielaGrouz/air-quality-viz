"""Build the compact data files the website reads.

Input : data/processed/hourly.csv, data/processed/daily.csv, config/*.csv
Output: site/data/meta.json
        site/data/daily.csv                       daily means, all stations
        site/data/hourly/<station>_<pollutant>.json   hourly values + flags for one series
        site/data/clusters/<station>_<pollutant>.json day types (k-means on daily profiles), k = 2..6

Run from the project root:  python scripts/build_site_data.py
"""
import json
from pathlib import Path

import numpy as np
import pandas as pd
from sklearn.cluster import KMeans
from sklearn.metrics import silhouette_score

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "site" / "data"
(OUT / "hourly").mkdir(parents=True, exist_ok=True)
(OUT / "clusters").mkdir(parents=True, exist_ok=True)

FLAGS = ["ok", "calibration", "low_samples", "invalid", "down", "missing", "negative", "calm"]
POLLUTANTS = ["NO2", "O3", "PM10", "PM2.5", "SO2", "NOX", "Temp", "RH"]
CLUSTER_POLLUTANTS = ["NO2", "O3", "PM10", "PM2.5"]
# Values used only to outline days in the calendar.
DAILY_THRESHOLDS = {"PM10": 130, "PM2.5": 37.5}

h = pd.read_csv(ROOT / "data/processed/hourly.csv", parse_dates=["time_start"])
d = pd.read_csv(ROOT / "data/processed/daily.csv")
stations = pd.read_csv(ROOT / "config/stations.csv")
h = h[h.pollutant.isin(POLLUTANTS)]
d = d[d.pollutant.isin(POLLUTANTS)]

start = h.time_start.min().normalize()
end = h.time_start.max().normalize() + pd.Timedelta(days=1)
hours = pd.date_range(start, end, freq="h", inclusive="left")

meta = {"start": str(start.date()), "end": str((end - pd.Timedelta(days=1)).date()),
        "timezone": "UTC+2 all year", "flags": FLAGS, "thresholds": DAILY_THRESHOLDS,
        "stations": [], "units": h.groupby("pollutant").unit.first().to_dict()}

for st in stations.itertuples():
    hs = h[h.station_id == st.station_id]
    pols = [p for p in POLLUTANTS if p in set(hs.pollutant)]
    usable = [p for p in pols if (hs[hs.pollutant == p].flag == "ok").mean() > 0.2]
    meta["stations"].append({"id": st.station_id, "name": st.name_he, "type": st.type,
                             "pollutants": usable})
    for p in usable:
        g = hs[hs.pollutant == p].set_index("time_start").reindex(hours)
        vals = [None if pd.isna(v) else round(float(v), 1) for v in g.value]
        flags = [FLAGS.index(f) if isinstance(f, str) and f in FLAGS else FLAGS.index("missing") for f in g.flag]
        (OUT / "hourly" / f"{st.station_id}_{p}.json").write_text(
            json.dumps({"start": str(start), "v": vals, "f": flags}, separators=(",", ":")))

        if p not in CLUSTER_POLLUTANTS:
            continue
        ok = hs[(hs.pollutant == p) & (hs.flag == "ok")].copy()
        ok["hour"] = ok.time_start.dt.hour
        m = ok.pivot_table(index="date", columns="hour", values="value")
        # keep all 24 hour columns: fixed calibration hours are never "ok", and dropping their column
        # would shift every later hour one place to the left in the profiles
        m = m.reindex(columns=range(24))
        m = m[m.notna().sum(axis=1) >= 20].interpolate(axis=1, limit_direction="both")
        if len(m) < 60:
            continue
        X = np.log1p(m.clip(lower=0).values) if p.startswith("PM") else m.values
        dates = pd.to_datetime(m.index)
        res = {"n_days": len(m), "transform": "log1p" if p.startswith("PM") else "none", "k": {}}
        for k in range(2, 7):
            km = KMeans(k, n_init=10, random_state=0).fit(X)
            order = m.groupby(km.labels_).mean().mean(axis=1).sort_values().index
            rank = {c: i for i, c in enumerate(order)}
            lab = np.array([rank[c] for c in km.labels_])
            prof = []
            for c in range(k):
                sel = m[lab == c]
                dd = dates[lab == c]
                prof.append({"median": [round(float(x), 1) for x in sel.median()],
                             "q25": [round(float(x), 1) for x in sel.quantile(.25)],
                             "q75": [round(float(x), 1) for x in sel.quantile(.75)],
                             "n": int(len(sel)),
                             "fri_sat": round(float(((dd.dayofweek == 4) | (dd.dayofweek == 5)).mean()), 3),
                             "months": [int(x) for x in pd.Series(dd.month).value_counts().reindex(range(1, 13), fill_value=0)]})
            res["k"][str(k)] = {"silhouette": round(float(silhouette_score(X, km.labels_)), 3),
                                "labels": dict(zip(m.index, map(int, lab))), "types": prof}
        (OUT / "clusters" / f"{st.station_id}_{p}.json").write_text(json.dumps(res, separators=(",", ":")))

d[["station_id", "pollutant", "date", "mean", "max", "n_hours"]].to_csv(OUT / "daily.csv", index=False)
(OUT / "meta.json").write_text(json.dumps(meta, ensure_ascii=False, indent=1), encoding="utf-8")
print("stations:", [(s["id"], s["pollutants"]) for s in meta["stations"]])
