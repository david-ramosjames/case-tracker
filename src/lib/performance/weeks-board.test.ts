import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  isNewBoardOrigin,
  isNewForBoardWeek,
  resolveBoardWeekStart,
  resolveCompletionIso,
} from "./weeks";

describe("isNewForBoardWeek (this Monday noon → next Monday noon)", () => {
  // Week of Mon Dec 7, 2026 — noon CT = 18:00Z (CST).
  const week = "2026-12-07";
  const thisNoon = "2026-12-07T18:00:00.000Z";
  const justAfterThisNoon = "2026-12-07T18:00:01.000Z";
  const midThisWeek = "2026-12-08T12:00:00.000Z";
  const justBeforeNextNoon = "2026-12-14T17:59:59.000Z";
  const nextNoon = "2026-12-14T18:00:00.000Z";
  // Prior week stamps — Carryover when viewing 12/7.
  const priorNoon = "2026-11-30T18:00:00.000Z";
  const midPriorWeek = "2026-12-03T15:00:00.000Z";
  const justBeforeThisNoon = "2026-12-07T17:59:59.000Z";
  // 1520 Rahman: entered last week after Mon noon, still open this week.
  const rahmanCreated = "2026-11-30T20:31:35.326627+00:00";

  it("marks New only when entered during this board week", () => {
    assert.equal(isNewForBoardWeek(thisNoon, week), true);
    assert.equal(isNewForBoardWeek(justAfterThisNoon, week), true);
    assert.equal(isNewForBoardWeek(midThisWeek, week), true);
    assert.equal(isNewForBoardWeek(justBeforeNextNoon, week), true);
  });

  it("marks Carryover once the entry week has passed", () => {
    assert.equal(isNewForBoardWeek(priorNoon, week), false);
    assert.equal(isNewForBoardWeek(midPriorWeek, week), false);
    assert.equal(isNewForBoardWeek(justBeforeThisNoon, week), false);
    assert.equal(isNewForBoardWeek(rahmanCreated, week), false);
    // Rahman was New for the week it entered (11/30).
    assert.equal(isNewForBoardWeek(rahmanCreated, "2026-11-30"), true);
  });

  it("is not New for this week when entered at/after next Monday noon", () => {
    assert.equal(isNewForBoardWeek(nextNoon, week), false);
    assert.equal(isNewForBoardWeek(nextNoon, "2026-12-14"), true);
  });
});

describe("isNewBoardOrigin", () => {
  const week = "2026-12-07";
  const rahmanCreated = "2026-11-30T20:31:35.326627+00:00";

  it("matches isNewForBoardWeek (New only in the week of entry)", () => {
    assert.equal(isNewBoardOrigin(rahmanCreated, week), false);
    assert.equal(isNewBoardOrigin(rahmanCreated, "2026-11-30"), true);
    assert.equal(isNewBoardOrigin("2026-12-08T12:00:00.000Z", week), true);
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
