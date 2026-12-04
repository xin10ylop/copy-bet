# Replay the model's corner strategy on Polymarket's real pre-kick-off prices (2026/27, model trained on earlier
# seasons only). One bet per game per stat (the best value line), flat 1-unit stakes, 1 cent slippage.
import os, difflib, numpy as np, pandas as pd
from scipy.stats import poisson, nbinom
HERE = os.path.dirname(os.path.abspath(__file__))
import sys
MINVOL = float(sys.argv[1]) if len(sys.argv) > 1 else 500.0
H = pd.read_pickle(f"{HERE}/pm_corner_history.pkl").dropna(subset=["pre_over"])
# only lines that really traded: enough volume, and not sitting at the untouched 50% default
H = H[(H.volume >= MINVOL) & ((H.pre_over - 0.5).abs() >= 0.006)]
print(f"min volume ${MINVOL:.0f}: {len(H)} lines")
M = pd.read_pickle(f"{HERE}/matches.pkl")[["mid", "lg", "date", "HomeTeam", "AwayTeam", "pA", "pH"]]
P = pd.read_pickle(f"{HERE}/preds.pkl")
P = P[P.target.isin(["TC", "HC", "AC"])].pivot_table(index="mid", columns="target", values=["mu", "alpha"], aggfunc="first")
P.columns = [f"{a}_{b}" for a, b in P.columns]
def sim(a, b): return difflib.SequenceMatcher(None, a.lower(), b.lower()).ratio()
H["date"] = pd.to_datetime(H.start).dt.tz_localize(None).dt.normalize()
M["d0"] = pd.to_datetime(M.date).dt.normalize()
idx = {}
for (lg, d), g in M.groupby(["lg", "d0"]): idx[(lg, d)] = g
mids = {}
for slug, g in H.groupby("slug"):
    r = g.iloc[0]; best, bs = None, 0
    for dd in (r.date, r.date - pd.Timedelta(days=1), r.date + pd.Timedelta(days=1)):
        c = idx.get((r.lg, dd))
        if c is None: continue
        for m in c.itertuples():
            s = sim(r.home, m.HomeTeam) + sim(r.away, m.AwayTeam)
            if s > bs: best, bs = m.mid, s
    if best is not None and bs >= 0.9: mids[slug] = best
H["mid"] = H.slug.map(mids)
H = H.dropna(subset=["mid"]).merge(P, left_on="mid", right_index=True).merge(M[["mid", "pA", "pH"]], on="mid")
H["t"] = np.where(H.who == "", "TC", np.where(H.apply(lambda r: sim(r.who, r.home) >= sim(r.who, r.away), axis=1), "HC", "AC"))
def p_over(mu, a, L):
    k = int(np.floor(L))
    return 1 - poisson.cdf(k, mu) if a < 1e-3 else 1 - nbinom.cdf(k, 1 / a, (1 / a) / ((1 / a) + mu))
H["p_model"] = [p_over(r[f"mu_{r['t']}"], r[f"alpha_{r['t']}"], r["line"]) for _, r in H.iterrows()]
SLIP = 0.01
rows = []
for side in ("Over", "Under"):
    cost = (H.pre_over if side == "Over" else 1 - H.pre_over) + SLIP
    p = H.p_model if side == "Over" else 1 - H.p_model
    won = H.over_won if side == "Over" else ~H.over_won
    rows.append(H.assign(side=side, cost=cost, p=p, won=won, ev=p / cost - 1))
B = pd.concat(rows)
B = B[(B.cost > 0.05) & (B.cost < 0.97)]
print(f"games matched: {H.slug.nunique()} | lines with a pre-match price: {len(H)} | median price age {H.age_s.median()/60:.0f} min before kick-off")
def report(sel, label):
    sel = sel.sort_values("ev", ascending=False).drop_duplicates(["slug", "t"])   # one bet per game per stat
    if len(sel) == 0: return print(f"{label}: no bets")
    pl = np.where(sel.won, 1 / sel.cost - 1, -1.0)
    se = pl.std(ddof=1) / np.sqrt(len(pl)) if len(pl) > 1 else 0
    print(f"{label}: {len(sel)} bets | won {100*sel.won.mean():.1f}% (model expected {100*sel.p.mean():.1f}%) | avg odds {np.mean(1/sel.cost):.2f} | ROI {100*pl.mean():+.1f}% ± {100*1.96*se:.1f} | profit {pl.sum():+.1f} units")
    return sel.assign(pl=pl)
for th in (0.0, 0.05, 0.10):
    print(f"\n-- value threshold {int(th*100)}%, model >= 55% --")
    base = B[(B.ev >= th) & (B.p >= 0.55)]
    report(base, "  all sides      ")
    report(base[base.side == "Over"], "  overs only     ")
    report(base[base.side == "Under"], "  unders only    ")
    report(base[base.t != "TC"], "  team corners   ")
    report(base[base.t == "TC"], "  match corners  ")
print("\n-- control: bet EVERY line at the market price (should lose about the spread) --")
report(B[B.side == "Over"], "  all overs, no model")
S = report(B[(B.ev >= 0.05) & (B.p >= 0.55)], "\nchosen strategy (5%, >=55%)")
if S is not None:
    S["month"] = pd.to_datetime(S.start).dt.strftime("%Y-%m")
    print(S.groupby("month").agg(bets=("pl", "size"), won=("won", "mean"), profit=("pl", "sum")).round(2).to_string())
    S.to_csv(f"{HERE}/../output/pm_backtest_bets.csv", index=False)
