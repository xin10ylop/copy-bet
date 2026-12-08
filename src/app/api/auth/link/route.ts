import { z } from "zod";
import { db } from "@/lib/server/db";
import { getUser, setSession } from "@/lib/server/session";
import { BAD_REQUEST, fail } from "@/lib/server/http";

const Body = z.object({ accessToken: z.string().min(20).max(8000) });

/** Who a Supabase access token belongs to, checked with Supabase itself (never trusted from the client). */
async function supabaseUser(token: string): Promise<{ id: string; email: string | null } | null> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) return null;
  const r = await fetch(`${url}/auth/v1/user`, { headers: { apikey: key, authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(10_000) }).catch(() => null);
  if (!r?.ok) return null;
  const u = (await r.json()) as { id?: string; email?: string };
  return u.id ? { id: u.id, email: u.email ?? null } : null;
}

/**
 * After signing in with Supabase (Google, Apple or email), tie that account to a CopyBet user.
 * - First sign-in: the anonymous user on this device becomes the account (nothing is lost).
 * - Signing in on a second device: that device's follows and searches move into the account.
 */
export async function POST(req: Request) {
  const parsed = Body.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return fail(400, BAD_REQUEST);
  const who = await supabaseUser(parsed.data.accessToken);
  if (!who) return fail(401, "We couldn't confirm your sign-in because the link or code has expired. Sign in again to get a fresh one.");

  const here = await getUser();
  const account = await db.user.findUnique({ where: { authId: who.id } });

  if (!account) {
    // this device's user (anonymous or not) becomes the account
    const user = here && !here.authId ? here : await db.user.create({ data: {} });
    await db.user.update({ where: { id: user.id }, data: { authId: who.id, email: who.email } });
    await setSession(user.id);
    return Response.json({ ok: true, merged: false });
  }

  if (here && here.id !== account.id && !here.authId) {
    // move what was done on this device into the account, then drop the empty anonymous user
    await db.$transaction(async (tx) => {
      const [mine, theirs] = await Promise.all([tx.follow.findMany({ where: { userId: here.id } }), tx.follow.findMany({ where: { userId: account.id }, select: { bettorId: true } })]);
      const have = new Set(theirs.map((f) => f.bettorId));
      const moving = mine.filter((f) => !have.has(f.bettorId)).map((f) => f.id);
      if (moving.length) await tx.follow.updateMany({ where: { id: { in: moving } }, data: { userId: account.id } });
      await tx.savedSearch.updateMany({ where: { userId: here.id }, data: { userId: account.id } });
      const telegram = !account.telegramChatId && here.telegramChatId ? { telegramChatId: here.telegramChatId, telegramUsername: here.telegramUsername, telegramName: here.telegramName } : null;
      await tx.alertLog.deleteMany({ where: { userId: here.id } });
      await tx.follow.deleteMany({ where: { userId: here.id } });
      await tx.user.delete({ where: { id: here.id } });
      await tx.user.update({
        where: { id: account.id },
        data: { email: who.email ?? account.email, goal: account.goal ?? here.goal, favoriteSport: account.favoriteSport ?? here.favoriteSport, ...(telegram ?? {}) },
      });
    });
  }
  await setSession(account.id);
  return Response.json({ ok: true, merged: true });
}
