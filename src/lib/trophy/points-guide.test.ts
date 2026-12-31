import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { CATALOG, hasTrophyShelves, type Kind } from "./catalog";
import { pointExamples, streakTotal, type GuideRole } from "./points-guide";

const groups: Kind[] = ["streak", "award", "champion", "record"];
const all = (role: GuideRole) => groups.flatMap(kind => pointExamples(kind, role));

describe("How points work", () => {
  it("covers each personal trophy without awarding firm points or adding a live title", () => {
    assert.equal(hasTrophyShelves("points"), false);
    const items = all("all");
    const live = CATALOG.filter(def => !def.roles.includes("firm"));
    const ids = new Set(live.map(d => d.id));
    assert.deepEqual(items.filter(item => ids.has(item.id)).map(item => item.id).sort(), [...ids].sort());
    assert.deepEqual(items.filter(item => !ids.has(item.id)).map(item => item.id), ["proposed-completed-events"]);
    assert.ok(items.every(x => x.levels.length && x.levels.every(l => l.points > 0 && !l.rule.includes("undefined"))));
    assert.ok(items.find(x => x.id === "proposed-completed-events")?.proposed);
  });

  it("distinguishes signing credit, role-specific goals, and weekly titles", () => {
    for (const role of ["attorney", "paralegal", "legal_assistant", "intake"] as const) {
      const entries = all(role);
      assert.ok(entries.some(entry => entry.id === "legal_assistant-run-signed"));
      assert.ok(entries.some(entry => entry.id === "paralegal-month-reviews"));
      assert.equal(entries.some(entry => entry.id === "paralegal-week-spotlight"), role !== "attorney");
      assert.equal(entries.some(entry => entry.id === "calls"), role === "legal_assistant" || role === "intake");
      assert.equal(entries.some(entry => entry.id === "proposed-completed-events"), role === "attorney");
    }
    for (const item of pointExamples("champion", "intake")) {
      assert.match(item.levels[0].rule, /No minimum/);
      assert.equal(item.levels[0].points, 500);
    }
  });

  it("shows the two scheduled event levels for each role at the existing prices", () => {
    for (const [role, target] of [["attorney", 16], ["paralegal", 15]] as const) {
      const entry = pointExamples("award", role).find(e => e.id === role + "-month-lit_event_scheduled");
      assert.deepEqual(entry?.levels, [{ rule: target + "+ in a month", points: 500 }, { rule: "25+ in a month", points: 1000 }]);
    }
  });

  it("explains the designated assistant's disbursements without giving her an attorney record", () => {
    const items = all("closings").filter(item => item.title === "Disbursements");
    assert.equal(items.length, 3);
    assert.ok(items.every(item => item.who === "Disbursements & reviews"));
    assert.deepEqual(items.map(item => item.levels.map(level => level.points)), [[100], [500], [100]]);
    assert.deepEqual(all("closings").filter(item => item.title === "Five-star reviews")
      .map(item => item.levels.map(level => level.points)), [[500], [500, 1000]]);
    assert.equal(all("closings").length, 5);
    assert.ok(!all("legal_assistant").some(item => item.title === "Disbursements"));
    assert.match(items[0].levels[0].rule, /firm completes/i);
    assert.ok(!all("intake").some(item => item.title === "Disbursements"));
    assert.equal(all("attorney").filter(item => item.title === "Disbursements").length, 3);
  });

  it("keeps streaks flat and uses the highest upgrade total per period", () => {
    for (const weeks of [1, 2, 5, 10, 15, 20, 52]) {
      assert.equal(streakTotal(1, weeks), 100 * weeks);
      assert.equal(streakTotal(2, weeks), 500 * weeks);
    }
    const items = all("all");
    const prices = (id: string) => items.find(item => item.id === id)?.levels.map(level => level.points);
    assert.deepEqual(prices("paralegal-week-spotlight"), [100]);
    assert.deepEqual(prices("paralegal-month-demand_sent"), [500, 1000]);
    assert.deepEqual(prices("paralegal-month-reviews"), [2500, 5000]);
    assert.deepEqual(prices("paralegal-quarter-overall"), [2500]);
    assert.deepEqual(prices("legal_assistant-run-signed"), [500]);
    assert.deepEqual(prices("legal_assistant-week-signed"), [1500]);
    assert.deepEqual(prices("legal_assistant-month-signed"), [2500, 5000]);
    assert.deepEqual(prices("attorney-best-settlement"), [100, 1500]);
  });
});
