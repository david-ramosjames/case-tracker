import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildAutoProgress,
  classifyLitDeliverableType,
  classifyLitEventKind,
  isAsoCalendarEvent,
  isLitigationAttendanceEvent,
} from "./auto-progress";
import { type PerformanceCommitment, type PerformanceDeliverable } from "./types";
import { type CaseRecord, type DocketFlowScheduledEvent } from "@/lib/types";

function deliverable(partial: Partial<PerformanceDeliverable> & Pick<PerformanceDeliverable, "id" | "deliverableType">): PerformanceDeliverable {
  return {
    caseId: "c1",
    caseNumber: "100",
    clientNameSnapshot: "Client",
    identityKey: partial.id,
    identityLabel: null,
    attorneyUserId: "atty",
    assigneeUserId: "para",
    identifiedAt: "2026-11-10T00:00:00.000Z",
    identifiedBy: null,
    workflowStatus: "committed",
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
    createdAt: "2026-11-10T00:00:00.000Z",
    updatedAt: "2026-11-10T00:00:00.000Z",
    ...partial,
  };
}

function commitment(deliverableId: string): PerformanceCommitment {
  return {
    id: `cm-${deliverableId}`,
    deliverableId,
    weekStart: "2026-11-10",
    committedBy: null,
    committedAt: "2026-11-10T00:00:00.000Z",
    plannedDate: null,
    outcome: "promised",
    movedToWeekStart: null,
    mondaySnapshotId: null,
    cancelReason: null,
  };
}

describe("auto-progress", () => {
  it("classifies lit event titles", () => {
    assert.equal(classifyLitDeliverableType("Plaintiff Deposition"), "deposition");
    assert.equal(classifyLitDeliverableType("Mediation"), "mediation");
    assert.equal(classifyLitDeliverableType("Jury Trial"), "hearing_trial");
    assert.ok(
      isLitigationAttendanceEvent({
        title: "Depo of Defendant",
        eventKind: "deposition",
        category: null,
        scheduleKind: "meeting",
      }),
    );
  });

  it("ignores trial deadlines and motion filings — only attendance events count", () => {
    assert.equal(
      isLitigationAttendanceEvent({
        title: "Exchange of Expert Witnesses",
        eventKind: "trial",
        category: "Litigation",
        scheduleKind: "deadline",
      }),
      false,
    );
    assert.equal(
      isLitigationAttendanceEvent({
        title: "File motions in limine",
        eventKind: "trial",
        category: "Litigation",
        scheduleKind: "meeting",
      }),
      false,
    );
    assert.equal(
      isLitigationAttendanceEvent({
        title: "Electronic Evidence Notice Deadline",
        eventKind: "trial",
        category: "Litigation",
        scheduleKind: "deadline",
      }),
      false,
    );
    // Real depos/hearings are sometimes stored as schedule_kind=deadline in DocketFlow.
    assert.equal(
      isLitigationAttendanceEvent({
        title: "Elizabeth Alejo (1363) – Deposition of Angel Oswalt - RT",
        eventKind: "other_event",
        category: "Litigation",
        scheduleKind: "deadline",
      }),
      true,
    );
    assert.equal(
      isLitigationAttendanceEvent({
        title: "Jury Trial",
        eventKind: "trial",
        category: "Litigation",
        scheduleKind: "meeting",
      }),
      true,
    );
    assert.equal(
      isLitigationAttendanceEvent({
        title: "Plaintiff Deposition",
        eventKind: "deposition",
        category: "Litigation",
        scheduleKind: "meeting",
      }),
      true,
    );
    assert.equal(
      isLitigationAttendanceEvent({
        title: "3 Days Reminder - Hearing - RT",
        eventKind: "other_event",
        category: "other",
        scheduleKind: "deadline",
      }),
      false,
    );
    // Even if mis-tagged as a meeting, reminder / announce-ready / prep must not count.
    assert.equal(
      isLitigationAttendanceEvent({
        title: "3 Days Reminder - Hearing - RT",
        eventKind: "other_event",
        category: "other",
        scheduleKind: "meeting",
      }),
      false,
    );
    assert.equal(
      isLitigationAttendanceEvent({
        title: "Announce Ready - Hearing - RT",
        eventKind: "other_event",
        category: "other",
        scheduleKind: "meeting",
      }),
      false,
    );
    assert.equal(
      isLitigationAttendanceEvent({
        title: "Mediation Prep - MT",
        eventKind: "other_event",
        category: "other",
        scheduleKind: "meeting",
      }),
      false,
    );
  });

  it("auto-completes planned settlements from case tracker dates", () => {
    const planned = deliverable({ id: "d-settle", deliverableType: "settlement" });
    const record = {
      shared: { id: "c1", caseNumber: "100", clientName: "Client", attorneyId: "atty", paralegalId: "para" },
      tracker: {
        caseStage: "Settled",
        result: { settlementDate: "2026-11-12", disburseDate: null },
        disbursements: [],
        closedAt: null,
        detectedStageSignals: [],
      },
    } as unknown as CaseRecord;

    const { autoCompletes, candidates } = buildAutoProgress({
      role: "attorney",
      personId: "atty",
      weekStart: "2026-11-10",
      records: [record],
      deliverables: [planned],
      commitments: [commitment("d-settle")],
      eventsByCaseId: {},
    });

    assert.equal(autoCompletes.length, 1);
    assert.equal(autoCompletes[0]?.deliverableId, "d-settle");
    assert.equal(candidates.filter((c) => c.kind === "settlement").length, 0);
  });

  it("does not re-queue Case Tracker disbursements already recorded as done", () => {
    const done = deliverable({
      id: "d-disb",
      deliverableType: "disbursement",
      workflowStatus: "done",
      completedAt: "2026-11-12T18:00:00.000Z",
      completionSource: "system",
    });
    const record = {
      shared: { id: "c1", caseNumber: "100", clientName: "Client", attorneyId: "atty", paralegalId: "para" },
      tracker: {
        caseStage: "Disbursed",
        result: { settlementDate: null, disburseDate: "2026-11-12" },
        disbursements: [
          { disburseDate: "2026-11-12" },
          { disburseDate: "2026-11-12" },
        ],
        closedAt: null,
        detectedStageSignals: [],
      },
    } as unknown as CaseRecord;

    const { autoCompletes, candidates } = buildAutoProgress({
      role: "attorney",
      personId: "atty",
      weekStart: "2026-11-10",
      records: [record],
      deliverables: [done],
      commitments: [],
      eventsByCaseId: {},
    });

    assert.equal(autoCompletes.length, 0);
    assert.equal(candidates.filter((c) => c.kind === "disbursement").length, 0);
  });

  it("requires verification for past-week docket lit events", () => {
    const event: DocketFlowScheduledEvent = {
      id: "ev1",
      caseId: "c1",
      title: "Mediation",
      date: "2026-11-11",
      deadlineEndDate: null,
      startDateTime: null,
      endDateTime: null,
      category: null,
      eventKind: "mediation",
      scheduleKind: "meeting",
      included: true,
      completed: false,
      calendarOrigin: "docketflow",
      createdAt: "2026-10-01T00:00:00.000Z",
    };
    const record = {
      shared: { id: "c1", caseNumber: "100", clientName: "Client", attorneyId: "atty", paralegalId: "para" },
      tracker: {
        caseStage: "Lit",
        result: { settlementDate: null, disburseDate: null },
        disbursements: [],
        closedAt: null,
        detectedStageSignals: [],
      },
    } as unknown as CaseRecord;

    const { candidates } = buildAutoProgress({
      role: "attorney",
      personId: "atty",
      weekStart: "2026-11-10",
      records: [record],
      deliverables: [],
      commitments: [],
      eventsByCaseId: { c1: [event] },
    });

    const lit = candidates.find((c) => c.kind === "lit_completed");
    assert.ok(lit);
    assert.equal(lit?.requiresVerification, true);
  });

  it("classifies ASO / DCO calendar titles separately from attendance lit", () => {
    assert.equal(
      isAsoCalendarEvent({
        title: "Agreed Scheduling Order - RT",
        eventKind: "other_event",
        category: "Litigation",
        scheduleKind: "deadline",
      }),
      true,
    );
    assert.equal(
      isAsoCalendarEvent({
        title: "ASO due",
        eventKind: "deadline",
        category: null,
        scheduleKind: "deadline",
      }),
      true,
    );
    assert.equal(
      isAsoCalendarEvent({
        title: "Docket Control Order",
        eventKind: "other_event",
        category: null,
        scheduleKind: "deadline",
      }),
      true,
    );
    assert.equal(
      isLitigationAttendanceEvent({
        title: "Agreed Scheduling Order - RT",
        eventKind: "other_event",
        category: "Litigation",
        scheduleKind: "deadline",
      }),
      false,
    );
    assert.equal(
      isAsoCalendarEvent({
        title: "3 Days Reminder - ASO",
        eventKind: "other_event",
        category: null,
        scheduleKind: "deadline",
      }),
      false,
    );
  });

  it("auto-completes planned ASO when DF ASO is created (future deadline)", () => {
    const planned = deliverable({
      id: "d-aso",
      deliverableType: "aso",
      workflowStatus: "backlog",
    });
    const event: DocketFlowScheduledEvent = {
      id: "ev-aso-sched",
      caseId: "c1",
      title: "Agreed Scheduling Order",
      date: "2026-12-15",
      deadlineEndDate: null,
      startDateTime: null,
      endDateTime: null,
      category: "Litigation",
      eventKind: "other_event",
      scheduleKind: "deadline",
      included: true,
      completed: false,
      calendarOrigin: "docketflow",
      createdAt: "2026-11-12T15:00:00.000Z",
    };
    const record = {
      shared: { id: "c1", caseNumber: "100", clientName: "Client", attorneyId: "atty", paralegalId: "para" },
      tracker: {
        caseStage: "Lit",
        result: { settlementDate: null, disburseDate: null },
        disbursements: [],
        closedAt: null,
        detectedStageSignals: [],
      },
    } as unknown as CaseRecord;

    const { autoCompletes, candidates } = buildAutoProgress({
      role: "paralegal",
      personId: "para",
      weekStart: "2026-11-10",
      records: [record],
      deliverables: [planned],
      commitments: [],
      eventsByCaseId: { c1: [event] },
    });

    assert.equal(autoCompletes.length, 1);
    assert.equal(autoCompletes[0]?.kind, "aso_scheduled");
    assert.equal(autoCompletes[0]?.deliverableId, "d-aso");
    assert.equal(candidates.some((c) => c.kind === "aso_scheduled"), false);
  });

  it("offers ASO completed confirm when DF ASO deadline falls in the week", () => {
    const event: DocketFlowScheduledEvent = {
      id: "ev-aso-done",
      caseId: "c1",
      title: "ASO - Case 1363",
      date: "2026-11-12",
      deadlineEndDate: null,
      startDateTime: null,
      endDateTime: null,
      category: "Litigation",
      eventKind: "other_event",
      scheduleKind: "deadline",
      included: true,
      completed: false,
      calendarOrigin: "docketflow",
      createdAt: "2026-10-01T15:00:00.000Z",
    };
    const record = {
      shared: { id: "c1", caseNumber: "1363", clientName: "Client", attorneyId: "atty", paralegalId: "para" },
      tracker: {
        caseStage: "Lit",
        result: { settlementDate: null, disburseDate: null },
        disbursements: [],
        closedAt: null,
        detectedStageSignals: [],
      },
    } as unknown as CaseRecord;

    const attorney = buildAutoProgress({
      role: "attorney",
      personId: "atty",
      weekStart: "2026-11-10",
      records: [record],
      deliverables: [],
      commitments: [],
      eventsByCaseId: { c1: [event] },
    });
    const asoAtty = attorney.candidates.find((c) => c.kind === "aso_completed");
    assert.ok(asoAtty);
    assert.equal(asoAtty?.requiresVerification, true);
    assert.equal(asoAtty?.deliverableType, "aso");

    const para = buildAutoProgress({
      role: "paralegal",
      personId: "para",
      weekStart: "2026-11-10",
      records: [record],
      deliverables: [],
      commitments: [],
      eventsByCaseId: { c1: [event] },
    });
    assert.ok(para.candidates.some((c) => c.kind === "aso_completed"));
    assert.equal(para.candidates.some((c) => c.kind === "aso_scheduled"), false);
  });

  it("still offers attorney attendance confirm when only Schedule Lit used the same docket id", () => {
    const event: DocketFlowScheduledEvent = {
      id: "ev-attend",
      caseId: "c1",
      title: "ACT Manager's Depo - RT",
      date: "2026-11-12",
      deadlineEndDate: null,
      startDateTime: null,
      endDateTime: null,
      category: "Litigation",
      eventKind: "deposition",
      scheduleKind: "meeting",
      included: true,
      completed: false,
      calendarOrigin: "docketflow",
      createdAt: "2026-10-01T15:00:00.000Z",
    };
    const scheduledDone = deliverable({
      id: "d-sched",
      deliverableType: "lit_event_scheduled",
      workflowStatus: "done",
      docketEventId: "ev-attend",
      completedAt: "2026-10-02T18:00:00.000Z",
    });
    const record = {
      shared: { id: "c1", caseNumber: "1320", clientName: "Client", attorneyId: "atty", paralegalId: "para" },
      tracker: {
        caseStage: "Lit",
        result: { settlementDate: null, disburseDate: null },
        disbursements: [],
        closedAt: null,
        detectedStageSignals: [],
      },
    } as unknown as CaseRecord;

    const { candidates } = buildAutoProgress({
      role: "attorney",
      personId: "atty",
      weekStart: "2026-11-10",
      records: [record],
      deliverables: [scheduledDone],
      commitments: [],
      eventsByCaseId: { c1: [event] },
    });

    const lit = candidates.find((c) => c.kind === "lit_completed" && c.docketEventId === "ev-attend");
    assert.ok(lit);
    assert.equal(lit?.requiresVerification, true);
  });

  it("skips HOLD calendar events from attorney lit confirmation signals", () => {
    const event: DocketFlowScheduledEvent = {
      id: "ev-hold",
      caseId: "c1",
      title: "HOLD — Mediation",
      date: "2026-11-12",
      deadlineEndDate: null,
      startDateTime: null,
      endDateTime: null,
      category: null,
      eventKind: "mediation",
      scheduleKind: "meeting",
      included: true,
      completed: false,
      calendarOrigin: "docketflow",
      createdAt: "2026-11-10T15:00:00.000Z",
    };
    const record = {
      shared: { id: "c1", caseNumber: "100", clientName: "Client", attorneyId: "atty", paralegalId: "para" },
      tracker: {
        caseStage: "Lit",
        result: { settlementDate: null, disburseDate: null },
        disbursements: [],
        closedAt: null,
        detectedStageSignals: [],
      },
    } as unknown as CaseRecord;

    const { candidates } = buildAutoProgress({
      role: "attorney",
      personId: "atty",
      weekStart: "2026-11-10",
      records: [record],
      deliverables: [],
      commitments: [],
      eventsByCaseId: { c1: [event] },
    });

    assert.equal(candidates.some((c) => c.kind === "lit_completed"), false);
  });

  it("auto-completes in-progress Schedule Lit Event when DF event is created this week", () => {
    const planned = deliverable({
      id: "d-sched",
      deliverableType: "lit_event_scheduled",
      workflowStatus: "backlog",
      hearingType: "deposition",
    });
    const event: DocketFlowScheduledEvent = {
      id: "ev-new",
      caseId: "c1",
      title: "Plaintiff Deposition",
      date: "2026-12-01",
      deadlineEndDate: null,
      startDateTime: null,
      endDateTime: null,
      category: null,
      eventKind: "deposition",
      scheduleKind: "meeting",
      included: true,
      completed: false,
      calendarOrigin: "docketflow",
      createdAt: "2026-11-12T15:00:00.000Z",
    };
    const record = {
      shared: { id: "c1", caseNumber: "100", clientName: "Client", attorneyId: "atty", paralegalId: "para" },
      tracker: {
        caseStage: "Lit",
        result: { settlementDate: null, disburseDate: null },
        disbursements: [],
        closedAt: null,
        detectedStageSignals: [],
      },
    } as unknown as CaseRecord;

    const { autoCompletes, candidates } = buildAutoProgress({
      role: "paralegal",
      personId: "para",
      weekStart: "2026-11-10",
      records: [record],
      deliverables: [planned],
      commitments: [],
      eventsByCaseId: { c1: [event] },
    });

    assert.equal(autoCompletes.length, 1);
    assert.equal(autoCompletes[0]?.deliverableId, "d-sched");
    assert.equal(autoCompletes[0]?.kind, "lit_scheduled");
    assert.equal(autoCompletes[0]?.docketEventId, "ev-new");
    assert.equal(candidates.filter((c) => c.kind === "lit_scheduled").length, 0);
  });

  it("matches DF Trial create to Schedule Lit Trial, not Mediation on the same case", () => {
    assert.equal(classifyLitEventKind("Trial - JZ", "trial"), "trial");
    const mediation = deliverable({
      id: "d-mediation",
      deliverableType: "lit_event_scheduled",
      workflowStatus: "committed",
      hearingType: "mediation",
      caseNumber: "1520",
      notes: "Mediation - sent 1st email [goals-import]",
    });
    const trial = deliverable({
      id: "d-trial",
      deliverableType: "lit_event_scheduled",
      workflowStatus: "committed",
      hearingType: "trial",
      caseNumber: "1520",
      notes: "Trial - sent 2nd email [goals-import]",
    });
    const event: DocketFlowScheduledEvent = {
      id: "ev-trial-jz",
      caseId: "c1",
      title: "Trial - JZ",
      date: "2027-11-15",
      deadlineEndDate: null,
      startDateTime: null,
      endDateTime: null,
      category: "Litigation",
      eventKind: "trial",
      scheduleKind: "meeting",
      included: true,
      completed: false,
      calendarOrigin: "docketflow",
      createdAt: "2026-12-02T20:17:00.000Z",
    };
    const record = {
      shared: { id: "c1", caseNumber: "1520", clientName: "Jesus Zuniga", attorneyId: "atty", paralegalId: "para" },
      tracker: {
        caseStage: "Lit",
        result: { settlementDate: null, disburseDate: null },
        disbursements: [],
        closedAt: null,
        detectedStageSignals: [],
      },
    } as unknown as CaseRecord;

    const { autoCompletes, candidates } = buildAutoProgress({
      role: "paralegal",
      personId: "para",
      weekStart: "2026-11-30",
      records: [record],
      deliverables: [mediation, trial],
      commitments: [],
      eventsByCaseId: { c1: [event] },
    });

    assert.equal(autoCompletes.length, 1);
    assert.equal(autoCompletes[0]?.deliverableId, "d-trial");
    assert.equal(autoCompletes[0]?.kind, "lit_scheduled");
    assert.equal(
      candidates.some((c) => c.kind === "lit_scheduled" && c.docketEventId === "ev-trial-jz"),
      false,
    );
  });

  it("hides candidates that were durably dismissed", () => {
    const event: DocketFlowScheduledEvent = {
      id: "ev-dismissed",
      caseId: "c1",
      title: "Mediation",
      date: "2026-12-05",
      deadlineEndDate: null,
      startDateTime: null,
      endDateTime: null,
      category: null,
      eventKind: "mediation",
      scheduleKind: "meeting",
      included: true,
      completed: false,
      calendarOrigin: "docketflow",
      createdAt: "2026-11-13T12:00:00.000Z",
    };
    const record = {
      shared: { id: "c1", caseNumber: "100", clientName: "Client", attorneyId: "atty", paralegalId: "para" },
      tracker: {
        caseStage: "Lit",
        result: { settlementDate: null, disburseDate: null },
        disbursements: [],
        closedAt: null,
        detectedStageSignals: [],
      },
    } as unknown as CaseRecord;

    const { candidates } = buildAutoProgress({
      role: "paralegal",
      personId: "para",
      weekStart: "2026-11-10",
      records: [record],
      deliverables: [],
      commitments: [],
      eventsByCaseId: { c1: [event] },
      dismissedCandidateIds: new Set(["lit-scheduled:ev-dismissed"]),
      dismissedDocketEventIds: new Set(["ev-dismissed"]),
    });

    assert.equal(candidates.filter((c) => c.kind === "lit_scheduled").length, 0);
  });

  it("does not auto-complete the same Schedule Lit item for multiple DF creates", () => {
    const planned = deliverable({
      id: "d-sched",
      deliverableType: "lit_event_scheduled",
      workflowStatus: "committed",
    });
    const makeEvent = (id: string): DocketFlowScheduledEvent => ({
      id,
      caseId: "c1",
      title: "Mediation",
      date: "2026-12-05",
      deadlineEndDate: null,
      startDateTime: null,
      endDateTime: null,
      category: null,
      eventKind: "mediation",
      scheduleKind: "meeting",
      included: true,
      completed: false,
      calendarOrigin: "docketflow",
      createdAt: "2026-11-12T15:00:00.000Z",
    });
    const record = {
      shared: { id: "c1", caseNumber: "1555", clientName: "Client", attorneyId: "atty", paralegalId: "para" },
      tracker: {
        caseStage: "Lit",
        result: { settlementDate: null, disburseDate: null },
        disbursements: [],
        closedAt: null,
        detectedStageSignals: [],
      },
    } as unknown as CaseRecord;

    const { autoCompletes, candidates } = buildAutoProgress({
      role: "paralegal",
      personId: "para",
      weekStart: "2026-11-10",
      records: [record],
      deliverables: [planned],
      commitments: [],
      eventsByCaseId: { c1: [makeEvent("ev-a"), makeEvent("ev-b"), makeEvent("ev-c")] },
    });

    assert.equal(autoCompletes.length, 1);
    assert.equal(autoCompletes[0]?.deliverableId, "d-sched");
    assert.equal(candidates.filter((c) => c.kind === "lit_scheduled").length, 2);
  });

  it("parses DocketFlow epoch-ms createdAt for scheduling credit", () => {
    const event: DocketFlowScheduledEvent = {
      id: "ev-epoch",
      caseId: "c1",
      title: "Mediation",
      date: "2026-12-05",
      deadlineEndDate: null,
      startDateTime: null,
      endDateTime: null,
      category: null,
      eventKind: "mediation",
      scheduleKind: "meeting",
      included: true,
      completed: false,
      calendarOrigin: "docketflow",
      // Raw DF bigint ms as it arrives before/alongside mapping.
      createdAt: String(Date.parse("2026-11-13T12:00:00.000Z")) as unknown as string,
    };
    const record = {
      shared: { id: "c1", caseNumber: "100", clientName: "Client", attorneyId: "atty", paralegalId: "para" },
      tracker: {
        caseStage: "Lit",
        result: { settlementDate: null, disburseDate: null },
        disbursements: [],
        closedAt: null,
        detectedStageSignals: [],
      },
    } as unknown as CaseRecord;

    const { candidates } = buildAutoProgress({
      role: "paralegal",
      personId: "para",
      weekStart: "2026-11-10",
      records: [record],
      deliverables: [],
      commitments: [],
      eventsByCaseId: { c1: [event] },
    });

    const lit = candidates.find((c) => c.kind === "lit_scheduled");
    assert.ok(lit);
    assert.equal(lit?.signalDate, "2026-11-13");
  });

  it("requires confirm for unmatched DF lit creates (no planned Schedule Lit)", () => {
    const event: DocketFlowScheduledEvent = {
      id: "ev-orphan",
      caseId: "c1",
      title: "Mediation",
      date: "2026-12-05",
      deadlineEndDate: null,
      startDateTime: null,
      endDateTime: null,
      category: null,
      eventKind: "mediation",
      scheduleKind: "meeting",
      included: true,
      completed: false,
      calendarOrigin: "docketflow",
      createdAt: "2026-11-13T12:00:00.000Z",
    };
    const record = {
      shared: { id: "c1", caseNumber: "100", clientName: "Client", attorneyId: "atty", paralegalId: "para" },
      tracker: {
        caseStage: "Lit",
        result: { settlementDate: null, disburseDate: null },
        disbursements: [],
        closedAt: null,
        detectedStageSignals: [],
      },
    } as unknown as CaseRecord;

    const { autoCompletes, candidates } = buildAutoProgress({
      role: "paralegal",
      personId: "para",
      weekStart: "2026-11-10",
      records: [record],
      deliverables: [],
      commitments: [],
      eventsByCaseId: { c1: [event] },
    });

    assert.equal(autoCompletes.length, 0);
    const lit = candidates.find((c) => c.kind === "lit_scheduled");
    assert.ok(lit);
    assert.equal(lit?.requiresVerification, true);
  });

  it("shows upcoming/drafted Slack signals without confirm, completed with confirm", () => {
    const record = {
      shared: { id: "c1", caseNumber: "1704", clientName: "Client", attorneyId: "atty", paralegalId: "para" },
      tracker: {
        caseStage: "Dmd",
        result: { settlementDate: null, disburseDate: null },
        disbursements: [],
        closedAt: null,
        detectedStageSignals: [
          {
            id: "sig-draft-demand",
            suggestedStage: "Dmd",
            excerpt: "demand drafted",
            detectedAt: "2026-11-12T12:00:00.000Z",
            confirmedAt: null,
            dismissedAt: null,
            sourceUrl: "https://slack.example/1",
            metadata: { pulse_label: "Demand — early signal", reason: "demand drafted" },
          },
          {
            id: "sig-draft-lit",
            suggestedStage: "Lit",
            excerpt: "petition drafted",
            detectedAt: "2026-11-12T12:00:00.000Z",
            confirmedAt: null,
            dismissedAt: null,
            sourceUrl: "https://slack.example/2",
            metadata: { pulse_label: "Lawsuit — early signal", reason: "petition drafted" },
          },
          {
            id: "sig-sent",
            suggestedStage: "Dmd",
            excerpt: "demand sent",
            detectedAt: "2026-11-12T15:00:00.000Z",
            confirmedAt: null,
            dismissedAt: null,
            sourceUrl: "https://slack.example/3",
            metadata: { pulse_label: "Demand — completed", reason: "demand sent" },
          },
          {
            id: "sig-efiled",
            suggestedStage: "Lit",
            excerpt: "petition efiled and citation requested",
            detectedAt: "2026-11-18T12:00:00.000Z",
            confirmedAt: null,
            dismissedAt: null,
            sourceUrl: "https://slack.example/4",
            metadata: {
              pulse_label: "Lawsuit — early signal",
              reason: "petition efiled and citation requested",
              timing: "upcoming",
            },
          },
        ],
      },
    } as unknown as CaseRecord;

    const { candidates } = buildAutoProgress({
      role: "attorney",
      personId: "atty",
      weekStart: "2026-11-10",
      records: [record],
      deliverables: [],
      commitments: [],
      eventsByCaseId: {},
    });

    const draftDemand = candidates.find((c) => c.id === "demand:sig-draft-demand");
    const draftLit = candidates.find((c) => c.id === "lawsuit:sig-draft-lit");
    const sent = candidates.find((c) => c.id === "demand:sig-sent");
    const efiled = candidates.find((c) => c.id === "lawsuit:sig-efiled");
    assert.ok(draftDemand);
    assert.equal(draftDemand?.timing, "upcoming");
    assert.equal(draftDemand?.requiresVerification, false);
    assert.equal(draftDemand?.label, "Demand — early signal");
    assert.equal(draftDemand?.evidenceExcerpt, "demand drafted");
    assert.ok(draftLit);
    assert.equal(draftLit?.timing, "upcoming");
    assert.equal(draftLit?.requiresVerification, false);
    assert.equal(draftLit?.label, "Lawsuit — early signal");
    assert.ok(sent);
    assert.equal(sent?.timing, "completed");
    assert.equal(sent?.requiresVerification, true);
    assert.ok(efiled);
    assert.equal(efiled?.timing, "completed");
    assert.equal(efiled?.requiresVerification, true);
    assert.equal(efiled?.label, "Lawsuit filed");
  });

  it("keeps unconfirmed prior-week lit signals when signalSince looks back", () => {
    const record = {
      shared: {
        id: "c1",
        caseNumber: "100",
        clientName: "Client",
        attorneyId: "atty",
        paralegalId: "para",
      },
      tracker: {
        caseStage: "Lit",
        result: { settlementDate: null, disburseDate: null },
        disbursements: [],
        closedAt: null,
        detectedStageSignals: [],
      },
    } as unknown as CaseRecord;
    const priorEvent = {
      id: "ev-prior",
      caseId: "c1",
      title: "Plaintiff Deposition",
      date: "2026-11-12",
      startDateTime: null,
      eventKind: "deposition",
      category: "Litigation",
      scheduleKind: "meeting",
      included: true,
      calendarOrigin: "manual",
      createdAt: "2026-11-10T15:00:00.000Z",
    } as unknown as DocketFlowScheduledEvent;

    const withoutLookback = buildAutoProgress({
      role: "attorney",
      personId: "atty",
      weekStart: "2026-11-17",
      records: [record],
      deliverables: [],
      commitments: [],
      eventsByCaseId: { c1: [priorEvent] },
    });
    assert.equal(
      withoutLookback.candidates.some((c) => c.id === "lit-completed:ev-prior"),
      false,
    );

    const withLookback = buildAutoProgress({
      role: "attorney",
      personId: "atty",
      weekStart: "2026-11-17",
      signalSince: "2026-11-10",
      records: [record],
      deliverables: [],
      commitments: [],
      eventsByCaseId: { c1: [priorEvent] },
    });
    assert.equal(
      withLookback.candidates.some((c) => c.id === "lit-completed:ev-prior"),
      true,
    );
  });
});
