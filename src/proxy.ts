import { NextResponse, type NextRequest } from "next/server";

// Private mode: the site answers "Not found" to everyone except whoever opened it once with
// ?access=$SITE_ACCESS_KEY (that sets a cookie for a year). Custom domains (copybet.space) are off entirely.
// Cron routes stay reachable on every host: they check CRON_SECRET themselves.
// To reopen the site to the public, delete this file.

const COOKIE = "cb_access";
const YEAR = 60 * 60 * 24 * 365;

async function digest(value: string) {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`copybet:${value}`));
  return Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, "0")).join("");
}

function notFound() {
  return new NextResponse("Not found", {
    status: 404,
    headers: { "content-type": "text/plain; charset=utf-8", "x-robots-tag": "noindex, nofollow", "cache-control": "no-store" },
  });
}

export async function proxy(req: NextRequest) {
  const host = (req.headers.get("host") ?? "").toLowerCase();
  if (!host.endsWith(".vercel.app") && !host.startsWith("localhost") && !host.startsWith("127.0.0.1")) return notFound();

  const key = process.env.SITE_ACCESS_KEY;
  if (!key) return notFound();
  const expected = await digest(key);

  const given = req.nextUrl.searchParams.get("access");
  if (given !== null) {
    if ((await digest(given)) !== expected) return notFound();
    const clean = req.nextUrl.clone();
    clean.searchParams.delete("access");
    const res = NextResponse.redirect(clean);
    res.cookies.set(COOKIE, expected, { httpOnly: true, secure: req.nextUrl.protocol === "https:", sameSite: "lax", path: "/", maxAge: YEAR });
    return res;
  }

  if (req.cookies.get(COOKIE)?.value !== expected) return notFound();
  const res = NextResponse.next();
  res.headers.set("x-robots-tag", "noindex, nofollow");
  return res;
}

export const config = {
  matcher: ["/((?!api/cron|_next/static|_next/image|_vercel).*)"],
};
