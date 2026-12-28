import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { clientContactStatus } from "./types";

const now = Date.parse("2026-12-28T18:00:00.000Z");
const daysAgo = (days: number) => new Date(now - days * 24 * 60 * 60 * 1000).toISOString();

describe("clientContactStatus", () => {
  it("marks a recent qualifying interaction as contacted", () => {
    assert.equal(clientContactStatus(daysAgo(5), daysAgo(2), now), "contacted");
  });

  it("marks a recent outgoing call with no qualifying contact as attempted", () => {
    assert.equal(clientContactStatus(daysAgo(40), daysAgo(3), now), "attempted_no_response");
  });

  it("does not treat a case with no recent outgoing call as attempted", () => {
    assert.equal(clientContactStatus(daysAgo(40), null, now), "not_attempted_recently");
    assert.equal(clientContactStatus(null, daysAgo(31), now), "not_attempted_recently");
  });
});
