# Corners / cards / fouls model

Predicts match and team **corners, yellow cards (card points) and fouls** for upcoming league and European games, prices
every line a bookmaker offers, and builds slips from the legs priced above fair — by fixed, backtested rules.

## Run

```bash
./run_week.sh             # refresh data, predict fixtures, price odds/*.csv + live Polymarket, build slips, grade old picks
./run_week.sh --full      # also refresh European games (ESPN) and referees (FotMob); slow the first time
./run_week.sh --backtest  # also re-run the 4-season out-of-sample test
```

Outputs land in `output/`: `predictions.txt`, `priced_lines.csv`, `slips.csv`, `chrome_prompt.txt` (asks a browser
agent to collect bookmaker lines), `shortlist.csv`. Every value leg is appended to `bets_log.csv` and graded on the
next run once the result is in.

**Bookmaker odds**: drop a CSV per bookmaker into `odds/` with columns
`bookmaker,game,market,team,line,side,odds,bet_builder,notes` (team blank = match total; market contains
"corner", "foul", or "card"/"yellow"; card markets that aren't "yellow" are treated as card points, red = 2).

## Data

| Source | What |
|---|---|
| football-data.co.uk | 28k league games, 11 leagues, 2019/20 → now: yellows, reds, fouls, corners, shots, odds, EN/SC referees; upcoming fixtures |
| ESPN | 3.5k UCL / UEL / UECL games: fouls, corners, cards |
| FotMob | referees for ES, IT, DE, FR, NL, PT, BE, TR and Europe (`props/refs.jsonl`) |
| Polymarket | live match + team corner prices |

## Model

Gradient-boosted Poisson regressions (one per stat: match / home / away × yellows / fouls / corners), negative-binomial
tails. Features, all strictly pre-match: exponentially weighted form for and against over half-lives of 1–21 games plus
season average (best single window ≈ 8–13 games), pre-match win/draw/over-2.5 odds, exact league table before the game
(rank, points behind the leader, points above the drop, games left, title/relegation pressure, dead rubbers), head-to-head
history, rest days including European midweeks, competition, referee's recent rate vs league.

## Backtest (trained on earlier seasons only, predicting 2023/24 → 2026/27)

Calibrated within ±1% at 55–80% in every market. Highest-confidence legs, hit rate per season:

| Leg (model ≥ 97%) | 23/24 | 24/25 | 25/26 | 26/27 |
|---|---|---|---|---|
| Over 16.5 match fouls | 97.5% | 99.0% | 97.9% | 99.5% |
| Home team Over 7.5 fouls | 99.0% | 97.8% | 99.0% | 100% |
| Home team Over 1.5 corners | 98.3% | 97.2% | 98.2% | 98.7% |

## Selection rules (`props/select.py`)

- leg needs model ≥ 55% and price ≥ 5% above fair (≥ 10% for cards)
- no unders in European games (they land 3–12% below the model there)
- no card/foul unders in top-v-top or heated head-to-head fixtures
- card overs discounted 2 points (overestimated 1.3–3.9% in backtest)
- one leg per match, all legs at one bookmaker; stake ¼ Kelly
- safe list: overs ≥ 95% priced at or above fair

## Findings that drive the rules

- Fouls repeat most (team style); yellows least (referee moments); referee card reputations are mostly noise, foul-whistling style is real.
- Favourites win corners and rarely foul; underdogs foul and get booked; an away underdog in a mismatch gets ~3 corners.
- Top-v-top games carry the most cards; title-race games the fewest (favourite effect).
- Overs and unders are equally reliable in league games at the same probability; unders break in Europe; almost all 97%+ legs are overs.
- Bookmakers (Betway, BetArabia) only offer mid lines with ~8–9% margin; the safe low lines aren't offered, so the edge is in mispriced mid lines.
