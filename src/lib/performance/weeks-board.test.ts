import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  isGoalsImportDeliverable,
  boardOriginForWeek,
  shouldOmitLateAddFromBoardWeek,
  isNewForBoardWeek,
  resolveBoardWeekStart,
  resolveCompletionIso,
} from "./weeks";

describe("boardOriginForWeek (New / Late add / Carryover by created date)", () => {
  // Week of Mon Dec 7, 2026 — noon CT = 18:00Z (CST). Prior meeting 11/30 18:00Z.
  const week = "2026-12-07";
  const priorNoon = "2026-11-30T18:00:00.000Z";
  const beforePriorNoon = "2026-11-30T17:59:00.000Z";
  const midPriorWeek = "2026-12-03T15:00:00.000Z";
  const justBeforeThisNoon = "2026-12-07T17:59:59.000Z";
  const thisNoon = "2026-12-07T18:00:00.000Z";
  const midThisWeek = "2026-12-09T18:09:03.000Z";

  it("New: created from prior Monday noon up to this Monday noon", () => {
    assert.equal(boardOriginForWeek(priorNoon, week), "new");
    assert.equal(boardOriginForWeek(midPriorWeek, week), "new");
    assert.equal(boardOriginForWeek(justBeforeThisNoon, week), "new");
    assert.equal(boardOriginForWeek("2026-11-30T20:31:35.326627+00:00", week), "new");
    assert.equal(isNewForBoardWeek(midPriorWeek, week), true);
  });

  it("Carryover: created before the prior Monday noon", () => {
    assert.equal(boardOriginForWeek(beforePriorNoon, week), "carryover");
    assert.equal(boardOriginForWeek("2026-11-20T18:00:00.000Z", week), "carryover");
    assert.equal(boardOriginForWeek(null, week), "carryover");
  });

  it("Late add: created at/after this Monday noon with expected this week (or none)", () => {
    assert.equal(boardOriginForWeek(thisNoon, week, null, "2026-12-09"), "late_add");
    assert.equal(boardOriginForWeek(midThisWeek, week, null, "2026-12-11"), "late_add");
    assert.equal(boardOriginForWeek(midThisWeek, week, null, null), "late_add");
    assert.equal(
      boardOriginForWeek(midThisWeek, week, null, null, "2026-12-10T18:00:00.000Z"),
      "late_add",
    );
  });

  it("omits late adds whose expected date is after this week; they are New next week", () => {
    const created = midThisWeek;
    assert.equal(shouldOmitLateAddFromBoardWeek(created, week, null, "2026-12-18"), true);
    assert.equal(shouldOmitLateAddFromBoardWeek(created, week, null, "2026-12-21"), true);
    assert.equal(shouldOmitLateAddFromBoardWeek(created, week, null, "2027-01-06"), true);
    assert.equal(shouldOmitLateAddFromBoardWeek(created, week, null, "2026-12-11"), false);
    assert.equal(shouldOmitLateAddFromBoardWeek(created, week, null, null), false);
    // Next week: same create is New (not late), so do not omit — shows as New in Committed/In progress.
    assert.equal(shouldOmitLateAddFromBoardWeek(created, "2026-12-14", null, "2026-12-18"), false);
    assert.equal(boardOriginForWeek(created, "2026-12-14", null, "2026-12-18"), "new");
    assert.equal(boardOriginForWeek(created, week, null, "2026-12-18"), "new");
  });

  it("ages New -> (Late add this week) -> New next week -> Carryover after", () => {
    assert.equal(boardOriginForWeek(midThisWeek, week), "late_add");
    assert.equal(boardOriginForWeek(midThisWeek, "2026-12-14"), "new");
    assert.equal(boardOriginForWeek(midThisWeek, "2026-12-21"), "carryover");
    // Jon: viewing next week, stuff created before 12/7 noon is Carryover.
    assert.equal(boardOriginForWeek("2026-12-03T15:00:00.000Z", "2026-12-14"), "carryover");
    assert.equal(boardOriginForWeek("2026-12-11T20:00:00.000Z", "2026-12-14"), "new");
  });

  it("New also needs an expected date on/after the week start (none = New)", () => {
    // Created in the New window, due in the viewed week or later, or no expected date.
    assert.equal(boardOriginForWeek(midPriorWeek, week, null, "2026-12-09"), "new");
    assert.equal(boardOriginForWeek(midPriorWeek, week, null, "2026-12-07"), "new");
    assert.equal(boardOriginForWeek(midPriorWeek, week, null, "2026-12-28"), "new");
    assert.equal(boardOriginForWeek(midPriorWeek, week, null, null), "new");
    // Created in the window but already past due before the week starts = Carryover.
    assert.equal(boardOriginForWeek(midPriorWeek, week, null, "2026-12-04"), "carryover");
    // Expected date does not change Late add or older Carryover.
    assert.equal(boardOriginForWeek(midThisWeek, week, null, "2026-12-04"), "late_add");
    assert.equal(boardOriginForWeek(beforePriorNoon, week, null, "2026-12-09"), "carryover");
  });

  it("goals-import rows are always Carryover", () => {
    assert.equal(
      boardOriginForWeek(priorNoon, week, "Depo - Apartment Manager - sent 3rd email [goals-import]"),
      "carryover",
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

  it("keeps undated completions on last week until the moved Dec 28 cutoff", () => {
    // Monday Dec 28, 2026: 2:00 PM CT = 20:00Z, 3:00 PM CT = 21:00Z.
    const beforeCutoff = new Date("2026-12-28T20:00:00.000Z");
    const atCutoff = new Date("2026-12-28T21:00:00.000Z");
    assert.equal(resolveCompletionIso(null, beforeCutoff), "2026-12-27T18:00:00.000Z");
    assert.equal(resolveCompletionIso(null, atCutoff), atCutoff.toISOString());
    assert.equal(boardOriginForWeek("2026-12-28T20:30:00.000Z", "2026-12-28", null, "2026-12-30"), "new");
    assert.equal(boardOriginForWeek("2026-12-28T21:00:00.000Z", "2026-12-28", null, "2026-12-30"), "late_add");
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