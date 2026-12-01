# Grade every logged leg once its game is in the results, and report how the model is doing live.
import os, numpy as np, pandas as pd
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(HERE)
log = f"{ROOT}/bets_log.csv"
if not os.path.exists(log): raise SystemExit("no bets logged yet")
B = pd.read_csv(log, dtype={"result": str, "actual": str}).fillna({"result": "", "actual": ""})
M = pd.read_pickle(f"{HERE}/matches.pkl"); M = M[M.is_fx == 0] if "is_fx" in M else M
M["key"] = M.HomeTeam + " v " + M.AwayTeam
for i, b in B[B.result == ""].iterrows():
    g = M[(M.key == b.match) & (M.date >= pd.Timestamp(b.date) - pd.Timedelta(days=1)) & (M.date <= pd.Timestamp(b.date) + pd.Timedelta(days=2))]
    if g.empty: continue
    r = g.iloc[0]; t = b.t; side, kind = t[0], t[1]
    col = {"C": "C", "F": "F", "Y": "Y"}[kind]
    if side == "T": x = r[f"H{col}"] + r[f"A{col}"] + (2 * (r.HR + r.AR) if kind == "Y" and str(b.points) == "True" else 0)
    else: x = r[f"{side}{col}"] + (2 * r[f"{side}R"] if kind == "Y" and str(b.points) == "True" else 0)
    over = str(b.over) == "True"; line = float(b.line)
    res = "push" if x == line else ("win" if (x > line) == over else "loss")
    B.loc[i, "result"], B.loc[i, "actual"] = res, str(x)
B.to_csv(log, index=False)
S = B[B.result.isin(["win", "loss", "push"])].copy()
if S.empty: raise SystemExit("nothing settled yet")
S["pl"] = np.where(S.result == "win", S.odds.astype(float) - 1, np.where(S.result == "loss", -1.0, 0.0))
print(f"Settled {len(S)} legs | won {100*(S.result=='win').mean():.1f}% vs model expected {100*S.p.astype(float).mean():.1f}% | profit {S.pl.sum():+.2f} units on {len(S)} staked ({100*S.pl.mean():+.1f}% per leg)")
print(S.groupby("book").agg(legs=("pl", "size"), won=("result", lambda r: round(100 * (r == "win").mean(), 1)), profit=("pl", "sum")).round(2).to_string())
