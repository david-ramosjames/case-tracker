/** Calendar placeholders that may or may not become a real setting — still count for now. */
const HOLD_TITLE_RE = /\bhold\b(?!\s+(?:off|on|up|back|until|for)\b)/i;

/**
 * Pre-trial conferences / hearings are not litigation appearances for goal credit
 * (not scheduled, not completed). They show as dismiss-only rows.
 */
const PRETRIAL_TITLE_RE = /\bpre[-\s]?trial\b/i;
const PRETRIAL_PERIPHERAL_RE =
  /\b(order|motion|deadline|reminder|notice|prep|memo|brief|exchange|announce\s+ready|disclosure|statement|submission|file|filing)\b/i;

export function titleLooksLikePretrial(title: string | null | undefined): boolean {
  const t = title?.trim() ?? "";
  return PRETRIAL_TITLE_RE.test(t) && !PRETRIAL_PERIPHERAL_RE.test(t);
}

export function titleLooksLikeHold(title: string | null | undefined): boolean {
  return HOLD_TITLE_RE.test(title?.trim() ?? "");
}

/**
 * HOLD badge for board rows. Only DocketFlow calendar placeholders ("HOLD - Depo of X")
 * count — free-text notes on goals-sheet rows ("Hold off per RT") are not holds.
 */
export function deliverableLooksLikeHold(d: {
  documentLabel?: string | null;
  identityLabel?: string | null;
  notes?: string | null;
}): boolean {
  if (typeof d.notes === "string" && d.notes.includes("[goals-import]")) return false;
  return titleLooksLikeHold(d.documentLabel) || titleLooksLikeHold(d.identityLabel);
}