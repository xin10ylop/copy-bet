# Live Polymarket corner prices for this week's fixtures -> odds/polymarket_<date>.csv (standard odds format).
# Over costs bestAsk; Under costs 1 - bestBid. Odds = 1 / cost.
import os, re, json, difflib, datetime as dt, urllib.request, pandas as pd
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(HERE)
L = pd.read_pickle(f"{HERE}/week_legs.pkl")
FIX = L.drop_duplicates("match")[["match", "lg"]]
TAGS = {"E0": "epl", "SP1": "la-liga", "I1": "sea", "D1": "bundesliga", "F1": "ligue-1", "UCL": "ucl", "UEL": "uel"}
import gzip
def get(url):
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0", "Accept-Encoding": "gzip"})
    with urllib.request.urlopen(req, timeout=30) as r:
        raw = r.read()
        return json.loads(gzip.decompress(raw) if r.headers.get("Content-Encoding") == "gzip" else raw)
def sim(a, b): return difflib.SequenceMatcher(None, a.lower(), b.lower()).ratio()
rows = []
for lg in FIX.lg.unique():
    tag = TAGS.get(lg)
    if not tag: continue
    try: evs = get(f"https://gamma-api.polymarket.com/events?tag_slug={tag}&closed=false&limit=200&order=startDate&ascending=true")
    except Exception as e: print("polymarket fetch failed", tag, e); continue
    for e in evs:
        if not e["slug"].endswith("-total-corners"): continue
        title = e["title"].replace(" - Total Corners", ""); hn, an = (title.split(" vs. ") + [""])[:2]
        best = max(FIX[FIX.lg == lg].match, key=lambda m: sim(m.split(" v ")[0], hn) + sim(m.split(" v ")[1], an))
        if sim(best.split(" v ")[0], hn) + sim(best.split(" v ")[1], an) < 1.0: continue
        h, a = best.split(" v ")
        for m in e.get("markets", []):
            q = m["question"].split(":", 1)[-1].strip()
            if "1st Half" in q: continue
            x = re.match(r"(?:(.*) )?O/U (\d+\.5) (?:Total )?Corners$", q)
            if not x or m.get("bestAsk") is None or m.get("bestBid") is None: continue
            who, line = x.group(1), float(x.group(2))
            team = "" if who is None else (h if sim(who, hn) >= sim(who, an) else a)
            ask, bid = float(m["bestAsk"]), float(m["bestBid"])
            fs = m.get("feeSchedule") or {}
            rate = float(fs.get("rate", 0)) if m.get("feesEnabled") else 0.0   # taker fee = rate x price x (1 - price) per share
            combo = "yes" if m.get("comboStatus") == "enabled" else "no"
            for side, cost in (("Over", ask), ("Under", 1 - bid)):
                if 0 < cost < 1:
                    eff = cost * (1 + rate * (1 - cost))                   # instant (taker) order incl. fee
                    rows.append(["Polymarket", best, "Total corners", team, line, side, round(1 / eff, 3), combo, f"taker incl. {100*rate*(1-cost):.1f}% fee; limit order at {cost:.2f} pays no fee (odds {1/cost:.3f}); liquidity {float(m.get('liquidityNum') or 0):.0f}"])
os.makedirs(f"{ROOT}/odds", exist_ok=True)
out = f"{ROOT}/odds/polymarket_{dt.date.today()}.csv"
pd.DataFrame(rows, columns=["bookmaker", "game", "market", "team", "line", "side", "odds", "bet_builder", "notes"]).to_csv(out, index=False)
print(f"Polymarket: {len(rows)} prices -> {out}")
