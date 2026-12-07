import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { parseDailyPulseMessage } from "@/lib/slack/pulse";
import { detectPulseSignal } from "@/lib/stage-triggers";

describe("detectPulseSignal discovery", () => {
  it("matches common discovery labels and excerpts", () => {
    assert.equal(detectPulseSignal("Discovery responses — completed"), "discovery_responses");
    assert.equal(detectPulseSignal("Discovery — early signal"), "discovery_responses");
    assert.equal(detectPulseSignal("P's Resp to D's ROGS & RFP"), "discovery_responses");
    assert.equal(detectPulseSignal("Supplemental Responses served on 12/04"), "discovery_responses");
    assert.equal(detectPulseSignal("Ch. 18 Affidavits filed"), "discovery_responses");
  });

  it("does not treat a plain demand or lawsuit label as discovery", () => {
    assert.equal(detectPulseSignal("Demand — completed"), null);
    assert.equal(detectPulseSignal("Litigation — completed"), null);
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
