import assert from "node:assert/strict";
import { test } from "node:test";
import { slackMentionFormatter } from "./display-mentions";

test("shows the mentioned staff member by name and leaves the original excerpt untouched", () => {
  const format = slackMentionFormatter([
    { name: "Adrian", slackUserId: " u123 ", slackDisplayName: "a.staff" },
    { name: "", slackUserId: "W456", slackDisplayName: "@Alex" },
  ]);
  const raw = "<@U123> please prepare the POP with &lt;@W456&gt;";
  assert.equal(format(raw), "@Adrian please prepare the POP with @Alex");
  assert.ok(raw.includes("<@U123>"));
  assert.equal(format("<@U123|old> and <@U123>"), "@Adrian and @Adrian");
});

test("uses Slack's supplied alias or a neutral label for unknown and ambiguous IDs", () => {
  const format = slackMentionFormatter([
    { name: "Pat", slackUserId: "U123" }, { name: "Lee", slackUserId: "U123" },
  ]);
  assert.equal(format("<@U123> <@U456|Taylor> <@U789>"), "@Slack user @Taylor @Slack user");
  assert.equal(format("Invoice U123 <#C123> @Pat"), "Invoice U123 <#C123> @Pat");
});
