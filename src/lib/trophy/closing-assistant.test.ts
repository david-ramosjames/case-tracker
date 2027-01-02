import assert from "node:assert/strict";
import { it } from "node:test";
import { definitionsFor } from "./catalog";
import { trophyClock } from "./clock";
import { trophyFixture } from "./fixtures";
import { afterSettlement, applyReviewCredits, decodeReview, encodeReview, reviewCount, reviewRecipients } from "./reviews";
import { allowedCorrections, compileProgress, type Frame } from "./snapshots";
import { disbursementAssistantId, trophyPeopleFromUsers } from "./staff";
import { tourStops, tourTracks } from "./tour";

const first = "2026-12-21";
const now = trophyClock(new Date("2026-12-28T15:00:00-06:00"));
const staff = [
  { id: "a", name: "Ana", role: "paralegal", email: " ANA@ramosjames.com ", intakeAccess: true },
  { id: "b", name: "Ana", role: "legal_assistant", email: "other@example.com" },
];
const people = trophyPeopleFromUsers(staff);

it("keeps the designated assistant's personal goals independent of the firm, even with signing credit", () => {
  assert.equal(disbursementAssistantId(staff, people, first), "a");
  assert.equal(disbursementAssistantId(staff, people, "2026-12-14"), undefined);
  assert.equal(disbursementAssistantId([...staff, { ...staff[0], id: "c" }], people, first), undefined);
  const personal = definitionsFor(["legal_assistant", "intake"], true, true);
  assert.equal(personal.length, 5);
  assert.ok(personal.every(d => d.closingOnly && !d.roles.includes("firm") && !d.compareRole));
  assert.deepEqual(personal.map(d => [d.id, d.thresholds]), [
    ["legal_assistant-run-disbursement", [4]],
    ["legal_assistant-run-reviews", [1]],
    ["legal_assistant-month-disbursement", [20]],
    ["legal_assistant-week-reviews", [5, 10]],
    ["legal_assistant-best-disbursement", undefined],
  ]);
  assert.ok(definitionsFor(["legal_assistant"]).every(d => !d.closingOnly));
  const wall = trophyFixture("closings");
  assert.deepEqual(wall.person.roles, ["paralegal"]);
  assert.deepEqual(wall.personal.map(s => s.def.id), personal.map(d => d.id));
  assert.ok(!definitionsFor(["paralegal"]).some(d => d.closingOnly));
  assert.deepEqual(tourTracks(wall), ["closings"]);
  assert.deepEqual(tourStops(wall, "closings").map(step => step.id), ["milestones", "streaks", "personal", "firm", "claim"]);
});

it("only credits reviews strictly after a known settlement, including the Performance fallback", () => {
  const tracker = { result: { settlementDate: "2026-12-22T12:00:00Z" }, disbursements: [{ settlementDate: first }] };
  assert.equal(afterSettlement(tracker, first), false);
  assert.equal(afterSettlement(tracker, "2026-12-22"), false);
  assert.equal(afterSettlement(tracker, "2026-12-23"), true);
  assert.equal(afterSettlement(tracker, null), false);
  assert.equal(afterSettlement({ result: {}, disbursements: [] }, "2026-12-23"), false);
  assert.equal(afterSettlement({ result: { settlementDate: "2026-02-30" }, disbursements: [] }, "2026-12-23"), false);
  assert.equal(afterSettlement({ ...tracker, result: { settlementDate: null } }, "2026-12-22"), true);
});

it("adds automatic review credit to the saved recipients once and removes it on a date correction", () => {
  const recipients = reviewRecipients(["b", "b"], "a", true);
  assert.deepEqual(recipients, ["b", "a"]);
  assert.deepEqual(reviewRecipients([], "a", true), ["a"]);
  assert.deepEqual(reviewRecipients(recipients, "a", true), recipients);
  assert.deepEqual(reviewRecipients(recipients, undefined, false), recipients);
  const saved = (id: string, contactIds: string[]) => ({ id, ...decodeReview(encodeReview({ platform: "Google", contactIds })) });
  const corrected = saved("1", reviewRecipients(recipients, "a", false));
  assert.deepEqual(corrected.contactIds, ["b"]);
  const rows = [corrected, saved("2", recipients), saved("2", recipients)];
  assert.equal(reviewCount(rows, "a"), 1);
  assert.equal(reviewCount(rows, "b"), 2);
  assert.equal(reviewCount(rows), 2);
});

function snapshot(start: string, reviews: number, disbursement: number): Frame {
  return {
    start, stage: start === now.current ? "current" : "final", capturedAt: start,
    firm: { start, values: { reviews: reviews + 2, disbursement } }, months: [], quarters: [],
    spotlight: { contactId: "a", name: "Ana" },
    staff: {
      a: { person: people.find(p => p.id === "a")!, care: { assigned: 1, responses: 1 },
        week: { start, handlesDisbursements: true,
          values: { reviews, signed: 50, calls: 120, texts: 110, coverage: 0, disbursement: 99 } } },
      b: { person: { ...people.find(p => p.id === "b")!, name: "Other" },
        week: { start, values: { reviews: 2, signed: 5, calls: 90, texts: 75 } } },
    },
  };
}

it("still credits Ana at 4 weekly and 20 monthly when the new firm goals have not been met", () => {
  const clock = trophyClock(new Date("2027-01-18T14:00:00-06:00"));
  const live = snapshot(clock.current, 0, 4);
  live.stage = "current";
  const room = compileProgress([snapshot("2027-01-04", 0, 8), snapshot(clock.prior, 0, 8), live], clock, first);
  const firm = room.firm.firm.filter(s => s.def.metric === "disbursement" && s.def.kind !== "record");
  assert.deepEqual(firm.map(s => [s.current, s.target, s.met]), [[4, 5, false], [20, 25, false]]);
  assert.deepEqual(room.credits.filter(c => c.owner_key === "a" && c.week_start === clock.current)
    .map(c => [c.achievement, c.points]), [
      ["legal_assistant-run-disbursement", 100], ["legal_assistant-month-disbursement", 500],
    ]);
});

it("picks up late settlement dates at close and keeps those decisions until the review is corrected or removed", () => {
  const frame = snapshot(first, 0, 4);
  frame.stage = "review";
  const review = { id: "r1", caseId: "case1", assignedAt: "v1", reviewedOn: "2026-12-23", contactIds: ["b"] };
  const sameDay = { ...review, id: "r2", caseId: "case2", contactIds: ["a", "b"] };
  const cases = new Map([
    ["case1", { tracker: { result: { settlementDate: "" }, disbursements: [] } }],
    ["case2", { tracker: { result: { settlementDate: "2026-12-23" }, disbursements: [] } }],
  ]);
  const rows = [review, review, sameDay];
  applyReviewCredits(frame, rows, cases);
  assert.equal(frame.staff.a.week.values.reviews, 0);
  cases.get("case1")!.tracker.result.settlementDate = "2026-12-22";
  applyReviewCredits(frame, rows, cases);
  assert.equal(frame.staff.a.week.values.reviews, 1);
  assert.equal(frame.staff.b.week.values.reviews, 2);
  assert.equal(frame.firm.values.reviews, 2);
  frame.stage = "final";
  applyReviewCredits(frame, [review]);
  assert.equal(frame.staff.a.week.values.reviews, 1);
  assert.equal(frame.firm.values.reviews, 1);
  applyReviewCredits(frame, [{ ...review, reviewedOn: first, assignedAt: "v2" }]);
  assert.equal(frame.staff.a.week.values.reviews, 0);
  applyReviewCredits(frame, []);
  assert.equal(frame.closingReviews, undefined);
  assert.equal(frame.firm.values.reviews, 0);
});

it("excludes unrelated titles and records and awards only the highest weekly review milestone once", () => {
  const closed = snapshot(first, 10, 4);
  const live = snapshot(now.current, 3, 3.5);
  assert.deepEqual(allowedCorrections(closed, "a"), []);
  const { personal, credits, firm } = compileProgress([closed, live], now, first);
  const account = personal.get("a")!;
  assert.equal(account.care, undefined);
  assert.equal(account.personal.length, 5);
  assert.ok(account.personal.every(s => s.def.closingOnly && !s.criteria.includes("undefined")));
  const streak = account.personal.find(s => s.def.id === "legal_assistant-run-disbursement")!;
  assert.equal(streak.current, 3.5);
  assert.equal(streak.target, 4);
  assert.equal(streak.met, false);
  assert.equal(streak.run, 1);
  const reviews = account.personal.find(s => s.def.id === "legal_assistant-week-reviews")!;
  assert.equal(reviews.current, 3);
  assert.equal(reviews.history[0].milestone, 10);
  assert.equal(firm.firm.find(s => s.def.id === "firm-week-reviews")!.current, 5);
  assert.equal(personal.get("b")!.personal.find(s => s.def.id === "paralegal-run-reviews")!.current, 2);
  assert.deepEqual(credits.filter(c => c.owner_key === "a" && c.week_start === first).map(c => [c.achievement, c.points]), [
    ["legal_assistant-run-disbursement", 100], ["legal_assistant-run-reviews", 500], ["legal_assistant-week-reviews", 1000],
  ]);
  assert.deepEqual(credits.filter(c => c.owner_key === "a" && c.week_start === now.current)
    .map(c => [c.achievement, c.points]), [["legal_assistant-run-reviews", 500]]);
  assert.equal(firm.winners[0].spotlight.holderId, undefined);
  for (const metric of ["calls", "texts", "signed"]) {
    assert.equal(firm.individualRecords.find(r => r.metric === metric)?.best?.holder, "Other");
    if (metric !== "signed") assert.equal(firm.winners[0].rows.find(r => r.metric === metric)?.holderId, "b");
  }
});
