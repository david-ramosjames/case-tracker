import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { isExcludedDiscoveryCredit, isExcludedDiscoveryWork } from "./discovery-rules";

describe("discovery rules", () => {
  it("excludes initial, amended, and supplemental disclosures", () => {
    assert.equal(isExcludedDiscoveryWork("p's initial disclosures eserved"), true);
    assert.equal(isExcludedDiscoveryWork("Amended disclosures served"), true);
    assert.equal(isExcludedDiscoveryWork("Served Pltfs' First Supplemental Disclosures"), true);
    assert.equal(
      isExcludedDiscoveryWork("Litigation · Disclosure — completed (eserved, disclosures eserved)"),
      true,
    );
  });

  it("excludes discovery requests and keeps discovery responses", () => {
    assert.equal(isExcludedDiscoveryWork("P's discovery requests served"), true);
    assert.equal(isExcludedDiscoveryWork("P's Req to D - pending RT rev"), true);
    assert.equal(isExcludedDiscoveryWork("Discovery responses — completed"), false);
    assert.equal(isExcludedDiscoveryWork("P's Resp to D's ROGS & RFP"), false);
    assert.equal(isExcludedDiscoveryWork("Supplemental Responses served on 12/04"), false);
    assert.equal(isExcludedDiscoveryWork("Responses to discovery requests served"), false);
  });

  it("excludes stored discovery rows whose notes are disclosures from counts", () => {
    assert.equal(
      isExcludedDiscoveryCredit({
        deliverableType: "discovery_responses",
        notes: "P's Disclosures",
        documentLabel: null,
        identityLabel: "notes:p-s-disclosures",
      }),
      true,
    );
    assert.equal(
      isExcludedDiscoveryCredit({
        deliverableType: "discovery_responses",
        notes: "P's discovery responses",
      }),
      false,
    );
  });
});
