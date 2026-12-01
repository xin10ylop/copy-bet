# Train on every completed game, predict this week's fixtures, list legs with probability and fair odds.
import numpy as np, pandas as pd
from scipy.stats import nbinom, poisson
from sklearn.ensemble import HistGradientBoostingRegressor
import os as _os
S = _os.path.dirname(_os.path.abspath(__file__))
M = pd.read_pickle(f"{S}/matches_fx.pkl").copy()
M["lgc"] = M.lg.astype("category").cat.codes
HL = [1, 2, 3, 5, 8, 13, 21]
SPEC = {"TY": ["Y", "oY"], "TF": ["F", "oF"], "TC": ["C", "oC"], "HY": ["Y", "oY"], "AY": ["Y", "oY"], "HC": ["C", "oC"], "AC": ["C", "oC"], "HF": ["F", "oF"], "AF": ["F", "oF"]}
CTX = ["pH", "pD", "pA", "pO25", "ppg_diff", "h_ppg", "a_ppg", "progress", "h_n_sea", "a_n_sea", "h_rest", "a_rest", "lgc", "h_rank", "a_rank", "h_rankn", "a_rankn", "rank_gap", "both_top", "any_bottom", "is_euro", "dow", "month"]
PRESS = ["h_from_top", "a_from_top", "h_above_drop", "a_above_drop", "pts_gap", "h_left", "a_left", "h_title_press", "a_title_press", "h_drop_press", "a_drop_press", "h_dead", "a_dead"]
def feats(t):
    a, b = SPEC[t]; c = []
    for w in HL + ["sea"]:
        s = f"_h{w}" if w != "sea" else "_sea"; c += [f"h_{a}{s}", f"a_{a}{s}", f"h_{b}{s}", f"a_{b}{s}"]
    return c
H2H = ["h2h_n", "h2h_TY", "h2h_TF", "h2h_TC", "h2h_TY_last", "h2h_TF_last", "h2h_TC_last"]
PRESS_T = {"TY", "HY", "AY", "TF", "HF", "AF"}
def ctx_for(t): return CTX + (PRESS + H2H if t in PRESS_T else [])
def base(t): return [f"lb_{t}"] + (["refr_TY_h8", "refr_TY_h20", "refr_TY_sea", "ref_n"] if t in ("TY", "HY", "AY") else ["refr_TF_h8", "refr_TF_h20", "refr_TF_sea", "ref_n"] if t in ("TF", "HF", "AF") else [])
tr, fx = M[M.is_fx == 0], M[M.is_fx == 1].copy()
for t in SPEC:
    cols = base(t) + ctx_for(t) + feats(t)
    mdl = HistGradientBoostingRegressor(loss="poisson", max_iter=300, learning_rate=0.05, max_leaf_nodes=15, min_samples_leaf=80, l2_regularization=1.0, random_state=0).fit(tr[cols], tr[t])
    ptr = mdl.predict(tr[cols]); y = tr[t].values
    fx[f"mu_{t}"] = mdl.predict(fx[cols]); fx[f"al_{t}"] = max(np.mean((y - ptr) ** 2 - ptr) / np.mean(ptr ** 2), 1e-4)
import json as _json
_json.dump({t: float(fx[f"al_{t}"].iloc[0]) for t in SPEC}, open(f"{S}/alphas.json", "w"))
def p_over(mu, a, L):
    k = int(np.floor(L))
    if a < 1e-3: return 1 - poisson.cdf(k, mu)
    n = 1 / a; return 1 - nbinom.cdf(k, n, n / (n + mu))
MENU = [("TF", "match fouls", [16.5, 18.5, 20.5, 22.5, 24.5]), ("HF", "{H} fouls", [7.5, 8.5, 9.5, 10.5]), ("AF", "{A} fouls", [7.5, 8.5, 9.5, 10.5]),
        ("TC", "match corners", [5.5, 6.5, 7.5, 8.5]), ("HC", "{H} corners", [1.5, 2.5, 3.5, 4.5]), ("AC", "{A} corners", [1.5, 2.5, 3.5]),
        ("TY", "match yellows", [1.5, 2.5, 3.5]), ("HY", "{H} yellows", [0.5]), ("AY", "{A} yellows", [0.5])]
rows = []
for _, r in fx.iterrows():
    for t, label, lines in MENU:
        for L in lines:
            p = p_over(r[f"mu_{t}"], r[f"al_{t}"], L)
            rows.append({"lg": r.lg, "date": r.date.strftime("%a %d %b"), "match": f"{r.HomeTeam} v {r.AwayTeam}", "ref": r.Referee if isinstance(r.Referee, str) else "",
                         "leg": f"Over {L} " + label.format(H=r.HomeTeam, A=r.AwayTeam), "t": t, "line": L, "exp": r[f"mu_{t}"], "p": p, "fair": 1 / p})
    for L in (5.5, 6.5):
        p = 1 - p_over(r["mu_TY"], r["al_TY"], L)
        rows.append({"lg": r.lg, "date": r.date.strftime("%a %d %b"), "match": f"{r.HomeTeam} v {r.AwayTeam}", "ref": r.Referee if isinstance(r.Referee, str) else "", "leg": f"Under {L} match yellows", "t": "TY", "line": L, "exp": r["mu_TY"], "p": p, "fair": 1 / p})
R = pd.DataFrame(rows)
R.to_pickle(f"{S}/week_legs.pkl")
pd.set_option("display.width", 250)
print("Expected counts per match:")
print(fx[["lg", "HomeTeam", "AwayTeam", "Referee", "mu_TY", "mu_TF", "mu_TC", "mu_HF", "mu_AF", "mu_HC", "mu_AC"]].round(1).to_string(index=False))
print("\nTop legs (p >= 95%), best 3 per match:")
top = R[R.p >= 0.95].sort_values("p", ascending=False).groupby("match").head(3)
print(top.assign(p=(100 * top.p).round(1), fair=top.fair.round(3), exp=top.exp.round(1))[["date", "match", "ref", "leg", "exp", "p", "fair"]].to_string(index=False))
