import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { performanceTypeFromStageSuggestion } from "@/lib/performance/credit-from-suggestion";

describe("performanceTypeFromStageSuggestion", () => {
  it("maps Demand / Litigation / Discovery metadata to goal types", () => {
    assert.equal(
      performanceTypeFromStageSuggestion({ suggestedStage: "Dmd", metadata: {} }),
      "demand_sent",
    );
    assert.equal(
      performanceTypeFromStageSuggestion({ suggestedStage: "Lit", metadata: {} }),
      "lawsuit_filed",
    );
    assert.equal(
      performanceTypeFromStageSuggestion({
        suggestedStage: "Lit",
        metadata: { performance_deliverable: "discovery_responses" },
      }),
      "discovery_responses",
    );
  });
});
