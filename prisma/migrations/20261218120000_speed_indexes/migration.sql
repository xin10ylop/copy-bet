-- Game pages: open bets by event, and bettor records per sport without heap reads.
-- IF NOT EXISTS: both were first created by hand on the live database while measuring.
CREATE INDEX IF NOT EXISTS "OpenPosition_eventSlug_idx" ON "OpenPosition"("eventSlug");
CREATE INDEX IF NOT EXISTS "DailyStat_bettorId_sport_day_bets_wins_staked_profit_idx" ON "DailyStat"("bettorId", "sport", "day", "bets", "wins", "staked", "profit");
