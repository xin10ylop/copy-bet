/**
 * Which stored rows changed: re-indexing a bettor rewrites only those, not every row they have
 * (a full delete-and-insert of ~250 rows per bettor kept the small database busy writing).
 */

/** Same JSON whatever the key order (Postgres stores jsonb keys in its own order). */
function stable(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(stable).join(",")}]`;
  if (v && typeof v === "object") {
    return `{${Object.keys(v)
      .sort()
      .filter((k) => (v as Record<string, unknown>)[k] !== undefined)
      .map((k) => `${JSON.stringify(k)}:${stable((v as Record<string, unknown>)[k])}`)
      .join(",")}}`;
  }
  return JSON.stringify(v ?? null);
}

const norm = (v: unknown): unknown => (v instanceof Date ? v.getTime() : v === undefined ? null : v !== null && typeof v === "object" ? stable(v) : v);

/** A stored row matches a fresh one when every field the fresh one sets is equal (fields it leaves out keep their defaults). */
function sameRow(stored: object, fresh: object) {
  const s = stored as Record<string, unknown>;
  for (const [k, v] of Object.entries(fresh)) {
    if (v === undefined) continue;
    if (norm(s[k]) !== norm(v)) return false;
  }
  return true;
}

/** `stale`: stored rows to delete (gone, or changed). `fresh`: rows to insert (new, or changed). */
export function diffRows<S extends object, F extends object>(stored: S[], next: F[], keyOfStored: (r: S) => string, keyOfNext: (r: F) => string) {
  const before = new Map(stored.map((r) => [keyOfStored(r), r]));
  const after = new Map(next.map((r) => [keyOfNext(r), r]));
  const stale = stored.filter((r) => {
    const n = after.get(keyOfStored(r));
    return !n || !sameRow(r, n);
  });
  const fresh = next.filter((r) => {
    const o = before.get(keyOfNext(r));
    return !o || !sameRow(o, r);
  });
  return { stale, fresh };
}
