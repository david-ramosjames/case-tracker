import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildAttorneyBoardBuckets,
  buildParalegalBoardBuckets,
  isNotCompletedBoardDismiss,
} from "./attorney-board";
import { type PerformanceDeliverable } from "@/lib/performance/types";
import { litCreditContext } from "@/lib/performance/lit-event-credit";
import { type AppUser, type CaseRecord, type DocketFlowScheduledEvent } from "@/lib/types";

function record(partial: {
  id: string;
  caseNumber: string;
  attorneyId: string;
  settlementDate?: string | null;
  disbursementPlan?: "This Week" | "Next Week" | "2+ Weeks";
  disbursedStatus?: "Yes" | "No";
}): CaseRecord {
  return {
    shared: {
      id: partial.id,
      caseNumber: partial.caseNumber,
      clientName: "Client",
      attorneyId: partial.attorneyId,
      paralegalId: "para-1",
    },
    tracker: {
      result: {
        settlementDate: partial.settlementDate ?? null,
        disbursementPlan: partial.disbursementPlan ?? "2+ Weeks",
        disbursedStatus: partial.disbursedStatus ?? "No",
      },
      disbursements: [],
    },
  } as unknown as CaseRecord;
}

function event(partial: Partial<DocketFlowScheduledEvent> & Pick<DocketFlowScheduledEvent, "id" | "date" | "title">): DocketFlowScheduledEvent {
  return {
    caseId: "c1",
    deadlineEndDate: null,
    startDateTime: null,
    endDateTime: null,
    category: "Litigation",
    eventKind: "deposition",
    scheduleKind: "meeting",
    included: true,
    completed: false,
    calendarOrigin: "docketflow",
    createdAt: `${partial.date}T12:00:00.000Z`,
    ...partial,
  };
}

function doneLit(partial: Partial<PerformanceDeliverable> & Pick<PerformanceDeliverable, "id" | "completedAt">): PerformanceDeliverable {
  return {
    caseId: "c1",
    caseNumber: "100",
    clientNameSnapshot: "Client",
    deliverableType: "deposition",
    identityKey: partial.id,
    identityLabel: null,
    attorneyUserId: "atty",
    assigneeUserId: "para-1",
    identifiedAt: "2026-11-10T00:00:00.000Z",
    identifiedBy: null,
    workflowStatus: "done",
    requestedCompletionDate: null,
    plannedDate: null,
    completionSource: "manual",
    rescheduleCount: 0,
    litPersonName: null,
    hearingType: null,
    documentLabel: "Depo",
    roundNumber: null,
    recipientLabel: null,
    docketEventId: "ev-done",
    notes: null,
    cancelReason: null,
    createdAt: "2026-11-10T00:00:00.000Z",
    updatedAt: "2026-11-10T00:00:00.000Z",
    ...partial,
  };
}

describe("buildAttorneyBoardBuckets", () => {
  it("puts verified last-week lit + settlements in finished, this-week DF lit in committed, +1/+2 in backlog", () => {
    const weekStart = "2026-11-16";
    const lastWeekStart = "2026-11-09";
    const personId = "atty";
    const c1 = record({ id: "c1", caseNumber: "100", attorneyId: personId, settlementDate: "2026-11-12" });
    const c2 = record({ id: "c2", caseNumber: "200", attorneyId: personId, settlementDate: "2026-11-18" });

    const buckets = buildAttorneyBoardBuckets({
      weekStart,
      lastWeekStart,
      personId,
      deliverables: [
        doneLit({
          id: "d-lit",
          completedAt: "2026-11-11T18:00:00.000Z",
          docketEventId: "ev-done",
        }),
      ],
      commitments: [],
      records: [c1, c2],
      eventsByCaseId: {
        c1: [
          event({ id: "ev-this", date: "2026-11-18", title: "Plaintiff Deposition", caseId: "c1" }),
          event({ id: "ev-plus1", date: "2026-11-25", title: "Mediation", caseId: "c1", eventKind: "mediation" }),
          event({ id: "ev-plus2", date: "2026-12-02", title: "Hearing", caseId: "c1", eventKind: "hearing" }),
        ],
        c2: [],
      },
    });

    assert.equal(buckets.finished.some((r) => r.id === "d-lit"), true);
    assert.equal(buckets.finished.some((r) => r.deliverableType === "settlement"), true);
    assert.equal(buckets.committed.some((r) => r.id === "docket:ev-this"), true);
    assert.equal(
      buckets.committed.some((r) => r.deliverableType === "settlement" && r.workflowStatus === "done"),
      true,
    );
    assert.equal(buckets.backlog.some((r) => r.id === "docket:ev-plus1"), true);
    assert.equal(buckets.backlog.some((r) => r.id === "docket:ev-plus2"), true);
    assert.equal(buckets.committed.some((r) => r.id === "docket:ev-done"), false);
  });

  it("puts HOLD calendar events in backlog as upcoming, never committed for confirm", () => {
    const weekStart = "2026-11-16";
    const lastWeekStart = "2026-11-09";
    const personId = "atty";
    const buckets = buildAttorneyBoardBuckets({
      weekStart,
      lastWeekStart,
      personId,
      deliverables: [],
      commitments: [],
      records: [record({ id: "c1", caseNumber: "100", attorneyId: personId })],
      eventsByCaseId: {
        c1: [
          event({ id: "ev-hold-this", date: "2026-11-18", title: "HOLD — Mediation", caseId: "c1", eventKind: "mediation" }),
          event({ id: "ev-hold-plus1", date: "2026-11-25", title: "Depo hold date", caseId: "c1" }),
          event({ id: "ev-real", date: "2026-11-19", title: "Plaintiff Deposition", caseId: "c1" }),
        ],
      },
    });

    assert.equal(buckets.committed.some((r) => r.id === "docket:ev-hold-this"), false);
    assert.equal(buckets.committed.some((r) => r.id === "docket:ev-hold-plus1"), false);
    assert.equal(buckets.backlog.some((r) => r.id === "docket:ev-hold-this"), true);
    assert.equal(buckets.backlog.some((r) => r.id === "docket:ev-hold-plus1"), true);
    assert.equal(buckets.committed.some((r) => r.id === "docket:ev-real"), true);
  });

  it("keeps DF attendance on board when only Schedule Lit was completed for that docket id", () => {
    const weekStart = "2026-11-16";
    const lastWeekStart = "2026-11-09";
    const personId = "atty";
    const scheduledDone: PerformanceDeliverable = {
      ...doneLit({
        id: "d-sched",
        completedAt: "2026-11-10T18:00:00.000Z",
        docketEventId: "ev-attend",
      }),
      deliverableType: "lit_event_scheduled",
      attorneyUserId: personId,
    };
    const buckets = buildAttorneyBoardBuckets({
      weekStart,
      lastWeekStart,
      personId,
      deliverables: [scheduledDone],
      commitments: [],
      records: [record({ id: "c1", caseNumber: "100", attorneyId: personId })],
      eventsByCaseId: {
        c1: [event({ id: "ev-attend", date: "2026-11-18", title: "ACT Manager's Depo - RT", caseId: "c1" })],
      },
    });

    assert.equal(buckets.committed.some((r) => r.id === "docket:ev-attend"), true);
  });

  it("puts this-week confirmed attendance lit on Committed", () => {
    const weekStart = "2026-11-16";
    const lastWeekStart = "2026-11-09";
    const personId = "atty";
    const hearingDone = doneLit({
      id: "d-hearing",
      completedAt: "2026-11-18T18:00:00.000Z",
      docketEventId: "ev-hearing",
      deliverableType: "hearing",
      documentLabel: "Hearing on Mtn to Enforce Settlement - RT",
    });
    const buckets = buildAttorneyBoardBuckets({
      weekStart,
      lastWeekStart,
      personId,
      deliverables: [hearingDone],
      commitments: [],
      records: [record({ id: "c1", caseNumber: "978", attorneyId: personId })],
      eventsByCaseId: {
        c1: [
          event({
            id: "ev-hearing",
            date: "2026-11-18",
            title: "Hearing on Mtn to Enforce Settlement - RT",
            caseId: "c1",
            eventKind: "hearing",
          }),
        ],
      },
    });

    assert.equal(buckets.committed.some((r) => r.id === "d-hearing"), true);
    assert.equal(buckets.committed.some((r) => r.id === "docket:ev-hearing"), false);
  });

  it("includes shared deliverables on the attorney board alongside attorney-only rows", () => {
    const weekStart = "2026-11-16";
    const lastWeekStart = "2026-11-09";
    const personId = "atty";
    const demand: PerformanceDeliverable = {
      ...doneLit({ id: "d-demand", completedAt: "2026-11-10T18:00:00.000Z" }),
      deliverableType: "demand_sent",
      workflowStatus: "done",
      docketEventId: null,
    };
    const buckets = buildAttorneyBoardBuckets({
      weekStart,
      lastWeekStart,
      personId,
      deliverables: [demand],
      commitments: [],
      records: [record({ id: "c1", caseNumber: "100", attorneyId: personId })],
      eventsByCaseId: {},
    });
    assert.equal(buckets.finished.some((r) => r.id === "d-demand"), true);
  });

  it("excludes DF trial deadlines and motion filings from committed/backlog", () => {
    const weekStart = "2026-11-16";
    const lastWeekStart = "2026-11-09";
    const personId = "atty";
    const buckets = buildAttorneyBoardBuckets({
      weekStart,
      lastWeekStart,
      personId,
      deliverables: [],
      commitments: [],
      records: [record({ id: "c1", caseNumber: "100", attorneyId: personId })],
      eventsByCaseId: {
        c1: [
          event({
            id: "ev-deadline",
            date: "2026-11-18",
            title: "Exchange of Expert Witnesses",
            eventKind: "trial",
            scheduleKind: "deadline",
          }),
          event({
            id: "ev-motion",
            date: "2026-11-18",
            title: "File motions in limine",
            eventKind: "trial",
            scheduleKind: "meeting",
          }),
          event({
            id: "ev-trial",
            date: "2026-11-18",
            title: "Jury Trial",
            eventKind: "trial",
            scheduleKind: "meeting",
          }),
          event({
            id: "ev-future-notice",
            date: "2026-11-25",
            title: "Electronic Evidence Notice Deadline",
            eventKind: "trial",
            scheduleKind: "deadline",
          }),
        ],
      },
    });
    assert.equal(buckets.committed.some((r) => r.id === "docket:ev-deadline"), false);
    assert.equal(buckets.committed.some((r) => r.id === "docket:ev-motion"), false);
    assert.equal(buckets.committed.some((r) => r.id === "docket:ev-trial"), true);
    assert.equal(buckets.backlog.some((r) => r.id === "docket:ev-future-notice"), false);
  });

  it("maps Results Plan This Week → committed and Next Week → in progress for undisbursed cases", () => {
    const weekStart = "2026-11-23";
    const lastWeekStart = "2026-11-16";
    const personId = "atty";
    const thisWeek = record({
      id: "c-this",
      caseNumber: "1201",
      attorneyId: personId,
      disbursementPlan: "This Week",
    });
    const nextWeek = record({
      id: "c-next",
      caseNumber: "978",
      attorneyId: personId,
      disbursementPlan: "Next Week",
    });
    const later = record({
      id: "c-later",
      caseNumber: "100",
      attorneyId: personId,
      disbursementPlan: "2+ Weeks",
    });
    const alreadyPaid = record({
      id: "c-paid",
      caseNumber: "200",
      attorneyId: personId,
      disbursementPlan: "This Week",
      disbursedStatus: "Yes",
    });

    const buckets = buildAttorneyBoardBuckets({
      weekStart,
      lastWeekStart,
      personId,
      deliverables: [],
      commitments: [],
      records: [thisWeek, nextWeek, later, alreadyPaid],
      eventsByCaseId: {},
    });

    assert.equal(
      buckets.committed.some((r) => r.id === "disbursement-plan:c-this" && r.deliverableType === "disbursement"),
      true,
    );
    assert.equal(
      buckets.backlog.some((r) => r.id === "disbursement-plan:c-next" && r.deliverableType === "disbursement"),
      true,
    );
    assert.equal(buckets.committed.some((r) => r.id === "disbursement-plan:c-later"), false);
    assert.equal(buckets.backlog.some((r) => r.id === "disbursement-plan:c-later"), false);
    assert.equal(buckets.committed.some((r) => r.id === "disbursement-plan:c-paid"), false);
  });

  it("paralegal finished pulls DF events created last week; committed/backlog stay deliverable-only", () => {
    const weekStart = "2026-11-16";
    const lastWeekStart = "2026-11-09";
    const personId = "para-1";
    const c1 = record({ id: "c1", caseNumber: "100", attorneyId: "atty" });
    const openDemand: PerformanceDeliverable = {
      ...doneLit({ id: "d-demand", completedAt: null as unknown as string }),
      deliverableType: "demand_sent",
      workflowStatus: "committed",
      completedAt: null,
      docketEventId: null,
      assigneeUserId: personId,
    };
    const buckets = buildParalegalBoardBuckets({
      weekStart,
      lastWeekStart,
      personId,
      deliverables: [openDemand],
      commitments: [
        {
          id: "cm1",
          deliverableId: "d-demand",
          weekStart,
          committedBy: null,
          committedAt: "2026-11-16T00:00:00.000Z",
          plannedDate: null,
          outcome: "promised",
          movedToWeekStart: null,
          mondaySnapshotId: null,
          cancelReason: null,
        },
      ],
      records: [c1],
      eventsByCaseId: {
        c1: [
          event({
            id: "ev-sched-last-week",
            date: "2026-12-15",
            title: "Plaintiff Deposition",
            eventKind: "deposition",
            scheduleKind: "meeting",
            createdAt: "2026-11-12T15:00:00.000Z",
          }),
          event({
            id: "ev-deadline-last-week",
            date: "2026-12-01",
            title: "Exchange of Expert Witnesses",
            eventKind: "trial",
            scheduleKind: "deadline",
            createdAt: "2026-11-11T15:00:00.000Z",
          }),
          event({
            id: "ev-this-week-create",
            date: "2026-11-20",
            title: "Mediation",
            eventKind: "mediation",
            scheduleKind: "meeting",
            createdAt: "2026-11-17T15:00:00.000Z",
          }),
        ],
      },
    });

    assert.equal(buckets.finished.some((r) => r.id === "docket:ev-sched-last-week"), true);
    assert.equal(buckets.finished.some((r) => r.id === "docket:ev-deadline-last-week"), false);
    assert.equal(buckets.finished.some((r) => r.id === "docket:ev-this-week-create"), false);
    assert.equal(buckets.committed.some((r) => r.id === "d-demand"), true);
    assert.equal(buckets.committed.some((r) => String(r.id).startsWith("docket:")), false);
    assert.equal(buckets.backlog.some((r) => String(r.id).startsWith("docket:")), false);
  });

  it("paralegal prior week lists that week's commitments and completions only", () => {
    const weekStart = "2026-11-16";
    const lastWeekStart = "2026-11-09";
    const currentWeekStart = "2026-11-30";
    const personId = "para-1";
    const openThisWeekOnly: PerformanceDeliverable = {
      ...doneLit({ id: "d-open-now", completedAt: null as unknown as string }),
      deliverableType: "demand_sent",
      workflowStatus: "committed",
      completedAt: null,
      docketEventId: null,
      assigneeUserId: personId,
    };
    const committedPrior: PerformanceDeliverable = {
      ...doneLit({ id: "d-prior-commit", completedAt: null as unknown as string }),
      deliverableType: "lawsuit_filed",
      workflowStatus: "committed",
      completedAt: null,
      docketEventId: null,
      assigneeUserId: personId,
    };
    const doneInPrior: PerformanceDeliverable = {
      ...doneLit({ id: "d-prior-done", completedAt: "2026-11-18T18:00:00.000Z" }),
      deliverableType: "discovery_responses",
      workflowStatus: "done",
      assigneeUserId: personId,
      docketEventId: null,
    };
    const backlogItem: PerformanceDeliverable = {
      ...doneLit({ id: "d-backlog", completedAt: null as unknown as string }),
      deliverableType: "demand_sent",
      workflowStatus: "backlog",
      completedAt: null,
      docketEventId: null,
      assigneeUserId: personId,
    };
    const buckets = buildParalegalBoardBuckets({
      weekStart,
      lastWeekStart,
      currentWeekStart,
      personId,
      deliverables: [openThisWeekOnly, committedPrior, doneInPrior, backlogItem],
      commitments: [
        {
          id: "cm-prior",
          deliverableId: "d-prior-commit",
          weekStart,
          committedBy: null,
          committedAt: "2026-11-16T00:00:00.000Z",
          plannedDate: null,
          outcome: "promised",
          movedToWeekStart: null,
          mondaySnapshotId: null,
          cancelReason: null,
        },
      ],
      records: [],
      eventsByCaseId: {},
    });

    assert.equal(buckets.committed.some((r) => r.id === "d-prior-commit"), true);
    assert.equal(buckets.committed.some((r) => r.id === "d-prior-done"), true);
    assert.equal(buckets.committed.some((r) => r.id === "d-open-now"), false);
    assert.equal(buckets.backlog.length, 0);
  });

  it("prior week does not show Done items that completed in a different week", () => {
    const weekStart = "2026-11-30";
    const lastWeekStart = "2026-11-23";
    const currentWeekStart = "2026-12-07";
    const personId = "para-1";
    const doneOtherWeekButCommittedHere: PerformanceDeliverable = {
      ...doneLit({ id: "d-jessica", completedAt: "2026-12-07T18:00:00.000Z" }),
      deliverableType: "lawsuit_filed",
      workflowStatus: "done",
      assigneeUserId: personId,
      docketEventId: null,
      caseNumber: "1749",
      notes: "Filed POP 12/7",
    };
    const doneInViewedWeek: PerformanceDeliverable = {
      ...doneLit({ id: "d-hope", completedAt: "2026-12-03T18:00:00.000Z" }),
      deliverableType: "lawsuit_filed",
      workflowStatus: "done",
      assigneeUserId: personId,
      docketEventId: null,
      caseNumber: "1707",
    };
    const buckets = buildParalegalBoardBuckets({
      weekStart,
      lastWeekStart,
      currentWeekStart,
      personId,
      deliverables: [doneOtherWeekButCommittedHere, doneInViewedWeek],
      commitments: [
        {
          id: "cm-jessica",
          deliverableId: "d-jessica",
          weekStart,
          committedBy: null,
          committedAt: "2026-11-30T00:00:00.000Z",
          plannedDate: "2026-12-04",
          outcome: "completed",
          movedToWeekStart: null,
          mondaySnapshotId: null,
          cancelReason: null,
        },
      ],
      records: [],
      eventsByCaseId: {},
    });

    assert.equal(buckets.committed.some((r) => r.id === "d-jessica"), false);
    assert.equal(buckets.committed.some((r) => r.id === "d-hope"), true);
  });

  it("moves backlog items expected this week into Committed", () => {
    const weekStart = "2026-12-07";
    const lastWeekStart = "2026-11-30";
    const personId = "para-1";
    const expectedThisWeek: PerformanceDeliverable = {
      ...doneLit({ id: "d-expected-now", completedAt: null as unknown as string }),
      deliverableType: "demand_sent",
      workflowStatus: "backlog",
      completedAt: null,
      requestedCompletionDate: "2026-12-10",
      plannedDate: "2026-12-10",
      docketEventId: null,
      assigneeUserId: personId,
      attorneyUserId: "atty",
    };
    const expectedLater: PerformanceDeliverable = {
      ...doneLit({ id: "d-expected-later", completedAt: null as unknown as string }),
      deliverableType: "lawsuit_filed",
      workflowStatus: "backlog",
      completedAt: null,
      requestedCompletionDate: "2026-12-20",
      plannedDate: "2026-12-20",
      docketEventId: null,
      assigneeUserId: personId,
      attorneyUserId: "atty",
    };
    const buckets = buildParalegalBoardBuckets({
      weekStart,
      lastWeekStart,
      personId,
      deliverables: [expectedThisWeek, expectedLater],
      commitments: [],
      records: [],
      eventsByCaseId: {},
    });
    assert.equal(buckets.committed.some((r) => r.id === "d-expected-now"), true);
    assert.equal(buckets.backlog.some((r) => r.id === "d-expected-now"), false);
    assert.equal(buckets.backlog.some((r) => r.id === "d-expected-later"), true);
  });

  it("accepts Date createdAt from DocketFlow without throwing", () => {
    const weekStart = "2026-11-16";
    const lastWeekStart = "2026-11-09";
    const personId = "atty";
    const buckets = buildAttorneyBoardBuckets({
      weekStart,
      lastWeekStart,
      personId,
      deliverables: [],
      commitments: [],
      records: [record({ id: "c1", caseNumber: "100", attorneyId: personId })],
      eventsByCaseId: {
        c1: [
          event({
            id: "ev-date",
            date: "2026-11-18",
            title: "Deposition",
            caseId: "c1",
            createdAt: new Date("2026-11-10T15:00:00.000Z") as unknown as string,
          }),
        ],
      },
    });
    const row = buckets.committed.find((r) => r.id === "docket:ev-date");
    assert.ok(row);
    assert.equal(typeof row!.createdAt, "string");
    assert.match(row!.createdAt, /^\d{4}-\d{2}-\d{2}/);
  });

  it("keeps dismissed not-completed lit attendance on that week’s committed list", () => {
    const weekStart = "2026-11-30";
    const lastWeekStart = "2026-11-23";
    const personId = "atty";
    const notCompleted: PerformanceDeliverable = {
      ...doneLit({ id: "d-mediation-skip", completedAt: null as unknown as string }),
      deliverableType: "mediation",
      workflowStatus: "cancelled",
      completedAt: null,
      plannedDate: "2026-11-30",
      docketEventId: "ev-mediation",
      cancelReason: "Dismissed from weekly goal progress — not completed",
      notes: "Dismissed from weekly goal progress — not completed",
    };
    assert.equal(isNotCompletedBoardDismiss(notCompleted), true);
    const buckets = buildAttorneyBoardBuckets({
      weekStart,
      lastWeekStart,
      currentWeekStart: "2026-12-07",
      personId,
      deliverables: [notCompleted],
      commitments: [],
      records: [],
      eventsByCaseId: {},
    });
    assert.equal(buckets.committed.some((r) => r.id === "d-mediation-skip"), true);
    assert.equal(buckets.finished.some((r) => r.id === "d-mediation-skip"), false);
  });

  it("pins DocketFlow dismissals on committed even without a cancelled deliverable row", () => {
    const weekStart = "2026-12-07";
    const lastWeekStart = "2026-11-30";
    const personId = "atty";
    const buckets = buildAttorneyBoardBuckets({
      weekStart,
      lastWeekStart,
      currentWeekStart: weekStart,
      personId,
      deliverables: [],
      commitments: [],
      records: [record({ id: "c1555", caseNumber: "1555", attorneyId: personId })],
      eventsByCaseId: {
        c1555: [
          event({
            id: "39ef70df",
            date: "2026-12-10",
            title: "Hearing on Def MTQ - RT",
            caseId: "c1555",
            createdAt: "2026-12-01T15:00:00.000Z",
          }),
        ],
      },
      dismissedDocketEventIds: new Set(["39ef70df"]),
      dismissedAtByDocketId: new Map([["39ef70df", "2026-12-07T16:24:49.295Z"]]),
    });
    const row = buckets.committed.find((r) => r.id === "docket:39ef70df");
    assert.ok(row);
    assert.equal(row!.workflowStatus, "cancelled");
    assert.equal(isNotCompletedBoardDismiss(row!), true);
    assert.equal(row!.updatedAt, "2026-12-07T16:24:49.295Z");
    // Pinned after open/done rows.
    assert.equal(buckets.committed[buckets.committed.length - 1]?.id, "docket:39ef70df");
  });

  it("hides a calendar depo from the assigned attorney after credit moved to the covering attorney", () => {
    const weekStart = "2026-12-28";
    const personId = "travis";
    const buckets = buildAttorneyBoardBuckets({
      weekStart,
      lastWeekStart: "2026-12-21",
      currentWeekStart: weekStart,
      personId,
      deliverables: [],
      commitments: [],
      records: [record({ id: "c1570", caseNumber: "1570", attorneyId: personId })],
      eventsByCaseId: {
        c1570: [
          event({
            id: "ev-huerta",
            date: "2026-12-29",
            title: "D's Huerta's Deposition - TW",
            caseId: "c1570",
          }),
        ],
      },
      creditedAttendanceDocketIds: new Set(["ev-huerta"]),
    });
    assert.equal(buckets.committed.some((row) => row.docketEventId === "ev-huerta"), false);
  });

  it("puts a DocketFlow EH depo from a departed attorney's case on the covering attorney's board", () => {
    const weekStart = "2026-12-28";
    const users: AppUser[] = [
      {
        id: "erin",
        name: "Erin",
        email: "erin@example.test",
        role: "attorney",
        roles: ["attorney"],
        avatarInitials: "E",
        active: true,
        listed: true,
      },
      {
        id: "ryan",
        name: "Ryan Toomey",
        email: "ryan@example.test",
        role: "attorney",
        roles: ["attorney"],
        avatarInitials: "RT",
        active: true,
        listed: true,
      },
      {
        id: "travis",
        name: "Travis Witherspoon",
        email: "travis@example.test",
        role: "attorney",
        roles: ["attorney"],
        avatarInitials: "TW",
        active: false,
        listed: false,
      },
    ];
    const credit = litCreditContext(users);
    const travisCase = record({
      id: "c1318",
      caseNumber: "1318",
      attorneyId: "travis",
      settlementDate: "2026-12-29",
    });
    const eventsByCaseId = {
      c1318: [
        event({
          id: "ev-eh",
          date: "2026-12-29",
          title: "Plaintiff's Deposition Via Zoom - EH",
          caseId: "c1318",
          extraInternalContactIds: ["erin", "ryan"],
        }),
        event({
          id: "ev-tw",
          date: "2026-12-29",
          title: "D's Huerta's Deposition - TW",
          caseId: "c1318",
        }),
      ],
    };
    const shared = {
      weekStart,
      lastWeekStart: "2026-12-21",
      currentWeekStart: weekStart,
      deliverables: [],
      commitments: [],
      eventsByCaseId,
      coveringRecords: [travisCase],
      ...credit,
    };
    const erin = buildAttorneyBoardBuckets({
      ...shared,
      personId: "erin",
      records: [],
    });
    const travis = buildAttorneyBoardBuckets({
      ...shared,
      personId: "travis",
      records: [travisCase],
    });
    assert.equal(erin.committed.some((row) => row.docketEventId === "ev-eh" && row.attorneyUserId === "erin"), true);
    assert.equal(erin.committed.some((row) => row.docketEventId === "ev-tw"), false);
    assert.equal(erin.committed.some((row) => row.deliverableType === "settlement"), false);
    assert.equal(travis.committed.some((row) => row.docketEventId === "ev-eh"), false);
    assert.equal(travis.committed.some((row) => row.docketEventId === "ev-tw" && row.attorneyUserId === "travis"), true);
    assert.equal(travis.committed.some((row) => row.deliverableType === "settlement"), true);
  });
});
