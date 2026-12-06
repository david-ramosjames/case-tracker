import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { resolveBoardWeekStart } from "./weeks";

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
