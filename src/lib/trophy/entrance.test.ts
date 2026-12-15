import assert from "node:assert/strict";
import { it } from "node:test";
import { parseClaimRequest } from "./claims";
import { trophyFixture } from "./fixtures";
import { collectionTotals, seasonVisit } from "./showcase";

const visit = (utc: string) => seasonVisit(new Date(utc));

it("offers one welcome for an entire Austin winter, even across New Year's Day", () => {
  const winter = visit("2026-12-01T06:00:00Z");
  assert.equal(winter.season, "winter");
  assert.deepEqual(visit("2027-01-01T06:00:00Z"), winter);
  assert.deepEqual(visit("2027-03-01T05:59:59Z"), winter);
  assert.notEqual(visit("2027-12-01T06:00:00Z").key, winter.key);
});

it("changes the invitation at local midnight in each season", () => {
  for (const [boundary, previous, next] of [
    ["2026-03-01T06:00:00Z", "winter", "spring"],
    ["2026-06-01T05:00:00Z", "spring", "summer"],
    ["2026-09-01T05:00:00Z", "summer", "autumn"],
    ["2026-12-01T06:00:00Z", "autumn", "winter"],
  ]) {
    const before = seasonVisit(new Date(Date.parse(boundary) - 1));
    const after = visit(boundary);
    assert.equal(before.season, previous);
    assert.equal(after.season, next);
    assert.notEqual(before.key, after.key);
  }
});

it("reserves seasonal acknowledgements outside the award API", () => {
  for (const action of ["check", "claim"]) {
    assert.equal(parseClaimRequest({ action, collection: "personal", keys: [seasonVisit(new Date()).key] }), undefined);
  }
});

it("celebrates verified trophy types once and counts only active runs", () => {
  const { personal } = trophyFixture("paralegal");
  assert.ok(personal.some(item => item.history.length > 1));
  const counts = collectionTotals(personal);
  assert.equal(counts.earned, personal.filter(item => item.history.length).length);
  assert.equal(counts.active, personal.filter(item => item.def.kind === "streak" && item.active).length);
  assert.equal(collectionTotals(trophyFixture("new").personal).earned, 0);
  assert.deepEqual(collectionTotals([]), { active: 0, earned: 0, streaks: 0 });
});
