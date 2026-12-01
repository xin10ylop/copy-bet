# Referees from FotMob public pages: league fixture pages -> match ids -> match page -> referee name.
# Resumable (appends to refs.jsonl), modest concurrency.
import json, re, os, time, urllib.request, concurrent.futures as cf
import os as _os
S = _os.path.dirname(_os.path.abspath(__file__))
LEAGUES = {"SP1": (87, "laliga"), "I1": (55, "serie"), "D1": (54, "bundesliga"), "F1": (53, "ligue-1"), "N1": (57, "eredivisie"), "P1": (61, "liga-portugal"),
           "B1": (40, "first-division-a"), "T1": (71, "super-lig"), "UCL": (42, "champions-league"), "UEL": (73, "europa-league"), "UECL": (10216, "conference-league")}
SEASONS = ["2022-2023", "2023-2024", "2024-2025", "2025-2026", "2026-2027"]
UA = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36", "Accept-Encoding": "identity"}
def get(url):
    for i in range(4):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=30) as r: return r.read().decode("utf-8", "ignore")
        except Exception as e:
            time.sleep(2 + 3 * i)
    return ""
OUT = f"{S}/refs.jsonl"
done = set()
if os.path.exists(OUT):
    for l in open(OUT): done.add(json.loads(l)["id"])
matches = []
for lg, (lid, slug) in LEAGUES.items():
    for sea in SEASONS:
        h = get(f"https://www.fotmob.com/leagues/{lid}/fixtures/{slug}?season={sea}")
        m = re.search(r'<script id="__NEXT_DATA__"[^>]*>(.*?)</script>', h, re.S)
        if not m: print("no page", lg, sea, flush=True); continue
        am = json.loads(m.group(1))["props"]["pageProps"].get("fixtures", {}).get("allMatches", [])
        fin = [x for x in am if x["status"].get("finished") and not x["status"].get("cancelled")]
        for x in fin: matches.append({"lg": lg, "season": sea, "id": x["id"], "url": x["pageUrl"].split("#")[0], "utc": x["status"]["utcTime"], "home": x["home"]["name"], "away": x["away"]["name"]})
        print(lg, sea, len(fin), flush=True)
        time.sleep(0.5)
todo = [x for x in matches if x["id"] not in done]
print("matches", len(matches), "to fetch", len(todo), flush=True)
def one(x):
    h = get(f"https://www.fotmob.com{x['url']}")
    r = re.search(r'RefereeName[^>]*>([^<]+)<', h)
    x = dict(x); x["ref"] = r.group(1).strip() if r else None; x["ok"] = bool(h)
    time.sleep(0.25)
    return x
n = 0
with open(OUT, "a") as f, cf.ThreadPoolExecutor(4) as ex:
    for x in ex.map(one, todo):
        f.write(json.dumps(x) + "\n"); n += 1
        if n % 250 == 0: f.flush(); print("fetched", n, "of", len(todo), time.strftime("%H:%M:%S"), flush=True)
print("done", n, flush=True)
