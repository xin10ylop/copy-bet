# Add each settled corner market's traded volume, so the backtest only uses lines that really traded.
import os, re, json, gzip, time, urllib.request, pandas as pd
HERE = os.path.dirname(os.path.abspath(__file__))
TAGS = ["epl", "la-liga", "sea", "bundesliga", "ligue-1", "ucl", "uel"]
def get(url):
    for i in range(5):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0", "Accept-Encoding": "gzip"})
            with urllib.request.urlopen(req, timeout=30) as r:
                raw = r.read(); return json.loads(gzip.decompress(raw) if r.headers.get("Content-Encoding") == "gzip" else raw)
        except Exception: time.sleep(2 * (i + 1))
vol = {}
for tag in TAGS:
    for off in range(0, 6000, 100):
        page = get(f"https://gamma-api.polymarket.com/events?tag_slug={tag}&closed=true&limit=100&offset={off}&order=startDate&ascending=false")
        if not page: break
        for e in page:
            if not e["slug"].endswith("-total-corners"): continue
            for m in e.get("markets", []):
                q = m["question"].split(":", 1)[-1].strip()
                x = re.match(r"(?:(.*) )?O/U (\d+\.5) (?:Total )?Corners$", q)
                if x and "1st Half" not in q: vol[(e["slug"], x.group(1) or "", float(x.group(2)))] = float(m.get("volumeNum") or m.get("volume") or 0)
        d = re.search(r"(\d{4}-\d{2}-\d{2})", page[-1]["slug"])
        if len(page) < 100 or (d and d.group(1) < "2026-08-01"): break
H = pd.read_pickle(f"{HERE}/pm_corner_history.pkl")
H["volume"] = [vol.get((r.slug, r.who, r.line), 0.0) for r in H.itertuples()]
H.to_pickle(f"{HERE}/pm_corner_history.pkl")
print(H.volume.describe().round(0).to_string()); print("lines with volume >= $500:", (H.volume >= 500).sum(), "of", len(H))
print("price exactly ~0.50 (untraded default):", ((H.pre_over - 0.5).abs() < 0.006).sum())
