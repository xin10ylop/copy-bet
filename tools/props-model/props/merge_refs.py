# Attach FotMob referees to our matches: same league, kick-off date within 1 day, best team-name similarity.
import json, difflib, unicodedata, re, pandas as pd, numpy as np
import os as _os
S = _os.path.dirname(_os.path.abspath(__file__))
R = pd.DataFrame([json.loads(l) for l in open(f"{S}/refs.jsonl")])
R = R[R.ref.notna()].copy()
R["date"] = pd.to_datetime(R.utc).dt.tz_localize(None).dt.normalize()
def norm(s):
    s = unicodedata.normalize("NFKD", str(s)).encode("ascii", "ignore").decode().lower()
    return " ".join(w for w in re.findall(r"[a-z0-9]+", s) if w not in {"fc", "cf", "ac", "as", "sc", "sv", "fk", "sk", "club", "de", "1", "rc", "ud", "cd", "afc", "ssc", "vfb", "vfl", "tsg", "bv", "rb"})
def sim(a, b): return difflib.SequenceMatcher(None, norm(a), norm(b)).ratio()
out = {}
for fn in ["matches.pkl", "matches_fx.pkl"]:
    if not _os.path.exists(f"{S}/{fn}"): continue
    M = pd.read_pickle(f"{S}/{fn}")
    M["d0"] = pd.to_datetime(M.date).dt.normalize()
    ref = pd.Series(np.nan, index=M.index, dtype=object)
    hits = 0
    for lg, g in R.groupby("lg"):
        cand = M[M.lg == lg]
        byd = {d: c for d, c in cand.groupby("d0")}
        for _, r in g.iterrows():
            best, bs = None, 0
            for dd in (r.date, r.date - pd.Timedelta(days=1), r.date + pd.Timedelta(days=1)):
                c = byd.get(dd)
                if c is None: continue
                for idx, m in c.iterrows():
                    s = (sim(r.home, m.HomeTeam) + sim(r.away, m.AwayTeam)) / 2
                    if s > bs: best, bs = idx, s
            if best is not None and bs >= 0.45:
                ref[best] = r.ref; hits += 1
    has_before = M.Referee.notna().sum()
    M["Referee"] = M.Referee.where(M.Referee.notna(), ref)
    print(fn, "matched", hits, "of", len(R), "| matches with referee:", has_before, "->", M.Referee.notna().sum())
    out[fn] = M.Referee
keys = {}
for fn in out:
    M = pd.read_pickle(f"{S}/{fn}")
    for idx, v in out[fn].dropna().items():
        r = M.loc[idx]; keys[f"{r.lg}|{pd.Timestamp(r.date).date()}|{r.HomeTeam}|{r.AwayTeam}"] = v
json.dump(keys, open(f"{S}/ref_attach.json", "w"))
print("referee keys saved", len(keys))
