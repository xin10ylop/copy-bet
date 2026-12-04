# Covering across bookmakers: for every match/stat, pair an Over at one book with an Under at another.
#  - same line, implied probabilities summing < 100%  -> ARBITRAGE (profit whatever happens)
#  - Under line above Over line                       -> MIDDLE (both win inside the gap)
# Stakes are split so both outcomes outside the middle pay about the same. EV and risk use the model's distribution.
import glob, os, json, difflib, numpy as np, pandas as pd
from scipy.stats import poisson, nbinom
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(HERE)
P = pd.read_csv(f"{ROOT}/output/priced_lines.csv")
AL = json.load(open(f"{HERE}/alphas.json"))
L = pd.read_pickle(f"{HERE}/week_legs.pkl"); MU = L.groupby(["match", "t"]).exp.first()
RED = {"T": 0.181, "H": 0.084, "A": 0.097}
def dist(t, points):
    mu, a = MU[t], AL[t[1]]
    k = np.arange(70); p = poisson.pmf(k, mu) if a < 1e-3 else nbinom.pmf(k, 1 / a, (1 / a) / ((1 / a) + mu))
    if points:
        r = poisson.pmf(np.arange(4), RED[t[1][0]]); o = np.zeros(78)
        for j, pr in enumerate(r): o[2 * j: 2 * j + 70] += pr * p
        p = o
    return p
P = P[P.odds >= 1.01].copy()
P["stat"] = P.t + np.where(P.points.astype(str) == "True", "pts", "")
rows = []
for (match, stat), g in P.groupby(["match", "stat"]):
    ov, un = g[g.over], g[~g.over]
    for o in ov.itertuples():
        for u in un.itertuples():
            if o.book == u.book or u.line < o.line: continue
            # stakes: s_o on Over, s_u on Under, total 1, so the two "only one wins" outcomes return the same
            s_o = u.odds / (o.odds + u.odds); s_u = 1 - s_o
            ret_one = s_o * o.odds                       # = s_u * u.odds
            d = dist((match, stat[:2]), stat.endswith("pts"))
            k = np.arange(len(d))
            win_o, win_u = k > o.line, k < u.line
            ret = np.where(win_o & win_u, s_o * o.odds + s_u * u.odds, np.where(win_o, s_o * o.odds, np.where(win_u, s_u * u.odds, 0.0)))
            ev = (d * ret).sum() - 1; p_loss = d[ret < 1].sum(); p_both = d[win_o & win_u].sum()
            kind = "ARBITRAGE" if (u.line == o.line and ret_one > 1) else ("MIDDLE" if u.line > o.line else "cover")
            rows.append(dict(match=match, stat=stat, kind=kind, over=f"Over {o.line:g} @{o.odds:.2f} [{o.book}]", under=f"Under {u.line:g} @{u.odds:.2f} [{u.book}]",
                             stake_over=round(s_o, 3), worst=round(ret_one - 1, 3), both_win_p=round(p_both, 3), loss_p=round(p_loss, 3), ev=round(ev, 3)))
R = pd.DataFrame(rows)
pd.set_option("display.width", 250); pd.set_option("display.max_colwidth", 60)
print("Guaranteed-profit pairs (ARBITRAGE):"); a = R[R.kind == "ARBITRAGE"].sort_values("worst", ascending=False)
print(a.head(10).to_string(index=False) if len(a) else "  none")
print("\nBest MIDDLES (positive value, by EV):")
m = R[(R.kind == "MIDDLE") & (R.ev > 0)].sort_values("ev", ascending=False)
print(m.head(12).to_string(index=False) if len(m) else "  none")
print(f"\npairs checked: {len(R)} | arbitrages: {len(a)} | positive-value middles: {len(m)}")
R.to_csv(f"{ROOT}/output/covers.csv", index=False)
