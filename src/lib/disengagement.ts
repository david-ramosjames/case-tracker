/** Fixed disengagement reasons shown in the Disengage confirmation flow. */
export const DISENGAGEMENT_REASON_OPTIONS = [
  "Client Termination",
  "Client Unresponsive",
  "Client Non-compliance",
  "No treatment or injuries",
  "No Liability",
  "No Source of Recovery",
] as const;

export type DisengagementReason = (typeof DISENGAGEMENT_REASON_OPTIONS)[number];

/** Jon — notified in the case Slack channel when a case is disengaged. */
export const DISENGAGE_SLACK_NOTIFY_USER_ID = "U026P9FUKHC";

export function isDisengagementReason(value: string | null | undefined): value is DisengagementReason {
  return Boolean(value && (DISENGAGEMENT_REASON_OPTIONS as readonly string[]).includes(value));
}

export function requireDisengagementFields(input: {
  previousStage: string | null | undefined;
  nextStage: string | null | undefined;
  reason: string | null | undefined;
  noticeConfirmedAt: string | null | undefined;
}) {
  if (input.nextStage !== "Disengaged") return;
  if (input.previousStage === "Disengaged") {
    // Already disengaged — allow other field edits without re-confirming.
    return;
  }
  if (!isDisengagementReason(input.reason ?? null)) {
    throw new Error(
      "Select a disengagement reason before moving the case to Disengaged.",
    );
  }
  if (!input.noticeConfirmedAt?.trim()) {
    throw new Error(
      "Confirm that written disengagement notice was sent (email, text, or mail) before moving to Disengaged.",
    );
  }
}
