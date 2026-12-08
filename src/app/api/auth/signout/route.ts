import { clearSession } from "@/lib/server/session";

/** Forget this device. The account (follows, Telegram) stays and comes back on the next sign-in. */
export async function POST() {
  await clearSession();
  return Response.json({ ok: true });
}
