-- Combos (multi-pick bets): kept separately from single bets, and counted in the daily totals.
ALTER TABLE "DailyStat" ADD COLUMN "combos" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "DailyStat" ADD COLUMN "comboWins" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "DailyStat" ADD COLUMN "comboStaked" DOUBLE PRECISION NOT NULL DEFAULT 0;
ALTER TABLE "DailyStat" ADD COLUMN "comboProfit" DOUBLE PRECISION NOT NULL DEFAULT 0;

CREATE TABLE "ComboBet" (
    "id" TEXT NOT NULL,
    "bettorId" TEXT NOT NULL,
    "comboCondition" TEXT NOT NULL,
    "sport" TEXT NOT NULL,
    "legSports" TEXT[],
    "legConditions" TEXT[],
    "against" BOOLEAN NOT NULL DEFAULT false,
    "open" BOOLEAN NOT NULL,
    "cost" DOUBLE PRECISION NOT NULL,
    "shares" DOUBLE PRECISION NOT NULL,
    "pnl" DOUBLE PRECISION NOT NULL,
    "entryAt" TIMESTAMP(3) NOT NULL,
    "settledAt" TIMESTAMP(3),
    "settledTs" INTEGER NOT NULL DEFAULT 0,
    "timing" TEXT NOT NULL,
    "firstStartAt" TIMESTAMP(3),
    "lastStartAt" TIMESTAMP(3),
    "legs" JSONB NOT NULL,
    CONSTRAINT "ComboBet_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "ComboBet_bettorId_settledTs_idx" ON "ComboBet"("bettorId", "settledTs");
CREATE INDEX "ComboBet_legConditions_idx" ON "ComboBet" USING GIN ("legConditions");
ALTER TABLE "ComboBet" ADD CONSTRAINT "ComboBet_bettorId_fkey" FOREIGN KEY ("bettorId") REFERENCES "Bettor"("address") ON DELETE CASCADE ON UPDATE CASCADE;
