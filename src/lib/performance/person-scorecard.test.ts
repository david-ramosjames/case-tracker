import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  aggregatePersonScorecardBundles,
  buildPersonScorecardBundle,
  countAttorneyExpectedFromBoard,
  countsTowardMondayNoonCommitted,
  formatAttainmentPct,
} from "./person-scorecard";
import { type PerformanceCommitment, type PerformanceDeliverable } from "@/lib/performance/types";
import { chicagoWallTimeToUtcDate } from "@/lib/performance/weeks";
import { type CaseRecord } from "@/lib/types";

function deliverable(
  partial: Partial<PerformanceDeliverable> &
    Pick<PerformanceDeliverable, "id" | "deliverableType" | "assigneeUserId" | "workflowStatus">,
): PerformanceDeliverable {
  return {
    caseId: "c1",
    caseNumber: "1",
    clientNameSnapshot: "Client",
    identityKey: partial.id,
    identityLabel: null,
    attorneyUserId: "atty",
    identifiedAt: "2026-11-10T12:00:00.000Z",
    identifiedBy: "para",
    requestedCompletionDate: null,
    plannedDate: null,
    completedAt: null,
    completionSource: null,
    rescheduleCount: 0,
    litPersonName: null,
    hearingType: null,
    documentLabel: null,
    roundNumber: null,
    recipientLabel: null,
    docketEventId: null,
    notes: null,
    cancelReason: null,
    createdAt: "2026-11-10T12:00:00.000Z",
    updatedAt: "2026-11-10T12:00:00.000Z",
    ...partial,
  };
}

describe("completed scorecard items", () => {
  const done = {
    workflowStatus: "done",
    assigneeUserId: "para",
    completedAt: "2026-12-07T14:00:00Z",
  } as const;
  const input = {
    weekStart: "2026-12-14",
    lastWeekStart: "2026-12-07",
    commitments: [],
    targets: [],
    trendWeeks: 3,
    deliverables: [
      deliverable({ ...done, id: "demand", deliverableType: "demand_sent" }),
      deliverable({ ...done, id: "disclosure", deliverableType: "discovery_responses", documentLabel: "Initial disclosures" }),
      deliverable({ ...done, id: "responses", deliverableType: "discovery_responses" }),
      deliverable({ ...done, id: "trial", deliverableType: "lit_event_scheduled", hearingType: "trial" }),
      deliverable({ ...done, id: "scheduled", deliverableType: "lit_event_scheduled", completedAt: "2026-12-13T23:59:00Z" }),
      deliverable({ ...done, id: "depo", deliverableType: "deposition" }),
      deliverable({ ...done, id: "closed", deliverableType: "settlement", clientNameSnapshot: "One & Two" }),
      deliverable({ ...done, id: "exit", deliverableType: "disengagement" }),
      deliverable({ ...done, id: "other", deliverableType: "lawsuit_filed", assigneeUserId: "other", attorneyUserId: "other" }),
      deliverable({ ...done, id: "planned", deliverableType: "demand_sent", workflowStatus: "committed" }),
      deliverable({ ...done, id: "older", deliverableType: "lawsuit_filed", completedAt: "2026-12-06T12:00:00Z" }),
      deliverable({ ...done, id: "live", deliverableType: "demand_sent", completedAt: "2026-12-14T12:00:00Z" }),
    ],
  };
  const para = buildPersonScorecardBundle({ ...input, role: "paralegal", personId: "para" });
  const attorney = buildPersonScorecardBundle({ ...input, role: "attorney", personId: "atty" });

  it("follows each browsable week and matches every scored Actual for both roles", () => {
    assert.deepEqual(para.lastWeek.countedItems?.map((i) => i.id), ["demand", "responses", "scheduled"]);
    assert.deepEqual(para.completedWeeks[0].countedItems?.map((i) => i.id), ["older"]);
    assert.deepEqual(attorney.lastWeek.countedItems?.map((i) => i.id), ["demand", "scheduled", "depo", "closed"]);
    assert.equal(attorney.lastWeek.countedItems?.find((i) => i.id === "closed")?.credit, 2);
    assert.equal(attorney.lastWeek.rows.find((row) => row.key === "disengagement")?.actual, 1);
    for (const card of [...para.completedWeeks, ...attorney.completedWeeks]) {
      for (const row of card.rows) {
        const total = card.countedItems?.filter((i) => i.metricKey === row.key).reduce((sum, i) => sum + i.credit, 0);
        assert.equal(total, row.countsTowardScore ? row.actual : 0, row.key);
      }
    }
  });

  it("keeps imported totals separate from itemized work in individual and All views", () => {
    const imported = buildPersonScorecardBundle({
      ...input, role: "paralegal", personId: "para", trendWeeks: 1,
      historicActualsByWeek: new Map([[input.lastWeekStart, { demand_sent: 3 }]]),
    });
    assert.equal(imported.lastWeek.rows[0].actual, 3);
    assert.deepEqual(imported.lastWeek.countedItems, []);
    const other = buildPersonScorecardBundle({ ...input, role: "paralegal", personId: "other", trendWeeks: 1 });
    const all = aggregatePersonScorecardBundles("paralegal", [imported, other]);
    assert.equal(all.lastWeek.hasImportedActuals, true);
    assert.deepEqual(all.completedWeeks[0].countedItems?.map((i) => i.id), ["other"]);
  });
});

describe("person scorecard", () => {
  it("matches sheet overall for last week (1/1/2/4 vs 1/1/2/3 → 111%)", () => {
    const lastWeekStart = "2026-11-03";
    const weekStart = "2026-11-10";
    const personId = "para";
    const deliverables: PerformanceDeliverable[] = [
      deliverable({
        id: "d1",
        deliverableType: "demand_sent",
        assigneeUserId: personId,
        workflowStatus: "done",
        completedAt: "2026-11-04T18:00:00.000Z",
      }),
      deliverable({
        id: "d2",
        deliverableType: "lawsuit_filed",
        assigneeUserId: personId,
        workflowStatus: "done",
        completedAt: "2026-11-05T18:00:00.000Z",
      }),
      deliverable({
        id: "d3",
        deliverableType: "discovery_responses",
        assigneeUserId: personId,
        workflowStatus: "done",
        completedAt: "2026-11-05T18:00:00.000Z",
      }),
      deliverable({
        id: "d4",
        deliverableType: "discovery_responses",
        assigneeUserId: personId,
        workflowStatus: "done",
        completedAt: "2026-11-06T18:00:00.000Z",
      }),
      deliverable({
        id: "d5",
        deliverableType: "lit_event_scheduled",
        assigneeUserId: personId,
        workflowStatus: "done",
        completedAt: "2026-11-07T18:00:00.000Z",
      }),
      deliverable({
        id: "d6",
        deliverableType: "lit_event_scheduled",
        assigneeUserId: personId,
        workflowStatus: "done",
        completedAt: "2026-11-07T18:00:00.000Z",
      }),
      deliverable({
        id: "d7",
        deliverableType: "lit_event_scheduled",
        assigneeUserId: personId,
        workflowStatus: "done",
        completedAt: "2026-11-08T18:00:00.000Z",
      }),
      deliverable({
        id: "d8",
        deliverableType: "lit_event_scheduled",
        assigneeUserId: personId,
        workflowStatus: "done",
        completedAt: "2026-11-09T18:00:00.000Z",
      }),
    ];
    const commitments: PerformanceCommitment[] = [];
    const bundle = buildPersonScorecardBundle({
      role: "paralegal",
      personId,
      weekStart,
      lastWeekStart,
      deliverables,
      commitments,
      targets: [],
    });
    assert.equal(bundle.lastWeek.rows.find((r) => r.key === "demand_sent")?.actual, 1);
    assert.equal(bundle.lastWeek.rows.find((r) => r.key === "lawsuit_filed")?.actual, 1);
    assert.equal(bundle.lastWeek.rows.find((r) => r.key === "discovery_responses")?.actual, 2);
    assert.equal(bundle.lastWeek.rows.find((r) => r.key === "lit_event_scheduled")?.actual, 4);
    assert.ok(bundle.lastWeek.overall != null);
    assert.equal(formatAttainmentPct(bundle.lastWeek.overall), "111%");
  });

  it("Expected this week counts open committed work, not only completions", () => {
    const weekStart = "2026-12-07";
    const lastWeekStart = "2026-11-30";
    const personId = "para";
    const deliverables: PerformanceDeliverable[] = [
      deliverable({
        id: "open-demand",
        deliverableType: "demand_sent",
        assigneeUserId: personId,
        workflowStatus: "committed",
      }),
      deliverable({
        id: "open-lawsuit",
        deliverableType: "lawsuit_filed",
        assigneeUserId: personId,
        workflowStatus: "committed",
      }),
      deliverable({
        id: "expected-discovery",
        deliverableType: "discovery_responses",
        assigneeUserId: personId,
        workflowStatus: "backlog",
        requestedCompletionDate: "2026-12-10",
      }),
      deliverable({
        id: "done-lit",
        deliverableType: "lit_event_scheduled",
        assigneeUserId: personId,
        workflowStatus: "done",
        completedAt: "2026-12-08T18:00:00.000Z",
      }),
      deliverable({
        id: "done-other-week",
        deliverableType: "demand_sent",
        assigneeUserId: personId,
        workflowStatus: "done",
        completedAt: "2026-12-08T18:00:00.000Z",
      }),
    ];
    const commitments: PerformanceCommitment[] = [
      {
        id: "c1",
        deliverableId: "open-demand",
        weekStart: lastWeekStart,
        committedBy: personId,
        committedAt: "2026-12-01T12:00:00.000Z",
        plannedDate: null,
        outcome: "promised",
        movedToWeekStart: null,
        mondaySnapshotId: null,
        cancelReason: null,
      },
      {
        id: "c2",
        deliverableId: "done-lit",
        weekStart,
        committedBy: personId,
        committedAt: "2026-12-07T12:00:00.000Z",
        plannedDate: null,
        outcome: "completed",
        movedToWeekStart: null,
        mondaySnapshotId: null,
        cancelReason: null,
      },
    ];
    const bundle = buildPersonScorecardBundle({
      role: "paralegal",
      personId,
      weekStart,
      lastWeekStart,
      deliverables,
      commitments,
      targets: [],
    });
    assert.equal(bundle.thisWeekExpected.rows.find((r) => r.key === "demand_sent")?.actual, 1);
    assert.equal(bundle.thisWeekExpected.rows.find((r) => r.key === "lawsuit_filed")?.actual, 1);
    assert.equal(bundle.thisWeekExpected.rows.find((r) => r.key === "discovery_responses")?.actual, 1);
    assert.equal(bundle.thisWeekExpected.rows.find((r) => r.key === "lit_event_scheduled")?.actual, 1);
    // Completions without a this-week commitment do not inflate Expected.
    assert.equal(
      bundle.thisWeekExpected.rows.find((r) => r.key === "demand_sent")?.actual,
      1,
    );
    // Live Done counts all completions in the week (committed or not).
    assert.equal(bundle.thisWeekExpected.rows.find((r) => r.key === "lit_event_scheduled")?.done, 1);
    assert.equal(bundle.thisWeekExpected.rows.find((r) => r.key === "demand_sent")?.done, 1);
    assert.equal(bundle.thisWeekExpected.rows.find((r) => r.key === "lawsuit_filed")?.done, 0);
    assert.ok(bundle.thisWeekExpected.doneOverall != null);
  });

  it("uses historic pair actuals for 13-week attainment trend", () => {
    const weekStart = "2026-11-16";
    const lastWeekStart = "2026-11-09";
    const historicActualsByWeek = new Map([
      [
        "2026-11-09",
        {
          demand_sent: 1,
          lawsuit_filed: 2,
          discovery_responses: 3,
          lit_event_scheduled: 3,
        },
      ],
      [
        "2026-11-02",
        {
          demand_sent: 2,
          lawsuit_filed: 1,
          discovery_responses: 2,
          lit_event_scheduled: 4,
        },
      ],
    ]);
    const bundle = buildPersonScorecardBundle({
      role: "paralegal",
      personId: "aivet",
      weekStart,
      lastWeekStart,
      deliverables: [],
      commitments: [],
      targets: [],
      historicActualsByWeek,
      trendWeeks: 3,
    });
    const last = bundle.trend.find((t) => t.weekStart === "2026-11-09");
    const prior = bundle.trend.find((t) => t.weekStart === "2026-11-02");
    assert.ok(last?.overall != null && last.overall > 0);
    assert.ok(prior?.overall != null && prior.overall > 0);
    assert.equal(bundle.lastWeek.rows.find((r) => r.key === "lawsuit_filed")?.actual, 2);
  });

  it("attorney expected this week counts board synthetics (disbursements + docket lit completed)", () => {
    const weekStart = "2026-12-07";
    const lastWeekStart = "2026-11-30";
    const attorneyId = "ryan";
    const boardCommitted: PerformanceDeliverable[] = [
      deliverable({
        id: "disbursement-plan:1593",
        deliverableType: "disbursement",
        assigneeUserId: "para",
        attorneyUserId: attorneyId,
        workflowStatus: "committed",
        caseNumber: "1593",
        plannedDate: "2026-12-10",
        notes: "Results plan: This Week",
      }),
      deliverable({
        id: "disbursement-plan:1181",
        deliverableType: "disbursement",
        assigneeUserId: "para",
        attorneyUserId: attorneyId,
        workflowStatus: "committed",
        caseNumber: "1181",
        plannedDate: "2026-12-11",
        notes: "Results plan: This Week",
      }),
      deliverable({
        id: "docket:hearing-1",
        deliverableType: "hearing",
        assigneeUserId: "para",
        attorneyUserId: attorneyId,
        workflowStatus: "committed",
        caseNumber: "1555",
        clientNameSnapshot: "Israel Mejia",
        plannedDate: "2026-12-10",
        docketEventId: "hearing-1",
        notes: "Hearing on Def MTQ - RT — From DocketFlow calendar",
      }),
      deliverable({
        id: "docket:depo-1",
        deliverableType: "deposition",
        assigneeUserId: "para",
        attorneyUserId: attorneyId,
        workflowStatus: "committed",
        caseNumber: "1363",
        plannedDate: "2026-12-11",
        docketEventId: "depo-1",
        notes: "P's Elizabeth Alejo's Deposition - RT — From DocketFlow calendar",
      }),
      deliverable({
        id: "docket:depo-2",
        deliverableType: "deposition",
        assigneeUserId: "para",
        attorneyUserId: attorneyId,
        workflowStatus: "committed",
        caseNumber: "1363",
        plannedDate: "2026-12-11",
        docketEventId: "depo-2",
        notes: "P's Nathan Salinas Deposition - RT — From DocketFlow calendar",
      }),
    ];

    const counts = countAttorneyExpectedFromBoard(boardCommitted, weekStart);
    assert.equal(counts.disbursement, 2);
    assert.equal(counts.lit_completed_combined, 3);
    assert.equal(counts.settlement, 0);

    const bundle = buildPersonScorecardBundle({
      role: "attorney",
      personId: attorneyId,
      weekStart,
      lastWeekStart,
      deliverables: [],
      commitments: [],
      targets: [],
      attorneyBoardCommitted: boardCommitted,
    });

    const expected = bundle.thisWeekExpected;
    assert.equal(expected.rows.find((r) => r.key === "disbursement")?.actual, 2);
    assert.equal(expected.rows.find((r) => r.key === "lit_completed_combined")?.actual, 3);
    assert.equal(expected.rows.find((r) => r.key === "settlement")?.actual, 0);
  });

  it("Monday-noon freeze: pre-noon dismiss drops from Committed; post-noon dismiss stays", () => {
    const weekStart = "2026-12-07";
    const afterFreeze = chicagoWallTimeToUtcDate(weekStart, 15, 0);
    const preNoonDismiss = deliverable({
      id: "docket:hearing-pre",
      deliverableType: "hearing",
      assigneeUserId: "para",
      attorneyUserId: "ryan",
      workflowStatus: "cancelled",
      docketEventId: "hearing-pre",
      plannedDate: "2026-12-10",
      cancelReason: "Dismissed from weekly goal progress — not completed",
      notes: "Dismissed from weekly goal progress — not completed",
      // Monday 10:24 CT = 16:24Z
      updatedAt: "2026-12-07T16:24:49.295Z",
      createdAt: "2026-12-01T12:00:00.000Z",
    });
    const postNoonDismiss = deliverable({
      id: "docket:hearing-post",
      deliverableType: "hearing",
      assigneeUserId: "para",
      attorneyUserId: "ryan",
      workflowStatus: "cancelled",
      docketEventId: "hearing-post",
      plannedDate: "2026-12-10",
      cancelReason: "Dismissed from weekly goal progress — not completed",
      notes: "Dismissed from weekly goal progress — not completed",
      // Monday 1:00 PM CT = 19:00Z
      updatedAt: "2026-12-07T19:00:00.000Z",
      createdAt: "2026-12-01T12:00:00.000Z",
    });
    const lateAdd = deliverable({
      id: "docket:depo-late",
      deliverableType: "deposition",
      assigneeUserId: "para",
      attorneyUserId: "ryan",
      workflowStatus: "committed",
      docketEventId: "depo-late",
      plannedDate: "2026-12-11",
      createdAt: "2026-12-08T18:00:00.000Z",
    });

    assert.equal(countsTowardMondayNoonCommitted(preNoonDismiss, weekStart, afterFreeze), false);
    assert.equal(countsTowardMondayNoonCommitted(postNoonDismiss, weekStart, afterFreeze), true);
    assert.equal(countsTowardMondayNoonCommitted(lateAdd, weekStart, afterFreeze), false);

    const counts = countAttorneyExpectedFromBoard(
      [preNoonDismiss, postNoonDismiss, lateAdd],
      weekStart,
      afterFreeze,
    );
    assert.equal(counts.lit_completed_combined, 1);
  });

  it("counts this week's sheet settlements and disbursements even when no done deliverable exists", () => {
    const weekStart = "2026-12-14";
    const lastWeekStart = "2026-12-07";
    const attorneyId = "ryan";
    const records = [
      closingCase({
        id: "c-994",
        caseNumber: "994",
        attorneyId,
        clientName: "Myron Punter",
        settlementDate: "2026-12-18",
        parties: [
          { id: "p1", label: "Myron Punter", weight: 0.5, settlementDate: "2026-12-18" },
          { id: "p2", label: "Shaheem Punter", weight: 0.5, settlementDate: "2026-12-18" },
        ],
      }),
      closingCase({
        id: "c-1593",
        caseNumber: "1593",
        attorneyId,
        clientName: "Joseph McClendon",
        settlementDate: "2026-11-04",
        disburseDate: "2026-12-18",
        parties: [
          {
            id: "p3",
            label: "Joseph McClendon",
            weight: 1,
            settlementDate: "2026-11-04",
            disburseDate: "2026-12-18",
          },
        ],
      }),
      closingCase({
        id: "c-1126",
        caseNumber: "1126",
        attorneyId,
        clientName: "Mary Banda",
        settlementDate: "2026-11-06",
        parties: [
          { id: "p4", label: "Mary Banda", weight: 0.5, settlementDate: "2026-11-06" },
          {
            id: "p5",
            label: "Jazmine Bradford",
            weight: 0.5,
            settlementDate: "2026-11-06",
            disburseDate: "2026-12-18",
          },
        ],
      }),
    ];
    const bundle = buildPersonScorecardBundle({
      role: "attorney",
      personId: attorneyId,
      weekStart,
      lastWeekStart,
      commitments: [],
      targets: [],
      records,
      deliverables: [
        deliverable({
          id: "planned-settlement",
          caseId: "c-994",
          caseNumber: "994",
          deliverableType: "settlement",
          assigneeUserId: "para",
          attorneyUserId: attorneyId,
          workflowStatus: "committed",
          clientNameSnapshot: "Myron Punter",
        }),
        deliverable({
          id: "done-disbursement",
          caseId: "c-1126",
          caseNumber: "1126",
          deliverableType: "disbursement",
          assigneeUserId: "para",
          attorneyUserId: attorneyId,
          workflowStatus: "done",
          completedAt: "2026-12-18T18:00:00.000Z",
          clientNameSnapshot: "Mary Banda",
        }),
      ],
    });

    const done = bundle.thisWeekExpected;
    assert.equal(done.rows.find((row) => row.key === "settlement")?.done, 1);
    assert.equal(done.rows.find((row) => row.key === "disbursement")?.done, 1.5);
    assert.equal(done.countedItems?.filter((item) => item.metricKey === "settlement").length, 2);
    assert.equal(
      done.countedItems?.find((item) => item.metricKey === "disbursement" && item.credit === 0.5)?.credit,
      0.5,
    );
    assert.equal(done.countedItems?.some((item) => item.id === "done-disbursement"), false);
  });
});

function closingCase(partial: {
  id: string;
  caseNumber: string;
  attorneyId: string;
  clientName: string;
  settlementDate?: string | null;
  disburseDate?: string | null;
  parties: Array<{
    id: string;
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
      attorneyId: partial.attorneyId,
      paralegalId: "para",
    },
    tracker: {
      caseStage: "Settled",
      result: {
        settlementDate: partial.settlementDate ?? null,
        attorneyFees: 1000,
        disbursedStatus: partial.disburseDate ? "Yes" : "No",
        disburseDate: partial.disburseDate ?? null,
      },
      disbursements: partial.parties.map((party) => ({
        id: party.id,
        partyLabel: party.label,
        weight: party.weight,
        settlementDate: party.settlementDate ?? null,
        disburseDate: party.disburseDate ?? null,
      })),
    },
  } as CaseRecord;
}

describe("covering attorney lit credit", () => {
  it("counts a covered deposition for the attorney who completed it and leaves the settlement with the assigned attorney", () => {
    const weekStart = "2026-12-28";
    const coveredDepo = deliverable({
      id: "covered-depo",
      deliverableType: "deposition",
      assigneeUserId: "para",
      attorneyUserId: "erin",
      workflowStatus: "done",
      completedAt: "2026-12-29T18:00:00Z",
    });
    const settlement = deliverable({
      id: "case-settlement",
      deliverableType: "settlement",
      assigneeUserId: "para",
      attorneyUserId: "travis",
      workflowStatus: "done",
      completedAt: "2026-12-29T18:00:00Z",
    });
    const shared = {
      role: "attorney" as const,
      weekStart,
      lastWeekStart: "2026-12-21",
      deliverables: [coveredDepo, settlement],
      commitments: [],
      targets: [],
      trendWeeks: 1,
    };
    const erin = buildPersonScorecardBundle({ ...shared, personId: "erin" });
    const travis = buildPersonScorecardBundle({ ...shared, personId: "travis" });
    assert.equal(erin.thisWeekExpected.rows.find((row) => row.key === "lit_completed_combined")?.done, 1);
    assert.equal(erin.thisWeekExpected.rows.find((row) => row.key === "settlement")?.done ?? 0, 0);
    assert.equal(travis.thisWeekExpected.rows.find((row) => row.key === "lit_completed_combined")?.done ?? 0, 0);
    assert.equal(travis.thisWeekExpected.rows.find((row) => row.key === "settlement")?.done, 1);
  });
});
