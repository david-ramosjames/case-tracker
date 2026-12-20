import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  advanceContactGapStep,
  caseAgeDays,
  contactGapDueCheckpoint,
  isContactGapQueueWeekday,
  resolveContactGapQueueAction,
} from "./contact-gap";

describe("contact gap SMS playlist", () => {
  it("maps days to 28-day checkpoints by default", () => {
    assert.equal(contactGapDueCheckpoint(null), 0);
    assert.equal(contactGapDueCheckpoint(27), 0);
    assert.equal(contactGapDueCheckpoint(28), 28);
    assert.equal(contactGapDueCheckpoint(55), 28);
    assert.equal(contactGapDueCheckpoint(56), 56);
    assert.equal(contactGapDueCheckpoint(84), 84);
  });

  it("accepts a custom checkpoint interval", () => {
    assert.equal(contactGapDueCheckpoint(24, 25), 0);
    assert.equal(contactGapDueCheckpoint(25, 25), 25);
    assert.equal(contactGapDueCheckpoint(50, 25), 50);
  });

  it("wraps playlist after step 12", () => {
    assert.equal(advanceContactGapStep(1), 2);
    assert.equal(advanceContactGapStep(11), 12);
    assert.equal(advanceContactGapStep(12), 1);
  });

  it("queues step 1 at day 28 for a fresh gap", () => {
    const result = resolveContactGapQueueAction({
      daysWithoutContact: 28,
      lastInteractionAt: "2026-11-14T12:00:00.000Z",
      state: null,
    });
    assert.equal(result.action, "queue");
    assert.equal(result.step, 1);
    assert.equal(result.checkpoint, 28);
  });

  it("skips while a pending approval owns the checkpoint", () => {
    const result = resolveContactGapQueueAction({
      daysWithoutContact: 40,
      lastInteractionAt: "2026-11-14T12:00:00.000Z",
      state: {
        nextStep: 1,
        gapAnchorInteractionAt: "2026-11-14T12:00:00.000Z",
        sentCheckpoint: 0,
        pendingApprovalId: "appr-1",
        pendingCheckpoint: 28,
      },
    });
    assert.equal(result.action, "skip");
    assert.equal(result.reason, "pending_approval");
  });

  it("queues day-56 with the next playlist step after day-28 was sent", () => {
    const result = resolveContactGapQueueAction({
      daysWithoutContact: 60,
      lastInteractionAt: "2026-11-14T12:00:00.000Z",
      state: {
        nextStep: 2,
        gapAnchorInteractionAt: "2026-11-14T12:00:00.000Z",
        sentCheckpoint: 28,
        pendingApprovalId: null,
        pendingCheckpoint: null,
      },
    });
    assert.equal(result.action, "queue");
    assert.equal(result.step, 2);
    assert.equal(result.checkpoint, 56);
  });

  it("after reject of day-28, does not re-queue until day 56", () => {
    // Rejecting with "no" consumes the checkpoint (same as send) so the same alert
    // is not repeated while the gap is still in the 28–55 day window.
    const stillInWindow = resolveContactGapQueueAction({
      daysWithoutContact: 40,
      lastInteractionAt: "2026-11-14T12:00:00.000Z",
      state: {
        nextStep: 2,
        gapAnchorInteractionAt: "2026-11-14T12:00:00.000Z",
        sentCheckpoint: 28,
        pendingApprovalId: null,
        pendingCheckpoint: null,
      },
    });
    assert.equal(stillInWindow.action, "skip");
    assert.equal(stillInWindow.reason, "checkpoint_already_sent");

    const nextCheckpoint = resolveContactGapQueueAction({
      daysWithoutContact: 56,
      lastInteractionAt: "2026-11-14T12:00:00.000Z",
      state: {
        nextStep: 2,
        gapAnchorInteractionAt: "2026-11-14T12:00:00.000Z",
        sentCheckpoint: 28,
        pendingApprovalId: null,
        pendingCheckpoint: null,
      },
    });
    assert.equal(nextCheckpoint.action, "queue");
    assert.equal(nextCheckpoint.checkpoint, 56);
    assert.equal(nextCheckpoint.step, 2);
  });

  it("after contact reset, queues day-28 again but keeps playlist cursor", () => {
    const result = resolveContactGapQueueAction({
      daysWithoutContact: 30,
      lastInteractionAt: "2026-12-01T12:00:00.000Z",
      state: {
        nextStep: 4,
        gapAnchorInteractionAt: "2026-10-01T12:00:00.000Z",
        sentCheckpoint: 84,
        pendingApprovalId: null,
        pendingCheckpoint: null,
      },
    });
    assert.equal(result.action, "queue");
    assert.equal(result.step, 4);
    assert.equal(result.checkpoint, 28);
    assert.equal(result.resetGap, true);
  });

  it("leave-pending then lawyer call: old Slack pending does not block the next day-28", () => {
    // Intentionally left pending (never approved/rejected). Lawyer calls → gap days reset.
    // When the gap hits 28 again we must re-queue even though the original SMS was never cleared.
    const result = resolveContactGapQueueAction({
      daysWithoutContact: 28,
      lastInteractionAt: "2026-12-10T15:00:00.000Z",
      state: {
        nextStep: 2,
        gapAnchorInteractionAt: "2026-11-01T12:00:00.000Z",
        sentCheckpoint: 0,
        pendingApprovalId: "appr-left-pending",
        pendingCheckpoint: 28,
      },
    });
    assert.equal(result.action, "queue");
    assert.equal(result.step, 2);
    assert.equal(result.checkpoint, 28);
    assert.equal(result.resetGap, true);
  });

  it("treats Never (null interaction) as first checkpoint", () => {
    const result = resolveContactGapQueueAction({
      daysWithoutContact: null,
      lastInteractionAt: null,
      state: null,
    });
    assert.equal(result.action, "queue");
    assert.equal(result.step, 1);
    assert.equal(result.checkpoint, 28);
  });

  it("queues contact-gap SMS only on Central weekdays", () => {
    // Friday Dec 18 2026 10:00 CT = 16:00 UTC; Saturday Dec 19 10:00 CT.
    assert.equal(isContactGapQueueWeekday(new Date("2026-12-18T16:00:00.000Z")), true);
    assert.equal(isContactGapQueueWeekday(new Date("2026-12-19T16:00:00.000Z")), false);
    assert.equal(isContactGapQueueWeekday(new Date("2026-12-20T16:00:00.000Z")), false);
    assert.equal(isContactGapQueueWeekday(new Date("2026-12-21T16:00:00.000Z")), true);
  });

  it("computes case age in whole days", () => {
    const created = "2026-01-01T00:00:00.000Z";
    const now = Date.parse("2026-03-07T00:00:00.000Z"); // 65 days later
    assert.equal(caseAgeDays(created, now), 65);
    assert.equal(caseAgeDays(null), null);
  });
});
