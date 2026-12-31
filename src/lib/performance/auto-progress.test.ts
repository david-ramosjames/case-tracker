import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildAutoProgress,
  classifyLitDeliverableType,
  classifyLitEventKind,
  isAsoCalendarEvent,
  isConfirmableAutoProgress,
  isLitigationAttendanceEvent,
  wordLooksLikeDeposition,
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
    assert.equal(classifyLitDeliverableType("Depostion - Def Driver (Aurelio Olvera) -JZ"), "deposition");
    assert.equal(classifyLitDeliverableType("Depoition - Plt - Gordon"), "deposition");
    assert.equal(classifyLitDeliverableType("Mediation"), "mediation");
    assert.equal(classifyLitDeliverableType("Jury Trial"), "hearing_trial");
    assert.equal(wordLooksLikeDeposition("depostion"), true);
    assert.equal(wordLooksLikeDeposition("depoition"), true);
    assert.equal(wordLooksLikeDeposition("deposit"), false);
    assert.equal(wordLooksLikeDeposition("deponent"), false);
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
        title: "Depostion - Def Driver (Aurelio Olvera) -JZ",
        eventKind: "other_event",
        category: "other",
        scheduleKind: "meeting",
      }),
      true,
    );
    assert.equal(
      isLitigationAttendanceEvent({
        title: "Depoition - Plt - Gordon Casimir",
        eventKind: "other_event",
        category: "other",
        scheduleKind: "meeting",
      }),
      true,
    );
    assert.equal(
      isLitigationAttendanceEvent({
        title: "Depostion prep - Def Driver",
        eventKind: "other_event",
        category: "other",
        scheduleKind: "meeting",
      }),
      false,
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

  it("hides attorney attendance confirm after another attorney already received the credit", () => {
    const event: DocketFlowScheduledEvent = {
      id: "ev-covered",
      caseId: "c1",
      title: "D's Huerta's Deposition - TW",
      date: "2026-12-29",
      deadlineEndDate: null,
      startDateTime: null,
      endDateTime: null,
      category: "Litigation",
      eventKind: "deposition",
      scheduleKind: "meeting",
      included: true,
      completed: false,
      calendarOrigin: "docketflow",
      createdAt: "2026-10-23T15:00:00.000Z",
    };
    const record = {
      shared: { id: "c1", caseNumber: "1570", clientName: "Mara Hernandez", attorneyId: "travis", paralegalId: "para" },
      tracker: {
        caseStage: "Lit",
        result: { settlementDate: null, disburseDate: null },
        disbursements: [],
        closedAt: null,
        detectedStageSignals: [],
      },
    } as unknown as CaseRecord;

    const open = buildAutoProgress({
      role: "attorney",
      personId: "travis",
      weekStart: "2026-12-28",
      records: [record],
      deliverables: [],
      commitments: [],
      eventsByCaseId: { c1: [event] },
    });
    assert.ok(open.candidates.some((c) => c.docketEventId === "ev-covered"));

    const credited = buildAutoProgress({
      role: "attorney",
      personId: "travis",
      weekStart: "2026-12-28",
      records: [record],
      deliverables: [],
      commitments: [],
      eventsByCaseId: { c1: [event] },
      creditedAttendanceDocketIds: new Set(["ev-covered"]),
    });
    assert.equal(
      credited.candidates.some((c) => c.docketEventId === "ev-covered" && c.kind === "lit_completed"),
      false,
    );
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

  function paraLitEvent(id: string, title: string, date: string, createdAt: string): DocketFlowScheduledEvent {
    return {
      id,
      caseId: "c1",
      title,
      date,
      deadlineEndDate: null,
      startDateTime: null,
      endDateTime: null,
      category: null,
      eventKind: title.toLowerCase().includes("trial") ? "trial_date" : "other_event",
      scheduleKind: title.toLowerCase().includes("trial") ? "deadline" : "meeting",
      included: true,
      completed: false,
      calendarOrigin: "docketflow",
      createdAt,
    };
  }

  const paraRecord = {
    shared: { id: "c1", caseNumber: "1369", clientName: "Client", attorneyId: "atty", paralegalId: "para" },
    tracker: {
      caseStage: "Lit",
      result: { settlementDate: null, disburseDate: null },
      disbursements: [],
      closedAt: null,
      detectedStageSignals: [],
    },
  } as unknown as CaseRecord;

  it("collapses multi-day trial DF rows created together into one Confirm", () => {
    const created = "2026-11-19T15:00:00.000Z";
    const events = [
      paraLitEvent("t1", "Trial - MT", "2027-12-13", created),
      paraLitEvent("t2", "Trial - MT", "2027-12-14", created),
      paraLitEvent("t3", "Trial - MT", "2027-12-15", created),
      paraLitEvent("t4", "Trial - MT", "2027-12-16", created),
    ];
    const run = (deliverables: PerformanceDeliverable[]) =>
      buildAutoProgress({
        role: "paralegal",
        personId: "para",
        weekStart: "2026-11-16",
        records: [paraRecord],
        deliverables,
        commitments: [],
        eventsByCaseId: { c1: events },
      }).candidates.filter((c) => c.kind === "lit_scheduled");

    const rows = run([]);
    assert.equal(rows.length, 1);
    assert.equal(rows[0]?.requiresVerification, true);
    assert.equal(rows[0]?.docketEventId, "t1");

    // Confirming one day resolves the whole group.
    const confirmed = deliverable({
      id: "d-done",
      deliverableType: "lit_event_scheduled",
      workflowStatus: "done",
      docketEventId: "t2",
      completedAt: "2026-11-19T18:00:00.000Z",
    });
    assert.equal(run([confirmed]).length, 0);
  });

  it("counts a multi-day trial once even when its day rows were created on different days", () => {
    const events = [
      paraLitEvent("t1", "Trial - MT", "2027-12-13", "2026-11-17T15:00:00.000Z"),
      paraLitEvent("t2", "Trial - MT", "2027-12-14", "2026-11-19T15:00:00.000Z"),
      paraLitEvent("t3", "Trial - MT", "2027-12-15", "2026-11-19T15:00:00.000Z"),
    ];
    const rows = buildAutoProgress({
      role: "paralegal",
      personId: "para",
      weekStart: "2026-11-16",
      records: [paraRecord],
      deliverables: [],
      commitments: [],
      eventsByCaseId: { c1: events },
    }).candidates.filter((c) => c.kind === "lit_scheduled");
    assert.equal(rows.length, 1);
  });

  it("collapses a multi-day trial to one attorney Confirm", () => {
    const events = [
      paraLitEvent("t1", "Trial - MT", "2026-11-19", "2026-09-01T15:00:00.000Z"),
      paraLitEvent("t2", "Trial - MT", "2026-11-20", "2026-09-01T15:00:00.000Z"),
      paraLitEvent("t3", "Trial - MT", "2026-11-23", "2026-09-01T15:00:00.000Z"),
    ];
    const rows = buildAutoProgress({
      role: "attorney",
      personId: "atty",
      weekStart: "2026-11-16",
      signalSince: "2026-11-16",
      records: [paraRecord],
      deliverables: [],
      commitments: [],
      eventsByCaseId: { c1: events },
    }).candidates.filter((c) => c.kind === "lit_completed");
    assert.equal(rows.length, 1);
  });

  it("shows Scheduled on both lists but Completed only on the attorney's list", () => {
    // Created this week (scheduled) and happened this week (completed).
    const event = paraLitEvent("m1", "Mediation - MT", "2026-11-19", "2026-11-17T15:00:00.000Z");
    const run = (role: "attorney" | "paralegal", deliverables: PerformanceDeliverable[] = []) =>
      buildAutoProgress({
        role,
        personId: role === "attorney" ? "atty" : "para",
        weekStart: "2026-11-16",
        records: [paraRecord],
        deliverables,
        commitments: [],
        eventsByCaseId: { c1: [event] },
      }).candidates;

    const atty = run("attorney");
    const para = run("paralegal");
    assert.equal(atty.filter((c) => c.kind === "lit_scheduled").length, 1);
    assert.equal(atty.filter((c) => c.kind === "lit_completed").length, 1);
    assert.equal(para.filter((c) => c.kind === "lit_scheduled").length, 1);
    assert.equal(para.filter((c) => c.kind === "lit_completed").length, 0);

    // Confirming "scheduled" (shared deliverable) hides it for both; completed stays pending.
    const scheduledDone = deliverable({
      id: "d-sched-done",
      deliverableType: "lit_event_scheduled",
      workflowStatus: "done",
      docketEventId: "m1",
      completedAt: "2026-11-17T18:00:00.000Z",
    });
    for (const role of ["attorney", "paralegal"] as const) {
      const rows = run(role, [scheduledDone]);
      assert.equal(rows.filter((c) => c.kind === "lit_scheduled").length, 0);
    }
    assert.equal(run("attorney", [scheduledDone]).filter((c) => c.kind === "lit_completed").length, 1);

    // Confirming "completed" must not hide the scheduled credit.
    const completedDone = deliverable({
      id: "d-comp-done",
      deliverableType: "mediation",
      workflowStatus: "done",
      docketEventId: "m1",
      completedAt: "2026-11-19T18:00:00.000Z",
    });
    for (const role of ["attorney", "paralegal"] as const) {
      const rows = run(role, [completedDone]);
      assert.equal(rows.filter((c) => c.kind === "lit_scheduled").length, 1);
      assert.equal(rows.filter((c) => c.kind === "lit_completed").length, 0);
    }
  });

  it("does not treat 'Complete mediation' deadlines as lit events", () => {
    const deadline: DocketFlowScheduledEvent = {
      id: "cm1",
      caseId: "c1",
      title: "Complete mediation",
      date: "2026-11-13",
      deadlineEndDate: null,
      startDateTime: null,
      endDateTime: null,
      category: null,
      eventKind: "mediation_completion",
      scheduleKind: "deadline",
      included: true,
      completed: false,
      calendarOrigin: "docketflow",
      createdAt: "2026-11-01T15:00:00.000Z",
    };
    assert.equal(isLitigationAttendanceEvent(deadline), false);
    for (const role of ["attorney", "paralegal"] as const) {
      const { candidates } = buildAutoProgress({
        role,
        personId: role === "attorney" ? "atty" : "para",
        weekStart: "2026-11-09",
        signalSince: "2026-11-09",
        records: [paraRecord],
        deliverables: [],
        commitments: [],
        eventsByCaseId: { c1: [deadline] },
      });
      assert.equal(candidates.filter((c) => c.kind === "lit_completed" || c.kind === "lit_scheduled").length, 0);
    }
  });

  it("does not re-offer a Disengaged confirm once that closure is already confirmed", () => {
    const disengagedRecord = {
      shared: { id: "c9", caseNumber: "1664", clientName: "Client", attorneyId: "atty", paralegalId: "para" },
      tracker: {
        caseStage: "Disengaged",
        result: { settlementDate: null, disburseDate: null },
        disbursements: [],
        closedAt: "2026-10-09",
        detectedStageSignals: [],
      },
    } as unknown as CaseRecord;
    const base = {
      role: "attorney" as const,
      personId: "atty",
      weekStart: "2026-11-30",
      signalSince: "2026-10-05",
      records: [disengagedRecord],
      commitments: [],
      eventsByCaseId: {},
    };
    const open = buildAutoProgress({ ...base, deliverables: [] });
    assert.equal(open.candidates.filter((c) => c.kind === "disengagement").length, 1);

    const confirmed = deliverable({
      id: "d-diseng",
      deliverableType: "disengagement",
      workflowStatus: "done",
      caseNumber: "1664",
      completedAt: "2026-10-09T18:00:00.000Z",
    });
    const after = buildAutoProgress({ ...base, deliverables: [confirmed] });
    assert.equal(after.candidates.filter((c) => c.kind === "disengagement").length, 0);

    // A new closure after the confirmed one is offered again.
    const reclosed = { ...disengagedRecord, tracker: { ...disengagedRecord.tracker, closedAt: "2026-11-20" } } as CaseRecord;
    const again = buildAutoProgress({ ...base, records: [reclosed], deliverables: [confirmed] });
    assert.equal(again.candidates.filter((c) => c.kind === "disengagement").length, 1);
  });

  it("shows pre-trial conferences as dismiss-only rows for both roles", () => {
    assert.equal(
      isLitigationAttendanceEvent({
        title: "Pre-Trial Conference",
        eventKind: "pretrial_conference",
        category: null,
        scheduleKind: "meeting",
      }),
      false,
    );
    for (const role of ["attorney", "paralegal"] as const) {
      const event = paraLitEvent("p1", "Pre-Trial Conference", "2026-11-19", "2026-11-17T15:00:00.000Z");
      const { candidates, autoCompletes } = buildAutoProgress({
        role,
        personId: role === "attorney" ? "atty" : "para",
        weekStart: "2026-11-16",
        records: [paraRecord],
        deliverables: [],
        commitments: [],
        eventsByCaseId: { c1: [event] },
      });
      const rows = candidates.filter((c) => c.docketEventId === "p1");
      assert.equal(rows.length, 1);
      assert.equal(isConfirmableAutoProgress(rows[0]!), false);
      assert.equal(autoCompletes.length, 0);
    }
  });

  it("dates a HOLD event edited to a real event by the edit day", () => {
    const event = paraLitEvent(
      "hold-released",
      "Mediation Half day - MT",
      "2027-02-19",
      "2026-12-01T15:00:00.000Z",
    );
    const planned = deliverable({
      id: "plan-med",
      deliverableType: "lit_event_scheduled",
      hearingType: "mediation",
      notes: "Set Mediation",
      workflowStatus: "committed",
    });
    const { autoCompletes } = buildAutoProgress({
      role: "paralegal",
      personId: "para",
      weekStart: "2026-12-07",
      records: [paraRecord],
      deliverables: [planned],
      commitments: [commitment("plan-med")],
      eventsByCaseId: { c1: [event] },
      holdReleaseDayByEventId: { "hold-released": "2026-12-10" },
    });
    const match = autoCompletes.find((row) => row.deliverableId === "plan-med");
    assert.equal(match?.completedAt, "2026-12-10T18:00:00.000Z");
  });

  it("prompts again after a dismissed HOLD is edited into a real deposition", () => {
    const event = {
      ...paraLitEvent(
        "ev-dreiss",
        "Dr. Dreiss Deposition - RT",
        "2027-02-05",
        "2026-12-09T18:54:20.000Z",
      ),
      updatedAt: "2026-12-11T21:12:17.000Z",
    };
    const dismissedHold = deliverable({
      id: "hold-dismiss",
      deliverableType: "lit_event_scheduled",
      workflowStatus: "cancelled",
      docketEventId: "ev-dreiss",
      documentLabel: "HOLD - Dr. Dreiss Deposition - RT",
      identityLabel: "HOLD - Dr. Dreiss Deposition - RT",
      notes: "Dismissed early signal from weekly goal progress",
      cancelReason: "Dismissed early signal from weekly goal progress",
    });
    const { candidates } = buildAutoProgress({
      role: "paralegal",
      personId: "para",
      weekStart: "2026-12-21",
      signalSince: "2026-10-26",
      records: [paraRecord],
      deliverables: [dismissedHold],
      commitments: [],
      eventsByCaseId: { c1: [event] },
      dismissedCandidateIds: new Set(["lit-scheduled:ev-dreiss"]),
      dismissedDocketEventIds: new Set(["ev-dreiss"]),
    });
    const row = candidates.find((c) => c.docketEventId === "ev-dreiss");
    assert.ok(row);
    assert.equal(isConfirmableAutoProgress(row!), true);
    assert.equal(row?.signalDate, "2026-12-11");
  });

  it("keeps a dismissed real deposition hidden after a later title edit", () => {
    const event = paraLitEvent(
      "ev-real",
      "Dr. Dreiss Deposition - RT",
      "2027-02-05",
      "2026-12-09T18:54:20.000Z",
    );
    const dismissed = deliverable({
      id: "real-dismiss",
      deliverableType: "lit_event_scheduled",
      workflowStatus: "cancelled",
      docketEventId: "ev-real",
      documentLabel: "Dr. Dreiss Deposition - RT",
      identityLabel: "Dr. Dreiss Deposition - RT",
      cancelReason: "Dismissed from weekly goal progress — not completed",
    });
    const { candidates } = buildAutoProgress({
      role: "paralegal",
      personId: "para",
      weekStart: "2026-12-07",
      signalSince: "2026-12-07",
      records: [paraRecord],
      deliverables: [dismissed],
      commitments: [],
      eventsByCaseId: { c1: [event] },
      dismissedDocketEventIds: new Set(["ev-real"]),
    });
    assert.equal(candidates.filter((c) => c.docketEventId === "ev-real").length, 0);
  });

  it("counts a misspelled deposition against the open defendant depo plan", () => {
    const planned = deliverable({
      id: "d-olvera",
      deliverableType: "lit_event_scheduled",
      workflowStatus: "backlog",
      hearingType: "deposition",
      documentLabel: "Depo - D AURELIO OLVERA",
      identityLabel: "deposition · Depo - D AURELIO OLVERA",
      notes: "Depo - D AURELIO OLVERA [goals-import]",
      caseNumber: "1582",
      caseId: "c1",
    });
    const event = paraLitEvent(
      "ev-olvera",
      "Depostion - Def Driver (Aurelio Olvera) -JZ",
      "2027-02-02",
      "2026-12-24T22:01:11.202Z",
    );
    const { autoCompletes, candidates } = buildAutoProgress({
      role: "paralegal",
      personId: "para",
      weekStart: "2026-12-21",
      signalSince: "2026-12-21",
      records: [paraRecord],
      deliverables: [planned],
      commitments: [],
      eventsByCaseId: { c1: [event] },
    });
    assert.equal(autoCompletes.length, 1);
    assert.equal(autoCompletes[0]?.deliverableId, "d-olvera");
    assert.equal(autoCompletes[0]?.docketEventId, "ev-olvera");
    assert.equal(candidates.some((c) => c.docketEventId === "ev-olvera"), false);
  });

  it("shows HOLD DF rows as one non-confirmable early signal", () => {
    const created = "2026-12-04T15:00:00.000Z";
    const events = [
      paraLitEvent("h1", "HOLD-  Mediation Half day - MT", "2027-02-19", created),
      paraLitEvent("h2", "HOLD-  Mediation Half day - MT", "2027-03-12", created),
      paraLitEvent("h3", "HOLD-  Mediation Half day - MT", "2027-03-23", created),
      paraLitEvent("h4", "HOLD-  Mediation Half day - MT", "2027-03-30", created),
    ];
    const { candidates, autoCompletes } = buildAutoProgress({
      role: "paralegal",
      personId: "para",
      weekStart: "2026-11-30",
      records: [paraRecord],
      deliverables: [],
      commitments: [],
      eventsByCaseId: { c1: events },
    });
    const rows = candidates.filter((c) => c.kind === "lit_scheduled");
    assert.equal(rows.length, 1);
    assert.equal(rows[0]?.timing, "upcoming");
    assert.equal(isConfirmableAutoProgress(rows[0]!), false);
    assert.equal(autoCompletes.length, 0);
  });

  it("does not complete a defendant depo plan row from a plaintiff deposition", () => {
    const defendantsDepo = deliverable({
      id: "d-defendant",
      deliverableType: "lit_event_scheduled",
      workflowStatus: "committed",
      hearingType: "deposition",
      documentLabel: "Defendant",
      notes: "D's Depo [goals-import]",
      identityLabel: "deposition · Defendant",
    });
    const { autoCompletes, candidates } = buildAutoProgress({
      role: "paralegal",
      personId: "para",
      weekStart: "2026-12-07",
      signalSince: "2026-12-07",
      records: [paraRecord],
      deliverables: [defendantsDepo],
      commitments: [],
      eventsByCaseId: {
        c1: [
          paraLitEvent(
            "ev-p",
            "Sarah McCaskill 1362 - P- Deposition EH",
            "2027-02-12",
            "2026-12-11T15:50:00.000Z",
          ),
          paraLitEvent(
            "ev-d",
            "Sarah McCaskill 1362 - D- Deposition EH",
            "2027-02-12",
            "2026-12-11T15:51:00.000Z",
          ),
        ],
      },
    });
    assert.equal(autoCompletes.length, 1);
    assert.equal(autoCompletes[0]?.deliverableId, "d-defendant");
    assert.equal(autoCompletes[0]?.docketEventId, "ev-d");
    assert.equal(
      candidates.some((candidate) => candidate.docketEventId === "ev-p" && candidate.kind === "lit_scheduled"),
      true,
    );
  });

  it("matches abbreviated DF depo titles to the open plan rows", () => {
    const insured = deliverable({
      id: "d-insured",
      deliverableType: "lit_event_scheduled",
      workflowStatus: "committed",
      hearingType: "deposition",
      notes: "D Insured Depo [goals-import]",
      identityLabel: "deposition · D Insured Depo",
    });
    const plaintiff = deliverable({
      id: "d-plaintiff",
      deliverableType: "lit_event_scheduled",
      workflowStatus: "committed",
      hearingType: "deposition",
      notes: "Plaintiff depo",
      identityLabel: "Deposition · Plaintiff",
    });
    const driverDone = deliverable({
      id: "d-driver",
      deliverableType: "lit_event_scheduled",
      workflowStatus: "done",
      hearingType: "deposition",
      notes: "D Driver Depo [goals-import]",
      docketEventId: "ev-driver",
      completedAt: "2026-12-11T18:00:00.000Z",
    });
    const standalonePlaintiff = deliverable({
      id: "d-standalone-p",
      deliverableType: "lit_event_scheduled",
      workflowStatus: "done",
      notes: "DocketFlow deposition created — confirm to count as scheduled (no matching deposition plan",
      docketEventId: "ev-plaintiff",
      completedAt: "2026-12-11T18:00:00.000Z",
      identityLabel: "Deposition  - P- Ronnair Dixon 2nd EH",
    });
    const standaloneOwner = deliverable({
      id: "d-standalone-owner",
      deliverableType: "lit_event_scheduled",
      workflowStatus: "done",
      notes: "DocketFlow deposition created — confirm to count as scheduled (no matching deposition plan",
      docketEventId: "ev-owner",
      completedAt: "2026-12-11T18:00:00.000Z",
      identityLabel: "Deposition - Def Owner (Kalyx Patterson) - Ronnair Dixon 2nd EH",
    });
    const created = "2026-12-11T16:12:00.000Z";
    const { autoCompletes } = buildAutoProgress({
      role: "paralegal",
      personId: "para",
      weekStart: "2026-12-07",
      signalSince: "2026-12-07",
      records: [paraRecord],
      deliverables: [insured, plaintiff, driverDone, standalonePlaintiff, standaloneOwner],
      commitments: [],
      eventsByCaseId: {
        c1: [
          paraLitEvent("ev-driver", "Deposition - Def Driver (Ashley Patterson) - Ronnair Dixon 2nd EH", "2027-02-09", "2026-12-11T16:10:00.000Z"),
          paraLitEvent("ev-owner", "Deposition - Def Owner (Kalyx Patterson) - Ronnair Dixon 2nd EH", "2027-02-10", created),
          paraLitEvent("ev-plaintiff", "Deposition  - P- Ronnair Dixon 2nd EH", "2027-02-10", "2026-12-11T16:15:00.000Z"),
        ],
      },
    });
    const byPlan = new Map(autoCompletes.map((a) => [a.deliverableId, a]));
    assert.equal(byPlan.get("d-plaintiff")?.docketEventId, "ev-plaintiff");
    assert.equal(byPlan.get("d-plaintiff")?.replaceDeliverableId, "d-standalone-p");
    assert.equal(byPlan.get("d-insured")?.docketEventId, "ev-owner");
    assert.equal(byPlan.get("d-insured")?.replaceDeliverableId, "d-standalone-owner");
    assert.equal(autoCompletes.some((a) => a.deliverableId === "d-driver"), false);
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

  it("does not auto-complete the first open deposition when multiple depos share a case", () => {
    const early = deliverable({
      id: "d-early",
      deliverableType: "lit_event_scheduled",
      workflowStatus: "committed",
      hearingType: "deposition",
      caseNumber: "1108",
      caseId: "c-1108",
      documentLabel: "Depo - Brent Earlys - subpoena",
      notes: "Depo - Brent Earlys - subpoena - New Deadline provided of 12/02 to respond [goals-import]",
    });
    const bonner = deliverable({
      id: "d-bonner",
      deliverableType: "lit_event_scheduled",
      workflowStatus: "committed",
      hearingType: "deposition",
      caseNumber: "1108",
      caseId: "c-1108",
      documentLabel: "Depo of Daniel Bonner",
      notes: "Depo of Daniel Bonner [goals-import]",
    });
    const event: DocketFlowScheduledEvent = {
      id: "ev-ps-depo",
      caseId: "c-1108",
      title: "P's Deposition (via Zoom) - RT",
      date: "2026-12-15",
      deadlineEndDate: null,
      startDateTime: null,
      endDateTime: null,
      category: "Litigation",
      eventKind: "other_event",
      scheduleKind: "meeting",
      included: true,
      completed: false,
      calendarOrigin: "docketflow",
      createdAt: "2026-12-03T22:00:00.000Z",
    };
    const record = {
      shared: {
        id: "c-1108",
        caseNumber: "1108",
        clientName: "Daysha Russell",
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

    const { autoCompletes, candidates } = buildAutoProgress({
      role: "paralegal",
      personId: "para",
      weekStart: "2026-11-30",
      records: [record],
      deliverables: [early, bonner],
      commitments: [],
      eventsByCaseId: { "c-1108": [event] },
    });

    assert.equal(autoCompletes.length, 0);
    assert.equal(
      candidates.some((c) => c.kind === "lit_scheduled" && c.docketEventId === "ev-ps-depo"),
      true,
    );
  });

  it("auto-completes the deposition whose plan title matches the DF event", () => {
    const early = deliverable({
      id: "d-early",
      deliverableType: "lit_event_scheduled",
      workflowStatus: "committed",
      hearingType: "deposition",
      caseNumber: "1108",
      caseId: "c-1108",
      documentLabel: "Depo - Brent Earlys",
      notes: "Depo - Brent Earlys [goals-import]",
    });
    const mora = deliverable({
      id: "d-mora",
      deliverableType: "lit_event_scheduled",
      workflowStatus: "committed",
      hearingType: "deposition",
      caseNumber: "1108",
      caseId: "c-1108",
      documentLabel: "Juan Mora Depo",
      notes: "Juan Mora Depo [goals-import]",
    });
    const event: DocketFlowScheduledEvent = {
      id: "ev-mora",
      caseId: "c-1108",
      title: "Depo of Juan Mora - RT",
      date: "2026-12-20",
      deadlineEndDate: null,
      startDateTime: null,
      endDateTime: null,
      category: "Litigation",
      eventKind: "other_event",
      scheduleKind: "meeting",
      included: true,
      completed: false,
      calendarOrigin: "docketflow",
      createdAt: "2026-12-07T18:00:00.000Z",
    };
    const record = {
      shared: {
        id: "c-1108",
        caseNumber: "1108",
        clientName: "Daysha Russell",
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

    const { autoCompletes, candidates } = buildAutoProgress({
      role: "paralegal",
      personId: "para",
      weekStart: "2026-12-07",
      records: [record],
      deliverables: [early, mora],
      commitments: [],
      eventsByCaseId: { "c-1108": [event] },
    });

    assert.equal(autoCompletes.length, 1);
    assert.equal(autoCompletes[0]?.deliverableId, "d-mora");
    assert.equal(
      candidates.some((c) => c.kind === "lit_scheduled" && c.docketEventId === "ev-mora"),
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

  it("counts same-title DF creates on the same day once (one auto-complete, no extra Confirm rows)", () => {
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
    assert.equal(candidates.filter((c) => c.kind === "lit_scheduled").length, 0);
  });

  it("does not re-offer a scheduling already credited by an imported done row linked to a different event", () => {
    const makeEvent = (id: string, title: string, eventKind: string, createdAt: string): DocketFlowScheduledEvent => ({
      id,
      caseId: "c1",
      title,
      date: "2026-12-22",
      deadlineEndDate: null,
      startDateTime: null,
      endDateTime: null,
      category: null,
      eventKind,
      scheduleKind: "meeting",
      included: true,
      completed: false,
      calendarOrigin: "docketflow",
      createdAt,
    });
    // Sheet-imported "Mediation" credit was linked to the Deposition DF event by mistake.
    const importedMediation = deliverable({
      id: "d-import-med",
      deliverableType: "lit_event_scheduled",
      workflowStatus: "done",
      hearingType: "mediation",
      docketEventId: "ev-depo",
      completedAt: "2026-11-30T18:00:00.000Z",
    });
    const record = {
      shared: { id: "c1", caseNumber: "1431", clientName: "Client", attorneyId: "atty", paralegalId: "para" },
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
      weekStart: "2026-11-30",
      records: [record],
      deliverables: [importedMediation],
      commitments: [],
      eventsByCaseId: {
        c1: [
          makeEvent("ev-depo", "Deposition of P's - JZ", "other_event", "2026-12-01T16:00:00.000Z"),
          makeEvent("ev-med", "Mediation with Nadia Bettac via zoom - JZ", "mediation_session", "2026-12-05T01:00:00.000Z"),
        ],
      },
    });

    const scheduled = candidates.filter((c) => c.kind === "lit_scheduled");
    // The mediation is already credited; only the deposition (a different event) is still offered.
    assert.equal(scheduled.some((c) => c.docketEventId === "ev-med"), false);
  });

  it("auto-completes a later mediation when the earlier credit's calendar event is gone", () => {
    const importedMediation = deliverable({
      id: "d-import-med-1813",
      caseNumber: "1813",
      deliverableType: "lit_event_scheduled",
      workflowStatus: "done",
      hearingType: "mediation",
      docketEventId: "ev-deleted-med",
      completedAt: "2026-12-02T18:00:00.000Z",
      notes: "[goals-import]",
    });
    const planned = deliverable({
      id: "d-set-mediation",
      caseNumber: "1813",
      deliverableType: "lit_event_scheduled",
      workflowStatus: "backlog",
      hearingType: "mediation",
      notes: "Set Mediation",
    });
    const event: DocketFlowScheduledEvent = {
      id: "ev-med-dec4",
      caseId: "c1",
      title: "Mediation (Half Day) - MT",
      date: "2027-03-12",
      deadlineEndDate: null,
      startDateTime: null,
      endDateTime: null,
      category: "other",
      eventKind: "other_event",
      scheduleKind: "meeting",
      included: true,
      completed: false,
      calendarOrigin: "docketflow",
      createdAt: "2026-12-04T22:14:19.228Z",
    };
    const record = {
      shared: { id: "c1", caseNumber: "1813", clientName: "Jorge Roas", attorneyId: "atty", paralegalId: "para" },
      tracker: {
        caseStage: "Lit",
        result: { settlementDate: null, disburseDate: null },
        disbursements: [],
        closedAt: null,
        detectedStageSignals: [],
      },
    } as unknown as CaseRecord;

    const { autoCompletes } = buildAutoProgress({
      role: "paralegal",
      personId: "para",
      weekStart: "2026-12-14",
      signalSince: "2026-10-19",
      records: [record],
      deliverables: [importedMediation, planned],
      commitments: [],
      eventsByCaseId: { c1: [event] },
    });

    assert.equal(autoCompletes.length, 1);
    assert.equal(autoCompletes[0]?.deliverableId, "d-set-mediation");
    assert.equal(autoCompletes[0]?.docketEventId, "ev-med-dec4");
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

describe("live case work", () => {
  function run(signals: object[]) {
    const record = {
      shared: { id: "c1", caseNumber: "17", clientName: "Client", attorneyId: "atty", paralegalId: "para" },
      tracker: { caseStage: "Lit", result: {}, disbursements: [], detectedStageSignals: signals },
    } as unknown as CaseRecord;
    return buildAutoProgress({ role: "attorney", personId: "atty", weekStart: "2026-12-14",
      records: [record], deliverables: [], commitments: [], eventsByCaseId: {} });
  }
  const base = { id: "live", detectedAt: "2026-12-15T01:00:00Z", suggestedStage: "Lit" };
  const meta = { pulse_event: "source", timing: "completed", signal_day: "2026-12-14" };
  it("offers only discovery credit, on the Chicago work day, and waits for confirmation", () => {
    const signal = { ...base, excerpt: "Discovery responses eserved", metadata: { ...meta, performance_deliverable: "discovery_responses" } };
    const { candidates, autoCompletes } = run([signal]);
    assert.equal(autoCompletes.length, 0);
    assert.deepEqual(candidates.map(c => [c.kind, c.requiresVerification, c.signalDate]), [["discovery_responses", true, "2026-12-14"]]);
    assert.equal(run([{ ...signal, confirmedAt: base.detectedAt }]).candidates.length, 0);
  });
  it("hides disclosure prompts from both sources even with generic response metadata", () => {
    const signals = [
      "Served P's Initial Disclosures + RJL000001-RJL000014 to OC",
      "Served disclosures",
      "Served P's IDs + RJL000001-RJL000005",
      "served p's, disclosures eserved",
      "disclosures",
      "Added an estimate and affidavit to the packet",
    ].map((excerpt, i) => ({
      ...base, id: String(i), source: "pulse", excerpt,
      metadata: { performance_deliverable: "discovery_responses",
        ...(i < 3 ? { ...meta, pulse_label: "Discovery responses" }
          : { recap_key: String(i), pulse_label: "Litigation · Disclosure", reason: "disclosures" }) },
    }));
    assert.deepEqual(run(signals), { candidates: [], autoCompletes: [] });
    const mixed = { ...signals[0], id: "mixed", excerpt: "Served disclosures and responses to interrogatories" };
    assert.deepEqual(run([...signals, mixed]).candidates.map(c => c.kind), ["discovery_responses"]);
  });

  it("never credits service as a filing or a draft as completed", () => {
    const draft = { ...base, id: "draft", excerpt: "Sent draft petition for review", metadata: { ...meta, timing: "upcoming" } };
    const { candidates } = run([draft, { ...base, excerpt: "Citation issued", metadata: { ...meta, stage_only: true } }]);
    assert.equal(candidates.length, 1);
    assert.equal(isConfirmableAutoProgress(candidates[0]), false);
    const sent = { ...base, excerpt: "Petition filed", metadata: meta };
    assert.deepEqual(run([draft, sent]).candidates.map(c => c.stageSuggestionId), ["live"]);
    assert.equal(run([{ ...sent, dismissedAt: base.detectedAt }]).candidates.length, 0);
  });
});

describe("covering attorney lit progress", () => {
  const credit = {
    departedAttorneyIds: new Set(["travis"]),
    departedInitials: new Set(["TW"]),
    currentAttorneyIdsByInitials: new Map([
      ["EH", "erin"],
      ["RT", "ryan"],
    ]),
    currentAttorneyIds: new Set(["erin", "ryan"]),
  };
  const travisCase = {
    shared: {
      id: "c1318",
      caseNumber: "1318",
      clientName: "Client",
      attorneyId: "travis",
      paralegalId: "para",
    },
    tracker: {
      caseStage: "Lit",
      result: { settlementDate: "2026-12-29", disburseDate: null },
      disbursements: [],
      closedAt: null,
      detectedStageSignals: [],
    },
  } as unknown as CaseRecord;
  const ehEvent: DocketFlowScheduledEvent = {
    id: "ev-eh",
    caseId: "c1318",
    title: "Plaintiff's Deposition Via Zoom - EH",
    date: "2026-12-29",
    deadlineEndDate: null,
    startDateTime: null,
    endDateTime: null,
    category: "Litigation",
    eventKind: "deposition",
    scheduleKind: "meeting",
    included: true,
    completed: false,
    calendarOrigin: "docketflow",
    createdAt: "2026-12-20T12:00:00.000Z",
    extraInternalContactIds: ["erin", "ryan"],
  };
  const twEvent: DocketFlowScheduledEvent = {
    ...ehEvent,
    id: "ev-tw",
    title: "D's Huerta's Deposition - TW",
    extraInternalContactIds: ["ryan"],
  };

  it("offers a covering EH depo on the covering attorney's own weekly progress", () => {
    const erin = buildAutoProgress({
      role: "attorney",
      personId: "erin",
      weekStart: "2026-12-28",
      records: [],
      coveringRecords: [travisCase],
      deliverables: [],
      commitments: [],
      eventsByCaseId: { c1318: [ehEvent, twEvent] },
      ...credit,
    });
    const travis = buildAutoProgress({
      role: "attorney",
      personId: "travis",
      weekStart: "2026-12-28",
      records: [travisCase],
      coveringRecords: [travisCase],
      deliverables: [],
      commitments: [],
      eventsByCaseId: { c1318: [ehEvent, twEvent] },
      ...credit,
    });
    const coveringConfirm = erin.candidates.find((c) => c.docketEventId === "ev-eh");
    assert.ok(coveringConfirm);
    assert.equal(coveringConfirm?.attorneyUserId, "erin");
    assert.equal(erin.candidates.some((c) => c.docketEventId === "ev-tw"), false);
    assert.equal(erin.candidates.some((c) => c.kind === "settlement"), false);
    assert.equal(travis.candidates.some((c) => c.docketEventId === "ev-eh"), false);
    assert.equal(travis.candidates.some((c) => c.docketEventId === "ev-tw"), true);
    assert.equal(travis.candidates.some((c) => c.kind === "settlement"), true);
  });
});
