import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  classifyStageSuggestionTiming,
  partitionStageSuggestionsByTiming,
} from "@/lib/stage-suggestion-timing";
import { type StageSuggestion } from "@/lib/types";

function signal(partial: Partial<StageSuggestion> & Pick<StageSuggestion, "excerpt">): StageSuggestion {
  return {
    id: "s1",
    source: "pulse",
    suggestedStage: "Dmd",
    suggestedExpectedLitigation: "Pre",
    confidence: "Medium",
    detectedAt: "2026-12-01T00:00:00.000Z",
    confirmedAt: null,
    dismissedAt: null,
    slackChannelId: null,
    slackConfirmationThreadTs: null,
    confirmationPostedAt: null,
    sourceUrl: null,
    ...partial,
  };
}

describe("stage-suggestion-timing", () => {
  it("uses Pulse completed / early signal labels", () => {
    assert.equal(
      classifyStageSuggestionTiming(
        signal({
          excerpt: "Filed POP",
          metadata: { pulse_label: "Litigation — completed" },
        }),
      ),
      "completed",
    );
    assert.equal(
      classifyStageSuggestionTiming(
        signal({
          excerpt: "demand drafted",
          metadata: { pulse_label: "Demand — early signal", reason: "demand drafted" },
        }),
      ),
      "upcoming",
    );
    assert.equal(
      classifyStageSuggestionTiming(
        signal({
          excerpt: "prepare the disengagement letter",
          metadata: {
            pulse_label: "Disengaged / Terminated — early signal",
            reason: "disengagement letter",
          },
        }),
      ),
      "upcoming",
    );
  });

  it("treats emailed / served wording as completed even under early-signal labels", () => {
    assert.equal(
      classifyStageSuggestionTiming(
        signal({
          excerpt: "Stowers demand was emailed to OC",
          metadata: { pulse_label: "Demand — early signal", reason: "demand was emailed" },
        }),
      ),
      "completed",
    );
    assert.equal(
      classifyStageSuggestionTiming(
        signal({
          excerpt: "Supplemental Responses served on 12/04",
          suggestedStage: "Lit",
          metadata: { pulse_label: "Discovery responses — completed", reason: "responses served" },
        }),
      ),
      "completed",
    );
    assert.equal(
      classifyStageSuggestionTiming(
        signal({
          excerpt: "p's initial disclosures eserved",
          metadata: {
            pulse_label: "Litigation · Disclosure — completed",
            reason: "eserved, disclosures eserved",
          },
        }),
      ),
      "completed",
    );
  });

  it("falls back to draft/prepare wording when label has no timing suffix", () => {
    assert.equal(
      classifyStageSuggestionTiming(
        signal({
          excerpt: "lawsuit drafted",
          metadata: { pulse_label: "Litigation", reason: "lawsuit drafted" },
        }),
      ),
      "upcoming",
    );
    assert.equal(
      classifyStageSuggestionTiming(
        signal({
          excerpt: "All sent via email to client",
          metadata: { pulse_label: "Disengaged / Terminated", reason: "disengagement letter" },
        }),
      ),
      "completed",
    );
  });

  it("treats efiled notes as completed even when Pulse labels early signal", () => {
    assert.equal(
      classifyStageSuggestionTiming(
        signal({
          excerpt: "petition efiled and citation requested",
          metadata: {
            pulse_label: "Lawsuit — early signal",
            reason: "petition efiled and citation requested",
            timing: "upcoming",
          },
        }),
      ),
      "completed",
    );
    assert.equal(
      classifyStageSuggestionTiming(
        signal({
          excerpt: "petition e-filed",
          metadata: { pulse_label: "Litigation — early signal", reason: "petition e-filed" },
        }),
      ),
      "completed",
    );
  });

  it("partitions lists with completed first grouping", () => {
    const items = [
      { signal: signal({ id: "u", excerpt: "demand drafted", metadata: { pulse_label: "Demand — early signal" } }) },
      { signal: signal({ id: "c", excerpt: "Filed POP", metadata: { pulse_label: "Litigation — completed" } }) },
    ];
    const { completed, upcoming } = partitionStageSuggestionsByTiming(items);
    assert.equal(completed.length, 1);
    assert.equal(completed[0]!.signal.id, "c");
    assert.equal(upcoming.length, 1);
    assert.equal(upcoming[0]!.signal.id, "u");
  });
});
