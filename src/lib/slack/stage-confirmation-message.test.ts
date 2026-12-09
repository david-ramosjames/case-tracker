import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildStageConfirmationMessage } from "./stage-confirmation-message";

describe("buildStageConfirmationMessage", () => {
  it("posts mentions plus a Stage suggestions link, without stage details or checkmark instructions", () => {
    const text = buildStageConfirmationMessage({
      appUrl: "https://rjl-case-tracker.vercel.app",
      topicMentions: "<@U1> <@U2>",
    });

    assert.match(text, /^<@U1> <@U2>\n/);
    assert.match(text, /Pending pulse update/);
    assert.match(
      text,
      /<https:\/\/rjl-case-tracker\.vercel\.app\/stage-suggestions\|Open Stage suggestions>/,
    );
    assert.doesNotMatch(text, /Pulse suggests/);
    assert.doesNotMatch(text, /Current tracker stage/);
    assert.doesNotMatch(text, /Valid stages/);
    assert.doesNotMatch(text, /confirmed/);
    assert.doesNotMatch(text, /✅/);
    assert.doesNotMatch(text, /Reply in this thread/);
  });
});
