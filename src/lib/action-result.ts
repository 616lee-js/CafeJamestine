/**
 * How a Server Action reports an EXPECTED failure: it returns `{ error }` rather than throwing.
 *
 * In production, Next.js replaces the message of any error thrown from a Server Action with a
 * generic "An error occurred in the Server Components render…" so server details never leak.
 * A thrown message therefore never reaches the user; a returned one does. Unexpected failures
 * may still throw — the client shows a plain fallback for those.
 */
export type ActionResult = { error: string } | undefined;

export function fail(error: string): ActionResult {
  return { error };
}

/** The message from a returned `{ error }`, or null if the action succeeded. */
export function actionError(result: unknown): string | null {
  if (result && typeof result === "object" && "error" in result) {
    const e = (result as { error: unknown }).error;
    if (typeof e === "string" && e) return e;
  }
  return null;
}

/**
 * Text to show for a THROWN error. Production replaces thrown Server Action messages with a
 * generic one (and adds a `digest`); showing that paragraph to the user helps nobody.
 */
export function thrownMessage(e: unknown, fallback: string): string {
  if (e && typeof e === "object" && "digest" in e) return fallback;
  const m = (e as Error | null)?.message;
  return m && !m.startsWith("An error occurred in the Server Components render") ? m : fallback;
}
