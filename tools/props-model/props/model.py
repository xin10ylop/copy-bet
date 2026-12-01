# Walk-forward model for yellows / fouls / corners (totals and team), evaluated out-of-sample.
# Step 1: which history window predicts best ("how many games prior").
# Step 2: full model (all windows + odds + table + referee + league), NB distribution with fitted dispersion,
#         then hit rates of high-confidence picks per market/line/side on unseen seasons.
import sys, numpy as np, pandas as pd
from scipy.stats import nbinom, poisson
from sklearn.ensemble import HistGradientBoostingRegressor
import os as _os
S = _os.path.dirname(_os.path.abspath(__file__))
M = pd.read_pickle(f"{S}/matches.pkl").copy()
M["lgc"] = M.lg.astype("category").cat.codes
HL = [1, 2, 3, 5, 8, 13, 21]
TEST = [2324, 2425, 2526, 2627]

# target -> (home-side stat for the team, against-side stat of the opponent) used to build features
SPEC = {
    "TY": ["Y", "oY"], "TF": ["F", "oF"], "TC": ["C", "oC"],
    "HY": ["Y", "oY"], "AY": ["Y", "oY"], "HC": ["C", "oC"], "AC": ["C", "oC"], "HF": ["F", "oF"], "AF": ["F", "oF"],
}
def feats(target, windows):
    a, b = SPEC[target]
    cols = []
    for w in windows:
        sfx = f"_h{w}" if w != "sea" else "_sea"
        # both teams' own production and what they concede (for totals both sides matter)
        cols += [f"h_{a}{sfx}", f"a_{a}{sfx}", f"h_{b}{sfx}", f"a_{b}{sfx}"]
    return cols
CTX0 = ["pH", "pD", "pA", "pO25", "ppg_diff", "h_ppg", "a_ppg", "progress", "h_n_sea", "a_n_sea", "h_rest", "a_rest", "lgc"]
NEW = ["h_rank", "a_rank", "h_rankn", "a_rankn", "rank_gap", "both_top", "any_bottom", "is_euro", "dow", "month"]
PRESS = ["h_from_top", "a_from_top", "h_above_drop", "a_above_drop", "pts_gap", "h_left", "a_left", "h_title_press", "a_title_press", "h_drop_press", "a_drop_press", "h_dead", "a_dead"]
H2H = ["h2h_n", "h2h_TY", "h2h_TF", "h2h_TC", "h2h_TY_last", "h2h_TF_last", "h2h_TC_last"]
CTX = CTX0 + NEW
PRESS_T = {"TY", "HY", "AY", "TF", "HF", "AF"}
def ctx_for(t): return CTX + (PRESS + H2H if t in PRESS_T else [])
def base(target): return [f"lb_{target}"] + (["refr_TY_h8", "refr_TY_h20", "refr_TY_sea", "ref_n"] if target in ("TY", "HY", "AY") else ["refr_TF_h8", "refr_TF_h20", "refr_TF_sea", "ref_n"] if target in ("TF", "HF", "AF") else [])

def fit_predict(target, cols, train, test):
    mdl = HistGradientBoostingRegressor(loss="poisson", max_iter=300, learning_rate=0.05, max_leaf_nodes=15, min_samples_leaf=80, l2_regularization=1.0, random_state=0)
    mdl.fit(train[cols], train[target])
    return mdl.predict(test[cols]), mdl.predict(train[cols])

def dev(y, mu): # Poisson deviance (lower = better)
    y = np.asarray(y, float); mu = np.clip(mu, 1e-6, None)
    return float(np.mean(2 * (np.where(y > 0, y * np.log(y / mu), 0) - (y - mu))))

if "ablation" in sys.argv:
    print("== Does each new feature group help? out-of-sample deviance, domestic / European test games ==")
    groups = {"current": [c for c in CTX], "+head-to-head": CTX + H2H}
    for target in ["TY", "TF", "TC", "HC", "AC", "HF", "AF"]:
        line = []
        for gname, ctx in groups.items():
            cols = base(target) + ctx + (PRESS if target in PRESS_T else []) + feats(target, HL + ["sea"])
            dd, de = [], []
            for s in TEST:
                tr, te = M[M.season < s], M[M.season == s]
                p, _ = fit_predict(target, cols, tr, te)
                dom = te.is_euro.values == 0
                dd.append((dev(te[target].values[dom], p[dom]), dom.sum())); de.append((dev(te[target].values[~dom], p[~dom]), (~dom).sum()))
            w = lambda xs: sum(a * n for a, n in xs) / sum(n for _, n in xs)
            line.append(f"{gname}: {w(dd):.4f} / {w(de):.4f}")
        print(target, " | ".join(line))
    sys.exit()

if "windows" in sys.argv:
    print("== Step 1: which history window predicts best (out-of-sample Poisson deviance, lower is better) ==")
    for target in ["TY", "TF", "TC"]:
        res = {}
        for w in ["none"] + HL + ["sea", "all"]:
            cols = base(target) + ["lgc"] + ([] if w == "none" else feats(target, HL + ["sea"] if w == "all" else [w]))
            ds = []
            for s in TEST:
                tr, te = M[M.season < s], M[M.season == s]
                p, _ = fit_predict(target, cols, tr, te)
                ds.append(dev(te[target], p) * len(te))
            res[w] = sum(ds) / M[M.season.isin(TEST)].shape[0]
        print(target, " ".join(f"{k}:{v:.4f}" for k, v in res.items()))
    sys.exit()

# ---- Step 2: full model, walk-forward, store predictions
out = []
for target in SPEC:
    cols = base(target) + ctx_for(target) + feats(target, HL + ["sea"])
    for s in TEST:
        tr, te = M[M.season < s], M[M.season == s]
        p, ptr = fit_predict(target, cols, tr, te)
        # NB dispersion from training: var = mu + alpha*mu^2 (method of moments, floor at ~Poisson)
        ytr = tr[target].values
        alpha = max(np.mean((ytr - ptr) ** 2 - ptr) / np.mean(ptr ** 2), 1e-4)
        out.append(pd.DataFrame({"mid": te.mid.values, "target": target, "season": s, "mu": p, "alpha": alpha, "y": te[target].values}))
    print(target, "alpha by season", [round(float(o.alpha.iloc[0]), 3) for o in out[-len(TEST):]], "test deviance", round(dev(pd.concat(out[-len(TEST):]).y, pd.concat(out[-len(TEST):]).mu), 4))
P = pd.concat(out, ignore_index=True)
P.to_pickle(f"{S}/preds.pkl")
