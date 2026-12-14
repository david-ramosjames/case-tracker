import assert from "node:assert/strict";
import { it } from "node:test";
import { trophyFixture } from "./fixtures";
import { austinSeason, claimScope, figure, pendingWins, progressLabel, shelves, winKey } from "./showcase";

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

it("separates claims by viewer, collection and demo without claiming for a colleague", () => {
  assert.equal(claimScope("a", "b", false, false), undefined);
  const firm = claimScope("a", "b", true, false);
  assert.ok(firm);
  assert.equal(firm, claimScope("a", "a", true, false));
  assert.notEqual(firm, claimScope("b", "b", true, false));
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
