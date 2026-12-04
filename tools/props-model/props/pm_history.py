# Real-money backtest data: every settled Polymarket corners market since Aug 2026, with the price you could have
# bought at shortly before kick-off (CLOB price history) and the result. Output: pm_corner_history.pkl
import os, re, json, gzip, time, urllib.request, concurrent.futures as cf, pandas as pd
HERE = os.path.dirname(os.path.abspath(__file__))
TAGS = {"epl": "E0", "la-liga": "SP1", "sea": "I1", "bundesliga": "D1", "ligue-1": "F1", "ucl": "UCL", "uel": "UEL"}
def get(url, tries=5):
    for i in range(tries):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0", "Accept-Encoding": "gzip"})
            with urllib.request.urlopen(req, timeout=30) as r:
                raw = r.read(); return json.loads(gzip.decompress(raw) if r.headers.get("Content-Encoding") == "gzip" else raw)
        except Exception:
            time.sleep(1.5 * (i + 1))
    return None
rows = []
for tag, lg in TAGS.items():
    for off in range(0, 6000, 100):
        page = get(f"https://gamma-api.polymarket.com/events?tag_slug={tag}&closed=true&limit=100&offset={off}&order=startDate&ascending=false")
        if not page: break
        for e in page:
            if not e["slug"].endswith("-total-corners"): continue
            title = e["title"].replace(" - Total Corners", ""); parts = title.split(" vs. ")
            if len(parts) != 2: continue
            for m in e.get("markets", []):
                q = m["question"].split(":", 1)[-1].strip()
                if "1st Half" in q: continue
                x = re.match(r"(?:(.*) )?O/U (\d+\.5) (?:Total )?Corners$", q)
                res = json.loads(m.get("outcomePrices") or "[]"); toks = json.loads(m.get("clobTokenIds") or "[]")
                if not x or len(res) != 2 or len(toks) != 2 or res[0] not in ("0", "1"): continue
                rows.append(dict(lg=lg, slug=e["slug"], start=e.get("startTime"), home=parts[0], away=parts[1], who=x.group(1) or "", line=float(x.group(2)),
                                 over_won=res[0] == "1", tok_over=toks[0], tok_under=toks[1]))
        last = page[-1]["slug"]; d = re.search(r"(\d{4}-\d{2}-\d{2})", last)
        if len(page) < 100 or (d and d.group(1) < "2026-08-01"): break
M = pd.DataFrame(rows).drop_duplicates(["slug", "who", "line"])
M = M[M.start.notna()]
print("settled corner lines:", len(M), "games:", M.slug.nunique(), M.lg.value_counts().to_dict(), flush=True)
def pre_price(tok, start):
    t0 = int(pd.Timestamp(start).timestamp())
    h = get(f"https://clob.polymarket.com/prices-history?market={tok}&startTs={t0 - 6 * 3600}&endTs={t0}&fidelity=5")
    pts = (h or {}).get("history") or []
    pts = [p for p in pts if p["t"] <= t0 - 15 * 60]          # at least 15 min before kick-off
    return (pts[-1]["p"], t0 - pts[-1]["t"]) if pts else (None, None)
out = []
with cf.ThreadPoolExecutor(8) as ex:
    futs = {ex.submit(pre_price, r.tok_over, r.start): i for i, r in enumerate(M.itertuples())}
    for n, f in enumerate(cf.as_completed(futs)):
        i = futs[f]; p, age = f.result(); out.append((i, p, age))
        if n % 1000 == 0: print("prices", n, "of", len(M), flush=True)
for i, p, age in out: M.iloc[i, M.columns.get_loc("line")]  # keep order
P = pd.DataFrame(out, columns=["i", "pre_over", "age_s"]).set_index("i").sort_index()
M = M.reset_index(drop=True).join(P)
M.to_pickle(f"{HERE}/pm_corner_history.pkl")
print("with pre-match price:", M.pre_over.notna().sum(), "of", len(M))
