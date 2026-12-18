import { PrismaClient } from "@prisma/client";

const g = globalThis as unknown as { prisma?: PrismaClient; prismaWrite?: PrismaClient };

function datasourceUrl(connections: number): string | undefined {
  const raw = process.env.SUPABASE_DB_URL;
  if (!raw) return undefined;
  try {
    const u = new URL(raw);
    u.searchParams.set("connection_limit", String(connections));
    return u.toString();
  } catch {
    return raw;
  }
}

function client(connections: number) {
  const url = datasourceUrl(connections);
  return new PrismaClient(url ? { datasourceUrl: url } : undefined);
}

/** Pages: a few connections, so one page's queries (bets, combos, records) run side by side. */
export const db = g.prisma ?? client(5);
/**
 * Re-indexing bettors rewrites thousands of rows each: one connection, so it can't crowd out the
 * people using the app on this small database.
 */
export const writeDb = g.prismaWrite ?? client(1);
if (process.env.NODE_ENV !== "production") {
  g.prisma = db;
  g.prismaWrite = writeDb;
}
