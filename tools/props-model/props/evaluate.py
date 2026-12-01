# Out-of-sample check of every market/line/side: is the model calibrated, and how often do its high-confidence
# picks actually land? Compared against the naive "always bet this line" base rate.
import numpy as np, pandas as pd
from scipy.stats import nbinom, poisson
import os as _os
S = _os.path.dirname(_os.path.abspath(__file__))
P = pd.read_pickle(f"{S}/preds.pkl")
M = pd.read_pickle(f"{S}/matches.pkl")[["mid", "lg", "date", "HomeTeam", "AwayTeam", "is_euro"]]
P = P.merge(M, on="mid")
LINES = {"TY": [0.5, 1.5, 2.5, 3.5, 4.5, 5.5, 6.5], "TF": [14.5, 16.5, 18.5, 20.5, 22.5, 24.5, 26.5, 28.5, 30.5, 32.5],
         "TC": [5.5, 6.5, 7.5, 8.5, 9.5, 10.5, 11.5, 12.5, 13.5],
         "HY": [0.5, 1.5, 2.5, 3.5], "AY": [0.5, 1.5, 2.5, 3.5], "HC": [1.5, 2.5, 3.5, 4.5, 5.5, 6.5, 7.5], "AC": [1.5, 2.5, 3.5, 4.5, 5.5, 6.5],
         "HF": [7.5, 8.5, 9.5, 10.5, 11.5, 12.5, 13.5, 14.5, 15.5], "AF": [7.5, 8.5, 9.5, 10.5, 11.5, 12.5, 13.5, 14.5, 15.5]}
def p_over(mu, alpha, L):
    k = int(np.floor(L))
    if alpha < 1e-3: return 1 - poisson.cdf(k, mu)
    n = 1 / alpha; return 1 - nbinom.cdf(k, n, n / (n + mu))
rows = []
import sys
SUB = sys.argv[1] if len(sys.argv) > 1 else "dom"
for t, ls in LINES.items():
    d = P[(P.target == t) & (P.is_euro == (1 if SUB == "euro" else 0))]
    for L in ls:
        po = np.array([p_over(mu, a, L) for mu, a in zip(d.mu, d.alpha)])
        over = (d.y.values > L)
        for side, p, hit in [("Over", po, over), ("Under", 1 - po, ~over)]:
            base = hit.mean()
            rec = {"mkt": t, "line": L, "side": side, "base": base, "n": len(d)}
            for th in (0.85, 0.90, 0.93, 0.95, 0.97):
                sel = p >= th
                rec[f"n{int(th*100)}"] = int(sel.sum())
                rec[f"hit{int(th*100)}"] = hit[sel].mean() if sel.sum() else np.nan
                rec[f"pred{int(th*100)}"] = p[sel].mean() if sel.sum() else np.nan
            rows.append(rec)
R = pd.DataFrame(rows)
R.to_pickle(f"{S}/eval.pkl")
pd.set_option("display.width", 250)
show = R[((R.n95 >= 30) | (R.base >= 0.9))].copy()
fmt = lambda x: "" if pd.isna(x) else f"{100*x:.1f}"
for c in ["base", "hit85", "pred85", "hit90", "pred90", "hit93", "pred93", "hit95", "pred95", "hit97", "pred97"]: show[c] = show[c].map(fmt)
names = {"TY": "Match yellows", "TF": "Match fouls", "TC": "Match corners", "HY": "Home yellows", "AY": "Away yellows", "HC": "Home corners", "AC": "Away corners", "HF": "Home fouls", "AF": "Away fouls"}
show["mkt"] = show.mkt.map(names)
print(SUB, "games, unseen seasons 2023/24 to 2026/27. hitXX = actual hit rate when model said >= XX%; nXX = how many legs qualified")
print(show[["mkt", "side", "line", "base", "n90", "hit90", "pred90", "n93", "hit93", "pred93", "n95", "hit95", "pred95", "n97", "hit97", "pred97"]].to_string(index=False))
