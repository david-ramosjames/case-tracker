import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  discoveryCreditCoversSignal,
  performanceTypeFromStageSuggestion,
} from "@/lib/performance/credit-from-suggestion";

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

  it("rejects old disclosure confirmations without falling back to lawsuit credit", () => {
    const metadata = { performance_deliverable: "discovery_responses", pulse_label: "Discovery responses" };
    for (const excerpt of ["Served disclosures", "Served P's IDs", "Served supplemental disclosures"]) {
      assert.equal(performanceTypeFromStageSuggestion({ suggestedStage: "Lit", metadata, excerpt }), null);
    }
  });

  it("treats a later disclosure confirm as already counted by the planned disclosures row", () => {
    assert.equal(
      discoveryCreditCoversSignal(
        {
          notes: "P's Disclosures",
          documentLabel: null,
          identityLabel: "P's Disclosures",
          completedAt: "2026-12-12T18:00:00.000Z",
        },
        "p’s initial disclosures eserved",
        "2026-12-12",
      ),
      true,
    );
    assert.equal(
      discoveryCreditCoversSignal(
        {
          notes: "P's Disclosures",
          documentLabel: null,
          identityLabel: "P's Disclosures",
          completedAt: "2026-12-12T18:00:00.000Z",
        },
        "Discovery responses served",
        "2026-12-12",
      ),
      false,
    );
  });
});
