import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildFirmWeekRollup,
  buildFirmWeekRollupFromPairActuals,
  buildFirmWeekRollupFromPairRows,
  computeFirmWeekActuals,
  shiftWeekStart,
  sumPairRowsToFirmActuals,
} from "./team-rollup";
import { resolveTargetValue } from "./target-resolve";
import { type PerformanceDeliverable, type PerformanceTarget } from "@/lib/performance/types";
import { type CaseRecord } from "@/lib/types";

describe("firm weekly rollup", () => {
  it("raises only firm settlements and disbursements to six from the first reporting Monday of 2027", () => {
    const totals = (weekStart: string, count: number) => buildFirmWeekRollupFromPairActuals({
      weekStart, pairActuals: { settlement: count, disbursement: count }, newCaseCount: 0, targets: [],
    }).metrics;
    const prior = totals("2026-12-28", 4);
    const january = totals("2027-01-04", 5);
    const later = totals("2027-02-01", 6);
    for (const row of prior) {
      const next = january.find(m => m.key === row.key)!;
      if (row.key !== "settlement" && row.key !== "disbursement") {
        assert.deepEqual(next, row);
        continue;
      }
      const met = later.find(m => m.key === row.key)!;
      assert.deepEqual([row.goal, row.status], [4, "met"]);
      assert.deepEqual([next.goal, next.status], [6, "behind"]);
      assert.deepEqual([met.goal, met.status], [6, "met"]);
    }
  });

  it("keeps saved firm closing goals separate from attorney scorecards and respects personal overrides", () => {
    const onDate = "2027-01-04";
    for (const metricKey of ["settlement", "disbursement"]) {
      const firm: PerformanceTarget = {
        id: "firm", metricKey, periodGrain: "week", targetValue: 7, scope: "firm",
        scopeRole: null, scopeUserId: null, effectiveFrom: onDate, effectiveTo: null, notes: null,
      };
      const role: PerformanceTarget = { ...firm, id: "role", scope: "role", scopeRole: "attorney", targetValue: 2 };
      const user: PerformanceTarget = { ...firm, id: "person", scope: "user", scopeUserId: "a", targetValue: 3 };
      const individual = { onDate, metricKey, role: "attorney", userId: "a" };
      assert.equal(resolveTargetValue({ onDate, metricKey, targets: [firm] }), 7);
      assert.equal(resolveTargetValue({ ...individual, targets: [] }), 1);
      assert.equal(resolveTargetValue({ ...individual, targets: [firm] }), 1);
      assert.equal(resolveTargetValue({ ...individual, targets: [firm, role] }), 2);
      assert.equal(resolveTargetValue({ ...individual, targets: [firm, role, user] }), 3);
    }
  });

  it("marks metrics critical when attainment is under 60%", () => {
    const rollup = buildFirmWeekRollup({
      weekStart: "2026-11-10",
      deliverables: [],
      records: [],
      targets: [
        {
          id: "1",
          metricKey: "lawsuit_filed",
          periodGrain: "week",
          targetValue: 5,
          scope: "firm",
          scopeRole: null,
          scopeUserId: null,
          effectiveFrom: "2026-01-01",
          effectiveTo: null,
          notes: null,
        },
      ],
    });
    const lawsuit = rollup.metrics.find((m) => m.key === "lawsuit_filed");
    assert.equal(lawsuit?.goal, 5);
    assert.equal(lawsuit?.actual, 0);
    assert.equal(lawsuit?.status, "critical");
  });

  it("shifts week starts by whole weeks", () => {
    assert.equal(shiftWeekStart("2026-11-10", -1), "2026-11-03");
    assert.equal(shiftWeekStart("2026-11-10", 1), "2026-11-17");
  });

  it("sums pair rows into firm activity", () => {
    const actuals = sumPairRowsToFirmActuals([
      { isVacant: false, counts: { demand_sent: 1, lawsuit_filed: 0.5, settlement: 1 } },
      { isVacant: false, counts: { demand_sent: 2, lawsuit_filed: 1, settlement: 0 } },
      { isVacant: true, counts: { demand_sent: 9, lawsuit_filed: 9, settlement: 9 } },
    ]);
    assert.equal(actuals.demand_sent, 3);
    assert.equal(actuals.lawsuit_filed, 1.5);
    assert.equal(actuals.settlement, 1);
    assert.equal(actuals.new_case, 0);

    const rollup = buildFirmWeekRollupFromPairRows({
      weekStart: "2026-11-02",
      pairRows: [
        { isVacant: false, counts: { demand_sent: 1 } },
        { isVacant: false, counts: { demand_sent: 1 } },
      ],
      newCaseCount: 3,
      targets: [],
    });
    assert.equal(rollup.metrics.find((m) => m.key === "demand_sent")?.actual, 2);
    assert.equal(rollup.metrics.find((m) => m.key === "new_case")?.actual, 3);
  });

  it("prefers Team-sheet firm actuals over summed pair seats", () => {
    const rollup = buildFirmWeekRollupFromPairActuals({
      weekStart: "2026-11-09",
      pairActuals: { demand_sent: 2, lawsuit_filed: 9, settlement: 1 },
      newCaseCount: 99,
      targets: [],
      firmSheetActuals: {
        demand_sent: 3,
        lawsuit_filed: 7,
        discovery_responses: 10,
        lit_event_scheduled: 15,
        deposition: 1,
        mediation: 1,
        hearing: 0,
        disengagement: 0,
        settlement: 5,
        disbursement: 3.5,
        new_case: 10,
      },
    });
    assert.equal(rollup.metrics.find((m) => m.key === "demand_sent")?.actual, 3);
    assert.equal(rollup.metrics.find((m) => m.key === "lawsuit_filed")?.actual, 7);
    assert.equal(rollup.metrics.find((m) => m.key === "settlement")?.actual, 5);
    assert.equal(rollup.metrics.find((m) => m.key === "disbursement")?.actual, 3.5);
    assert.equal(rollup.metrics.find((m) => m.key === "new_case")?.actual, 10);
    assert.equal(
      rollup.metrics.some((m) => (m.key as string) === "trial_scheduled"),
      false,
    );
  });

  it("keeps pair/live actuals when a sheet column is omitted", () => {
    const rollup = buildFirmWeekRollupFromPairActuals({
      weekStart: "2026-11-30",
      pairActuals: { lit_event_scheduled: 4, demand_sent: 1, deposition: 3 },
      newCaseCount: 14,
      targets: [],
      firmSheetActuals: {
        demand_sent: 0,
        lawsuit_filed: 0,
        discovery_responses: 0,
        lit_event_scheduled: 0,
        // deposition intentionally omitted — keep pair/live value
        mediation: 0,
        hearing: 0,
        settlement: 0,
        disbursement: 0,
        new_case: 14,
      },
    });
    assert.equal(rollup.metrics.find((m) => m.key === "new_case")?.actual, 14);
    assert.equal(rollup.metrics.find((m) => m.key === "lit_event_scheduled")?.actual, 0);
    assert.equal(rollup.metrics.find((m) => m.key === "demand_sent")?.actual, 0);
    assert.equal(rollup.metrics.find((m) => m.key === "deposition")?.actual, 3);
  });

  it("counts sheet settlements and disbursements even when only some closing rows are done", () => {
    const actuals = computeFirmWeekActuals({
      weekStart: "2026-12-14",
      records: [
        closingRecord({
          id: "c-1240",
          caseNumber: "1240",
          clientName: "Jacqueline Garcia",
          settlementDate: "2026-12-15",
        }),
        closingRecord({
          id: "c-994",
          caseNumber: "994",
          clientName: "Myron Punter",
          settlementDate: "2026-12-18",
          parties: [
            { label: "Myron Punter", weight: 0.5, settlementDate: "2026-12-18" },
            { label: "Shaheem Punter", weight: 0.5, settlementDate: "2026-12-18" },
          ],
        }),
        closingRecord({
          id: "c-1126",
          caseNumber: "1126",
          clientName: "Mary Banda",
          settlementDate: "2026-11-06",
          parties: [
            { label: "Mary Banda", weight: 0.5, settlementDate: "2026-11-06" },
            { label: "Jazmine Bradford", weight: 0.5, settlementDate: "2026-11-06", disburseDate: "2026-12-18" },
          ],
        }),
        closingRecord({
          id: "c-1593",
          caseNumber: "1593",
          clientName: "Joseph McClendon",
          settlementDate: "2026-11-04",
          disburseDate: "2026-12-18",
          parties: [
            { label: "Joseph McClendon", weight: 1, settlementDate: "2026-11-04", disburseDate: "2026-12-18" },
          ],
        }),
      ],
      deliverables: [
        doneClosing({
          id: "done-settlement",
          caseId: "c-1240",
          caseNumber: "1240",
          deliverableType: "settlement",
          clientNameSnapshot: "Jacqueline Garcia",
          completedAt: "2026-12-15T18:00:00.000Z",
        }),
        doneClosing({
          id: "done-disbursement",
          caseId: "c-1126",
          caseNumber: "1126",
          deliverableType: "disbursement",
          clientNameSnapshot: "Mary Banda",
          completedAt: "2026-12-18T18:00:00.000Z",
        }),
      ],
    });
    assert.equal(actuals.settlement, 2);
    assert.equal(actuals.disbursement, 1.5);
  });
});

function doneClosing(
  partial: Partial<PerformanceDeliverable> &
    Pick<PerformanceDeliverable, "id" | "deliverableType" | "completedAt">,
): PerformanceDeliverable {
  return {
    caseId: "c1",
    caseNumber: "1",
    clientNameSnapshot: "Client",
    identityKey: partial.id,
    identityLabel: null,
    attorneyUserId: "atty",
    assigneeUserId: "para",
    identifiedAt: "2026-12-14T12:00:00.000Z",
    identifiedBy: null,
    workflowStatus: "done",
    requestedCompletionDate: null,
    plannedDate: null,
    completionSource: "system",
    rescheduleCount: 0,
    litPersonName: null,
    hearingType: null,
    documentLabel: null,
    roundNumber: null,
    recipientLabel: null,
    docketEventId: null,
    notes: null,
    cancelReason: null,
    createdAt: "2026-12-14T12:00:00.000Z",
    updatedAt: "2026-12-14T12:00:00.000Z",
    ...partial,
  };
}

function closingRecord(partial: {
  id: string;
  caseNumber: string;
  clientName: string;
  settlementDate?: string | null;
  disburseDate?: string | null;
  parties?: Array<{
    label: string;
    weight: number;
    settlementDate?: string | null;
    disburseDate?: string | null;
  }>;
}): CaseRecord {
  return {
    shared: {
      id: partial.id,
      caseNumber: partial.caseNumber,
      clientName: partial.clientName,
      attorneyId: "atty",
      paralegalId: "para",
    },
    attorney: { id: "atty", name: "Attorney" },
    tracker: {
      caseStage: "Settled",
      result: {
        settlementDate: partial.settlementDate ?? null,
        attorneyFees: 1000,
        disbursedStatus: partial.disburseDate ? "Yes" : "No",
        disburseDate: partial.disburseDate ?? null,
      },
      disbursements: (partial.parties ?? []).map((party, index) => ({
        id: `${partial.id}-${index}`,
        partyLabel: party.label,
        weight: party.weight,
        settlementDate: party.settlementDate ?? null,
        disburseDate: party.disburseDate ?? null,
      })),
    },
  } as CaseRecord;
}
