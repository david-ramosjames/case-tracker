import { type StageSuggestion } from "@/lib/types";

/** Pulse / Case Tracker stage suggestions: done already vs still in progress. */
export type StageSuggestionTiming = "completed" | "upcoming";

const UPCOMING_TEXT_RE =
  /\b(early\s+signal|drafted|draft\b|preparing|prepare|will\s+(send|file|draft|disengage)|about\s+to|pending|planning|to\s+be\s+(sent|filed)|not\s+yet)\b/i;

const COMPLETED_TEXT_RE =
  /\b(completed|sent\b|e-?filed\b|filed\b|e-?served\b|eserved\b|served\b|signed\b|e-?mailed\b|mailed\b|answered\b|submitted\b|disbursed|nonsuit|non-?suit)\b/i;

/** Past-tense filing/sending language in the note — wins over Pulse "early signal" labels. */
const STRONG_COMPLETED_TEXT_RE =
  /\b(e-?filed|filed|sent|e-?served|eserved|served|signed|e-?mailed|mailed|answered|submitted|disbursed|nonsuit|non-?suit|completed)\b/i;

const FUTURE_COMPLETION_TEXT_RE =
  /\b(will\s+(send|file|draft)|to\s+be\s+(sent|filed)|not\s+yet|about\s+to)\b/i;

function suggestionHaystack(signal: Pick<StageSuggestion, "excerpt" | "metadata">) {
  const metadata = signal.metadata ?? {};
  const pulseLabel = typeof metadata.pulse_label === "string" ? metadata.pulse_label : "";
  const reason = typeof metadata.reason === "string" ? metadata.reason : "";
  return [pulseLabel, reason, signal.excerpt ?? ""].filter(Boolean).join(" · ");
}

/**
 * Split pulse stage suggestions into completed status changes vs upcoming / early signals.
 * Prefers Pulse's own "— completed" / "— early signal" labels when present, except when the
 * note clearly says something was already efiled/filed/sent (that counts as completed).
 */
export function classifyStageSuggestionTiming(
  signal: Pick<StageSuggestion, "excerpt" | "metadata" | "confidence">,
): StageSuggestionTiming {
  const metadata = signal.metadata ?? {};
  const hay = suggestionHaystack(signal);

  // Live timing applies to this individual action. "Sent draft for review"
  // and multi-action messages must never turn a draft into completed work.
  if (metadata.pulse_event && (metadata.timing === "completed" || metadata.timing === "upcoming")) {
    return metadata.timing;
  }

  // "petition efiled …" etc. is already filed — never treat as Upcoming.
  if (STRONG_COMPLETED_TEXT_RE.test(hay) && !FUTURE_COMPLETION_TEXT_RE.test(hay)) {
    return "completed";
  }

  if (metadata.timing === "completed" || metadata.timing === "upcoming") {
    return metadata.timing;
  }

  const pulseLabel = typeof metadata.pulse_label === "string" ? metadata.pulse_label : "";
  const label = pulseLabel.toLowerCase();
  if (/\bearly\s+signal\b/.test(label)) return "upcoming";
  if (/\bcompleted\b/.test(label)) return "completed";

  if (UPCOMING_TEXT_RE.test(hay)) return "upcoming";
  if (COMPLETED_TEXT_RE.test(hay)) return "completed";

  // Ambiguous pulse lines default to upcoming so drafts are not treated as done.
  return "upcoming";
}

export function partitionStageSuggestionsByTiming<T extends { signal: StageSuggestion }>(
  items: T[],
): { completed: T[]; upcoming: T[] } {
  const completed: T[] = [];
  const upcoming: T[] = [];
  for (const item of items) {
    if (classifyStageSuggestionTiming(item.signal) === "completed") completed.push(item);
    else upcoming.push(item);
  }
  return { completed, upcoming };
}
