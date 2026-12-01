import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  isDisengagementReason,
  requireDisengagementFields,
} from "@/lib/disengagement";

describe("disengagement", () => {
  it("accepts known reasons", () => {
    assert.equal(isDisengagementReason("Client Unresponsive"), true);
    assert.equal(isDisengagementReason("Nope"), false);
  });

  it("requires reason and notice when moving into Disengaged", () => {
    assert.throws(
      () =>
        requireDisengagementFields({
          previousStage: "Txt",
          nextStage: "Disengaged",
          reason: null,
          noticeConfirmedAt: "2026-11-30T12:00:00.000Z",
        }),
      /reason/i,
    );
    assert.throws(
      () =>
        requireDisengagementFields({
          previousStage: "Txt",
          nextStage: "Disengaged",
          reason: "Client Unresponsive",
          noticeConfirmedAt: null,
        }),
      /written/i,
    );
    assert.doesNotThrow(() =>
      requireDisengagementFields({
        previousStage: "Txt",
        nextStage: "Disengaged",
        reason: "No Liability",
        noticeConfirmedAt: "2026-11-30T12:00:00.000Z",
      }),
    );
  });

  it("skips gate when already Disengaged or not targeting Disengaged", () => {
    assert.doesNotThrow(() =>
      requireDisengagementFields({
        previousStage: "Disengaged",
        nextStage: "Disengaged",
        reason: null,
        noticeConfirmedAt: null,
      }),
    );
    assert.doesNotThrow(() =>
      requireDisengagementFields({
        previousStage: "Txt",
        nextStage: "Lit",
        reason: null,
        noticeConfirmedAt: null,
      }),
    );
  });
});
