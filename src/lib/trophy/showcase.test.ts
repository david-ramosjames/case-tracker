import assert from "node:assert/strict";
import { it } from "node:test";
import { canBrowseTrophyRooms, canManageTrophyAwards, canPreviewTrophyReveals, trophyOwnerId } from "./access";
import { periodThresholds } from "./catalog";
import { formatPct } from "./compute";
import { evaluate } from "./achievements";
import { trophyFixture } from "./fixtures";
import {
  austinSeason, claimScope, currentAward, figure, isLit, shelfLit, pendingWins,
  progressLabel, shelves, streakMilestone, streakProgress, streakTier, winKey,
} from "./showcase";

it("shows every eligible collectible once, including ones still to earn", () => {
  for (const id of ["paralegal", "attorney", "legal_assistant", "intake", "dual", "new"]) {
    const wall = trophyFixture(id, true);
    for (const items of [wall.personal, wall.firm]) {
      const shown = shelves(items).flatMap(s => s.items);
      assert.equal(shown.length, items.length);
      for (const row of shelves(items)) {
        assert.equal(new Set(row.items.map(figure)).size, row.items.length, id + " " + row.kind);
      }
      assert.equal(new Set(shown.map(s => s.def.id)).size, items.length);
      for (const item of items) {
        const art = figure(item);
        assert.ok(shown.includes(item));
        if (item.def.metric === "spotlight") assert.equal(art, "spotlight");
        else if (item.def.metric === "reviews") assert.equal(art, "reviews");
        else assert.ok(typeof art === "number" && art >= 0 && art < 16);
      }
      assert.ok(items.filter(item => !item.history.length).every(item => !winKey(item)));
    }
  }
});

it("uses Central calendar months to change the room", () => {
  assert.equal(austinSeason(new Date("2026-03-01T05:59:00Z")), "winter");
  assert.equal(austinSeason(new Date("2026-03-01T06:00:00Z")), "spring");
  assert.equal(austinSeason(new Date("2026-06-01T05:00:00Z")), "summer");
  assert.equal(austinSeason(new Date("2026-09-01T05:00:00Z")), "autumn");
  assert.equal(austinSeason(new Date("2026-12-01T06:00:00Z")), "winter");
});

it("shares firm openings across viewers and isolates personal and demo claims", () => {
  assert.equal(claimScope("a", "b", false, false), undefined);
  const firm = claimScope("a", "b", true, false);
  assert.ok(firm);
  assert.equal(firm, claimScope("a", "a", true, false));
  assert.equal(firm, claimScope("b", "b", true, false));
  assert.equal(claimScope("a", "b", true, true), claimScope("b", "b", true, true));
  assert.notEqual(claimScope("a", "a", false, false), claimScope("b", "b", false, false));
  assert.notEqual(firm, claimScope("a", "b", true, true));
  assert.notEqual(firm, claimScope("a", "a", false, false));
});

it("offers a fresh reveal for a confirmed upgrade but not a repeated load or routine streak step", () => {
  const items = trophyFixture("paralegal").personal;
  const streak = items.find(i => i.def.kind === "streak")!;
  const first = { start: "2026-12-07", value: 1 };
  const later = { start: "2026-12-14", value: 1 };
  const key = winKey({ ...streak, history: [first] });
  assert.equal(key, winKey({ ...streak, history: [later, first] }));
  assert.notEqual(key, winKey({ ...streak, history: [{ ...later, milestone: 5 }, first] }));
  const award = items.find(i => i.def.kind === "award")!;
  assert.notEqual(winKey({ ...award, history: [{ ...first, milestone: 5 }] }),
    winKey({ ...award, history: [{ ...first, milestone: 10 }] }));
});

it("allows claiming one or all confirmed wins and keeps unearned trophies out of the queue", () => {
  const { personal } = trophyFixture("paralegal");
  const unseen = pendingWins(personal, new Set());
  assert.equal(unseen.length, personal.filter(s => s.history.length).length);
  const claimed = new Set([winKey(unseen[0])!]);
  assert.deepEqual(pendingWins(personal, claimed), unseen.slice(1));
  for (const item of unseen) claimed.add(winKey(item)!);
  assert.deepEqual(pendingWins(personal, claimed), []);
  assert.deepEqual(pendingWins(trophyFixture("new").personal, new Set()), []);
});

it("labels above-target volumes while preserving zero and percentage rules", () => {
  const { personal, firm } = trophyFixture("paralegal");
  const reviews = firm.find(s => s.def.metric === "reviews" && s.def.kind === "streak")!;
  assert.equal(progressLabel({ ...reviews, current: 4, target: 1 }), "4 this week · goal 1+");
  for (const item of personal.filter(s => s.def.kind === "streak" && s.def.rule !== "atLeast")) {
    assert.equal(progressLabel(item), item.progress);
  }
});

it("resets period awards, retaining previous wins and any unclaimed reveal", () => {
  const { personal, firm } = trophyFixture("paralegal");
  for (const { def } of [...personal, ...firm].filter(s => s.def.kind === "award" && s.def.rule !== "manual")) {
    const start = def.period === "week" ? "2026-07-06" : "2026-07-01";
    const previous = { start, value: periodThresholds(def, start)?.at(-1) ?? 5, goal: 5 };
    const open = { start: def.period === "week" ? "2026-10-05" : "2026-10-01", value: 0, goal: 5, open: true, confirmed: 0 };
    const before = evaluate(def, [previous]);
    const after = evaluate(def, [previous, open]);
    assert.equal(before.history.length, 1, def.id);
    assert.equal(isLit(after), false, def.id);
    assert.equal(shelfLit(after, false), false, def.id);
    assert.equal(shelfLit(after, true), true, def.id);
    assert.deepEqual(after.history, before.history);
    assert.equal(winKey(after), winKey(before));
    assert.equal(pendingWins([after], new Set()).length, 1);
    assert.deepEqual(pendingWins([after], new Set([winKey(before)!])), []);
  }
});

it("lights the confirmed tier only, including a lower tier than the historical best", () => {
  const { def } = trophyFixture("paralegal").personal.find(s => s.def.id === "paralegal-month-demand_sent")!;
  const previous = { start: "2026-10-01", value: 17 };
  const open = { start: "2026-11-01", value: 15, open: true };
  assert.equal(isLit(evaluate(def, [previous, { ...open, confirmed: 9 }])), false);
  const now = evaluate(def, [previous, { ...open, confirmed: 10 }]);
  assert.ok(isLit(now));
  assert.equal(currentAward(now)?.milestone, 10);
  assert.equal(shelfLit(now, false), true);
  assert.equal(now.highest, 15);
  assert.equal(now.history.length, 2);
  assert.equal(evaluate(def, [previous, { ...open, confirmed: 15 }]).history.length, 2);
});

it("distinguishes streak milestones from the best run and preserves standing records", () => {
  const wall = trophyFixture("paralegal");
  const streak = wall.personal.find(s => s.def.kind === "streak")!;
  assert.equal(streakMilestone({ ...streak, run: 2, longest: 7 }), "3 more weeks to reach 5");
  assert.equal(streakMilestone({ ...streak, run: 9, longest: 12 }), "1 more week to reach 10");
  assert.equal(streakMilestone({ ...streak, run: 10 }), "5 more weeks to reach 15");
  assert.equal(isLit({ ...streak, active: false }), false);
  assert.ok(isLit(wall.personal.find(s => s.def.kind === "record" && s.history.length)!));
});

it("restricts reveal previews to admins while preserving award management for managers", () => {
  for (const role of ["admin", "super_admin"] as const) assert.ok(canPreviewTrophyReveals(role));
  for (const role of ["manager", "paralegal_manager"] as const) {
    assert.ok(canManageTrophyAwards(role));
    assert.equal(canPreviewTrophyReveals(role), false);
  }
  assert.equal(canPreviewTrophyReveals(null), false);
  assert.equal(canPreviewTrophyReveals("attorney"), false);
});

it("limits even a direct room link to the signed-in staff member except for admins", () => {
  const list = [{ id: "other" }, { id: "me" }];
  for (const role of ["manager", "paralegal_manager", "attorney", "legal_assistant", "paralegal", null] as const) {
    assert.equal(canBrowseTrophyRooms(role), false);
    assert.equal(trophyOwnerId(role, "me", "other", list), "me");
    assert.equal(trophyOwnerId(role, undefined, "other", list), undefined);
  }
  for (const role of ["admin", "super_admin"] as const) {
    assert.equal(trophyOwnerId(role, "me", "other", list), "other");
    assert.equal(trophyOwnerId(role, "me", null, list), "me");
    assert.equal(trophyOwnerId(role, "me", "invalid", list), "me");
    assert.equal(trophyOwnerId(role, undefined, null, list), undefined);
  }
});

it("measures the verified run toward the next five, independently of live activity", () => {
  const { personal, firm } = trophyFixture("paralegal");
  const scheduled = personal.find(s => s.def.kind === "streak" && s.def.metric === "lit_event_scheduled")!;
  assert.deepEqual(streakProgress({ ...scheduled, current: 0 }), { run: 2, next: 5 });
  assert.deepEqual(streakProgress({ ...scheduled, current: 12, run: 3 }), { run: 3, next: 5 });
  assert.deepEqual(streakProgress({ ...scheduled, run: 5 }), { run: 5, next: 10 });
  assert.deepEqual(streakProgress({ ...scheduled, run: 7 }), { run: 7, next: 10 });
  const quarter = firm.find(s => s.def.kind === "streak" && s.def.metric === "fees")!;
  assert.deepEqual(streakProgress(quarter), { run: 2, next: 5 });
});

it("upgrades weekly streak trophies at 5, 10 and 15 without capping new reveals", () => {
  const wall = trophyFixture("paralegal");
  for (const items of [wall.personal, wall.firm]) {
    const { def } = items.find(s => s.def.kind === "streak" && s.def.metric === "reviews")!;
    const weeks = Array.from({ length: 20 }, (_, i) => ({ start: String(i + 10), value: 1 }));
    for (const [n, expected] of [[4, undefined], [5, "Sapphire"], [9, "Sapphire"], [10, "Emerald"],
      [14, "Emerald"], [15, "Diamond"], [20, "Diamond"]] as const) {
      const item = evaluate(def, weeks.slice(0, n));
      for (const view of ["current", "best", "reveal"] as const) assert.equal(streakTier(item, view)?.name, expected);
      if (n % 5 === 0) assert.ok(winKey(item)?.endsWith("/" + n));
    }
    const stopped = [...weeks, { start: "30", value: 0 }];
    const reset = evaluate(def, stopped);
    assert.equal(streakTier(reset), undefined);
    assert.equal(streakTier(reset, "best")?.name, "Diamond");
    assert.equal(streakTier(reset, "reveal")?.name, "Diamond");
    assert.ok(shelfLit(reset, true));
    const restarted = evaluate(def, [...stopped, { start: "31", value: 1 }]);
    assert.ok(isLit(restarted));
    assert.ok(shelfLit(restarted, true));
    assert.equal(streakTier(restarted), undefined);
    const rebuilt = evaluate(def, [...stopped, ...weeks.slice(0, 5).map(w => ({ ...w, start: "4" + w.start }))]);
    assert.ok(shelfLit(rebuilt, false));
    assert.equal(streakTier(rebuilt)?.name, "Sapphire");
    assert.equal(streakTier(rebuilt, "reveal")?.name, "Sapphire");
    assert.equal(streakTier(rebuilt, "best")?.name, "Diamond");
  }
});

it("excludes open weeks, gaps, quarterly runs and volume awards from weekly upgrades", () => {
  const { personal, firm } = trophyFixture("paralegal");
  const { def } = personal.find(s => s.def.kind === "streak" && s.def.metric === "reviews")!;
  const five = Array.from({ length: 5 }, (_, i) => ({ start: String(i + 10), value: 1 }));
  assert.equal(streakTier(evaluate(def, five.map((w, i) => ({ ...w, open: i === 4 })))), undefined);
  const gap = evaluate(def, [{ start: "01", value: 1 }, { start: "02" }, ...five]);
  assert.equal(gap.run, 5);
  for (const view of ["current", "reveal", "best"] as const) {
    assert.equal(streakTier(gap, view), undefined);
    for (const s of [...firm, ...personal].filter(s => s.def.kind !== "streak" || s.def.period !== "week")) {
      assert.equal(streakTier({ ...s, active: true, run: 15, history: [{ ...five[0], milestone: 15 }] }, view), undefined);
    }
  }
});

it("rounds displayed percentages and keeps projected fees out of actual wins", () => {
  assert.equal(formatPct(1.2345), "123%");
  assert.equal(formatPct(1.005), "101%");
  const item = trophyFixture("attorney").firm.find(s => s.def.kind === "award" && s.def.metric === "fees")!;
  assert.equal(item.progress, "80% of goal");
  assert.equal(item.next, "Pacing at 109%");
  assert.equal(item.met, false);
  assert.equal(isLit(item), false);
  assert.equal(currentAward(item), undefined);
});
