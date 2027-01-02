import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  goalsCommissionYearOptions,
  goalsCommissionYearsWithGoals,
  resolveGoalsCommissionYear,
} from "./goals-commission-year";
import { type AttorneyGoal } from "./types";

function goal(attorneyId: string, year: number): AttorneyGoal {
  return {
    id: `${attorneyId}-${year}`,
    attorneyId,
    goalScope: "attorney",
    year,
    annualGrossGoal: 1,
    annualRjlFeesGoal: 1,
    commissionThreshold: 0,
    commissionYearStartMonth: 1,
    commissionMonthCount: 12,
    monthlyGoals: {},
    monthlyFeeGoals: {},
    calendarPlugGoals: {},
    calendarPlugFeeGoals: {},
    q1Goal: 1,
    q2Goal: 0,
    q3Goal: 0,
    q4Goal: 0,
    feeQ1Goal: 1,
    feeQ2Goal: 0,
    feeQ3Goal: 0,
    feeQ4Goal: 0,
  };
}

describe("goals commission year", () => {
  const goals = [goal("laura", 2026), goal("ryan", 2025), goal("erin", 2026)];

  it("lists the current year and every saved goal year", () => {
    assert.deepEqual(goalsCommissionYearsWithGoals(goals, "laura"), [2026]);
    assert.deepEqual(goalsCommissionYearOptions(goals, "laura", 2027), [2027, 2026]);
  });

  it("opens the requested year, otherwise the current year or the latest saved year", () => {
    assert.equal(
      resolveGoalsCommissionYear({ requestedYear: "2026", yearsWithGoals: [2026], currentYear: 2027 }),
      2026,
    );
    assert.equal(resolveGoalsCommissionYear({ yearsWithGoals: [2026], currentYear: 2026 }), 2026);
    assert.equal(resolveGoalsCommissionYear({ yearsWithGoals: [2026], currentYear: 2027 }), 2026);
    assert.equal(
      resolveGoalsCommissionYear({ requestedYear: "2024", yearsWithGoals: [2026], currentYear: 2027 }),
      2026,
    );
  });
});
