"""Scalability test: compare the website on the real data with a synthetic copy that has 10x the stations.

Each station is duplicated (values and gaps unchanged), so this tests loading and drawing, not new patterns.
Needs Playwright, which the project itself does not use:
    pip install playwright && playwright install chromium
Run from the project root:  python tests/scale_test.py [folder for screenshots]
"""
import functools
import http.server
import json
import shutil
import statistics
import sys
import tempfile
import threading
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
FACTOR, RUNS = 10, 3


def build(dst: Path) -> None:
    """Copy site/ to dst and add FACTOR-1 copies of every station."""
    shutil.copytree(ROOT / "site", dst)
    data = dst / "data"
    meta = json.loads((data / "meta.json").read_text(encoding="utf-8"))
    base = list(meta["stations"])
    lines = (data / "daily.csv").read_text().splitlines()
    rows = lines[1:]
    for n in range(1, FACTOR):
        for s in base:
            meta["stations"].append({**s, "id": f"{s['id']}-{n}"})
            for sub in ("hourly", "clusters"):
                for f in (data / sub).glob(f"{s['id']}_*.json"):
                    shutil.copy(f, f.with_name(f.name.replace(s["id"], f"{s['id']}-{n}", 1)))
        for r in rows:
            sid, rest = r.split(",", 1)
            lines.append(f"{sid}-{n},{rest}")
    (data / "meta.json").write_text(json.dumps(meta, ensure_ascii=False), encoding="utf-8")
    (data / "daily.csv").write_text("\n".join(lines) + "\n")
    app = dst / "app.js"
    patch = (f"\nfor (const id of Object.keys(STATION_LABEL)) for (let n = 1; n < {FACTOR}; n++) "
             "{ STATION_LABEL[`${id}-${n}`] = `${STATION_LABEL[id]} #${n}`; STATION_COLORS[`${id}-${n}`] = STATION_COLORS[id]; }\n")
    app.write_text(app.read_text(encoding="utf-8").replace("const TEMP_STATIONS", patch + "const TEMP_STATIONS", 1), encoding="utf-8")


def serve(folder: Path) -> str:
    class Quiet(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *a): pass
    srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Quiet, directory=str(folder)))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return f"http://127.0.0.1:{srv.server_port}/index.html"


# run one action, wait until every view has been redrawn and painted, return milliseconds
TIMED = """async act => { const t = performance.now(); (0, eval)(act); await busy;
  await new Promise(r => requestAnimationFrame(() => setTimeout(r))); return performance.now() - t; }"""
ACTIONS = {
    "switch pollutant": "document.querySelectorAll('#pol button')[1].click()",
    "brush a period": "S.range = [parseISO('2026-01-01'), parseISO('2026-03-01')]; update()",
    "select a day": "S.day = '2026-02-14'; update()",
}


def measure(browser, url: str, cmp: str, shot: Path | None) -> dict:
    out: dict = {"initial load": []} | {k: [] for k in ACTIONS}
    for run in range(RUNS):
        page = browser.new_page(viewport={"width": 1440, "height": 900})
        page.route("**/*googleapis*", lambda r: r.abort())
        page.goto(url + "#pol=NO2&st=beer-sheva&cmp=" + cmp)
        page.wait_for_function("document.querySelector('#weather .axis') && document.querySelectorAll('#profiles .prof').length === S.compare.length")
        out["initial load"].append(page.evaluate("async () => { await busy; return performance.now(); }"))
        if shot and run == 0:
            page.wait_for_timeout(500)
            print("  page height", page.evaluate("document.body.scrollHeight"), "| bar", page.evaluate("document.querySelector('.selector').offsetHeight"),
                  "| period chart", page.evaluate("document.querySelector('#timeline').getBoundingClientRect().height"))
            page.evaluate("document.querySelector('#p-timeline').scrollIntoView()")
            page.screenshot(path=str(shot))
        for k, act in ACTIONS.items():
            out[k].append(page.evaluate(TIMED, act))
        page.close()
    return {k: round(statistics.median(v)) for k, v in out.items()}


def main() -> None:
    shots = Path(sys.argv[1]) if len(sys.argv) > 1 else None
    with tempfile.TemporaryDirectory() as tmp:
        big = Path(tmp) / "site10"
        build(big)
        stations = [s["id"] for s in json.loads((ROOT / "site/data/meta.json").read_text(encoding="utf-8"))["stations"] if "NO2" in s["pollutants"]]
        many = [s["id"] for s in json.loads((big / "data/meta.json").read_text(encoding="utf-8"))["stations"] if "NO2" in s["pollutants"]]
        four = "beer-sheva,ashdod,arad,ketura"
        one, ten = serve(ROOT / "site"), serve(big)
        with sync_playwright() as p:
            b = p.chromium.launch()
            for name, url, cmp in [("1x, 4 stations", one, four), (f"1x, all {len(stations)} NO2 stations", one, ",".join(stations)),
                                   ("10x, 4 stations", ten, four), (f"10x, all {len(many)} NO2 stations", ten, ",".join(many))]:
                shot = shots / "scale_10x.png" if shots and len(cmp.split(",")) > 10 else None
                print(name, measure(b, url, cmp, shot), flush=True)
            b.close()


if __name__ == "__main__":
    main()
