import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  coveringFirmPeriodGoal,
  overviewMonthOptions,
  overviewQuarterOptions,
  savedFirmPeriodGoal,
} from "./overview-periods";
import { nextPeriodStart, planFirmPeriodTarget } from "./period-targets";
import { type PerformanceTarget } from "./types";
import { buildSignedPacingForMonth } from "./overview-data";

function target(partial: Partial<PerformanceTarget> & Pick<PerformanceTarget, "id" | "effectiveFrom">): PerformanceTarget {
  return {
    metricKey: "attorney_fees_quarter",
    periodGrain: "quarter",
    targetValue: 1_300_000,
    scope: "firm",
    scopeRole: null,
    scopeUserId: null,
    effectiveTo: null,
    notes: null,
    ...partial,
  };
}

describe("period targets", () => {
  it("closes an open quarter when the next quarter goal is saved", () => {
    const plan = planFirmPeriodTarget({
      targets: [target({ id: "q4", effectiveFrom: "2026-10-01" })],
      metricKey: "attorney_fees_quarter",
      periodGrain: "quarter",
      effectiveFrom: "2027-01-01",
    });
    assert.equal(plan.updateExistingId, null);
    assert.deepEqual(plan.insert, { effectiveFrom: "2027-01-01", effectiveTo: null });
    assert.deepEqual(plan.closeEarlier, [{ id: "q4", effectiveTo: "2027-01-01" }]);
  });

  it("updates an existing month without moving later goals", () => {
    const plan = planFirmPeriodTarget({
      targets: [
        target({
          id: "jan",
          metricKey: "signed_case",
          periodGrain: "month",
          effectiveFrom: "2027-01-01",
          effectiveTo: "2027-02-01",
          targetValue: 40,
        }),
        target({
          id: "feb",
          metricKey: "signed_case",
          periodGrain: "month",
          effectiveFrom: "2027-02-01",
          targetValue: 45,
        }),
      ],
      metricKey: "signed_case",
      periodGrain: "month",
      effectiveFrom: "2027-01-01",
    });
    assert.equal(plan.updateExistingId, "jan");
    assert.equal(plan.insert, null);
    assert.deepEqual(plan.closeEarlier, []);
  });

  it("caps a newly inserted earlier month at the next saved month", () => {
    const plan = planFirmPeriodTarget({
      targets: [
        target({
          id: "mar",
          metricKey: "signed_case",
          periodGrain: "month",
          effectiveFrom: "2027-03-01",
          targetValue: 42,
        }),
      ],
      metricKey: "signed_case",
      periodGrain: "month",
      effectiveFrom: "2027-02-01",
    });
    assert.deepEqual(plan.insert, { effectiveFrom: "2027-02-01", effectiveTo: "2027-03-01" });
  });

  it("advances month and quarter starts", () => {
    assert.equal(nextPeriodStart("2026-12-01", "month"), "2027-01-01");
    assert.equal(nextPeriodStart("2026-10-01", "quarter"), "2027-01-01");
  });
});

describe("overview periods", () => {
  it("lists past months and only future months that already have a goal", () => {
    const options = overviewMonthOptions("2026-12-30", [
      target({
        id: "jan",
        metricKey: "signed_case",
        periodGrain: "month",
        effectiveFrom: "2027-01-01",
        targetValue: 42,
      }),
    ]);
    assert.equal(options[0]?.key, "2026-01");
    assert.ok(options.some((option) => option.key === "2026-12"));
    assert.ok(options.some((option) => option.key === "2027-01"));
    assert.equal(
      options.some((option) => option.key === "2027-02"),
      false,
    );
  });

  it("hides a future quarter until that quarter has a goal", () => {
    const without = overviewQuarterOptions("2026-12-30", [
      target({ id: "q4", effectiveFrom: "2026-10-01" }),
    ]);
    assert.ok(without.some((option) => option.key === "2026-Q4"));
    assert.equal(
      without.some((option) => option.key === "2027-Q1"),
      false,
    );
    const withGoal = overviewQuarterOptions("2026-12-30", [
      target({ id: "q4", effectiveFrom: "2026-10-01", effectiveTo: "2027-01-01" }),
      target({ id: "q1", effectiveFrom: "2027-01-01", targetValue: 1_400_000 }),
    ]);
    assert.ok(withGoal.some((option) => option.key === "2027-Q1"));
  });

  it("separates a saved month goal from a later month that only inherits it", () => {
    const targets = [
      target({
        id: "jan",
        metricKey: "signed_case",
        periodGrain: "month",
        effectiveFrom: "2027-01-01",
        targetValue: 40,
      }),
    ];
    assert.equal(savedFirmPeriodGoal(targets, "signed_case", "month", "2027-01-01")?.targetValue, 40);
    assert.equal(savedFirmPeriodGoal(targets, "signed_case", "month", "2027-02-01"), null);
    assert.equal(coveringFirmPeriodGoal(targets, "signed_case", "month", "2027-02-01")?.effectiveFrom, "2027-01-01");
  });

  it("uses the finished-month total instead of a partial-month pace", () => {
    const result = buildSignedPacingForMonth({
      signedMtd: 36,
      monthlyGoal: 40,
      year: 2026,
      month1to12: 11,
      todayYmd: "2026-12-30",
    });
    assert.equal(result.projectedMonthEnd, 36);
    assert.equal(result.projectedAttainment, 0.9);
  });
});
