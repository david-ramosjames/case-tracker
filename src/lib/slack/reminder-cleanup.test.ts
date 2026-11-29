import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  extractEmptyFieldsAsk,
  isCompletenessAskPost,
  isCompletenessOrFreshnessPost,
  isFreshnessReminderPost,
  isProtectedSlackBotPost,
  normalizeMissingFieldsAsk,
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

describe("reminder-cleanup classification", () => {
  it("fingerprints empty-fields asks for same-ask dedupe", () => {
    assert.equal(
      normalizeMissingFieldsAsk(["Policy limits", "Liability"]),
      normalizeMissingFieldsAsk(["Liability", "Policy limits"]),
    );
    assert.equal(extractEmptyFieldsAsk(completenessExample), "policy limits");
    assert.equal(
      extractEmptyFieldsAsk(
        "Empty fields still needed: *Liability, Policy limits*\nMore text",
      ),
      "liability|policy limits",
    );
  });

  it("recognizes completeness and freshness posts from screenshot copy", () => {
    assert.equal(isCompletenessAskPost(completenessExample), true);
    assert.equal(isFreshnessReminderPost(completenessExample), false);
    assert.equal(isCompletenessOrFreshnessPost(completenessExample), true);

    assert.equal(isCompletenessAskPost(freshnessExample), false);
    assert.equal(isFreshnessReminderPost(freshnessExample), true);
    assert.equal(isCompletenessOrFreshnessPost(freshnessExample), true);
  });

  it("never treats SMS approvals or topic-change replies as cleanup targets", () => {
    const sms = "*Pending client SMS — not sent yet.*\nApprove or reject…";
    const topic = "Case Tracker updated from channel topic:\nStage → Lit";
    assert.equal(isProtectedSlackBotPost(sms), true);
    assert.equal(isProtectedSlackBotPost(topic), true);
    assert.equal(isCompletenessOrFreshnessPost(sms), false);
    assert.equal(isCompletenessOrFreshnessPost(topic), false);
  });
});
