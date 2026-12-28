import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  discoveryCreditCoversSignal,
  performanceTypeFromStageSuggestion,
} from "@/lib/performance/credit-from-suggestion";
import { demandPartyKey, demandSignalCoveredByDone } from "@/lib/performance/demand-credit";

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

describe("demand credits", () => {
  it("reads the party named on a demand", () => {
    assert.equal(demandPartyKey("1p demand sent"), "1p");
    assert.equal(demandPartyKey("3p demand sent"), "3p");
    assert.equal(demandPartyKey("1P UIM demand"), "1p");
    assert.equal(demandPartyKey("PIP demand"), "pip");
    assert.equal(demandPartyKey("demands sent on 12/22"), null);
  });

  it("keeps a later named demand open after a different demand is already done", () => {
    assert.equal(demandSignalCoveredByDone(["PIP demand"], "1p demand sent"), false);
    assert.equal(demandSignalCoveredByDone(["PIP demand", "1P UIM demand"], "1p demand sent"), true);
    assert.equal(demandSignalCoveredByDone(["PIP demand"], "3p demand sent"), false);
    assert.equal(demandSignalCoveredByDone(["Demands for 150k each"], "demands sent on 12/22"), true);
    assert.equal(demandSignalCoveredByDone(["Demand"], "3P Demand"), false);
  });
});
