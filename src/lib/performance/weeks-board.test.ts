import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  isGoalsImportDeliverable,
  isNewBoardOrigin,
  isNewForBoardWeek,
  resolveBoardWeekStart,
  resolveCompletionIso,
} from "./weeks";

describe("isNewForBoardWeek (prior Monday noon → this Monday noon)", () => {
  // Week of Mon Dec 7, 2026 — noon CT = 18:00Z (CST).
  const week = "2026-12-07";
  // Prior Monday noon 11/30 12:00 CT = 18:00Z.
  const priorNoon = "2026-11-30T18:00:00.000Z";
  const justAfterPriorNoon = "2026-11-30T18:00:01.000Z";
  const midPriorWeek = "2026-12-03T15:00:00.000Z";
  const justBeforeThisNoon = "2026-12-07T17:59:59.000Z";
  const thisNoon = "2026-12-07T18:00:00.000Z";
  const midThisWeek = "2026-12-08T12:00:00.000Z";
  const beforePriorNoon = "2026-11-30T17:59:00.000Z";
  // 1520-style stamp: after 11/30 noon → New for week of 12/7.
  const afterPriorNoonEvening = "2026-11-30T20:31:35.326627+00:00";

  it("marks New when entered after prior Monday noon and before this Monday noon", () => {
    assert.equal(isNewForBoardWeek(priorNoon, week), true);
    assert.equal(isNewForBoardWeek(justAfterPriorNoon, week), true);
    assert.equal(isNewForBoardWeek(midPriorWeek, week), true);
    assert.equal(isNewForBoardWeek(justBeforeThisNoon, week), true);
    assert.equal(isNewForBoardWeek(afterPriorNoonEvening, week), true);
  });

  it("marks Carryover when entered before prior Monday noon", () => {
    assert.equal(isNewForBoardWeek(beforePriorNoon, week), false);
    assert.equal(isNewForBoardWeek("2026-11-20T18:00:00.000Z", week), false);
  });

  it("stays New when entered at/after this Monday noon (still New next week, Carryover after)", () => {
    assert.equal(isNewForBoardWeek(thisNoon, week), true);
    assert.equal(isNewForBoardWeek(midThisWeek, week), true);
    // Same stamps are New when viewing next week (12/14).
    assert.equal(isNewForBoardWeek(thisNoon, "2026-12-14"), true);
    assert.equal(isNewForBoardWeek(midThisWeek, "2026-12-14"), true);
    // And prior-window stamps become Carryover on 12/14.
    assert.equal(isNewForBoardWeek(afterPriorNoonEvening, "2026-12-14"), false);
    assert.equal(isNewForBoardWeek(midPriorWeek, "2026-12-14"), false);
    // Created mid-week 12/9: New this week and next, Carryover the week after (12/21).
    assert.equal(isNewForBoardWeek("2026-12-09T18:09:03.000Z", week), true);
    assert.equal(isNewForBoardWeek("2026-12-09T18:09:03.000Z", "2026-12-14"), true);
    assert.equal(isNewForBoardWeek("2026-12-09T18:09:03.000Z", "2026-12-21"), false);
  });
});

describe("isNewBoardOrigin", () => {
  const week = "2026-12-07";
  const afterPriorNoon = "2026-11-30T20:31:35.326627+00:00";

  it("uses the Monday-noon window for user-entered rows", () => {
    assert.equal(isNewBoardOrigin(afterPriorNoon, week), true);
    assert.equal(isNewBoardOrigin(afterPriorNoon, week, null), true);
    assert.equal(isNewBoardOrigin(afterPriorNoon, week, "Depo - follow up"), true);
    assert.equal(isNewBoardOrigin(afterPriorNoon, "2026-12-14"), false);
    assert.equal(isNewBoardOrigin("2026-12-08T12:00:00.000Z", "2026-12-14"), true);
  });

  it("marks goals-import rows Carryover even when create stamp is in the New window", () => {
    assert.equal(
      isNewBoardOrigin(afterPriorNoon, week, "Depo - Apartment Manager - sent 3rd email [goals-import]"),
      false,
    );
    assert.equal(isGoalsImportDeliverable("x [goals-import]"), true);
    assert.equal(isGoalsImportDeliverable("user typed note"), false);
  });
});

describe("resolveCompletionIso (Monday noon cutoff)", () => {
  // Monday 2026-12-07: 8:00 CT = 14:00Z, noon CT = 18:00Z.
  const mondayMorning = new Date("2026-12-07T14:00:00.000Z");
  const mondayAfterNoon = new Date("2026-12-07T19:00:00.000Z");

  it("attributes undated Monday-before-noon completions to last week", () => {
    assert.equal(resolveCompletionIso(null, mondayMorning), "2026-12-06T18:00:00.000Z");
  });

  it("always credits the explicit date the event happened, whenever Confirm is clicked", () => {
    assert.equal(resolveCompletionIso("2026-12-03T18:00:00.000Z", mondayMorning), "2026-12-03T18:00:00.000Z");
    assert.equal(resolveCompletionIso("2026-12-03T18:00:00.000Z", mondayAfterNoon), "2026-12-03T18:00:00.000Z");
    assert.equal(resolveCompletionIso("2026-12-07T18:00:00.000Z", mondayMorning), "2026-12-07T18:00:00.000Z");
  });

  it("counts after Monday noon toward the current week", () => {
    assert.equal(resolveCompletionIso(null, mondayAfterNoon), mondayAfterNoon.toISOString());
  });
});

describe("resolveBoardWeekStart", () => {
  const current = "2026-11-30";

  it("caps at the current week by default", () => {
    assert.equal(resolveBoardWeekStart("2026-12-07", current), current);
    assert.equal(resolveBoardWeekStart("2026-11-23", current), "2026-11-23");
  });

  it("allows one week ahead when asked, but no further", () => {
    assert.equal(resolveBoardWeekStart("2026-12-07", current, 1), "2026-12-07");
    assert.equal(resolveBoardWeekStart("2026-12-14", current, 1), current);
    assert.equal(resolveBoardWeekStart(null, current, 1), current);
  });
});
