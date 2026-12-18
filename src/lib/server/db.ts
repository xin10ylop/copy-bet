import { PrismaClient } from "@prisma/client";

const g = globalThis as unknown as { prisma?: PrismaClient };

/**
 * A few connections per server, not one: a game page reads bets, combos and records at the same time.
 * Supabase's pooler (port 6543) shares them out, so this stays well within its limits.
 */
function datasourceUrl(): string | undefined {
  const raw = process.env.SUPABASE_DB_URL;
  if (!raw) return undefined;
  try {
    const u = new URL(raw);
    u.searchParams.set("connection_limit", "5");
    return u.toString();
  } catch {
    return raw;
  }
}

const url = datasourceUrl();
export const db = g.prisma ?? new PrismaClient(url ? { datasourceUrl: url } : undefined);
if (process.env.NODE_ENV !== "production") g.prisma = db;
