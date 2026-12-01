# Build a clean match table + strictly pre-match features for cards / fouls / corners models.
import glob, numpy as np, pandas as pd
import os as _os
S = _os.path.dirname(_os.path.dirname(_os.path.abspath(__file__)))
frames = []
for f in sorted(glob.glob(f"{S}/fd/*.csv")):
    lg, season = f.split("/")[-1][:-4].split("_")
    d = pd.read_csv(f, encoding="latin-1", on_bad_lines="skip").dropna(subset=["HomeTeam", "AwayTeam"])
    d["lg"], d["season"] = lg, int(season)
    frames.append(d)
fx = pd.read_csv(f"{S}/fd_fixtures.csv", encoding="utf-8-sig")
fx = fx[fx.Div.isin(["E0", "SC0", "SP1", "E1", "I1", "D1", "F1", "N1", "P1", "B1", "T1"])].copy()
fx["lg"], fx["season"], fx["is_fx"] = fx.Div, 2627, 1
frames.append(fx)
raw = pd.concat(frames, ignore_index=True)
raw["is_fx"] = raw["is_fx"].fillna(0)
raw["date"] = pd.to_datetime(raw["Date"], dayfirst=True, errors="coerce")
keep = ["is_fx", "lg", "season", "date", "HomeTeam", "AwayTeam", "Referee", "FTHG", "FTAG", "HS", "AS", "HST", "AST", "HF", "AF", "HC", "AC", "HY", "AY", "HR", "AR"]
m = raw[keep].copy()
for c in ["FTHG", "FTAG", "HS", "AS", "HST", "AST", "HF", "AF", "HC", "AC", "HY", "AY", "HR", "AR"]: m[c] = pd.to_numeric(m[c], errors="coerce")
# Pre-match 1X2 and O/U 2.5 implied probabilities (average market if present, else Bet365).
def col(*names):
    for n in names:
        if n in raw: return pd.to_numeric(raw[n], errors="coerce")
    return pd.Series(np.nan, index=raw.index)
oh, od, oa = col("AvgH", "BbAvH", "B365H"), col("AvgD", "BbAvD", "B365D"), col("AvgA", "BbAvA", "B365A")
for c, alt in [(oh, col("B365H")), (od, col("B365D")), (oa, col("B365A"))]: c.fillna(alt, inplace=True)
s = 1 / oh + 1 / od + 1 / oa
m["pH"], m["pD"], m["pA"] = (1 / oh) / s, (1 / od) / s, (1 / oa) / s
o25, u25 = col("Avg>2.5", "BbAv>2.5", "B365>2.5"), col("Avg<2.5", "BbAv<2.5", "B365<2.5")
m["pO25"] = (1 / o25) / (1 / o25 + 1 / u25)
m = m[(m.is_fx == 1) | m[["HY", "AY", "HF", "AF", "HC", "AC"]].notna().all(axis=1)].dropna(subset=["date"]).sort_values(["date", "lg"]).reset_index(drop=True)
# EURO_APPEND: add UCL / UEL / UECL games (ESPN), team names mapped to league names
import json as _j
E = pd.read_pickle(f"{S}/props/euro.pkl").dropna(subset=["HF", "AF", "HC", "AC"]).copy()
_mp = _j.load(open(f"{S}/props/namemap.json"))
E["HomeTeam"], E["AwayTeam"] = E.HomeTeam.map(lambda x: _mp.get(x, x)), E.AwayTeam.map(lambda x: _mp.get(x, x))
E["date"] = pd.to_datetime(E.date); E["lg"] = E.comp
E["season"] = E.date.apply(lambda d: (d.year % 100) * 100 + (d.year + 1) % 100 if d.month >= 7 else ((d.year - 1) % 100) * 100 + d.year % 100)
E["is_fx"] = 0
m = pd.concat([m, E[[c for c in m.columns if c in E.columns]]], ignore_index=True).sort_values(["date", "lg"]).reset_index(drop=True)
m["is_euro"] = m.lg.isin(["UCL", "UEL", "UECL"]).astype(int)
m["mid"] = np.arange(len(m))
m["TY"], m["TF"], m["TC"], m["TR"] = m.HY + m.AY, m.HF + m.AF, m.HC + m.AC, m.HR + m.AR


# ---- exact league table before each match: rank, points, goal difference (per league-season, by date)
rk = {}
for (lg, sea), d in m[m.is_euro == 0].groupby(["lg", "season"]):
    pts, gd, played = {}, {}, {}
    teams = set(d.HomeTeam) | set(d.AwayTeam)
    for t in teams: pts[t] = gd[t] = played[t] = 0
    for dt, g in d.groupby("date", sort=True):
        order = sorted(teams, key=lambda t: (-pts[t], -gd[t], t))
        rank = {t: i + 1 for i, t in enumerate(order)}
        nt = len(teams); top = pts[order[0]]
        safe_line = pts[order[nt - 4]] if nt >= 5 else 0          # points of the last team above the bottom three
        games_total = 2 * (nt - 1)
        for idx, r in g.iterrows():
            h, a = r.HomeTeam, r.AwayTeam
            rk[idx] = (rank[h], rank[a], nt, pts[h] / max(played[h], 1), pts[a] / max(played[a], 1),
                       top - pts[h], top - pts[a], pts[h] - safe_line, pts[a] - safe_line, pts[h] - pts[a],
                       games_total - played[h], games_total - played[a])
        for _, r in g.iterrows():
            if pd.isna(r.FTHG): continue
            hg, ag = r.FTHG, r.FTAG
            pts[r.HomeTeam] += 3 if hg > ag else 1 if hg == ag else 0
            pts[r.AwayTeam] += 3 if ag > hg else 1 if hg == ag else 0
            gd[r.HomeTeam] += hg - ag; gd[r.AwayTeam] += ag - hg
            played[r.HomeTeam] += 1; played[r.AwayTeam] += 1
R_ = pd.DataFrame.from_dict(rk, orient="index", columns=["h_rank", "a_rank", "nteams", "h_ppg_t", "a_ppg_t", "h_from_top", "a_from_top", "h_above_drop", "a_above_drop", "pts_gap", "h_left", "a_left"])
m = m.join(R_)
m["h_rankn"], m["a_rankn"] = m.h_rank / m.nteams, m.a_rank / m.nteams
m["rank_gap"] = (m.h_rank - m.a_rank).abs() / m.nteams
m["both_top"] = ((m.h_rankn <= 0.3) & (m.a_rankn <= 0.3)).astype(int)
m["any_bottom"] = ((m.h_rankn >= 0.8) | (m.a_rankn >= 0.8)).astype(int)
# pressure: points still mattering relative to games left (title race / relegation fight)
for s_ in ("h", "a"):
    left = m[f"{s_}_left"].clip(lower=1)
    late = (left <= 12).astype(float)  # only the final stretch of the season is a real race
    m[f"{s_}_title_press"] = late * (m[f"{s_}_from_top"] <= 6).astype(float) * (1 - m[f"{s_}_from_top"] / (3 * left)).clip(0, 1)
    m[f"{s_}_drop_press"] = late * (m[f"{s_}_above_drop"] <= 6).astype(float) * (1 - m[f"{s_}_above_drop"].clip(lower=0) / (3 * left)).clip(0, 1)
    m[f"{s_}_dead"] = late * (m[f"{s_}_from_top"] > 3 * left).astype(float) * (m[f"{s_}_above_drop"] > 3 * left).astype(float)  # nothing left to play for
m["dow"] = m.date.dt.dayofweek
m["month"] = m.date.dt.month

# ---- team-side long table: one row per team per match
side = []
for h in (1, 0):
    t = pd.DataFrame({"mid": m.mid, "date": m.date, "lg": m.lg, "season": m.season, "home": h,
                      "team": m.HomeTeam if h else m.AwayTeam, "opp": m.AwayTeam if h else m.HomeTeam,
                      "Y": m.HY if h else m.AY, "F": m.HF if h else m.AF, "C": m.HC if h else m.AC, "S": m.HS if h else m.AS,
                      "oY": m.AY if h else m.HY, "oF": m.AF if h else m.HF, "oC": m.AC if h else m.HC, "oS": m.AS if h else m.HS,
                      "GF": m.FTHG if h else m.FTAG, "GA": m.FTAG if h else m.FTHG})
    side.append(t)
L = pd.concat(side).sort_values(["date", "mid", "home"], ascending=[True, True, False]).reset_index(drop=True)
HL = [1, 2, 3, 5, 8, 13, 21]
g = L.groupby("team", sort=False)
for stat in ["Y", "F", "C", "oY", "oF", "oC", "S", "oS"]:
    prev = g[stat].shift()  # strictly before this match
    for h in HL:
        L[f"{stat}_h{h}"] = prev.groupby(L.team).transform(lambda x, h=h: x.ewm(halflife=h, ignore_na=True).mean())
    L[f"{stat}_sea"] = L.assign(p=prev).groupby(["team", "season"])["p"].transform(lambda x: x.expanding().mean())
L["n_prev"] = g.cumcount()
L["n_sea"] = L.groupby(["team", "season"]).cumcount()
# points per game this season before the match
pts = np.where(L.GF > L.GA, 3, np.where(L.GF == L.GA, 1, 0))
L["pts"] = pts
L["ppg"] = L.groupby(["team", "season"])["pts"].transform(lambda x: x.shift().expanding().mean())
L["rest"] = g["date"].diff().dt.days.clip(upper=21)

# ---- league baselines (prior 365 days, strictly before the match date)
def league_base(col):
    out = pd.Series(np.nan, index=m.index)
    for lg, d in m.groupby("lg"):
        r = d.set_index("date")[col].rolling("365D", closed="left").mean()
        out.loc[d.index] = r.values
    return out
for c in ["TY", "TF", "TC", "HY", "AY", "HC", "AC", "HF", "AF"]: m[f"lb_{c}"] = league_base(c)


# ---- head-to-head: shrunk average of yellows / fouls / corners in previous meetings (any venue), and meeting count
m["pair"] = [" | ".join(sorted([h, a])) for h, a in zip(m.HomeTeam, m.AwayTeam)]
gp = m.groupby("pair")
m["h2h_n"] = gp.cumcount()
for c in ["TY", "TF", "TC"]:
    prev_sum = gp[c].transform(lambda x: x.shift().fillna(0).cumsum())
    prev_n = gp[c].transform(lambda x: x.shift().notna().cumsum())
    k = 3.0
    m[f"h2h_{c}"] = (prev_sum + k * m[f"lb_{c}"]) / (prev_n + k) - m[f"lb_{c}"]   # meetings vs league norm, shrunk
    m[f"h2h_{c}_last"] = gp[c].transform(lambda x: x.shift())

# ---- referee rates (England + Scotland only): shrunk expanding mean of total yellows / fouls before the match
m["Referee"] = m["Referee"].astype(str).str.strip().replace({"nan": np.nan, "": np.nan})
import os as _os, json as _js
if _os.path.exists(f"{S}/props/ref_attach.json"):
    _ra = _js.load(open(f"{S}/props/ref_attach.json"))
    _k = m.lg + "|" + m.date.dt.date.astype(str) + "|" + m.HomeTeam + "|" + m.AwayTeam
    m["Referee"] = m.Referee.where(m.Referee.notna(), _k.map(_ra))
for c in ["TY", "TF"]:
    gr = m.groupby("Referee")[c]
    s_prev = gr.transform(lambda x: x.shift().expanding().sum()); n_prev = m.groupby("Referee").cumcount()
    k = 10
    m[f"ref_{c}"] = (s_prev.fillna(0) + k * m[f"lb_{c}"]) / (n_prev + k)
    m.loc[m.Referee.isna(), f"ref_{c}"] = np.nan

# recency-weighted referee rate relative to the league (England + Scotland)
for c in ["TY", "TF"]:
    m[f"rel_{c}"] = m[c] - m[f"lb_{c}"]
    has = m.Referee.notna()
    g = m[has].groupby("Referee")[f"rel_{c}"]
    n = m[has].groupby("Referee").cumcount()
    for h in (8, 20):
        r = g.transform(lambda x: x.shift().ewm(halflife=h, ignore_na=True).mean())
        m.loc[has, f"refr_{c}_h{h}"] = (r * n / (n + 5)).values
    m.loc[has, f"refr_{c}_sea"] = m[has].groupby(["Referee", "season"])[f"rel_{c}"].transform(lambda x: x.shift().expanding().mean())

m["ref_n"] = m.groupby("Referee").cumcount().where(m.Referee.notna(), 0)

# ---- merge home/away side features back onto matches
feat_cols = [c for c in L.columns if any(c.startswith(p) for p in ["Y_", "F_", "C_", "oY_", "oF_", "oC_", "S_", "oS_"])] + ["n_prev", "n_sea", "ppg", "rest"]
Hs = L[L.home == 1].set_index("mid")[feat_cols].add_prefix("h_")
As = L[L.home == 0].set_index("mid")[feat_cols].add_prefix("a_")
M = m.set_index("mid").join(Hs).join(As).reset_index()
# table position gap: rank by ppg within league-season on that date is costly; use ppg difference + season progress
M["ppg_diff"] = M.h_ppg - M.a_ppg
M["progress"] = M[["h_n_sea", "a_n_sea"]].mean(axis=1) / M.groupby(["lg", "season"])["h_n_sea"].transform("max").clip(lower=1)
M.to_pickle(f"{S}/props/matches_fx.pkl")
print(M.shape, M.season.value_counts().sort_index().to_dict())
print(M[["TY", "TF", "TC"]].describe().round(2).to_string())
