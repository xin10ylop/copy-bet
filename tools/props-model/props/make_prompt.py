# Build the shortlist (legs >= 95%, overs only for European games, max 2 per match) and the Chrome odds prompt.
import pandas as pd
import os as _os
S = _os.path.dirname(_os.path.abspath(__file__))
ALL = pd.read_pickle(f"{S}/week_legs.pkl")
ALL = ALL[~((ALL.lg.isin(["UCL", "UEL", "UECL"])) & ALL.leg.str.startswith("Under"))]
L = ALL.copy()
L = L[(L.p >= 0.95) & ~((L.lg.isin(["UCL", "UEL", "UECL"])) & L.leg.str.startswith("Under"))]
L = L.sort_values("p", ascending=False)
team = L.groupby("match").head(2)
tot = ALL.sort_values("p", ascending=False)[ALL.t.isin(["TC", "TF", "TY"]) & (ALL.p >= 0.93)].groupby(["match", "t"]).head(1)   # always offer the best match-total legs too
L = pd.concat([team, tot]).drop_duplicates(["match", "leg"]).sort_values(["match", "p"], ascending=[True, False])
L = L[L.match.isin(team.match)]
L.to_csv(f"{S}/shortlist.csv", index=False)
games = L.drop_duplicates("match")[["date", "match", "lg"]]
lines = ["Collect bookmaker odds for me. Read-only: do NOT place bets, do NOT add anything to a bet slip, do NOT change account settings.",
         "Use the bookmaker open in this browser. If a market isn't offered, write 'not offered'. If the exact line is missing, record the nearest lines on both sides.",
         "", "For each game, record the decimal odds of exactly these legs:"]
for _, g in games.iterrows():
    lines.append(f"\n{g.match} ({g.lg}, {g.date})")
    for _, r in L[L.match == g.match].iterrows():
        lines.append(f"  - {r.leg}")
lines += ["", "Also note: whether cards markets count a red as 1 or 2, and whether each leg can go in a Bet Builder with other legs of the same match.",
          "If a page needs login/captcha you can't pass, skip that game and tell me. Don't retry a failing action more than twice.",
          "", "Finish with ONE CSV block: bookmaker,game,leg,line,side,odds,bet_builder(yes/no),notes"]
open(f"{S}/chrome_prompt.txt", "w").write("\n".join(lines))
pd.set_option("display.width", 200)
print(L.assign(p=(100 * L.p).round(1), fair=L.fair.round(3))[["date", "match", "leg", "p", "fair"]].to_string(index=False))
print(f"\nChrome prompt written to {S}/chrome_prompt.txt")
