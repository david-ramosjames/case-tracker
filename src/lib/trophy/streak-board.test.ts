import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { streakBoardRow } from "@/lib/trophy/streak-board";
import { type AwardDef } from "@/lib/trophy/catalog";

const discovery: AwardDef = {
  id: "para-streak-discovery-2",
  title: "Streak of weeks with 2 discovery responses",
  scope: "paralegal",
  kind: "streak",
};

describe("streak board rows", () => {
  it("keeps open-week progress separate from the completed run", () => {
    const row = streakBoardRow(discovery, {
      earned: true,
      detail: "3-week streak · 1 of 2 discovery responses this week · 1 more to keep it going",
      value: "3",
      best: 7,
      current: 1,
      target: 2,
      thisPeriod: "1 of 2 discovery responses this week",
      action: "1 more to keep it going",
      unit: "week",
    });
    assert.equal(row.goal, "Send 2 discovery responses");
    assert.equal(row.thisWeek, "1 of 2 discovery responses this week");
    assert.equal(row.currentRun, "3 weeks");
    assert.match(row.best, /Best 7 weeks in the last 25 weeks/);
    assert.equal(row.action, "1 more to keep it going");
    assert.equal(row.active, true);
  });

  it("uses start language for a new run and labels a history-limited best", () => {
    const row = streakBoardRow(discovery, {
      earned: false,
      detail: "No current streak · 0 of 2 discovery responses this week · 2 more to start",
      value: "0",
      best: 0,
      current: 0,
      target: 2,
      thisPeriod: "0 of 2 discovery responses this week",
      action: "2 more to start",
    });
    assert.equal(row.currentRun, "0 weeks");
    assert.equal(row.action, "2 more to start");
    assert.equal(row.active, false);
    assert.match(row.best, /last 25 weeks/);
  });
});
