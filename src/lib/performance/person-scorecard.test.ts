import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildPersonScorecardBundle, formatAttainmentPct } from "./person-scorecard";
import { type PerformanceCommitment, type PerformanceDeliverable } from "@/lib/performance/types";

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
});
