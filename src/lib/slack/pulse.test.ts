import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { parseDailyPulseMessage } from "@/lib/slack/pulse";
import { detectPulseSignal, parsePulseStageLabel } from "@/lib/stage-triggers";

describe("detectPulseSignal discovery", () => {
  it("matches common discovery labels and excerpts", () => {
    assert.equal(detectPulseSignal("Discovery responses — completed"), "discovery_responses");
    assert.equal(detectPulseSignal("Discovery — early signal"), "discovery_responses");
    assert.equal(detectPulseSignal("P's Resp to D's ROGS & RFP"), "discovery_responses");
    assert.equal(detectPulseSignal("Supplemental Responses served on 12/04"), "discovery_responses");
    assert.equal(detectPulseSignal("Ch. 18 Affidavits filed"), "discovery_responses");
  });

  it("still matches disclosures and discovery requests so they can be noted", () => {
    assert.equal(
      detectPulseSignal("Litigation · Disclosure — completed (high confidence) (e-served)"),
      "discovery_responses",
    );
    assert.equal(
      detectPulseSignal(
        "Litigation · Disclosure — completed (high confidence) (served pltfs', supplemental disclosures)",
      ),
      "discovery_responses",
    );
    assert.equal(
      detectPulseSignal("Litigation · Disclosure — completed (high confidence) (eserved, disclosures eserved)"),
      "discovery_responses",
    );
    assert.equal(detectPulseSignal("p's initial disclosures eserved"), "discovery_responses");
    assert.equal(
      detectPulseSignal("Served Pltfs' First Supplemental Disclosures to Def and emailed copy to OC"),
      "discovery_responses",
    );
    assert.equal(detectPulseSignal("P's discovery requests served"), "discovery_responses");
  });

  it("does not treat a plain demand or lawsuit label as discovery", () => {
    assert.equal(detectPulseSignal("Demand — completed"), null);
    assert.equal(detectPulseSignal("Litigation — completed"), null);
  });
});

describe("parsePulseStageLabel disclosure", () => {
  it("does not treat Litigation · Disclosure as a Lit stage move", () => {
    assert.equal(parsePulseStageLabel("Litigation · Disclosure — completed"), null);
    assert.equal(parsePulseStageLabel("Disclosure — completed"), null);
    assert.equal(parsePulseStageLabel("Litigation — completed"), "Lit");
  });
});

describe("parseDailyPulseMessage discovery + demand", () => {
  it("parses Discovery responses pulse lines as deliverable signals", () => {
    const items = parseDailyPulseMessage(`Pulse – Potential case status changes
#israelmejia-1555 → Discovery responses — completed (High confidence) (*ROGs served*)
"P's Resp to D's ROGS & RFP served"
https://ramosjames.slack.com/archives/C123/p1
`);
    assert.equal(items.length, 1);
    assert.equal(items[0]?.pulseSignal, "discovery_responses");
    assert.equal(items[0]?.suggestedStage, null);
    assert.match(items[0]?.excerpt || items[0]?.reason || "", /ROGS/i);
  });

  it("does not fan out disclosure recaps as discovery prompts or stage changes", () => {
    const items = parseDailyPulseMessage(`Pulse — potential case status changes (disclosure catch-up)
Completed / filed-sent-signed-served
#angelcorona-3rd-1437 → Litigation · Disclosure — completed (high confidence) (e-served)
"Initial disclosures and discovery to defendant were e-served through ProDoc"
https://ramosjames.slack.com/archives/C123/p3
#lorenagreen-1582 → Litigation · Disclosure — completed (high confidence) (eserved, disclosures eserved)
"p's initial disclosures eserved"
https://ramosjames.slack.com/archives/C123/p4
`);
    assert.deepEqual(items, []);
  });

  it("keeps actual responses alongside disclosures and skips generic labels on disclosure-only excerpts", () => {
    const items = parseDailyPulseMessage(`Pulse — Potential case status changes
#one-100 → Discovery responses — completed (High confidence)
"Served P's IDs"
#two-200 → Litigation · Disclosure — completed (High confidence)
"Served initial disclosures and discovery responses"
`);
    assert.deepEqual(items.map(i => i.excerpt), ["Served initial disclosures and discovery responses"]);
  });

  it("still parses Demand completed lines for stage + performance", () => {
    const items = parseDailyPulseMessage(`Pulse – Potential case status changes
#alensalazar-1794 → Demand — completed (High confidence) (*demand was emailed*)
"Stowers demand was emailed to OC"
https://ramosjames.slack.com/archives/C123/p2
`);
    assert.equal(items.length, 1);
    assert.equal(items[0]?.suggestedStage, "Dmd");
    assert.equal(items[0]?.pulseSignal, null);
  });
});
