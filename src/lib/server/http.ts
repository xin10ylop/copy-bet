/**
 * Error responses people can read: what happened, why, and the one thing to do next.
 * The client shows `error` as-is, so write it for a person, never for a developer.
 */
export function fail(status: number, error: string, extra: Record<string, unknown> = {}) {
  return Response.json({ error, ...extra }, { status });
}

export const BAD_REQUEST = "That didn't go through because the app sent something we didn't expect. Refresh the page and try again.";
