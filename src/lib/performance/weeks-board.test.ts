import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  isCreatedSinceWeekMondayNoon,
  resolveBoardWeekStart,
  resolveCompletionIso,
} from "./weeks";

describe("isCreatedSinceWeekMondayNoon", () => {
  // Week of Mon Dec 7, 2026 — noon CT = 18:00Z.
  const week = "2026-12-07";

  it("marks items created at/after that week's Monday noon as New", () => {
    assert.equal(isCreatedSinceWeekMondayNoon("2026-12-07T18:00:00.000Z", week), true);
    assert.equal(isCreatedSinceWeekMondayNoon("2026-12-08T12:00:00.000Z", week), true);
  });

  it("marks items created before that week's Monday noon as Carryover", () => {
    assert.equal(isCreatedSinceWeekMondayNoon("2026-12-07T17:59:00.000Z", week), false);
    assert.equal(isCreatedSinceWeekMondayNoon("2026-11-30T20:00:00.000Z", week), false);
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
