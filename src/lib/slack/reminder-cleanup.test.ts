import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  extractEmptyFieldsAsk,
  isCompletenessAskPost,
  isFreshnessReminderPost,
  isLegacyCaseTrackerUpdateNeededPost,
  isProtectedSlackBotPost,
  isSettledUndisbursedPost,
  isStaleCleanupTargetPost,
  normalizeMissingFieldsAsk,
  settledUndisbursedFingerprint,
} from "./reminder-cleanup";

const completenessExample = `@Erin
*Case #1712* (Jonathan Edwards)
Case Tracker Score: *79%* (completeness 86% · freshness 75%)
Empty fields still needed: *Policy limits*

_Reply in this thread with updates, for example:_
\`\`\`
Policy limits: 100000
\`\`\`

<https://example.com/cases/x|Open in Case Tracker>`;

const freshnessExample = `@Michael Tucker
*Case #1815* (Novella Bradley)
Case Tracker Score: *6%* (completeness 14% · freshness 0%)
Still needed: *Liability, Expected disbursement quarter, Minimum value*
Due for review today: *Policy limits*

*Policy limits*
Current: —
React ✅ or reply \`confirmed\` / \`yes\` if unchanged · <https://example.com/cases/x|Open in Case Tracker>`;

const settledExample = `*Settled — not yet disbursed* — Case #1593 (Joseph McClendon)
Current disbursement progress:
• *Release:* Returned
• *Reductions:* Reductions Approved
• *Check:* Deposited
• *Closing:* Signed
• *Disbursed:* No
• *Plan:* This Week
• *Result quarter:* 2026 Q2

<https://example.com/cases/x|Open case>`;

const legacyExample = `*Case tracker update needed* — 1200 (Client)
<https://example.com/cases/x|Open in Case Tracker>

*90-day validation overdue* — confirm or update in the tracker:
• *Policy limits*`;

describe("reminder-cleanup classification", () => {
  it("fingerprints empty-fields asks for same-ask dedupe", () => {
    assert.equal(
      normalizeMissingFieldsAsk(["Policy limits", "Liability"]),
      normalizeMissingFieldsAsk(["Liability", "Policy limits"]),
    );
    assert.equal(extractEmptyFieldsAsk(completenessExample), "policy limits");
  });

  it("recognizes completeness, freshness, legacy, and settled-undisbursed posts", () => {
    assert.equal(isCompletenessAskPost(completenessExample), true);
    assert.equal(isFreshnessReminderPost(freshnessExample), true);
    assert.equal(isLegacyCaseTrackerUpdateNeededPost(legacyExample), true);
    assert.equal(isSettledUndisbursedPost(settledExample), true);
    assert.equal(isStaleCleanupTargetPost(completenessExample), true);
    assert.equal(isStaleCleanupTargetPost(freshnessExample), true);
    assert.equal(isStaleCleanupTargetPost(legacyExample), true);
    assert.equal(isStaleCleanupTargetPost(settledExample), false);
  });

  it("treats older Still need completeness wording as a cleanup target", () => {
    const olderCompleteness = `@Ryan
*Case #1675* (Courtney Cathey)
Case Tracker Score: *6%* (completeness 14% · freshness 0%)
Still need: *Liability, Expected disbursement quarter, Minimum value, Referral fee, Policy limits, Policy Source*

_Reply in this thread with updates, for example:_
\`\`\`
Liability: Accepted
Minimum: 75000
Policy limits: 100000
\`\`\`

<https://example.com/cases/x|Open in Case Tracker>`;
    assert.equal(isCompletenessAskPost(olderCompleteness), true);
    assert.equal(isStaleCleanupTargetPost(olderCompleteness), true);
  });

  it("fingerprints settled-undisbursed progress for exact-repeat deletes", () => {
    const key = settledUndisbursedFingerprint(settledExample);
    assert.ok(key);
    assert.match(key!, /release:returned/);
    assert.match(key!, /plan:this week/);
    const changed = settledExample.replace("This Week", "Next Week");
    assert.notEqual(settledUndisbursedFingerprint(changed), key);
  });

  it("never treats SMS, topic, stage, pulse, comments, sources, or ops as cleanup targets", () => {
    const protectedSamples = [
      "*Pending client SMS — not sent yet.*\nApprove or reject…",
      "✅ Client SMS sent via Quo.",
      "Case Tracker updated from channel topic:\nStage → Lit",
      "Case stage updated to *Lit* for 100 (Client).",
      "*Pending pulse update — the case tracker has not been changed yet.*\nPulse suggests: *Lit*",
      "*Manager Note* on 100 — Ada\nHello",
      "Sources & Litigation Detail updated for *100* by the case tracker.",
      ":link: *Saturday evidence enrichment*\n• cases updated: 1",
    ];
    for (const sample of protectedSamples) {
      assert.equal(isProtectedSlackBotPost(sample), true, sample.slice(0, 40));
      assert.equal(isStaleCleanupTargetPost(sample), false, sample.slice(0, 40));
      assert.equal(isSettledUndisbursedPost(sample), false, sample.slice(0, 40));
    }
  });
});
