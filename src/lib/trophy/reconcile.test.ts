import assert from "node:assert/strict";
import { it } from "node:test";
import { trophyDestination } from "./catalog";
import { trophyClock } from "./clock";
import { changedFinalWeeks, correctionReasons, reconcileFrame, scoringRoster } from "./reconcile";
import { compileProgress, eventRows, type Frame } from "./snapshots";
import { scoreWeeks } from "./score-data";
import { rewardsTerms } from "./rewards-terms";

const now = trophyClock(new Date("2027-01-04T14:00:00-06:00"));
const launch = "2026-12-21";
const run = "paralegal-run-demand_sent";
const month = "paralegal-month-demand_sent";
const count = (n: number) => ({ demand_sent: n, lit_event_scheduled: 3, overall: 1.2, sentiment: 0 });
function frame(start: string, n: number): Frame {
  return {
    start, stage: start === now.current ? "current" : "final", capturedAt: start, months: [], quarters: [],
    staff: {
      a: { person: { id: "a", name: "A", roles: ["paralegal"] },
        week: { start, goals: { demand_sent: 2 }, values: count(n) }, care: { assigned: 1, responses: 0 } },
      b: { person: { id: "b", name: "B", roles: ["paralegal"] },
        week: { start, goals: { demand_sent: 1 }, values: count(0) } },
    },
    firm: { start, values: { demand_sent: n, lit_event_scheduled: 6 } },
  };
}
const dates = ["2026-11-30", "2026-12-07", "2026-12-14", launch, now.prior, now.current];
const source = dates.map((date, i) => frame(date, [2, 3, 3, 2, 2, 0][i]));
const scopes = ["demand_sent:a", "demand_sent:firm"];
const compile = (changed: Frame) => compileProgress(source.with(3, changed), now, launch);
const shelf = (room: ReturnType<typeof compile>, id: string) => room.personal.get("a")!.personal.find(s => s.def.id === id)!;

it("retracts a finalized week's points, its monthly milestone and the following week's streak jewel, then restores exactly", () => {
  const earned = compile(source[3]);
  assert.equal(shelf(earned, run).history[0].milestone, 5);
  assert.equal(shelf(earned, month).highest, 10);
  const actual = frame(launch, 1);
  actual.staff.a.week.values.overall = 0.9;
  const corrected = reconcileFrame(source[3], actual, scopes);
  const lost = compile(corrected);
  assert.equal(shelf(lost, run).run, 1);
  assert.equal(shelf(lost, run).history[0].milestone, undefined);
  assert.deepEqual(shelf(lost, month).history, []);
  assert.deepEqual(shelf(lost, "paralegal-month-overall").history, []);
  const credits = (room: ReturnType<typeof compile>) => room.credits.filter(c =>
    c.owner_key === "a" && (c.achievement === run || c.achievement === month)).map(c => [c.week_start, c.points]).sort();
  assert.deepEqual(credits(earned), [[launch, 100], [now.prior, 100], [now.prior, 500]]);
  assert.deepEqual(credits(lost), [[now.prior, 100]]);
  assert.ok(!eventRows("a", lost.personal.get("a")!.personal).some(e => e.achievement === month));
  assert.match(correctionReasons([source[3]], [corrected]).a, /2026-12-21 · Demands sent 2 → 1/);
  assert.deepEqual(compile(reconcileFrame(corrected, actual, scopes)), lost);
  assert.deepEqual(compile(reconcileFrame(corrected, source[3], scopes)), earned);
});

it("moves credit across people and categories without replacing the saved role, goals or service checks", () => {
  const original = source[3];
  const actual = frame(launch, 1);
  actual.staff.a.week.values.lit_event_scheduled = 2;
  actual.staff.a.week.values.sentiment = 3;
  actual.staff.a.week.goals = { demand_sent: 9 };
  actual.staff.a.care = { assigned: 0 };
  actual.staff.b.week.values.demand_sent = 1;
  actual.firm.values = { demand_sent: 2, lit_event_scheduled: 5 };
  const changed = reconcileFrame(original, actual, [...scopes, "demand_sent:b", "lit_event_scheduled:a", "lit_event_scheduled:firm"]);
  assert.deepEqual(changed.staff.a.care, original.staff.a.care);
  assert.equal(changed.staff.a.week.values.sentiment, 0);
  assert.equal(changed.staff.a.week.goals?.demand_sent, 2);
  assert.equal(changed.firm.values.lit_event_scheduled, 5);
  assert.equal(changed.staff.b.week.values.demand_sent, 1);
  const result = compile(changed);
  assert.ok(result.credits.some(c => c.owner_key === "b" && c.achievement === run && c.week_start === launch));
  assert.ok(!result.credits.some(c => c.owner_key === "a" && c.achievement === "paralegal-run-lit_event_scheduled" && c.week_start === launch));
  assert.deepEqual(scoringRoster([{ id: "a", roles: ["intake"], name: "A" }], [original])[0].roles, ["paralegal", "intake"]);
});

it("recognizes a deleted last completion and leaves sealed weeks for Monday publication", () => {
  const changes = { [launch]: { scopes, stamp: {} } };
  const original = source[3];
  const sealed: Frame = { ...original, stage: "sealed" };
  assert.deepEqual(changedFinalWeeks(source, changes), [launch]);
  assert.deepEqual(changedFinalWeeks([sealed], changes), []);
  assert.throws(() => reconcileFrame(sealed, frame(launch, 0), scopes));
  const cards = scoreWeeks({ role: "paralegal", personId: "a", currentWeek: now.current, count: 3,
    deliverables: [], historic: new Map(), targets: [], seatedWeeks: new Set([launch]) });
  assert.equal(cards.find(c => c.weekStart === launch)?.demand_sent, 0);
  assert.equal(reconcileFrame(original, frame(launch, 0), scopes).staff.a.week.values.demand_sent, 0);
  assert.deepEqual(reconcileFrame(original, frame(launch, 0), []), original);
});

it("corrects a later closing review after a settlement moves, keeping the original quarterly target", () => {
  const old = frame(launch, 2);
  old.staff.a.week.handlesDisbursements = true;
  old.staff.a.week.values = { reviews: 1 };
  old.closingReviews = { review: { assignedAt: launch, counts: true } };
  old.quarters = [{ start: "2026-10-01", goal: 500, value: 500 }];
  const actual = structuredClone(old);
  actual.closingReviews!.review.counts = false;
  actual.staff.a.week.values.reviews = 0;
  actual.quarters = [{ start: "2026-10-01", goal: 300, value: 400 }];
  const corrected = reconcileFrame(old, actual, ["closing_reviews:firm", "disbursement:calendar"]);
  assert.equal(corrected.staff.a.week.values.reviews, 0);
  assert.equal(corrected.closingReviews!.review.counts, false);
  assert.deepEqual(corrected.quarters, [{ start: "2026-10-01", goal: 500, value: 400 }]);
});

it("routes the terms and admin log outside the trophy shelves", () => {
  assert.equal(trophyDestination("/trophy/terms").view, "terms");
  assert.equal(trophyDestination("/trophy/admin/reconciliation").view, "admin");
  assert.equal(rewardsTerms.sections.length, 8);
});

it("explains that incomplete work and miscalculated awards are corrected even after close", () => {
  const corrections = rewardsTerms.sections.find(section => section.title.startsWith("Corrections"))!;
  assert.match(corrections.text, /no deadline/i);
  assert.match(corrections.text, /incomplete.*miscalculated.*will issue a correction.*after the reporting period has closed/i);
});
