/** Calendar placeholders that may or may not become a real setting — still count for now. */
const HOLD_TITLE_RE = /\bhold\b/i;

export function titleLooksLikeHold(title: string | null | undefined): boolean {
  return HOLD_TITLE_RE.test(title?.trim() ?? "");
}
