# Every UCL / UEL / UECL match since July 2019 from ESPN: fouls, corners, yellows, reds, shots per team.
import json, datetime as dt, urllib.request, concurrent.futures as cf, pandas as pd, time
import os as _os
S = _os.path.dirname(_os.path.abspath(__file__))
COMPS = {"uefa.champions": "UCL", "uefa.europa": "UEL", "uefa.europa.conf": "UECL"}
days = []
d = dt.date(2019, 7, 1)
while d <= dt.date(2026, 11, 30):
    if d.month not in (6,) and d.weekday() in (0, 1, 2, 3, 4):  # mostly Tue-Thu; keep Mon/Fri for odd dates
        days.append(d)
    d += dt.timedelta(days=1)
def get(comp, day):
    url = f"https://site.api.espn.com/apis/site/v2/sports/soccer/{comp}/scoreboard?dates={day:%Y%m%d}"
    for i in range(4):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={"Accept-Encoding": "identity"}), timeout=20) as r:
                return comp, json.loads(r.read())
        except Exception:
            time.sleep(1 + i)
    return comp, {}
rows = []
jobs = [(c, day) for c in COMPS for day in days]
with cf.ThreadPoolExecutor(12) as ex:
    for comp, data in ex.map(lambda a: get(*a), jobs):
        for e in data.get("events", []):
            c = e["competitions"][0]
            if not c.get("status", {}).get("type", {}).get("completed"): continue
            teams = {t["homeAway"]: t for t in c["competitors"]}
            if set(teams) != {"home", "away"}: continue
            ids = {teams["home"]["team"]["id"]: "H", teams["away"]["team"]["id"]: "A"}
            rec = {"comp": COMPS[comp], "date": e["date"][:10], "eid": e["id"], "HomeTeam": teams["home"]["team"]["displayName"], "AwayTeam": teams["away"]["team"]["displayName"]}
            for side, t in teams.items():
                st = {s["name"]: s.get("displayValue") for s in t.get("statistics", [])}
                p = "H" if side == "home" else "A"
                rec[f"{p}F"], rec[f"{p}C"], rec[f"{p}S"], rec[f"{p}ST"], rec[f"FT{p}G"] = st.get("foulsCommitted"), st.get("wonCorners"), st.get("totalShots"), st.get("shotsOnTarget"), t.get("score")
            hy = ay = hr = ar = 0
            for x in c.get("details", []):
                side = ids.get(x.get("team", {}).get("id"))
                if x.get("yellowCard"): hy, ay = hy + (side == "H"), ay + (side == "A")
                if x.get("redCard"): hr, ar = hr + (side == "H"), ar + (side == "A")
            rec.update(HY=hy, AY=ay, HR=hr, AR=ar, has_details=int(bool(c.get("details"))))
            rows.append(rec)
E = pd.DataFrame(rows).drop_duplicates("eid")
for c in ["HF", "AF", "HC", "AC", "HS", "AS", "HST", "AST", "FTHG", "FTAG"]: E[c] = pd.to_numeric(E[c], errors="coerce")
E.to_pickle(f"{S}/euro.pkl")
print(len(E), E.comp.value_counts().to_dict())
print(E.dropna(subset=["HF", "HC"]).groupby("comp")[["HF", "AF", "HC", "AC", "HY", "AY"]].mean().round(2))
print("with fouls+corners:", E.dropna(subset=["HF", "HC"]).shape[0], "with card details:", int(E.has_details.sum()))
