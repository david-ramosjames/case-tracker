export const CLIENT_CONTACT_WINDOW_DAYS = 30;
export const CLIENT_CONTACT_LONG_GAP_DAYS = 45;

/** Stored dates. Each column is one kind of contact, same as the Contact Summary sheet. */
export type ClientContactSummary = {
  caseNumber: string;
  caseId: string | null;
  lastOutboundCallAt: string | null;
  lastHumanCallAt: string | null;
  lastInboundTextAt: string | null;
  lastOutboundTextAt: string | null;
  lastConversationAt: string | null;
  /** Latest call of at least 60 seconds that Sona did not handle. */
  lastQualifyingCallAt: string | null;
  lastQualifyingCallId: string | null;
  lastQualifyingCallPhoneNumberId: string | null;
  lastQualifyingCallConversationId: string | null;
  /** Cached Slack permalink for lastQualifyingCallId. */
  lastQualifyingCallSlackUrl: string | null;
  /** Later message of the latest inbound+outbound pair within 7 days. */
  lastTextExchangeAt: string | null;
  lastOtherAt: string | null;
  lastOtherType: string | null;
  lastOtherDetails: string | null;
};

export type ClientContactDates = {
  /**
   * What resets the 30-day clock.
   * A call of at least 60 seconds (Sona excluded), an inbound and outbound text within 7 days,
   * or a manual contact log. A short call, Sona, or a one-way text does not count.
   */
  lastInteraction: string | null;
  /**
   * Contact Summary column H — we tried.
   * MAX(F Last Interaction, I Last Outbound Call, M Last Outbound Text).
   */
  lastAttempt: string | null;
};

/** Sheet MIN ignores a blank cell, so one text date still counts. Kept for rows written before the qualifying rule. */
function earlierDate(left: string | null, right: string | null) {
  const leftMs = left ? Date.parse(left) : NaN;
  const rightMs = right ? Date.parse(right) : NaN;
  if (!Number.isFinite(leftMs)) return Number.isFinite(rightMs) ? right : null;
  if (!Number.isFinite(rightMs)) return left;
  return leftMs <= rightMs ? left : right;
}

export function latestDate(values: Array<string | null | undefined>) {
  let best: string | null = null;
  let bestMs = Number.NEGATIVE_INFINITY;
  for (const value of values) {
    if (!value) continue;
    const ms = Date.parse(value);
    if (Number.isFinite(ms) && ms > bestMs) {
      best = value;
      bestMs = ms;
    }
  }
  return best;
}

export function clientContactDates(
  summary: ClientContactSummary | null,
  options?: { qualifying?: boolean },
): ClientContactDates {
  if (!summary) return { lastInteraction: null, lastAttempt: null };
  const lastInteraction = options?.qualifying
    ? latestDate([summary.lastQualifyingCallAt, summary.lastTextExchangeAt, summary.lastOtherAt])
    : latestDate([
        summary.lastHumanCallAt,
        summary.lastConversationAt,
        summary.lastOtherAt,
        earlierDate(summary.lastInboundTextAt, summary.lastOutboundTextAt),
      ]);
  // Same as Contact Summary H: MAX(F, I, M).
  return {
    lastInteraction,
    lastAttempt: latestDate([lastInteraction, summary.lastOutboundCallAt, summary.lastOutboundTextAt]),
  };
}

export function daysSinceContact(contactedAt: string | null, now = Date.now()) {
  if (!contactedAt) return null;
  const ms = Date.parse(contactedAt);
  if (!Number.isFinite(ms)) return null;
  return Math.floor((now - ms) / (1000 * 60 * 60 * 24));
}

/** Sheet column G (Days Since Contact) uses Last Interaction (F), not Last Attempt. Day 30 counts as overdue. */
export function contactNeedsFollowUp(lastInteractionAt: string | null, now = Date.now()) {
  const days = daysSinceContact(lastInteractionAt, now);
  return days === null || days >= CLIENT_CONTACT_WINDOW_DAYS;
}

export type ClientContactStatus = "contacted" | "attempted_no_response" | "not_attempted_recently";

export const CLIENT_CONTACT_STATUS_LABEL: Record<ClientContactStatus, string> = {
  contacted: "Contacted",
  attempted_no_response: "Attempted — No Response",
  not_attempted_recently: "Not Attempted Recently",
};

export const CLIENT_CONTACT_STATUS_HELP: Record<ClientContactStatus, string> = {
  contacted: "Confirmed two-way communication within 30 days.",
  attempted_no_response: "An outgoing call was made, but there was no qualifying contact.",
  not_attempted_recently: "No outgoing call in the last 30 days.",
};

/**
 * Contacted = qualifying interaction in the last 30 days.
 * Attempted — No Response = an outgoing call in the last 30 days, but no qualifying interaction.
 * An outbound text does not set this flag.
 * Not Attempted Recently = no outgoing call in the last 30 days.
 */
export function clientContactStatus(
  lastInteractionAt: string | null,
  lastOutgoingCallAt: string | null,
  now = Date.now(),
): ClientContactStatus {
  const interactionDays = daysSinceContact(lastInteractionAt, now);
  if (interactionDays !== null && interactionDays < CLIENT_CONTACT_WINDOW_DAYS) return "contacted";

  const callDays = daysSinceContact(lastOutgoingCallAt, now);
  if (callDays !== null && callDays < CLIENT_CONTACT_WINDOW_DAYS) return "attempted_no_response";
  return "not_attempted_recently";
}

export type ClientSentimentLabel = "Positive" | "Neutral" | "Negative" | "Unknown" | "—";

/** Sentiment only counts when last interaction is under 30 days; day 30+ is Unknown. */
export function contactSentimentLabel(
  lastInteractionAt: string | null,
  sentiment: string | null,
  now = Date.now(),
): ClientSentimentLabel {
  const days = daysSinceContact(lastInteractionAt, now);
  if (days === null || days >= CLIENT_CONTACT_WINDOW_DAYS) return "Unknown";
  if (sentiment === "Positive" || sentiment === "Neutral" || sentiment === "Negative") return sentiment;
  return "—";
}
