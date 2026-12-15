"""Design-space sketches: 2-3 alternative idioms per analytical task, drawn from the real data.

Run from the project root:  python scripts/sketches.py
Output: docs/design/T*_*.png
These are quick static prototypes for comparing idioms, not the final interactive views.
"""
from pathlib import Path

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
import pandas as pd
from matplotlib.colors import ListedColormap
from sklearn.cluster import KMeans
from sklearn.decomposition import PCA

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "docs" / "design"
OUT.mkdir(parents=True, exist_ok=True)

plt.rcParams.update({"font.size": 9, "axes.spines.top": False, "axes.spines.right": False,
                     "figure.dpi": 130, "savefig.bbox": "tight"})
SEQ = "YlOrRd"
STATION_COLORS = {"beer-sheva": "#1f77b4", "arad": "#ff7f0e", "kuseife": "#2ca02c",
                  "ketura": "#9467bd", "neot-hovav": "#8c564b"}

h = pd.read_csv(ROOT / "data/processed/hourly.csv", parse_dates=["time_start"])
h["date"] = pd.to_datetime(h["date"])
h["hour"] = h.time_start.dt.hour
d = pd.read_csv(ROOT / "data/processed/daily.csv", parse_dates=["date"])
YEAR = 2025
ST = "beer-sheva"


def ok(station, pollutant, year=YEAR):
    g = h[(h.station_id == station) & (h.pollutant == pollutant) & (h.date.dt.year == year)]
    return g[g.flag == "ok"]


def save(fig, name, title):
    fig.suptitle(title, x=0.01, ha="left", fontsize=11, fontweight="bold")
    fig.savefig(OUT / name)
    plt.close(fig)
    print("wrote", name)


# ---------- T1: daily / weekly cycle (Discover -> cyclic trend) ----------
g = ok(ST, "NO2")
mat = g.pivot_table(index="hour", columns="date", values="value")
fig, ax = plt.subplots(1, 3, figsize=(15, 4), gridspec_kw={"width_ratios": [2.2, 1, 1]})
im = ax[0].imshow(mat.values, aspect="auto", cmap=SEQ, origin="lower",
                  extent=[0, mat.shape[1], 0, 24], vmax=np.nanpercentile(mat.values, 98))
ax[0].set(title="A  Hour x day heatmap", xlabel=f"day of {YEAR}", ylabel="hour (UTC+2)")
fig.colorbar(im, ax=ax[0], label="NO2 µg/m³")
season = g.date.dt.month.map({12: "winter", 1: "winter", 2: "winter", 3: "spring", 4: "spring", 5: "spring",
                              6: "summer", 7: "summer", 8: "summer", 9: "autumn", 10: "autumn", 11: "autumn"})
for s, c in zip(["winter", "spring", "summer", "autumn"], ["#1f77b4", "#2ca02c", "#d62728", "#ff7f0e"]):
    prof = g[season == s].groupby("hour").value.median()
    ax[1].plot(prof.index, prof.values, color=c, label=s)
ax[1].set(title="B  Median daily profile by season", xlabel="hour", ylabel="NO2 µg/m³", xticks=range(0, 24, 6))
ax[1].legend(frameon=False)
ax2 = fig.add_subplot(1, 3, 3, projection="polar")
ax[2].remove()
theta = np.linspace(0, 2 * np.pi, 25)
for s, c in zip(["winter", "summer"], ["#1f77b4", "#d62728"]):
    prof = g[season == s].groupby("hour").value.median().reindex(range(24))
    ax2.plot(theta, np.r_[prof.values, prof.values[0]], color=c, label=s)
ax2.set_theta_zero_location("N"); ax2.set_theta_direction(-1)
ax2.set_xticks(np.linspace(0, 2 * np.pi, 8, endpoint=False), [f"{x:02d}" for x in range(0, 24, 3)])
ax2.set_title("C  Radial daily profile", pad=12)
save(fig, "T1_cycles.png", f"T1  When is NO2 highest during the day? (Be'er Sheva {YEAR})")

# ---------- T2: dust events (Locate / Identify -> outliers) ----------
pm = d[(d.station_id == ST) & (d.pollutant == "PM10") & (d.date.dt.year == YEAR)].set_index("date")["mean"]
pm = pm.reindex(pd.date_range(f"{YEAR}-01-01", f"{YEAR}-12-31"))
THR = 130  # daily PM10 environmental value used for marking (µg/m³); to confirm against the regulations
fig, ax = plt.subplots(2, 1, figsize=(15, 6.5), gridspec_kw={"height_ratios": [1.3, 1]})
cal = pd.DataFrame({"v": pm.values, "dow": (pm.index.dayofweek + 1) % 7, "week": pm.index.isocalendar().week.values})
cal.loc[(pm.index.month == 12) & (cal.week == 1), "week"] = 53
cal.loc[(pm.index.month == 1) & (cal.week >= 52), "week"] = 0
grid = cal.pivot_table(index="dow", columns="week", values="v")
ax[0].imshow(grid.values, cmap=SEQ, aspect="equal", vmax=200, origin="upper")
for _, r in cal[cal.v > THR].iterrows():
    x = list(grid.columns).index(r.week); y = list(grid.index).index(r.dow)
    ax[0].add_patch(plt.Rectangle((x - .5, y - .5), 1, 1, fill=False, ec="black", lw=1.2))
ax[0].set_yticks(range(7), ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"])
ax[0].set(title=f"A  Calendar heatmap of daily mean PM10 (outline = above {THR})", xlabel="week of year")
ax[1].plot(pm.index, pm.values, color="#555", lw=.8)
ax[1].axhline(THR, color="black", ls="--", lw=.8)
ax[1].fill_between(pm.index, THR, pm.values, where=pm.values > THR, color="#d62728", alpha=.5)
ax[1].set(title="B  Linear timeline with threshold (log scale)", ylabel="PM10 µg/m³ (daily mean)", yscale="log")
save(fig, "T2_events.png", f"T2  When were the dust events and how long did they last? (Be'er Sheva {YEAR})")

# ---------- T3: compare stations (Compare -> similarity) ----------
pol = "PM2.5"
stations = ["beer-sheva", "arad", "kuseife", "ketura"]
fig = plt.figure(figsize=(15, 7.5))
gs = fig.add_gridspec(2, 5, height_ratios=[1, 1.1], hspace=0.45)
for i, s in enumerate(stations):
    a = fig.add_subplot(gs[0, i])
    g = ok(s, pol)
    q = g.groupby("hour").value.quantile([.25, .5, .75]).unstack()
    a.fill_between(q.index, q[.25], q[.75], color=STATION_COLORS[s], alpha=.25)
    a.plot(q.index, q[.5], color=STATION_COLORS[s])
    a.set(title=s, ylim=(0, 30), xticks=range(0, 24, 6), xlabel="hour")
    if i == 0:
        a.set_ylabel(f"{pol} µg/m³")
fig.text(0.01, 0.93, "A  Small multiples, shared scale: median and IQR by hour", fontweight="bold")
a = fig.add_subplot(gs[0, 4])
for s in stations:
    a.plot(ok(s, pol).groupby("hour").value.median(), color=STATION_COLORS[s], label=s)
a.set(title="B  Overlay", xticks=range(0, 24, 6), xlabel="hour"); a.legend(frameon=False, fontsize=7)
# C: horizon graph of daily means, 2 bands
a = fig.add_subplot(gs[1, :])
band = 15
for i, s in enumerate(stations):
    v = d[(d.station_id == s) & (d.pollutant == pol) & (d.date.dt.year == YEAR)].set_index("date")["mean"]
    v = v.reindex(pd.date_range(f"{YEAR}-01-01", f"{YEAR}-12-31"))
    base = (len(stations) - 1 - i) * 1.2
    for k, alpha in enumerate([.35, .7, 1.0]):
        layer = np.clip(v.values - k * band, 0, band) / band
        a.fill_between(v.index, base, base + layer, color=STATION_COLORS[s], alpha=alpha, lw=0, step="mid")
    a.text(v.index[0] - pd.Timedelta(days=3), base + .4, s, ha="right", fontsize=8)
a.set(yticks=[], title=f"C  Horizon graphs of daily mean {pol} (band = {band} µg/m³, darker = higher)")
save(fig, "T3_compare.png", f"T3  How do stations differ? ({pol}, {YEAR})")

# ---------- T4: relation to weather (Summarize -> correlation) ----------
o3 = ok(ST, "O3").set_index("time_start").value
t = ok(ST, "Temp").set_index("time_start").value
j = pd.concat([o3.rename("o3"), t.rename("t")], axis=1).dropna()
j["hour"] = j.index.hour
fig, ax = plt.subplots(1, 3, figsize=(15, 4))
sc = ax[0].scatter(j.t, j.o3, c=j.hour, cmap="twilight", s=3, alpha=.5)
fig.colorbar(sc, ax=ax[0], label="hour (cyclic colour map)")
ax[0].set(title="A  Scatter, colour = hour", xlabel="temperature °C", ylabel="O3 µg/m³")
hb = ax[1].hexbin(j.t, j.o3, gridsize=35, cmap="Greys", mincnt=1, bins="log")
fig.colorbar(hb, ax=ax[1], label="hours (log)")
ax[1].set(title="B  Binned density (hexbin)", xlabel="temperature °C")
wk = j.loc[f"{YEAR}-07-01":f"{YEAR}-07-14"]
z = (wk - wk.mean()) / wk.std()
ax[2].plot(z.index, z.o3, label="O3 (z)", color="#d62728"); ax[2].plot(z.index, z.t, label="temperature (z)", color="#1f77b4")
ax[2].set(title="C  Aligned series, 2 weeks of July (standardised)"); ax[2].legend(frameon=False)
ax[2].tick_params(axis="x", rotation=30)
save(fig, "T4_weather.png", f"T4  Is ozone related to temperature? (Be'er Sheva {YEAR}, r = {j.o3.corr(j.t):.2f})")

# ---------- T5: data availability (Locate -> gaps) ----------
flags = ["ok", "calibration", "low_samples", "invalid", "down", "missing"]
cmap = ListedColormap(["#d9d9d9", "#9ecae1", "#fdd0a2", "#fb6a4a", "#a50f15", "#ffffff"])
fig, ax = plt.subplots(2, 1, figsize=(15, 6), gridspec_kw={"height_ratios": [1.2, 1], "hspace": 0.45})
rows = [(s, "NO2") for s in ["beer-sheva", "arad", "ketura", "neot-hovav"]] + [(s, "PM10") for s in ["beer-sheva", "arad", "kuseife", "neot-hovav"]]
codes = []
for s, p in rows:
    g = h[(h.station_id == s) & (h.pollutant == p) & (h.date.dt.year == YEAR)]
    # daily calibration hours are expected, so they count as ok here
    c = g.flag.replace({"calibration": "ok"}).map({f: i for i, f in enumerate(flags)}).fillna(5)
    worst = g.assign(c=c).groupby("date").c.max()
    codes.append(worst.reindex(pd.date_range(f"{YEAR}-01-01", f"{YEAR}-12-31")).fillna(5).values)
ax[0].imshow(np.array(codes), aspect="auto", cmap=cmap, vmin=-.5, vmax=5.5, interpolation="nearest")
ax[0].set_yticks(range(len(rows)), [f"{s} · {p}" for s, p in rows])
ax[0].set(title="A  Availability strip: worst flag of each day, calibration hours treated as ok (grey ok, orange few samples, red invalid/down, white missing)")
g = h[(h.station_id == ST) & (h.pollutant == "NO2") & (h.date.dt.year == YEAR)]
mat = g.pivot_table(index="hour", columns="date", values="value")
ax[1].imshow(mat.values, aspect="auto", cmap=SEQ, origin="lower", vmax=40)
calm = g[g.flag == "calibration"].pivot_table(index="hour", columns="date", values="value", aggfunc="size").reindex(index=mat.index, columns=mat.columns)
yy, xx = np.where(calm.notna().values)
ax[1].scatter(xx, yy, s=.2, color="#2b8cbe")
ax[1].set(title="B  Gaps inside the heatmap: white = no valid value, blue dots = calibration hours", ylabel="hour", xlabel=f"day of {YEAR}")
save(fig, "T5_gaps.png", f"T5  Where are values missing, and why? ({YEAR})")

# ---------- T6: derived day types (Derive + Summarize -> features) ----------
g = ok(ST, "NO2")
m = g.pivot_table(index="date", columns="hour", values="value")
m = m[m.notna().sum(axis=1) >= 20].interpolate(axis=1, limit_direction="both")
K = 4
km = KMeans(K, n_init=10, random_state=0).fit(m.values)
lab = pd.Series(km.labels_, index=m.index)
order = m.groupby(lab).mean().mean(axis=1).sort_values().index  # sort clusters by level
rank = {c: i for i, c in enumerate(order)}
lab = lab.map(rank)
ccol = ["#bdbdbd", "#6baed6", "#fd8d3c", "#a63603"]
fig = plt.figure(figsize=(15, 7))
gs = fig.add_gridspec(2, 4, height_ratios=[1, 1], hspace=0.45)
for c in range(K):
    a = fig.add_subplot(gs[0, c])
    sel = m[lab == c]
    a.plot(sel.columns, sel.T.values, color=ccol[c], alpha=.08, lw=.6)
    a.plot(sel.columns, sel.median(), color="black", lw=1.5)
    fs = ((sel.index.dayofweek == 4) | (sel.index.dayofweek == 5)).mean() * 100
    a.set(title=f"type {c + 1}: {len(sel)} days, Fri/Sat {fs:.0f}%", ylim=(0, 60), xticks=range(0, 24, 6), xlabel="hour")
fig.text(0.01, 0.93, "A  Cluster profiles (all days thin, median thick)", fontweight="bold")
a = fig.add_subplot(gs[1, :3])
full = lab.reindex(pd.date_range(f"{YEAR}-01-01", f"{YEAR}-12-31"))
cal = pd.DataFrame({"c": full.values, "dow": (full.index.dayofweek + 1) % 7, "week": full.index.isocalendar().week.values})
cal.loc[(full.index.month == 12) & (cal.week == 1), "week"] = 53
cal.loc[(full.index.month == 1) & (cal.week >= 52), "week"] = 0
grid = cal.pivot_table(index="dow", columns="week", values="c", dropna=False)
a.imshow(grid.values, cmap=ListedColormap(ccol), vmin=-.5, vmax=K - .5, aspect="equal")
a.set_yticks(range(7), ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"])
a.set(title="B  Calendar coloured by day type (van Wijk & van Selow style)", xlabel="week of year")
a = fig.add_subplot(gs[1, 3])
xy = PCA(2).fit_transform(m.values)
a.scatter(xy[:, 0], xy[:, 1], c=[ccol[c] for c in lab.values], s=8)
a.set(title="C  Days in 2D (PCA)", xticks=[], yticks=[])
from sklearn.metrics import silhouette_score
save(fig, "T6_day_types.png", f"T6  Which kinds of days exist? (NO2 daily profiles, Be'er Sheva {YEAR}, k = {K}, "
                               f"silhouette = {silhouette_score(m.values, km.labels_):.2f})")
