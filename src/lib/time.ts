/** "45s ago", "12m ago", "3h ago", "2d ago" */
export function timeAgo(then: number | string | Date, now = Date.now()) {
  const t = typeof then === "number" ? then : new Date(then).getTime();
  const s = Math.max(1, Math.floor((now - t) / 1000));
  if (s < 60) return `${s}s ago`;
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
}
