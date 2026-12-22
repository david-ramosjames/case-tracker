import assert from "node:assert/strict";
import { it } from "node:test";
import { trophyFixture } from "./fixtures";
import { guideLine, guidePicks } from "./guide";
import { winKey } from "./showcase";

it("shows only the viewer’s own milestones and separates the firm's weekly review goal", () => {
  for (const role of ["attorney", "paralegal", "intake", "legal_assistant", "dual", "new"]) {
    const { personal, firm } = trophyFixture(role);
    const order = personal.map(s => s.def.id);
    const picks = guidePicks(personal, []);
    assert.ok(Object.values(picks).flat().every(s => personal.includes(s)));
    assert.deepEqual(personal.map(s => s.def.id), order);
    assert.ok(picks.close.every(s => s.target! > s.current! && s.remaining! > 0 && s.def.kind === "award"));
    assert.ok(picks.win.every(s => !!winKey(s)));
    if (role === "new") assert.equal(picks.win.length, 0);
    else {
      assert.equal(picks.close[0].def.metric, "reviews");
      assert.match(guideLine("close", picks.close[0], false, false), /4 of 5 this month/);
    }
    const first = guidePicks(firm, []).close[0];
    assert.match(guideLine("close", first, true, false), /We’re at 4 of 5 this week/);
  }
});

it("describes the selected staff member’s results without inviting a visiting admin to claim", () => {
  const { personal, person } = trophyFixture("paralegal");
  const picks = guidePicks(personal, []);
  const close = guideLine("close", picks.close[0], false, false, person.name);
  assert.ok(close.startsWith(person.name + " is at 4 of 5"));
  const win = guideLine("win", picks.win[0], false, false, person.name);
  assert.ok(win.includes(person.name));
  assert.doesNotMatch(win, /claim|you/i);
  assert.match(guideLine("win", picks.win[0], false, true), /yours to claim/);
});

it("prioritizes at-risk streaks and separates weeks from activities", () => {
  const { personal } = trophyFixture("intake");
  const streak = guidePicks(personal, []).streak[0];
  assert.equal(streak.def.metric, "signed");
  assert.match(guideLine("streak", streak, false, false), /4 weeks in a row! 4 of 5 this week\. Sapphire at 5 weeks/);
  assert.equal(guidePicks([{ ...streak, pending: true }, { ...streak, target: undefined }], []).streak.length, 0);
});

it("finds pending wins first and switches to history after a shared claim", () => {
  const { firm } = trophyFixture("intake");
  const past = guidePicks(firm, []).win;
  const item = past.at(-1)!;
  const ready = guidePicks(firm, [item]).win;
  assert.equal(ready[0], item);
  assert.equal(ready.length, past.length);
  assert.match(guideLine("win", item, true, true), /whole firm/);
  assert.doesNotMatch(guideLine("win", item, true, false), /claim/);
  assert.deepEqual(guidePicks([], []), { win: [], close: [], streak: [] });
});
