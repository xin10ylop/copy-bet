#!/usr/bin/env bash
# Weekly run of the corners / cards / fouls model.
#   ./run_week.sh            refresh data, predict upcoming fixtures, price every odds file in odds/, build slips, grade old picks
#   ./run_week.sh --full     also refresh European games (ESPN) and referees (FotMob) — slower (~1 h the first time)
#   ./run_week.sh --backtest also re-run the 4-season out-of-sample test
set -euo pipefail
ROOT="$(cd "$(dirname "$0")" && pwd)"
cd "$ROOT/props"
mkdir -p "$ROOT/fd" "$ROOT/odds" "$ROOT/output"
LEAGUES="E0 E1 SP1 I1 D1 F1 N1 P1 B1 T1 SC0"
# 1. results: all past seasons once, current season every run; upcoming fixtures with odds + English/Scottish referees
for s in 1920 2021 2122 2223 2324 2425 2526; do for l in $LEAGUES; do
  [ -s "$ROOT/fd/${l}_$s.csv" ] || curl -sfL -o "$ROOT/fd/${l}_$s.csv" "https://football-data.co.uk/mmz4281/$s/$l.csv"
done; done
for l in $LEAGUES; do curl -sfL -o "$ROOT/fd/${l}_2627.csv" "https://football-data.co.uk/mmz4281/2627/$l.csv"; done
curl -sfL -o "$ROOT/fd_fixtures.csv" "https://football-data.co.uk/fixtures.csv"
# 2. optional slow refreshes
if [[ " $* " == *" --full "* ]]; then
  python3 -W ignore fetch_euro.py
  python3 -W ignore fetch_refs.py
fi
# 3. features -> attach referees -> features again (with referees) -> fixtures
python3 -W ignore prep.py > /dev/null
python3 -W ignore prep_fx.py > /dev/null
python3 -W ignore merge_refs.py
python3 -W ignore prep.py > /dev/null
python3 -W ignore prep_fx.py > /dev/null
[[ " $* " == *" --backtest "* ]] && { python3 -W ignore model.py; python3 -W ignore evaluate.py dom; }
# 4. predictions, odds prompt, live Polymarket prices, model slips, grading
python3 -W ignore predict.py > "$ROOT/output/predictions.txt"
python3 -W ignore make_prompt.py > /dev/null && mv -f "$ROOT/props/chrome_prompt.txt" "$ROOT/props/shortlist.csv" "$ROOT/output/"
python3 -W ignore polymarket_odds.py
python3 -W ignore select.py
python3 -W ignore settle.py || true
