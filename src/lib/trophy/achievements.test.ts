import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { CATALOG, definitionsFor, trophyDestination, TROPHY_NAV, type Definition, type Metric, type Scope } from "./catalog";
import { evaluate, milestoneAfter, type Fact } from "./achievements";
import { shiftWeekStart } from "./compute";
import { trophyFixture } from "./fixtures";
import { collection, groupWeeks, type Week } from "./wall";
import { buildWeeklyWinners, personWinHistory } from "./weekly-winners";

function find(scope: Scope, kind: Definition["kind"], metric: Metric) {
  const def = definitionsFor([scope]).find((d) => d.kind === kind && d.metric === metric);
  assert.ok(def);
  return def;
}

function weeks(values: (number | undefined)[]): Fact[] {
  return values.map((value, i) => ({ start: shiftWeekStart("2026-01-05", i), value }));
}

describe("one sticker per achievement", () => {
  it("keeps legacy destinations and makes the points guide available to all employees", () => {
    assert.deepEqual(TROPHY_NAV.filter((item) => !item.adminOnly).map((item) => item.id), ["home", "team", "bank", "store", "points"]);
    assert.equal(trophyDestination("/trophy/bank").view, "bank");
    assert.equal(trophyDestination("/trophy/store").view, "store");
    assert.deepEqual(trophyDestination("/trophy/points"), { view: "points" });
    assert.deepEqual(trophyDestination("/trophy/champions"), { view: "team", anchor: "winners" });
    assert.equal(trophyDestination("/trophy/streaks").filter, "streak");
    assert.equal(trophyDestination("/trophy/records").filter, "record");
    assert.equal(trophyDestination("/trophy/trophies").filter, "all");
  });

  it("has exactly the scoped catalog, including one shared Spotlight for dual roles", () => {
    assert.equal(new Set(CATALOG.map((d) => d.id)).size, CATALOG.length);
    const expected: Record<Scope, number[]> = {
      paralegal: [8, 5, 7, 2], attorney: [8, 4, 8, 1], legal_assistant: [3, 3, 4, 2],
      intake: [3, 3, 4, 2], firm: [5, 5, 10, 0],
    };
    for (const [role, breakdown] of Object.entries(expected)) {
      const defs = definitionsFor([role as Scope]);
      assert.deepEqual(["streak", "record", "award", "champion"].map((k) =>
        defs.filter((d) => d.kind === k).length), breakdown);
    }
    assert.equal(trophyFixture("dual").personal.length, 31);
    const attorney = trophyFixture("attorney").personal;
    assert.ok(!attorney.some(item => item.def.metric === "spotlight"));
    assert.equal(!!attorney.find(item => item.def.id === "attorney-month-lit_event_scheduled" &&
      (item.target === 16 || item.target === 25)), true);
    assert.equal(trophyFixture("new").personal.filter((s) => s.history.length).length, 0);
    assert.equal(trophyFixture("intake").care, undefined);
  });

  it("leaves firm results and weekly winners unchanged when the selected employee changes", () => {
    const wall = trophyFixture("paralegal");
    for (const id of ["attorney", "intake", "legal_assistant", "dual", "new"]) {
      const next = trophyFixture(id);
      assert.deepEqual(next.firm, wall.firm);
      assert.deepEqual(next.winners, wall.winners);
    }
    assert.notEqual(wall.personal.find((s) => s.def.goal)?.target, trophyFixture("dual").personal.find((s) => s.def.goal)?.target);
  });

  it("upgrades 10 to 15 and 40 to 50 once in a period and retains the award on rollover", () => {
    for (const def of [find("paralegal", "award", "demand_sent"), find("firm", "award", "signed")]) {
      const [min, max] = def.thresholds!;
      const calc = (value: number) => evaluate(def, [{ start: "2026-02-01", value, open: true }]);
      assert.equal(calc(min - 1).history.length, 0);
      assert.equal(calc(min).target, max);
      assert.equal(calc(min).highest, min);
      assert.equal(calc(max - 1).highest, min);
      if (min === 40) assert.equal(calc(45).highest, 40);
      assert.equal(calc(max).history.length, 1);
      const rescan = evaluate(def, [min, max, max].map((value) => ({ start: "2026-02-01", value, open: true })));
      assert.deepEqual(rescan, calc(max));
      const next = evaluate(def, [{ start: "2026-02-01", value: max + 10 }, { start: "2026-03-01", value: 0, open: true }]);
      assert.equal(next.highest, max);
      assert.equal(next.current, 0);
      assert.equal(next.history.length, 1);
    }
  });

  it("unlocks the firm's monthly discovery trophy at 40 from December 2026 without changing personal targets", () => {
    const def = find("firm", "award", "discovery_responses");
    const month = (value: number) => evaluate(def, [{ start: "2026-12-01", value, open: true }]);
    assert.equal(month(24).progress, "24 of 40 this month");
    assert.equal(month(24).remaining, 16);
    assert.match(month(24).criteria, /40\+ discovery responses in a month/);
    assert.equal(month(39).history.length, 0);
    assert.equal(month(40).history[0].milestone, 40);
    assert.equal(month(50).highest, 40);
    const closed = evaluate(def, ["2026-11-01", "2026-12-01", "2027-01-01"].map(start => ({ start, value: 40 })));
    assert.deepEqual(closed.history.map(win => win.start), ["2027-01-01", "2026-12-01"]);
    assert.equal(evaluate(def, [{ start: "2026-11-01", value: 50 }]).history[0].milestone, 50);
    assert.deepEqual(find("paralegal", "streak", "discovery_responses").thresholds, [2]);
  });

  it("uses 5 weekly and 25 monthly for firm closings from January without changing December or attorneys", () => {
    for (const metric of ["settlement", "disbursement"] as const) {
      const streak = find("firm", "streak", metric);
      const award = find("firm", "award", metric);
      const previous = { start: "2026-12-28", value: 4, open: true, live: true };
      const current = { start: "2027-01-04", value: 4.5, open: true, live: true, goal: 6 };
      assert.equal(evaluate(streak, [previous]).target, 4);
      assert.match(evaluate(streak, [previous]).criteria, /Reach 4\+/);
      const pending = evaluate(streak, [previous, current]);
      assert.equal(pending.met, false);
      assert.equal(pending.remaining, 0.5);
      assert.match(pending.criteria, /Reach 5\+/);
      assert.equal(pending.run, 1);
      const earned = evaluate(streak, [previous, { ...current, value: 5 }]);
      assert.equal(earned.run, 2);
      assert.deepEqual(earned.history.map(w => w.target), [5, 4]);
      assert.equal(evaluate(streak, [previous, { ...current, open: false }]).run, 0);

      const december = { start: "2026-12-01", value: 20, open: true };
      const january = { start: "2027-01-01", value: 24.5, open: true };
      assert.equal(evaluate(award, [december]).progress, "20 of 20 this month");
      const locked = evaluate(award, [december, january]);
      assert.equal(locked.target, 25);
      assert.match(locked.criteria, /Reach 25\+/);
      assert.deepEqual(locked.history.map(w => w.milestone), [20]);
      const result = evaluate(award, [{ ...december, open: false }, { ...january, value: 25 }]);
      assert.deepEqual(result.history.map(w => w.milestone), [25, 20]);
      assert.deepEqual(find("attorney", "streak", metric).thresholds, [1]);
      assert.deepEqual(find("attorney", "award", metric).thresholds, [5, 10]);
    }
  });

  it("counts only the named exceptional weeks", () => {
    for (const [role, metric, low, high] of [
      ["attorney", "lit_completed_combined", 3, 5], ["intake", "signed", 5, 10],
    ] as const) {
      const award = definitionsFor([role]).find((d) => d.metric === metric && d.kind === "award" && d.period === "week")!;
      assert.equal(evaluate(award, weeks([low])).history.length, 0);
      assert.equal(evaluate(award, weeks([high])).history.length, 1);
      assert.equal(evaluate(find(role, "streak", metric), weeks([low])).run, 1);
    }
    assert.equal(evaluate(find("firm", "streak", "lit_completed_combined"), weeks([12, 13])).run, 1);
  });

  it("does not count an open week or an exact 100% score, even in an otherwise perfect period", () => {
    const def = find("paralegal", "streak", "overall");
    const result = evaluate(def, [...weeks([1, 1.1, 1.1, 1.01, 1.05]), { start: "2026-02-09", value: 1.1, open: true }]);
    assert.equal(result.run, 4);
    assert.equal(result.met, true);
    assert.equal(result.history.length, 4);
    const perfect = find("attorney", "award", "overall");
    const calc = (values: (number | undefined)[], date: string) =>
      evaluate(perfect, groupWeeks(weeks(values), "month", true, date)).history.length;
    assert.equal(calc([1.01, 1.1, 1.01, 1.1], "2026-01-26"), 0);
    assert.equal(calc([1, 1.1, 1.01, 1.1], "2026-02-02"), 0);
    assert.equal(calc([1.01, 1.1, undefined, 1.1], "2026-02-02"), 0);
    assert.equal(calc([1.01, 1.1, 1.01, 1.1], "2026-02-02"), 1);
  });

  it("uses one reporting Monday per period, and excludes ineligible weeks", () => {
    const rows = weeks([1.2, 0, 1.05, 1.1, 1.3]);
    rows[1].eligible = false;
    const result = groupWeeks(rows, "month", true, "2026-02-09");
    assert.equal(result[0].goal, 3);
    assert.equal(result[0].value, 3);
    assert.equal(result[1].value, 1);
    assert.equal(evaluate(find("attorney", "streak", "overall"), rows).run, 4);
  });

  it("preserves a broken streak, milestones past 25 and the best completed run", () => {
    const def = find("firm", "streak", "settlement");
    const result = evaluate(def, weeks([...Array(30).fill(4), 3]));
    assert.equal(result.run, 0);
    assert.equal(result.longest, 30);
    assert.equal(result.history.length, 30);
    assert.equal(result.history[0].milestone, 30);
    assert.equal(milestoneAfter(30), 35);
  });

  it("separates an unknown target from a miss and does not auto-win a clean client list", () => {
    const rows = weeks([4, 3, 3]).map((r, i) => ({ ...r, goal: i ? undefined : 4, open: i === 2 }));
    const result = evaluate(find("paralegal", "streak", "demand_sent"), rows);
    assert.equal(result.unavailable, true);
    assert.equal(result.pending, true);
    assert.equal(result.history.length, 1);
    assert.equal(evaluate(find("attorney", "streak", "contact"), [{ start: "2026-01-05" }]).history.length, 0);
    assert.equal(evaluate(find("legal_assistant", "streak", "coverage"), weeks([0, 1])).run, 0);
  });

  it("awards equality for fees but requires exceeding the goal for a closed-quarter streak", () => {
    const rows = [100, 101, 102, 103].map((value, i) => ({ value, goal: 100, start: `2026-${String(i * 3 + 1).padStart(2, "0")}-01`, open: i === 3 }));
    const result = evaluate(find("firm", "streak", "fees"), rows);
    assert.equal(result.run, 2);
    assert.equal(result.met, true);
    assert.equal(evaluate(find("firm", "award", "fees"), rows).history.length, 4);
    assert.equal(evaluate(find("firm", "record", "fees"), rows).history[0].value, 102);
  });

  it("separates record scope, respects ties and ignores open highs", () => {
    const people = trophyFixture("paralegal").people;
    const sets = new Map<string, Week[]>();
    for (const [id, results] of [["paralegal", [1, 1, 1.2, 2]], ["dual", [1.5, 1.5, 1.5, 1.5]], ["attorney", [3, 4, 5, 6]]] as const) {
      sets.set(id, weeks([...results]).map((w) => ({ start: w.start, values: { overall: w.value } })));
    }
    const result = collection({ people, person: people[0], peers: sets, weeks: sets.get("paralegal")!, currentWeek: "2026-01-26" })
      .find((s) => s.def.kind === "record" && s.def.metric === "overall")!;
    assert.deepEqual(result.history.map((w) => w.value), [1.2, 1]);
    assert.deepEqual(result.roleHistory.map((w) => w.value), [1.5]);
    const empty = collection({ people, person: people[0], peers: sets, weeks: [], currentWeek: "2026-01-26" })
      .find((s) => s.def.kind === "record" && s.def.metric === "overall")!;
    assert.equal(empty.history.length, 0);
    assert.equal(empty.roleHistory.length, 1);
  });

  it("shares a winning tie and never attributes a title to an ineligible role", () => {
    const weekStart = "2026-11-09";
    const winners = buildWeeklyWinners({
      currentWeekStart: "2026-11-16", people: trophyFixture("dual").people,
      bagsByPerson: new Map(["paralegal", "dual", "attorney"].map((id) => [id, [{ weekStart, overall: 0.9546 }]])),
      quoFacts: [{ weekStart, contactId: "attorney", callsAnswered: 999, textsSent: 999 }],
      spotlightsByWeek: new Map(),
    });
    assert.equal(winners[0].rows.length, 5);
    assert.deepEqual(winners[0].rows[0].holderIds, ["paralegal", "dual"]);
    assert.equal(winners[0].rows[0].value, "95%");
    for (const id of ["dual", "paralegal"]) {
      assert.equal(personWinHistory(winners, id).length, 1);
      const { person, currentWeek } = trophyFixture(id);
      const title = collection({ person, currentWeek, weeks: [], winners })
        .find(s => s.def.titleKey === "score-paralegal")!;
      assert.equal(title.active, true);
      assert.equal(title.history[0].note, "Shared title");
      assert.equal(title.history[0].value, 0.9546);
    }
    assert.equal(winners[0].rows.find((r) => r.key === "calls")?.status, "pending");
  });
});
