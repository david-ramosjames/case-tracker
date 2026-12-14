import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { WeekMetricBag } from "@/lib/trophy/compute";
import {
  buildWeeklyWinners,
  longestRun,
  personWinHistory,
  titlesForRoles,
} from "@/lib/trophy/weekly-winners";

function bag(weekStart: string, partial: Partial<WeekMetricBag> = {}): WeekMetricBag {
  return {
    weekStart,
    overall: null,
    demand_sent: 0,
    lawsuit_filed: 0,
    discovery_responses: 0,
    lit_event_scheduled: 0,
    lit_completed_combined: 0,
    settlement: 0,
    disbursement: 0,
    ...partial,
  };
}

const people = [
  { id: "p1", name: "Pat Paralegal", roles: ["paralegal"] },
  { id: "a1", name: "Alex Attorney", roles: ["attorney"] },
  { id: "l1", name: "Lee Assistant", roles: ["legal_assistant"] },
];

describe("weekly winners", () => {
  it("lists weeks newest first and never crowns a zero", () => {
    const weeks = buildWeeklyWinners({
      people,
      bagsByPerson: new Map([
        ["p1", [bag("2026-11-30", { overall: 0, lit_event_scheduled: 0 })]],
        ["a1", [bag("2026-11-30", { overall: 0 })]],
      ]),
      quoFacts: [{ weekStart: "2026-11-30", contactId: "l1", callsAnswered: 0, textsSent: 0 }],
      spotlightsByWeek: new Map(),
      currentWeekStart: "2026-12-07",
      weeks: 2,
    });
    assert.equal(weeks[0]!.weekStart, "2026-11-30");
    assert.ok(weeks[0]!.weekStart > weeks[1]!.weekStart);
    for (const row of weeks[0]!.rows) assert.equal(row.status, "none", row.key);
    assert.equal(weeks[0]!.spotlight.status, "pending");
  });

  it("marks weeks with no feed as pending, not empty", () => {
    const weeks = buildWeeklyWinners({
      people,
      bagsByPerson: new Map(),
      quoFacts: [],
      spotlightsByWeek: new Map(),
      currentWeekStart: "2026-12-07",
      weeks: 1,
    });
    assert.ok(weeks[0]!.rows.every((row) => row.status === "pending"));
  });

  it("ranks each score role independently without a cross-role title", () => {
    const weeks = buildWeeklyWinners({
      people,
      bagsByPerson: new Map([
        ["p1", [bag("2026-11-30", { overall: 1.2 })]],
        ["a1", [bag("2026-11-30", { overall: 0.9 })]],
      ]),
      quoFacts: [],
      spotlightsByWeek: new Map(),
      currentWeekStart: "2026-12-07",
      weeks: 1,
    });
    const score = weeks[0]!.rows.filter((row) => row.metric === "score");
    assert.deepEqual(
      score.map((row) => row.title),
      ["Top paralegal", "Top attorney"],
    );
    assert.equal(score[0]!.holder, "Pat Paralegal");
    assert.equal(score[1]!.holder, "Alex Attorney");
    // An individual score is not a firm aggregate.
    assert.equal(score.some((row) => /firm goal/i.test(row.title)), false);
  });

  it("keeps distinct wins when the winners differ", () => {
    const weeks = buildWeeklyWinners({
      people,
      bagsByPerson: new Map([
        ["p1", [bag("2026-11-30", { overall: 1.0 })]],
        ["a1", [bag("2026-11-30", { overall: 1.3 })]],
      ]),
      quoFacts: [],
      spotlightsByWeek: new Map(),
      currentWeekStart: "2026-12-07",
      weeks: 1,
    });
    const score = weeks[0]!.rows.filter((row) => row.metric === "score");
    assert.equal(score.length, 2);
    assert.equal(score.find((row) => row.key === "score-attorney")!.holder, "Alex Attorney");
    assert.equal(score.find((row) => row.key === "score-paralegal")!.holder, "Pat Paralegal");
  });

  it("shows role titles and a person's own win history across weeks", () => {
    const weeks = buildWeeklyWinners({
      people,
      bagsByPerson: new Map(),
      quoFacts: [
        { weekStart: "2026-11-30", contactId: "l1", callsAnswered: 10, textsSent: 40 },
        { weekStart: "2026-11-23", contactId: "l1", callsAnswered: 5, textsSent: 20 },
      ],
      spotlightsByWeek: new Map([["2026-11-23", { contactId: "l1", name: "Lee Assistant" }]]),
      currentWeekStart: "2026-12-07",
      weeks: 3,
    });
    const titles = titlesForRoles(weeks[0]!.rows, ["legal_assistant"]).map((row) => row.title);
    assert.deepEqual(titles, ["Most calls answered", "Most texts sent"]);
    const paraTitles = titlesForRoles(weeks[0]!.rows, ["paralegal"]).map((row) => row.title);
    assert.ok(paraTitles.includes("Most litigation events scheduled by a paralegal"));
    assert.ok(paraTitles.includes("Top paralegal"));
    assert.equal(paraTitles.includes("Top attorney"), false);
    const wins = personWinHistory(weeks, "l1");
    assert.equal(wins.filter((win) => win.title === "Most texts sent").length, 2);
    assert.ok(wins.some((win) => win.title === "Bud Light Spotlight"));
    assert.ok(wins[0]!.weekStart >= wins[wins.length - 1]!.weekStart);
  });

  it("builds only last week by default and any explicit week on request", () => {
    const base = {
      people,
      bagsByPerson: new Map(),
      quoFacts: [],
      spotlightsByWeek: new Map(),
      currentWeekStart: "2026-12-07",
    };
    const last = buildWeeklyWinners(base);
    assert.deepEqual(last.map((week) => week.weekStart), ["2026-11-30"]);
    const old = buildWeeklyWinners({ ...base, weekStarts: ["2025-03-03"] });
    assert.deepEqual(old.map((week) => week.weekStart), ["2025-03-03"]);
  });

  it("filters title candidates using employment dates for the selected week", () => {
    const [result] = buildWeeklyWinners({
      people, currentWeekStart: "2026-12-07", eligible: (id) => id !== "p1",
      bagsByPerson: new Map([["p1", [bag("2026-11-30", { overall: 1.1 })]]]),
      quoFacts: [], spotlightsByWeek: new Map(),
    });
    assert.equal(result.rows[0].status, "pending");
  });

  it("finds the longest streak run in history", () => {
    const bags = [
      bag("2026-11-23", { demand_sent: 1 }),
      bag("2026-11-16", { demand_sent: 1 }),
      bag("2026-11-09", { demand_sent: 0 }),
      bag("2026-11-02", { demand_sent: 1 }),
      bag("2026-10-26", { demand_sent: 1 }),
      bag("2026-10-19", { demand_sent: 1 }),
    ];
    assert.equal(longestRun(bags, (row) => (row.demand_sent ?? 0) >= 1), 3);
  });
});