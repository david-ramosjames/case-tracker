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
 * A HOLD dismissal only covers the placeholder. Once that same calendar event
 * is edited off HOLD, the real depo / mediation / hearing / trial should prompt again.
 */
export function releasedHoldDocketEventIds(
  deliverables: Array<{
    workflowStatus: string;
    docketEventId?: string | null;
    documentLabel?: string | null;
    identityLabel?: string | null;
  }>,
  events: Array<{ id: string; title?: string | null }>,
): Set<string> {
  const titleById = new Map(events.map((event) => [event.id, event.title ?? ""]));
  const released = new Set<string>();
  for (const row of deliverables) {
    if (row.workflowStatus !== "cancelled" || !row.docketEventId) continue;
    const wasHold = titleLooksLikeHold(row.documentLabel) || titleLooksLikeHold(row.identityLabel);
    if (!wasHold) continue;
    const title = titleById.get(row.docketEventId);
    if (title == null || titleLooksLikeHold(title)) continue;
    released.add(row.docketEventId);
  }
  return released;
}

export function withoutReleasedHoldDismissals(
  dismissedIds: Iterable<string> | null | undefined,
  releasedIds: Set<string>,
): Set<string> {
  const next = new Set(dismissedIds ?? []);
  for (const id of releasedIds) next.delete(id);
  return next;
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