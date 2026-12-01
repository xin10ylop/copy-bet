# Map ESPN team names -> football-data names. Candidates must fit the schedule (no domestic game the same day,
# a domestic game within 10 days). Score by string similarity on normalised tokens; print doubtful ones.
import re, difflib, json, unicodedata, pandas as pd
import os as _os
S = _os.path.dirname(_os.path.abspath(__file__))
E = pd.read_pickle(f"{S}/euro.pkl"); E["date"] = pd.to_datetime(E.date)
M = pd.read_pickle(f"{S}/matches.pkl")
dom = pd.concat([M[["date", "HomeTeam", "lg"]].rename(columns={"HomeTeam": "team"}), M[["date", "AwayTeam", "lg"]].rename(columns={"AwayTeam": "team"})])
dates = dom.groupby("team").date.apply(lambda s: s.sort_values().values).to_dict()
STOP = {"fc", "cf", "afc", "sc", "ac", "as", "ssc", "sv", "fk", "sk", "club", "de", "and", "the", "1", "rc", "ud", "cd", "rcd", "ogc", "tsg", "vfb", "vfl", "bv", "rb", "1899", "1909", "04", "05", "calcio", "hotspur", "albion", "wanderers", "united", "city", "real", "sporting", "athletic", "olympique", "stade", "racing", "royal", "kv", "krc", "bsc", "sad"}
MANUAL = {"Paris Saint-Germain": "Paris SG", "Internazionale": "Inter", "Inter Milan": "Inter", "AC Milan": "Milan", "Bayern Munich": "Bayern Munich", "Borussia Dortmund": "Dortmund",
          "Borussia Monchengladbach": "M'gladbach", "Bayer Leverkusen": "Leverkusen", "Eintracht Frankfurt": "Ein Frankfurt", "Atletico Madrid": "Ath Madrid", "Athletic Club": "Ath Bilbao",
          "Real Sociedad": "Sociedad", "Real Betis": "Betis", "Manchester City": "Man City", "Manchester United": "Man United", "Tottenham Hotspur": "Tottenham", "Newcastle United": "Newcastle",
          "Wolverhampton Wanderers": "Wolves", "West Ham United": "West Ham", "Nottingham Forest": "Nott'm Forest", "Brighton & Hove Albion": "Brighton", "Aston Villa": "Aston Villa",
          "Crystal Palace": "Crystal Palace", "PSV Eindhoven": "PSV Eindhoven", "AZ Alkmaar": "AZ Alkmaar", "Sporting CP": "Sp Lisbon", "FC Porto": "Porto", "Benfica": "Benfica", "SC Braga": "Sp Braga",
          "Vitoria Guimaraes": "Guimaraes", "Union St.-Gilloise": "St. Gilloise", "Club Brugge": "Club Brugge", "Celtic": "Celtic", "Rangers": "Rangers", "Hearts": "Hearts", "Hibernian": "Hibernian",
          "Aberdeen": "Aberdeen", "Galatasaray": "Galatasaray", "Fenerbahce": "Fenerbahce", "Besiktas": "Besiktas", "Trabzonspor": "Trabzonspor", "Istanbul Basaksehir": "Buyuksehyr",
          "RB Leipzig": "RB Leipzig", "VfL Wolfsburg": "Wolfsburg", "TSG Hoffenheim": "Hoffenheim", "SC Freiburg": "Freiburg", "1. FC Union Berlin": "Union Berlin", "Union Berlin": "Union Berlin",
          "VfB Stuttgart": "Stuttgart", "Mainz": "Mainz", "Lazio": "Lazio", "AS Roma": "Roma", "Napoli": "Napoli", "Juventus": "Juventus", "Atalanta": "Atalanta", "Fiorentina": "Fiorentina",
          "Bologna": "Bologna", "Olympique Lyonnais": "Lyon", "Lyon": "Lyon", "Marseille": "Marseille", "Monaco": "Monaco", "Lille": "Lille", "Nice": "Nice", "Rennes": "Rennes", "Lens": "Lens", "Brest": "Brest",
          "Strasbourg": "Strasbourg", "Ajax Amsterdam": "Ajax", "Feyenoord Rotterdam": "Feyenoord", "FC Twente": "Twente", "AFC Ajax": "Ajax", "Villarreal": "Villarreal", "Sevilla": "Sevilla",
          "Barcelona": "Barcelona", "Real Madrid": "Real Madrid", "Valencia": "Valencia", "Celta Vigo": "Celta", "Girona": "Girona", "Arsenal": "Arsenal", "Chelsea": "Chelsea", "Liverpool": "Liverpool",
          "Leicester City": "Leicester", "Fulham": "Fulham", "Royal Antwerp": "Antwerp", "Gent": "Gent", "KAA Gent": "Gent", "Anderlecht": "Anderlecht", "Standard Liege": "Standard", "KRC Genk": "Genk", "Genk": "Genk"}
def norm(s):
    s = unicodedata.normalize("NFKD", s).encode("ascii", "ignore").decode().lower()
    return [w for w in re.findall(r"[a-z0-9']+", s) if w not in STOP] or re.findall(r"[a-z0-9']+", s)
fd_names = sorted(dates)
mp, doubt = {}, []
for name in sorted(set(E.HomeTeam) | set(E.AwayTeam)):
    if name in MANUAL and MANUAL[name] in dates: mp[name] = MANUAL[name]; continue
    ed = E[(E.HomeTeam == name) | (E.AwayTeam == name)].date.values
    best, bs = None, 0
    nt = " ".join(norm(name))
    for f in fd_names:
        sim = difflib.SequenceMatcher(None, nt, " ".join(norm(f))).ratio()
        if sim < 0.6: continue
        dd = dates[f]
        # schedule fit: fraction of euro dates with a domestic game within 10 days and none the same day
        import numpy as np
        ok = np.mean([((np.abs((dd - x).astype("timedelta64[D]").astype(int)) <= 10).any() and not (dd == x).any()) for x in ed])
        sc = sim * 0.6 + ok * 0.4
        if ok >= 0.6 and sc > bs: best, bs = f, sc
    if best: mp[name] = best
    if best and bs < 0.85: doubt.append((name, best, round(bs, 2)))
json.dump(mp, open(f"{S}/namemap.json", "w"), indent=1)
print("mapped", len(mp), "of", len(set(E.HomeTeam) | set(E.AwayTeam)))
print("doubtful:", doubt)
