# Does the model add information beyond the market? Blend market and model forecasts on the log-odds scale:
#   logit(p) = w_mkt * logit(p_market) + w_model * logit(p_model) + bias
# fitted on earlier months only (expanding window), tested on the next month. Compare forecast quality
# (log loss / Brier) of market alone, model alone and blend; then bet only where the BLEND sees value.
import os, sys, difflib, numpy as np, pandas as pd
from scipy.stats import poisson, nbinom
from sklearn.linear_model import LogisticRegression
HERE = os.path.dirname(os.path.abspath(__file__))
MINVOL = float(sys.argv[1]) if len(sys.argv) > 1 else 500.0
SLIP = 0.01
H = pd.read_pickle(f"{HERE}/pm_corner_history.pkl").dropna(subset=["pre_over"])
H = H[(H.volume >= MINVOL) & ((H.pre_over - 0.5).abs() >= 0.006) & H.pre_over.between(0.03, 0.97)]
M = pd.read_pickle(f"{HERE}/matches.pkl")[["mid", "lg", "date", "HomeTeam", "AwayTeam"]]
P = pd.read_pickle(f"{HERE}/preds.pkl")
P = P[P.target.isin(["TC", "HC", "AC"])].pivot_table(index="mid", columns="target", values=["mu", "alpha"], aggfunc="first")
P.columns = [f"{a}_{b}" for a, b in P.columns]
sim = lambda a, b: difflib.SequenceMatcher(None, a.lower(), b.lower()).ratio()
H["date"] = pd.to_datetime(H.start).dt.tz_localize(None).dt.normalize()
M["d0"] = pd.to_datetime(M.date).dt.normalize()
by = {k: g for k, g in M.groupby(["lg", "d0"])}
mids = {}
for slug, g in H.groupby("slug"):
    r = g.iloc[0]; best, bs = None, 0
    for dd in (r.date, r.date - pd.Timedelta(days=1), r.date + pd.Timedelta(days=1)):
        for m in (by.get((r.lg, dd)) if (r.lg, dd) in by else pd.DataFrame()).itertuples():
            s = sim(r.home, m.HomeTeam) + sim(r.away, m.AwayTeam)
            if s > bs: best, bs = m.mid, s
    if best is not None and bs >= 0.9: mids[slug] = best
H["mid"] = H.slug.map(mids)
H = H.dropna(subset=["mid"]).merge(P, left_on="mid", right_index=True)
H["t"] = np.where(H.who == "", "TC", np.where([sim(w, h) >= sim(w, a) for w, h, a in zip(H.who, H.home, H.away)], "HC", "AC"))
def p_over(mu, a, L):
    k = int(np.floor(L))
    return 1 - poisson.cdf(k, mu) if a < 1e-3 else 1 - nbinom.cdf(k, 1 / a, (1 / a) / ((1 / a) + mu))
H["p_model"] = [p_over(getattr(r, f"mu_{r.t}"), getattr(r, f"alpha_{r.t}"), r.line) for r in H.itertuples()]
H["p_model"] = H.p_model.clip(0.01, 0.99)
logit = lambda p: np.log(p / (1 - p))
H["x_mkt"], H["x_mod"] = logit(H.pre_over), logit(H.p_model)
H["y"] = H.over_won.astype(int)
H["month"] = pd.to_datetime(H.start).dt.strftime("%Y-%m")
H = H.sort_values("start")
months = sorted(H.month.unique())
print(f"liquid lines (volume >= ${MINVOL:.0f}): {len(H)} across {H.slug.nunique()} games, months {months}")

def ll(y, p): p = np.clip(p, 1e-4, 1 - 1e-4); return float(-np.mean(y * np.log(p) + (1 - y) * np.log(1 - p)))
out, weights = [], []
for i, mo in enumerate(months):
    tr, te = H[H.month < mo], H[H.month == mo]
    if len(tr) < 150 or len(te) == 0: continue
    lr = LogisticRegression(C=1.0).fit(tr[["x_mkt", "x_mod"]], tr.y)
    weights.append((mo, *lr.coef_[0], lr.intercept_[0], len(tr)))
    out.append(te.assign(p_blend=lr.predict_proba(te[["x_mkt", "x_mod"]])[:, 1]))
T = pd.concat(out)
print("\nlearned weights (month tested: market, model, bias, training lines):")
for w in weights: print(f"  {w[0]}: market {w[1]:.2f}  model {w[2]:.2f}  bias {w[3]:+.2f}  ({w[4]} lines)")
print(f"\nforecast quality on {len(T)} unseen lines (lower is better):")
for name, col in [("market alone", "pre_over"), ("model alone", "p_model"), ("blend", "p_blend")]:
    print(f"  {name:13s} log loss {ll(T.y, T[col]):.4f} | Brier {np.mean((T[col] - T.y) ** 2):.4f}")
# bootstrap: is the blend's improvement over the market real?
rng = np.random.default_rng(0); g = T.slug.unique(); diffs = []
for _ in range(500):
    s = T[T.slug.isin(rng.choice(g, len(g)))]
    diffs.append(ll(s.y, s.pre_over) - ll(s.y, s.p_blend))
lo, hi = np.percentile(diffs, [2.5, 97.5])
print(f"  blend better than market by {np.mean(diffs):+.4f} log loss (95% range {lo:+.4f} to {hi:+.4f}) -> {'REAL' if lo > 0 else 'not proven'}")

def bets(th, side_filter=None):
    rows = []
    for side in ("Over", "Under"):
        cost = (T.pre_over if side == "Over" else 1 - T.pre_over) + SLIP
        p = T.p_blend if side == "Over" else 1 - T.p_blend
        won = T.y == 1 if side == "Over" else T.y == 0
        rows.append(T.assign(side=side, cost=cost, p=p, won=won, ev=p / cost - 1))
    B = pd.concat(rows); B = B[(B.ev >= th) & (B.p >= 0.5)]
    if side_filter: B = B[B.side == side_filter]
    B = B.sort_values("ev", ascending=False).drop_duplicates(["slug", "t"])
    if B.empty: return f"no bets"
    pl = np.where(B.won, 1 / B.cost - 1, -1.0); se = pl.std(ddof=1) / np.sqrt(len(pl)) if len(pl) > 1 else 0
    return f"{len(B)} bets | won {100*B.won.mean():.1f}% (blend expected {100*B.p.mean():.1f}%) | ROI {100*pl.mean():+.1f}% ± {100*1.96*se:.1f}"
print("\nbetting where the BLEND sees value (1 cent slippage, unseen months only):")
for th in (0.02, 0.05, 0.08):
    print(f"  value >= {int(th*100)}%: all {bets(th)}\n               overs {bets(th, 'Over')}\n               unders {bets(th, 'Under')}")
