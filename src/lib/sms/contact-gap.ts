/** Client Contact days-without-contact SMS playlist (rotating 12 scripts). */

export const CONTACT_GAP_CHECKPOINT_DAYS = 25;
export const CONTACT_GAP_SCRIPT_COUNT = 12;

export type ContactGapStateSnapshot = {
  nextStep: number;
  gapAnchorInteractionAt: string | null;
  sentCheckpoint: number;
  pendingApprovalId: string | null;
  pendingCheckpoint: number | null;
};

/**
 * Highest 25-day checkpoint that is due for `days` without contact.
 * 0–24 → 0, 25–49 → 25, 50–74 → 50, …
 */
export function contactGapDueCheckpoint(days: number | null | undefined) {
  if (days == null || !Number.isFinite(days) || days < CONTACT_GAP_CHECKPOINT_DAYS) return 0;
  return Math.floor(days / CONTACT_GAP_CHECKPOINT_DAYS) * CONTACT_GAP_CHECKPOINT_DAYS;
}

/** After sending `step`, return the next playlist index (wraps 12 → 1). */
export function advanceContactGapStep(step: number) {
  const current = Math.min(CONTACT_GAP_SCRIPT_COUNT, Math.max(1, Math.trunc(step) || 1));
  return current >= CONTACT_GAP_SCRIPT_COUNT ? 1 : current + 1;
}

/**
 * Decide whether to queue the next playlist SMS for this gap.
 * Sequence index persists across contact resets; checkpoints reset when lastInteraction changes.
 */
export function resolveContactGapQueueAction(input: {
  daysWithoutContact: number | null;
  lastInteractionAt: string | null;
  state: ContactGapStateSnapshot | null;
}): {
  action: "skip" | "queue";
  reason?: string;
  step?: number;
  checkpoint?: number;
  gapAnchorInteractionAt?: string | null;
  resetGap?: boolean;
} {
  // No qualifying contact on record → treat as first checkpoint due (same as Client Contact “Never”).
  const days =
    input.daysWithoutContact == null && !input.lastInteractionAt
      ? CONTACT_GAP_CHECKPOINT_DAYS
      : input.daysWithoutContact;
  const due = contactGapDueCheckpoint(days);
  if (due < CONTACT_GAP_CHECKPOINT_DAYS) {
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

  const nextCheckpoint = sentCheckpoint + CONTACT_GAP_CHECKPOINT_DAYS;
  if (due < nextCheckpoint) {
    return { action: "skip", reason: "checkpoint_already_sent", resetGap: anchorChanged };
  }

  const step = Math.min(
    CONTACT_GAP_SCRIPT_COUNT,
    Math.max(1, state?.nextStep ?? 1),
  );

  return {
    action: "queue",
    step,
    checkpoint: nextCheckpoint,
    gapAnchorInteractionAt: gapAnchor,
    resetGap: anchorChanged,
  };
}
