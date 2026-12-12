import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  bestWeek,
  closedWeeksNewestFirst,
  streakFromNewest,
  sumMetric,
  type WeekMetricBag,
} from "@/lib/trophy/compute";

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

describe("trophy compute", () => {
  it("counts a streak from the newest closed week", () => {
    const bags = closedWeeksNewestFirst(
      [
        bag("2026-11-03", { demand_sent: 1 }),
        bag("2026-11-10", { demand_sent: 2 }),
        bag("2026-11-17", { demand_sent: 0 }),
        bag("2026-11-24", { demand_sent: 1 }),
      ],
      "2026-11-24",
    );
    assert.equal(
      streakFromNewest(bags, (row) => (row.demand_sent ?? 0) >= 1),
      0,
    );
    assert.equal(
      streakFromNewest(
        bags.filter((row) => row.weekStart !== "2026-11-17"),
        (row) => (row.demand_sent ?? 0) >= 1,
      ),
      2,
    );
  });

  it("finds the best week and monthly sum", () => {
    const bags = [
      bag("2026-10-06", { demand_sent: 4 }),
      bag("2026-10-13", { demand_sent: 11 }),
      bag("2026-11-03", { demand_sent: 3 }),
    ];
    const best = bestWeek(bags, (row) => row.demand_sent);
    assert.equal(best?.weekStart, "2026-10-13");
    assert.equal(best?.value, 11);
    assert.equal(
      sumMetric(
        bags.filter((row) => row.weekStart.startsWith("2026-10")),
        "demand_sent",
      ),
      15,
    );
  });
});