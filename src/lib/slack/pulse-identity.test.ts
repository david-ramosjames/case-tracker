import { test } from "node:test";
import assert from "node:assert/strict";
import { buildAutoProgress } from "@/lib/performance/auto-progress";
import { currentSignals } from "@/lib/performance/live-work";
import type { CaseRecord, StageSuggestion } from "@/lib/types";
import { parseDailyPulseMessage } from "./pulse";
import { pulseIdentity, recapIdentity, samePulseWork } from "./pulse-identity";

const url = "https://firm.slack.com/archives/C123/p1797379200123456";
const recapTs = String(Date.parse("2026-12-15T18:30:00-06:00") / 1000);
function signal(id: string, live: boolean, discovery: boolean, sourceUrl: string | null = url): StageSuggestion {
  return {
    id, source: "pulse", suggestedStage: "Lit", sourceUrl,
    suggestedExpectedLitigation: "Lit", confidence: "High", confirmedAt: null, dismissedAt: null,
    confirmationPostedAt: null, slackChannelId: "C123", slackConfirmationThreadTs: null,
    detectedAt: live ? "2026-12-15T16:00:00Z" : "2026-12-16T00:30:00Z",
    excerpt: discovery ? "Discovery responses served" : "Petition filed",
    metadata: {
      timing: "completed", ...(live ? { pulse_event: id } : { recap_key: id, pulse_message_ts: recapTs }),
      ...(discovery ? { performance_deliverable: "discovery_responses" } : {}),
    },
  } satisfies StageSuggestion;
}
function weekly(signals: StageSuggestion[]) {
  const record = {
    shared: { id: "c1", caseNumber: "101", attorneyId: "attorney" },
    tracker: { caseStage: "Lit", result: {}, disbursements: [], detectedStageSignals: signals },
  } as unknown as CaseRecord;
  return buildAutoProgress({
    records: [record], role: "attorney", personId: "attorney", weekStart: "2026-12-14",
    deliverables: [], commitments: [], eventsByCaseId: {},
  });
}

test("one weekly row per action through recap retries in either order, with no automatic credit", () => {
  const live = [signal("a", true, true), signal("b", true, false)];
  const recap = [signal("c", false, true, url + "?thread_ts=1"), signal("d", false, false)];
  for (const list of [[...live,...recap], [...recap,...live], [...recap,...recap,...live]]) {
    const result = weekly(list);
    assert.equal(result.autoCompletes.length, 0);
    assert.deepEqual(result.candidates.map(c => c.stageSuggestionId).sort(), ["a","b"]);
    assert.ok(result.candidates.every(c => c.requiresVerification));
  }
});

test("a confirmed or dismissed discovery stays off the board", () => {
  const live = signal("a", true, true);
  const recap = signal("b", false, true);
  assert.equal(weekly([{ ...live, confirmedAt: live.detectedAt }, recap]).candidates.length, 0);
  assert.equal(weekly([live, { ...recap, dismissedAt: recap.detectedAt }]).candidates.length, 0);
});

test("distinct replies in one thread, separate discovery tasks and manual work survive", () => {
  const a = signal("a", true, true, url + "?thread_ts=1");
  const b = signal("b", false, true, url + "0?thread_ts=1");
  const c = { ...signal("c", true, true), excerpt: "Supplemental responses to interrogatories served" };
  const manual = { ...signal("d", false, true), source: "manual" as const };
  assert.equal(currentSignals([a,b,c,manual]).length, 4);
});

test("disclosure recap cannot displace real responses from the same Slack post", () => {
  const live = signal("a", true, true);
  const recap = { ...signal("b", false, true), excerpt: "Disclosures served", confirmedAt: live.detectedAt };
  assert.deepEqual(currentSignals([recap, live]), [live]);
});

test("a missing permalink uses the Chicago work day and normalized evidence", () => {
  const live = pulseIdentity(signal("a", true, true));
  const recap = signal("b", false, true, null);
  assert.ok(samePulseWork(live, pulseIdentity({ ...recap, excerpt: "Discovery responses served." })));
  assert.ok(!samePulseWork(live, pulseIdentity({ ...recap, excerpt: "Supplemental disclosures served" })));
  assert.ok(!samePulseWork(live, pulseIdentity({ ...recap, metadata: { signal_day: "2026-12-16" } })));
});

test("Pulse markup, rendered blocks and thread parameters identify the same original message", () => {
  const raw = '• *#example-101* → *Litigation* · *Discovery responses* — *completed* (high confidence) _(served)_\n  _"Discovery responses served"_ — Staff, 10:00 AM\n  <' + url + '?thread_ts=1|Open>';
  const block = '• #example-101 → Litigation · Discovery responses — completed (high confidence) (served)\n"Discovery responses served" — Staff, 10:00 AM';
  const items = parseDailyPulseMessage(raw + "\n" + block);
  assert.equal(items.length, 1);
  assert.equal(items[0].excerpt,"Discovery responses served");
  assert.equal(items[0].sourceUrl, url + "?thread_ts=1");
  assert.ok(samePulseWork(recapIdentity(items[0], recapTs), pulseIdentity(signal("a",true,true))));
  assert.equal(parseDailyPulseMessage(raw, false).length, 0);
});
