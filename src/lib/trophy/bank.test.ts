import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { evaluate, type Sticker } from "./achievements";
import { CATALOG } from "./catalog";
import { plaquePoints, revealPoints, storeAction, totals, weekSeries, type Bank } from "./bank";
import { pointCredits } from "./point-credits";
import { collection, type Week } from "./wall";
import { trophyClock } from "./clock";
import { compileProgress, type Frame } from "./snapshots";

const starts = ["2026-12-07", "2026-12-14", "2026-12-21", "2026-12-28"];
const first = starts[2];
const current = "2027-01-04";
const def = (id: string) => CATALOG.find(d => d.id === id)!;
const credits = (item: Sticker) => pointCredits("one", [item], [], current, first);
const values = (item: Sticker) => credits(item).map(c => c.points);

describe("Points on confirmed personal results", () => {
  it("starts at zero for old wins even when claimed later, including old weeks in a continuing streak", () => {
    const item = evaluate(def("paralegal-run-reviews"), starts.map(start => ({ start, value: 1 })));
    assert.deepEqual(values(item), [500, 500]);
    const rows = credits(item).map(c => ({ key: c.win_key, points: c.points, week: c.week_start }));
    // The only reveal is the pre-launch first week. The new weeks still earn flat credits.
    assert.equal(revealPoints([item], rows), 0);
    assert.deepEqual(values(evaluate(def("paralegal-week-spotlight"), [{ start: starts[1], value: 1 }])), []);
    assert.deepEqual(pointCredits("firm", [item], [], current, first), []);
    const firm = evaluate(def("firm-run-reviews"), [{ start: first, value: 1 }]);
    assert.deepEqual(values(firm), []);
    assert.equal(plaquePoints(firm), undefined);
  });

  it("credits each confirmed threshold once and pays only the new portion of an older monthly award", () => {
    function milestones(counts: number[], provisional = false) {
      const weeks: Week[] = starts.map((start, i) => ({ start, values: { demand_sent: counts[i] },
        provisional: provisional && i === 3 }));
      const items = collection({ person: { id: "one", name: "D", roles: ["paralegal"] }, currentWeek: current, weeks });
      const item = items.find(s => s.def.id === "paralegal-month-demand_sent")!;
      const earned = pointCredits("one", [item], weeks, current, first);
      return { earned, shown: revealPoints([item], earned.map(c => ({ key: c.win_key, week: c.week_start, points: c.points }))) };
    }
    assert.equal(milestones([10, 5, 0, 0]).earned.length, 0);
    assert.equal(milestones([10, 0, 0, 5], true).earned.length, 0);
    const upgrade = milestones([6, 4, 1, 4]);
    assert.deepEqual(upgrade.earned.map(c => [c.week_start, c.step, c.points]), [[starts[3], 15, 500]]);
    assert.equal(upgrade.shown, 500);
    assert.equal(milestones([0, 0, 15, 0]).shown, 1000);
    assert.equal(milestones([0, 0, 10, 5]).shown, 500);
    assert.deepEqual(milestones([0, 0, 10, 5]).earned.map(c => c.week_start), starts.slice(2));
  });

  it("keeps perfect periods at their own prices and uses the reporting week that closes the period", () => {
    const weeks = starts.map(start => ({ start, values: { overall: 1.2 } }));
    const item = evaluate(def("paralegal-quarter-overall"), [{ start: "2026-10-01", value: 13, goal: 13 }]);
    assert.deepEqual(pointCredits("one", [item], weeks, current, first).map(c => [c.week_start, c.points]), [[starts[3], 2500]]);
    assert.equal(plaquePoints(item), "2,500 pts");
    assert.deepEqual(values(evaluate(def("legal_assistant-week-signed"), [{ start: first, value: 10 }])), [1500]);
  });

  it("pays the higher record value once and respects first baselines, ties and title minimums", () => {
    const old = { start: starts[0], value: 4 };
    const high = { start: first, value: 8 };
    const record = def("attorney-best-settlement");
    assert.deepEqual(values(evaluate(record, [high], [high])), []);
    assert.deepEqual(values(evaluate(record, [old, high], [old, { ...high, holder: "A & B" }])), [1500]);
    assert.deepEqual(values(evaluate(record, [old, high], [{ ...old, value: 8 }])), [100]);
    for (const [id, low, high] of [["score-paralegal", 1, 1.01], ["lit-paralegal", 3, 4]] as const) {
      assert.deepEqual(values(evaluate(def(id), [{ start: first, value: low }])), []);
      assert.deepEqual(values(evaluate(def(id), [{ start: first, value: high }])), [500]);
    }
  });

  it("keeps completed disbursements through sealing and never pays pre-launch weeks or the firm", () => {
    const clock = trophyClock(new Date("2026-12-28T14:10:00-06:00"));
    const frames: Frame[] = starts.map((start, i) => ({
      start, stage: i === 3 ? "current" : i === 2 ? "sealed" : "final", capturedAt: start,
      staff: { a: { person: { id: "a", name: "A", roles: ["legal_assistant"] },
        week: { start, values: {}, handlesDisbursements: i >= 2 } } },
      firm: { start, values: { disbursement: 4 } }, quarters: [], months: [],
    }));
    const sealed = compileProgress(frames, clock, first).credits;
    assert.deepEqual(sealed.map(c => [c.week_start, c.owner_key, c.achievement, c.points]), [
      [starts[3], "a", "legal_assistant-run-disbursement", 100],
      [starts[2], "a", "legal_assistant-run-disbursement", 100],
    ]);
    frames[2].stage = "final";
    const once = compileProgress(frames, clock, first).credits;
    assert.deepEqual(once, sealed);
    assert.deepEqual(compileProgress(frames, clock, first).credits, once);
    assert.deepEqual(compileProgress(frames, clock).credits, []);
  });
});

describe("My Points and Points Store", () => {
  it("separates gross weekly earnings from spending and keeps weeks with no wins visible", () => {
    const bank: Bank = { currentWeek: current, firstWeek: first, linked: true, manage: false, canBuy: true,
      credits: [100, 500].map((points, i) => ({ key: String(i), points, week: first })), items: [],
      purchases: [{ name: "Sample", price: 150, id: "item", date: current }] };
    assert.deepEqual(totals(bank), { earned: 600, spent: 150, balance: 450 });
    assert.deepEqual(weekSeries(bank, current, 4).map(w => [w.before, w.value]),
      [[true, 0], [false, 600], [false, 0], [false, 0]]);
  });

  it("takes no client-supplied owner or credit amount and rejects malformed orders", () => {
    const request = { action: "buy", item: "f3ea755e-e754-4caf-9704-ce46612a908d", price: 400,
      request: "21573576-76ea-44eb-b4fb-898bd765d875" };
    assert.deepEqual(storeAction({ ...request, owner: "other", credits: 2000 }), request);
    for (const price of [0, -1, NaN, 2.5, "400"]) assert.equal(storeAction({ ...request, price }), undefined);
    assert.equal(storeAction({ ...request, request: "invalid" }), undefined);
    assert.equal(storeAction({ ...request, action: "credit" }), undefined);
    assert.equal(storeAction({ action: "draft", name: " ", description: "", price: 10 }), undefined);
  });
});
