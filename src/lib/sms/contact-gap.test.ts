import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  advanceContactGapStep,
  contactGapDueCheckpoint,
  resolveContactGapQueueAction,
} from "./contact-gap";

describe("contact gap SMS playlist", () => {
  it("maps days to 25-day checkpoints", () => {
    assert.equal(contactGapDueCheckpoint(null), 0);
    assert.equal(contactGapDueCheckpoint(24), 0);
    assert.equal(contactGapDueCheckpoint(25), 25);
    assert.equal(contactGapDueCheckpoint(49), 25);
    assert.equal(contactGapDueCheckpoint(50), 50);
    assert.equal(contactGapDueCheckpoint(75), 75);
  });

  it("wraps playlist after step 12", () => {
    assert.equal(advanceContactGapStep(1), 2);
    assert.equal(advanceContactGapStep(11), 12);
    assert.equal(advanceContactGapStep(12), 1);
  });

  it("queues step 1 at day 25 for a fresh gap", () => {
    const result = resolveContactGapQueueAction({
      daysWithoutContact: 25,
      lastInteractionAt: "2026-11-14T12:00:00.000Z",
      state: null,
    });
    assert.equal(result.action, "queue");
    assert.equal(result.step, 1);
    assert.equal(result.checkpoint, 25);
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
        pendingCheckpoint: 25,
      },
    });
    assert.equal(result.action, "skip");
    assert.equal(result.reason, "pending_approval");
  });

  it("queues day-50 with the next playlist step after day-25 was sent", () => {
    const result = resolveContactGapQueueAction({
      daysWithoutContact: 52,
      lastInteractionAt: "2026-11-14T12:00:00.000Z",
      state: {
        nextStep: 2,
        gapAnchorInteractionAt: "2026-11-14T12:00:00.000Z",
        sentCheckpoint: 25,
        pendingApprovalId: null,
        pendingCheckpoint: null,
      },
    });
    assert.equal(result.action, "queue");
    assert.equal(result.step, 2);
    assert.equal(result.checkpoint, 50);
  });

  it("after contact reset, queues day-25 again but keeps playlist cursor", () => {
    const result = resolveContactGapQueueAction({
      daysWithoutContact: 26,
      lastInteractionAt: "2026-12-01T12:00:00.000Z",
      state: {
        nextStep: 4,
        gapAnchorInteractionAt: "2026-10-01T12:00:00.000Z",
        sentCheckpoint: 75,
        pendingApprovalId: null,
        pendingCheckpoint: null,
      },
    });
    assert.equal(result.action, "queue");
    assert.equal(result.step, 4);
    assert.equal(result.checkpoint, 25);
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
    assert.equal(result.checkpoint, 25);
  });
});
