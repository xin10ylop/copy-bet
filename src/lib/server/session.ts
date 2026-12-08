import { cookies } from "next/headers";
import { db } from "./db";

const COOKIE = "cb_uid";
const COOKIE_OPTS = { httpOnly: true, sameSite: "lax" as const, secure: process.env.NODE_ENV === "production", maxAge: 60 * 60 * 24 * 400, path: "/" };

/** Current user, if the browser already has one. Safe in server components. */
export async function getUser() {
  const id = (await cookies()).get(COOKIE)?.value;
  if (!id) return null;
  return db.user.findUnique({ where: { id } });
}

/**
 * Current user, creating an anonymous one on first action (follow, save search…).
 * No signup up front: the person can sign in later (Google, Apple or email) to keep it on every device.
 * Only call from route handlers / server actions (it may set a cookie).
 */
export async function requireUser() {
  const existing = await getUser();
  if (existing) return existing;
  const user = await db.user.create({ data: {} });
  await setSession(user.id);
  return user;
}

export async function setSession(userId: string) {
  (await cookies()).set(COOKIE, userId, COOKIE_OPTS);
}

export async function clearSession() {
  (await cookies()).delete(COOKIE);
}
