# The model's own selection step: price every line in odds/*.csv (any bookmaker, standard format),
# apply the backtested rules, and output (1) the safe list, (2) value legs, (3) the model slip per bookmaker.
# Odds CSV format: bookmaker,game,market,team,line,side,odds,bet_builder,notes
import glob, os, sys, difflib, itertools, datetime as dt, numpy as np, pandas as pd
from scipy.stats import nbinom, poisson
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(HERE)
L = pd.read_pickle(f"{HERE}/week_legs.pkl")
import json
AL = json.load(open(f"{HERE}/alphas.json"))
FX = pd.read_pickle(f"{HERE}/matches_fx.pkl"); FX = FX[FX.is_fx == 1]
MU = L.groupby(["match", "t"]).exp.first()
MATCHES = L.match.unique().tolist()
CTX = {f"{r.HomeTeam} v {r.AwayTeam}": r for _, r in FX.iterrows()}
RED = {"T": 0.181, "H": 0.084, "A": 0.097}                     # red cards per game (league average, last 3 seasons)
RULES = dict(overs_only=True, min_p=0.55, min_ev=0.05, min_ev_cards=0.10, cards_over_haircut=0.02, slip_sizes=(2, 3, 4), kelly_frac=0.25)

def sim(a, b): return difflib.SequenceMatcher(None, a.lower(), b.lower()).ratio()
def counts(mu, a, n=70):
    k = np.arange(n); return poisson.pmf(k, mu) if a < 1e-3 else nbinom.pmf(k, 1 / a, (1 / a) / ((1 / a) + mu))
def dist(t, side, kind, points):
    p = counts(MU[(match, t)], AL[t])
    if kind == "Y" and points:                                  # card points: yellow = 1, red = 2
        r = poisson.pmf(np.arange(4), RED[side]); out = np.zeros(len(p) + 8)
        for j, pr in enumerate(r): out[2 * j: 2 * j + len(p)] += pr * p
        p = out
    return p

files = sorted(glob.glob(f"{ROOT}/odds/*.csv"))
if not files: sys.exit(f"no odds files in {ROOT}/odds/")
rows = []
for f in files:
    B = pd.read_csv(f)
    B = B[pd.to_numeric(B.odds, errors="coerce").notna() & pd.to_numeric(B.line, errors="coerce").notna()].copy()
    for _, r in B.iterrows():
        game = str(r.game).split(" (")[0]
        match = max(MATCHES, key=lambda m: sim(game, m))
        if sim(game, match) < 0.5: continue
        h, a = match.split(" v ")
        team = r.team.strip() if isinstance(r.team, str) else ""
        side = "T" if not team else ("H" if sim(team, h) >= sim(team, a) else "A")
        mk = str(r.market).lower()
        kind = "C" if "corner" in mk else "F" if "foul" in mk else "Y" if ("card" in mk or "booking" in mk or "yellow" in mk) else None
        if not kind or (match, side + kind) not in MU: continue
        points = kind == "Y" and "yellow" not in mk                    # "cards"/"card points" include reds
        p = dist(side + kind, side, kind, points)
        line, odds, over = float(r.line), float(r.odds), str(r.side).lower().startswith("o")
        if line == int(line):                                          # whole line: exact count is refunded
            k = int(line); pw = p[k + 1:].sum() if over else p[:k].sum(); pe = p[k]; prob = pw / (1 - pe); ev = pw * odds + pe - 1
        else:
            po = p[int(np.floor(line)) + 1:].sum(); prob = po if over else 1 - po; ev = prob * odds - 1
        c = CTX.get(match)
        euro = bool(c is not None and c.is_euro == 1)
        hot = bool(c is not None and ((c.both_top == 1) or (pd.notna(c.h2h_TY) and c.h2h_TY > 0.8)))
        # backtested adjustments
        if kind == "Y" and over: prob -= RULES["cards_over_haircut"]; ev = prob * odds - 1
        veto = ""
        if euro and not over: veto = "under in European game"
        elif hot and not over and kind in ("Y", "F"): veto = "card/foul under in top-v-top or heated fixture"
        name = {"C": "corners", "F": "fouls", "Y": "card pts" if points else "yellows"}[kind]
        rows.append(dict(book=r.bookmaker, match=match, t=side + kind, line=line, points=points, date=str(c.date.date()) if c is not None else "", leg=f"{'Over' if over else 'Under'} {line:g} {team or 'match'} {name}", kind=kind, over=over,
                         exp=MU[(match, side + kind)], p=prob, odds=odds, fair=1 / prob, ev=ev, veto=veto))
R = pd.DataFrame(rows)
need = np.where(R.kind == "Y", RULES["min_ev_cards"], RULES["min_ev"])
R["value"] = (R.p >= RULES["min_p"]) & (R.ev >= need) & (R.veto == "") & (R.over | (not RULES["overs_only"]))
R["safe"] = (R.p >= 0.95) & R.over & (R.veto == "") & (R.odds >= R.fair)
out = f"{ROOT}/output"; os.makedirs(out, exist_ok=True)
R.to_csv(f"{out}/priced_lines.csv", index=False)
pd.set_option("display.width", 230)
fmt = lambda d: d.assign(exp=d.exp.round(1), p=(100 * d.p).round(1), fair=d.fair.round(2), ev=(100 * d.ev).round(1))
print(f"Priced {len(R)} lines from {len(files)} odds file(s); bookmaker margin on average {100*R.ev.mean():+.1f}%")
S = R[R.safe]
print(f"\n== SAFE LIST (>=95%, overs, priced at or above fair): {len(S)} legs ==")
if len(S): print(fmt(S)[["book", "match", "leg", "p", "odds", "fair"]].to_string(index=False))
V = R[R.value].sort_values("ev", ascending=False)
print(f"\n== VALUE LEGS ({len(V)}) ==")
print(fmt(V)[["book", "match", "leg", "exp", "p", "odds", "fair", "ev"]].to_string(index=False))
print(f"\n== MODEL SLIPS (one leg per match, one bookmaker) ==")
slips = []
for book, g in V.groupby("book"):
    g = g.sort_values("ev", ascending=False).drop_duplicates("match")
    for n in RULES["slip_sizes"]:
        if len(g) < n: continue
        legs = g.head(n)
        P, O = legs.p.prod(), legs.odds.prod(); ev = P * O - 1
        kelly = max(ev / (O - 1), 0) * RULES["kelly_frac"]
        slips.append(dict(book=book, n=n, legs=" + ".join(f"{l.match}: {l.leg} @{l.odds:.2f}" for l in legs.itertuples()), odds=round(O, 2), p=round(100 * P, 1), fair=round(1 / P, 2), ev=round(100 * ev, 1), stake_pct=round(100 * kelly, 2)))
SL = pd.DataFrame(slips)
if len(SL):
    for _, s in SL.sort_values(["book", "n"]).iterrows():
        print(f"[{s.book}] {s.n} legs | odds {s.odds} | lands {s.p}% | fair {s.fair} | value {s.ev:+}% | stake {s.stake_pct}% of bankroll\n    {s.legs}")
    SL.to_csv(f"{out}/slips.csv", index=False)
# ---- MULTI-SLIP MODE: several slips, each >= min_odds, built from value legs, no match shared between slips,
# bankroll split equally. Reports each slip and the chance that at least one lands.
MULTI = dict(slips=3, min_odds=10.0, max_legs=6)
pool = R[R.value].sort_values("ev", ascending=False)
for book, g in pool.groupby("book"):
    used, built = set(), []
    for _ in range(MULTI["slips"]):
        legs = []
        for l in g.itertuples():
            if l.match in used or any(x.match == l.match for x in legs): continue
            legs.append(l)
            if np.prod([x.odds for x in legs]) >= MULTI["min_odds"] or len(legs) >= MULTI["max_legs"]: break
        if not legs or np.prod([x.odds for x in legs]) < MULTI["min_odds"]: break
        used |= {x.match for x in legs}; built.append(legs)
    if not built: continue
    P = [np.prod([x.p for x in s]) for s in built]; O = [np.prod([x.odds for x in s]) for s in built]
    any_win = 1 - np.prod([1 - p for p in P]); ev = np.mean([p * o for p, o in zip(P, O)]) - 1
    print(f"\n== MULTI-SLIP [{book}]: {len(built)} slips >= {MULTI['min_odds']:g} odds, stake split equally | at least one lands {100*any_win:.0f}% | value {100*ev:+.0f}% ==")
    for i, (s, p, o) in enumerate(zip(built, P, O), 1):
        print(f"  slip {i}: odds {o:.2f} | lands {100*p:.1f}%  ->  " + " + ".join(f"{x.match}: {x.leg} @{x.odds:.2f}" for x in s))

# ---- LANDING MODE: legs that land (overs, >= 80%), never overpaying by more than 2%; one per match
LAND = dict(min_p=0.80, max_overpay=-1.0)   # price ignored: only the chance of landing matters
Lg = R[R.over & (R.veto == "") & (R.p >= LAND["min_p"]) & (R.ev >= LAND["max_overpay"])].sort_values("p", ascending=False)
print(f"\n== LANDING LEGS (overs, >= {int(100*LAND['min_p'])}%, any price): {len(Lg)} ==")
if len(Lg): print(fmt(Lg)[["book", "match", "leg", "exp", "p", "odds", "fair", "ev"]].to_string(index=False))
best = Lg.drop_duplicates("match")
if len(best) >= 2:
    for n in range(2, min(len(best), 5) + 1):
        legs = best.head(n); P, O = legs.p.prod(), legs.odds.prod()
        print(f"  {n} legs (best price per leg, any book): odds {O:.2f} | lands {100*P:.1f}%  ->  " + " + ".join(f"{l.match}: {l.leg} @{l.odds:.2f} [{l.book}]" for l in legs.itertuples()))
Lg.to_csv(f"{out}/landing_legs.csv", index=False)
# log every value leg for later settlement
log = f"{ROOT}/bets_log.csv"
V2 = V.assign(logged=dt.datetime.utcnow().strftime("%Y-%m-%d %H:%M"), result="", actual="")[["logged", "date", "book", "match", "t", "line", "over", "points", "leg", "p", "odds", "fair", "ev", "result", "actual"]]
prev = pd.read_csv(log) if os.path.exists(log) else pd.DataFrame(columns=V2.columns)
V2 = pd.concat([prev, V2]).drop_duplicates(["date", "book", "match", "leg"], keep="first")
V2.to_csv(log, index=False)
print(f"\nLogged {len(V2)} value legs to {log}")
