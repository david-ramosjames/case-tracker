import { strict as assert } from "node:assert";
import { it } from "node:test";
import { evaluate } from "./achievements";
import { CATALOG, definitionsFor, HISTORY_START, type Role } from "./catalog";
import { parseClaimRequest } from "./claims";
import { trophyClock } from "./clock";
import { trophyFixture } from "./fixtures";
import { reviewCount } from "./reviews";
import { currentAward, isLit, newInvitations, pendingWins, seasonVisit, shelfLit, TOUR_KEY, winKey } from "./showcase";
import { compileProgress, type Frame } from "./snapshots";
import { tourExamples, tourLabels, tourStops, tourTracks, type Track } from "./tour";
import { collection, recordBook, type TrophyPerson, type Week } from "./wall";

const currentWeek = "2026-12-14";
const prior = "2026-12-07";
const person: TrophyPerson = { id: "one", name: "Maya", roles: ["paralegal"] };

it("keeps November's shared 40-case claim in color for both viewers without awarding December", () => {
  const def = CATALOG.find(d => d.id === "firm-month-signed")!;
  const won = { start: "2026-11-01", value: 42 };
  const live = { start: "2026-12-01", value: 18, confirmed: 15, open: true };
  const item = evaluate(def, [won, live]);
  const ledger = new Set(["firm-month-signed/2026-11-01/40"]);
  assert.equal(shelfLit(item, false), false);
  for (const view of [item, structuredClone(item)]) {
    assert.ok(shelfLit(view, ledger.has(winKey(view)!)));
    assert.deepEqual(pendingWins([view], ledger), []);
    assert.equal(currentAward(view), undefined);
    assert.equal(isLit(view), false);
    assert.equal(view.met, false);
    assert.equal(view.remaining, 22);
  }
  assert.equal(shelfLit(evaluate(def, [live]), true), false);
  const newWin = evaluate(def, [won, { ...live, value: 41, confirmed: 40 }]);
  assert.deepEqual(pendingWins([newWin], ledger), [newWin]);
});

it("separates one person's best from an individual firm record and collective totals", () => {
  const wall = trophyFixture("paralegal");
  const demands = wall.personal.find(s => s.def.id === "paralegal-best-demand_sent")!;
  assert.equal(demands.history[0].value, 5);
  assert.equal(demands.roleHistory[0].value, 10);
  const comparison = wall.individualRecords.find(r => r.id === demands.def.id)!;
  assert.deepEqual(comparison.best, demands.roleHistory[0]);
  assert.equal(comparison.best?.holder, "Leah Brooks");
  const personalDefs = CATALOG.filter(d => d.kind === "record" && !d.roles.includes("firm") &&
    d.id !== "legal_assistant-best-disbursement");
  assert.deepEqual(wall.individualRecords.map(r => r.id), personalDefs.map(d => d.id));
  assert.ok(wall.firm.every(s => s.def.roles.includes("firm")));
  assert.deepEqual(wall.individualRecords, trophyFixture("intake").individualRecords);
});

it("uses the role held that week, honors ties and ignores provisional and ineligible highs", () => {
  const people = [person, { ...person, id: "two", name: "Leah" }];
  const weeks: Week[] = [
    { start: "2026-11-09", values: { lawsuit_filed: 100 }, roles: ["attorney"] },
    { start: "2026-11-16", values: { lawsuit_filed: 50 }, eligible: false },
    { start: "2026-11-23", values: { lawsuit_filed: 8 } },
    { start: prior, values: { lawsuit_filed: 20 }, provisional: true },
    { start: currentWeek, values: { lawsuit_filed: 30 } },
  ];
  const book = recordBook(people, new Map(people.map(p => [p.id, weeks])), currentWeek);
  const best = book.individualRecords.find(r => r.metric === "lawsuit_filed")!.best!;
  assert.equal(best.value, 8);
  assert.equal(best.holder, "Maya & Leah");
  assert.equal(best.start, "2026-11-23");
});

it("requires five Intake credits for every handler, even with a legacy one-signing goal", () => {
  for (const roles of [["attorney"], ["paralegal"], ["legal_assistant"], ["intake"], ["intake", "legal_assistant"], []] as Role[][]) {
    const items = collection({ currentWeek, person: { ...person, roles }, weeks: [
      { start: "2026-11-30", values: { signed: 4 }, roles, goals: { signed: 1 } },
      { start: prior, values: { signed: 5 }, roles, goals: { signed: 1 } },
      { start: currentWeek, values: { signed: 4 }, roles, goals: { signed: 1 } },
    ] });
    const streak = items.filter(s => s.def.kind === "streak" && s.def.metric === "signed");
    assert.equal(streak.length, 1);
    assert.equal(streak[0].target, 5);
    assert.equal(streak[0].run, 1);
    assert.equal(streak[0].remaining, 1);
    assert.equal(streak[0].history[0].target, 5);
    assert.equal(streak[0].met, false);
    assert.match(streak[0].criteria, /Intake field/);
  }
});

it("credits attorneys, paralegals and legal assistants on one review without multiplying firm results", () => {
  const roles: Role[] = ["attorney", "paralegal", "legal_assistant"];
  const rows = Array.from({ length: 5 }, (_, n) => ({ id: String(n), contactIds: roles }));
  for (const role of roles) {
    const reviews = definitionsFor([role]).filter(d => d.metric === "reviews");
    assert.equal(reviews.length, 2);
    for (const def of reviews) {
      const award = evaluate(def, [{ start: prior, value: reviewCount(rows, role) }]);
      assert.equal(award.history[0].value, 5);
      if (def.kind === "award") assert.equal(award.history[0].milestone, 5);
      else assert.equal(award.run, 1);
    }
  }
  assert.equal(reviewCount(rows), 5);
});

it("starts every published leaderboard and streak in January 2026 without changing archived snapshots", () => {
  function frame(start: string, count: number): Frame {
    const week = { start, values: { overall: 1.1, demand_sent: count, settlement: count, reviews: 1 } };
    return { start, stage: start === currentWeek ? "current" : "final", capturedAt: start,
      staff: { one: { person, week } }, firm: week,
      months: [{ start: start.slice(0, 7) + "-01", value: count }],
      quarters: [{ start: start.startsWith("2025") ? "2025-10-01" : "2026-01-01", value: count, goal: 1 }] };
  }
  const frames = [frame("2025-12-29", 999), frame("2026-01-05", 10), frame(currentWeek, 100)];
  const copy = structuredClone(frames);
  const { firm, personal } = compileProgress(frames, trophyClock(new Date("2026-12-16T17:00:00Z")));
  assert.deepEqual(frames, copy);
  assert.equal(firm.historySince, HISTORY_START);
  assert.equal(firm.winners.length, 1);
  assert.equal(firm.individualRecords.find(r => r.metric === "demand_sent")?.best?.value, 10);
  assert.deepEqual(firm.firm.find(s => s.def.id === "firm-best-settlement")?.history.map(w => w.value), [100, 10]);
  assert.equal(personal.get("one")!.personal.find(s => s.def.id === "paralegal-run-reviews")?.run, 2);
  assert.ok([...firm.firm, ...personal.get("one")!.personal].every(s => s.history.every(w => w.start >= HISTORY_START)));
});

it("offers the tour independently of the season and excludes the invitation from award claims", () => {
  const visit = seasonVisit(new Date("2026-12-16T17:00:00Z"));
  assert.deepEqual(newInvitations(visit, [visit.key, TOUR_KEY]), { entrance: "winter", tour: true });
  assert.deepEqual(newInvitations(visit, [TOUR_KEY]), { entrance: null, tour: true });
  assert.deepEqual(newInvitations(visit, [visit.key]), { entrance: "winter", tour: false });
  assert.deepEqual(newInvitations(visit, []), { entrance: null, tour: false });
  assert.equal(parseClaimRequest({ action: "claim", collection: "personal", keys: [TOUR_KEY] }), undefined);
});

it("teaches a valid milestone and streak for every job, with a fallback for signing-only staff", () => {
  for (const role of Object.keys(tourLabels) as Track[]) {
    const { target, award, run } = tourExamples(role, currentWeek);
    assert.equal(award.history[0].milestone, target);
    assert.equal(run.run, 5);
    assert.equal(run.history[0].milestone, 5);
    if (role === "firm" || role === "signer") continue;
    const wall = trophyFixture(role);
    assert.equal(tourTracks(wall)[0], role);
    assert.ok(wall.personal.some(item => item.def.id === award.def.id));
    assert.ok(wall.personal.some(item => item.def.id === run.def.id));
  }
  const signed = trophyFixture("intake").personal.filter(s => s.def.metric === "signed");
  assert.deepEqual(tourTracks({ person: { ...person, roles: [] }, personal: signed }), ["signer"]);
  assert.deepEqual(tourTracks({ person: { ...person, roles: [] }, personal: [] }), ["firm"]);
});

it("walks to the viewer’s actual cards across both rooms, even on an empty or reordered shelf", () => {
  for (const id of ["paralegal", "attorney", "legal_assistant", "intake", "dual", "new"]) {
    const wall = trophyFixture(id);
    wall.personal.reverse();
    for (const track of tourTracks(wall)) {
      const steps = tourStops(wall, track);
      assert.deepEqual(steps.map(s => s.id), ["milestones", "streaks", "personal", "firm", "winners", "claim"]);
      for (const { item, firm } of steps) {
        if (item) assert.ok((firm ? wall.firm : wall.personal).includes(item));
      }
      const { award, run } = tourExamples(track, currentWeek);
      assert.equal(steps[0].item?.def.id, award.def.id);
      assert.equal(steps[1].item?.def.id, run.def.id);
      assert.equal(steps[2].item?.def.kind, "record");
      assert.equal(steps[3].item?.def.kind, "record");
      assert.ok(steps[3].firm && steps[4].firm);
      assert.equal(steps.at(-1)?.item, steps[0].item);
      assert.notEqual(steps.at(-1)?.item, award);
    }
  }
});

it("guides firm-only and signing-only staff without pointing at ineligible shelves", () => {
  const wall = trophyFixture("intake");
  const firm = tourStops({ ...wall, personal: [] }, "firm");
  assert.ok(firm.every(step => step.firm));
  assert.deepEqual(firm.map(step => step.id), ["milestones", "streaks", "firm", "individual", "winners", "claim"]);
  assert.ok(!tourStops({ ...wall, individualRecords: [] }, "firm").some(step => step.id === "individual"));
  const personal = wall.personal.filter(item => item.def.metric === "signed");
  const steps = tourStops({ ...wall, personal }, "signer");
  assert.ok(steps.filter(step => !step.firm).every(step => step.item?.def.metric === "signed"));
});
