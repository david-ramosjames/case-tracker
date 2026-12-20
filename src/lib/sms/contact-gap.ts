/** Client Contact days-without-contact SMS playlist (rotating 12 scripts). */

export const DEFAULT_CONTACT_GAP_CHECKPOINT_DAYS = 28;
export const DEFAULT_CONTACT_GAP_MIN_CASE_AGE_DAYS = 65;
export const CONTACT_GAP_SCRIPT_COUNT = 12;

/** @deprecated Use DEFAULT_CONTACT_GAP_CHECKPOINT_DAYS */
export const CONTACT_GAP_CHECKPOINT_DAYS = DEFAULT_CONTACT_GAP_CHECKPOINT_DAYS;

export type ContactGapSettings = {
  enabled: boolean;
  checkpointDays: number;
  minCaseAgeDays: number;
  /** Skip these attorneys (same pattern as other SMS automations). */
  excludedAttorneyContactIds: string[];
};

export type ContactGapScript = {
  step: number;
  enabled: boolean;
  messageEn: string;
  messageEs: string;
  youtubeUrlEn: string | null;
  youtubeUrlEs: string | null;
};

export const DEFAULT_CONTACT_GAP_SETTINGS: ContactGapSettings = {
  enabled: true,
  checkpointDays: DEFAULT_CONTACT_GAP_CHECKPOINT_DAYS,
  minCaseAgeDays: DEFAULT_CONTACT_GAP_MIN_CASE_AGE_DAYS,
  excludedAttorneyContactIds: [],
};

export type ContactGapStateSnapshot = {
  nextStep: number;
  gapAnchorInteractionAt: string | null;
  sentCheckpoint: number;
  pendingApprovalId: string | null;
  pendingCheckpoint: number | null;
};

/**
 * Highest checkpoint that is due for `days` without contact.
 * With checkpointDays=28: 0–27 → 0, 28–55 → 28, 56–83 → 56, …
 */
export function contactGapDueCheckpoint(
  days: number | null | undefined,
  checkpointDays = DEFAULT_CONTACT_GAP_CHECKPOINT_DAYS,
) {
  const step = Math.max(1, Math.trunc(checkpointDays) || DEFAULT_CONTACT_GAP_CHECKPOINT_DAYS);
  if (days == null || !Number.isFinite(days) || days < step) return 0;
  return Math.floor(days / step) * step;
}

/** After sending `step`, return the next playlist index (wraps 12 → 1). */
export function advanceContactGapStep(step: number) {
  const current = Math.min(CONTACT_GAP_SCRIPT_COUNT, Math.max(1, Math.trunc(step) || 1));
  return current >= CONTACT_GAP_SCRIPT_COUNT ? 1 : current + 1;
}

export function caseAgeDays(createdAt: string | null | undefined, now = Date.now()) {
  if (!createdAt) return null;
  const ms = Date.parse(createdAt);
  if (!Number.isFinite(ms)) return null;
  return Math.floor((now - ms) / (1000 * 60 * 60 * 24));
}

/** Contact-gap Slack approvals only queue Mon–Fri in America/Chicago. */
export function isContactGapQueueWeekday(now = new Date()) {
  const weekday = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Chicago",
    weekday: "short",
  }).format(now);
  return weekday !== "Sat" && weekday !== "Sun";
}

/**
 * Decide whether to queue the next playlist SMS for this gap.
 * Sequence index persists across contact resets; checkpoints reset when lastInteraction changes.
 */
export function resolveContactGapQueueAction(input: {
  daysWithoutContact: number | null;
  lastInteractionAt: string | null;
  state: ContactGapStateSnapshot | null;
  checkpointDays?: number;
}): {
  action: "skip" | "queue";
  reason?: string;
  step?: number;
  checkpoint?: number;
  gapAnchorInteractionAt?: string | null;
  resetGap?: boolean;
} {
  const checkpointDays = Math.max(
    1,
    Math.trunc(input.checkpointDays ?? DEFAULT_CONTACT_GAP_CHECKPOINT_DAYS) ||
      DEFAULT_CONTACT_GAP_CHECKPOINT_DAYS,
  );

  // No qualifying contact on record → treat as first checkpoint due (same as Client Contact “Never”).
  const days =
    input.daysWithoutContact == null && !input.lastInteractionAt
      ? checkpointDays
      : input.daysWithoutContact;
  const due = contactGapDueCheckpoint(days, checkpointDays);
  if (due < checkpointDays) {
    return { action: "skip", reason: "below_checkpoint" };
  }

  // null lastInteraction = “Never” on Client Contact; null anchor tracks that same gap.
  const gapAnchor = input.lastInteractionAt;
  const state = input.state;
  const anchorChanged = !state || state.gapAnchorInteractionAt !== gapAnchor;

  const sentCheckpoint = anchorChanged ? 0 : state?.sentCheckpoint ?? 0;
  const pendingCheckpoint = anchorChanged ? null : state?.pendingCheckpoint ?? null;
  const pendingApprovalId = anchorChanged ? null : state?.pendingApprovalId ?? null;

  if (pendingApprovalId && pendingCheckpoint != null) {
    return { action: "skip", reason: "pending_approval", resetGap: anchorChanged };
  }

  const nextCheckpoint = sentCheckpoint + checkpointDays;
  if (due < nextCheckpoint) {
    return { action: "skip", reason: "checkpoint_already_sent", resetGap: anchorChanged };
  }

  const step = Math.min(CONTACT_GAP_SCRIPT_COUNT, Math.max(1, state?.nextStep ?? 1));

  return {
    action: "queue",
    step,
    checkpoint: nextCheckpoint,
    gapAnchorInteractionAt: gapAnchor,
    resetGap: anchorChanged,
  };
}
