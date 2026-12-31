import {
  classifyLitDeliverableType,
  groupLitEventsPerEvent,
  isLitigationAttendanceEvent,
} from "@/lib/performance/auto-progress";
import {
  deliverableLooksLikeHold,
  releasedHoldDocketEventIds,
  titleLooksLikeHold,
  withoutReleasedHoldDismissals,
} from "@/lib/performance/hold-events";
import {
  type PerformanceCommitment,
  type PerformanceDeliverable,
  type PerformanceDeliverableType,
} from "@/lib/performance/types";
import {
  asDateText,
  asYmdPrefix,
  isDateInWeek,
  shiftWeekStart,
  weekEndFromStart,
} from "@/lib/performance/weeks";
import { coerceDisbursementPlan } from "@/lib/results-workflow-ui";
import { coveringAttorneyForLitEvent } from "@/lib/performance/lit-event-credit";
import { type CaseRecord, type DocketFlowScheduledEvent } from "@/lib/types";

const LIT_COMPLETED_TYPES: PerformanceDeliverableType[] = [
  "deposition",
  "mediation",
  "hearing",
  "hearing_trial",
];

/** Settlements / disbursements + completed lit event types — attorney Output board only. */
export function isAttorneyOnlyBoardType(type: PerformanceDeliverableType) {
  return type === "settlement" || type === "disbursement" || LIT_COMPLETED_TYPES.includes(type);
}

/** Dismissed as not completed / removed — still shown on the week board (pinned). */
export function isNotCompletedBoardDismiss(
  d: Pick<PerformanceDeliverable, "workflowStatus" | "cancelReason" | "notes">,
) {
  if (d.workflowStatus !== "cancelled") return false;
  const reason = `${d.cancelReason ?? ""} ${d.notes ?? ""}`.toLowerCase();
  return (
    reason.includes("not completed") ||
    reason.includes("not a counting") ||
    reason.includes("dismissed from weekly") ||
    reason.includes("removed from board")
  );
}

const NOT_COMPLETED_DISMISS_REASON = "Dismissed from weekly goal progress — not completed";

function boardDayForDismissed(
  d: PerformanceDeliverable,
  eventsByCaseId: Record<string, DocketFlowScheduledEvent[]>,
) {
  const planned = asYmdPrefix(d.plannedDate);
  if (planned) return planned;
  if (d.docketEventId && d.caseId) {
    const match = (eventsByCaseId[d.caseId] ?? []).find((e) => e.id === d.docketEventId);
    const day = match ? eventDay(match) : null;
    if (day) return day;
  }
  return asYmdPrefix(d.identifiedAt) || asYmdPrefix(d.createdAt) || null;
}

/** Paralegals see shared work only (demands, lawsuits, schedule lit, discovery, etc.). */
export function isVisibleOnParalegalBoard(d: Pick<PerformanceDeliverable, "deliverableType">) {
  return !isAttorneyOnlyBoardType(d.deliverableType);
}

export type AttorneyBoardBuckets = {
  finished: PerformanceDeliverable[];
  committed: PerformanceDeliverable[];
  backlog: PerformanceDeliverable[];
};

/** Non-cancelled commitments for the board week (scorecard / historic lists). */
function committedDeliverableIdsForWeek(commitments: PerformanceCommitment[], weekStart: string) {
  return new Set(
    commitments
      .filter((c) => c.weekStart === weekStart && c.outcome !== "cancelled")
      .map((c) => c.deliverableId),
  );
}

function expectedCompletionYmd(d: PerformanceDeliverable) {
  return asYmdPrefix(d.requestedCompletionDate) ?? asYmdPrefix(d.plannedDate);
}

/**
 * Open backlog rows with expected completion in this week belong on Committed,
 * not In progress — matches the board UI promotion.
 */
function promoteExpectedInWeekToCommitted(
  committed: PerformanceDeliverable[],
  backlog: PerformanceDeliverable[],
  weekStart: string,
  historic: boolean,
) {
  if (historic) return { committed, backlog };
  const committedIds = new Set(committed.map((d) => d.id));
  const keepBacklog: PerformanceDeliverable[] = [];
  for (const d of backlog) {
    // HOLD placeholders stay in In progress — never auto-promote to Committed.
    if (deliverableLooksLikeHold(d)) {
      keepBacklog.push(d);
      continue;
    }
    const day = expectedCompletionYmd(d);
    if (day && isDateInWeek(day, weekStart) && !committedIds.has(d.id)) {
      committed.push(d);
      committedIds.add(d.id);
    } else {
      keepBacklog.push(d);
    }
  }
  return { committed, backlog: keepBacklog };
}

function viewingHistoricWeek(weekStart: string, currentWeekStart?: string | null) {
  return Boolean(currentWeekStart && weekStart < currentWeekStart);
}

function settlementDateFor(record: CaseRecord) {
  return (
    record.tracker?.result?.settlementDate ??
    record.tracker?.disbursements?.find((d) => d.settlementDate)?.settlementDate ??
    null
  );
}

function eventDay(event: DocketFlowScheduledEvent) {
  return asYmdPrefix(event.date) || asYmdPrefix(event.startDateTime);
}

function syntheticBase(partial: {
  id: string;
  caseId: string;
  caseNumber: string;
  clientName: string | null;
  deliverableType: PerformanceDeliverableType;
  attorneyUserId: string | null;
  assigneeUserId: string | null;
  workflowStatus: PerformanceDeliverable["workflowStatus"];
  plannedDate: string | null;
  completedAt: string | null;
  createdAt: string;
  identifiedAt: string;
  docketEventId: string | null;
  documentLabel: string | null;
  notes: string | null;
  identityKey: string;
  identityLabel: string | null;
}): PerformanceDeliverable {
  return {
    id: partial.id,
    caseId: partial.caseId,
    caseNumber: partial.caseNumber,
    clientNameSnapshot: partial.clientName,
    deliverableType: partial.deliverableType,
    identityKey: partial.identityKey,
    identityLabel: partial.identityLabel,
    attorneyUserId: partial.attorneyUserId,
    assigneeUserId: partial.assigneeUserId,
    identifiedAt: partial.identifiedAt,
    identifiedBy: null,
    workflowStatus: partial.workflowStatus,
    requestedCompletionDate: null,
    plannedDate: partial.plannedDate,
    completedAt: partial.completedAt,
    completionSource: null,
    rescheduleCount: 0,
    litPersonName: null,
    hearingType: null,
    documentLabel: partial.documentLabel,
    roundNumber: null,
    recipientLabel: null,
    docketEventId: partial.docketEventId,
    notes: partial.notes,
    cancelReason: null,
    createdAt: partial.createdAt,
    updatedAt: partial.createdAt,
  };
}

function fromDocketEvent(input: {
  event: DocketFlowScheduledEvent;
  record: CaseRecord;
  workflowStatus: PerformanceDeliverable["workflowStatus"];
  completedAt: string | null;
  /** Paralegal scheduling credit uses lit_event_scheduled; attorneys use attendance type. */
  asScheduledCredit?: boolean;
  /** When set, row is a pinned “not completed” dismiss stub. */
  notCompletedDismiss?: { dismissedAt?: string | null; reason?: string | null };
  /** Covering attorney on a departed attorney's case. Defaults to the assigned attorney. */
  attorneyUserId?: string | null;
}): PerformanceDeliverable {
  const day = eventDay(input.event);
  const created =
    asDateText(input.event.createdAt) || (day ? `${day}T12:00:00.000Z` : new Date().toISOString());
  const attendanceType = classifyLitDeliverableType(input.event.title, input.event.eventKind);
  const type = input.asScheduledCredit ? "lit_event_scheduled" : attendanceType;
  const dismissReason = input.notCompletedDismiss?.reason?.trim() || NOT_COMPLETED_DISMISS_REASON;
  const dismissedAt = asDateText(input.notCompletedDismiss?.dismissedAt) || created;
  const titleNote = input.event.title?.trim()
    ? `${input.event.title.trim()} — From DocketFlow calendar`
    : "From DocketFlow calendar";
  const row = syntheticBase({
    id: `docket:${input.event.id}`,
    caseId: input.record.shared.id,
    caseNumber: input.record.shared.caseNumber,
    clientName: input.record.shared.clientName,
    deliverableType: type,
    attorneyUserId: input.attorneyUserId ?? input.record.shared.attorneyId,
    assigneeUserId: input.record.shared.paralegalId,
    workflowStatus: input.notCompletedDismiss ? "cancelled" : input.workflowStatus,
    plannedDate: day || null,
    completedAt: input.completedAt,
    createdAt: created,
    identifiedAt: created,
    docketEventId: input.event.id,
    documentLabel: input.event.title || null,
    // Keep the DF title in notes so same-day / same-case depos don't look identical on the board.
    notes: input.notCompletedDismiss ? dismissReason : titleNote,
    identityKey: `docket:${input.event.id}`,
    identityLabel: input.event.title || "Litigation event",
  });
  const withMeta = input.notCompletedDismiss
    ? { ...row, cancelReason: dismissReason, updatedAt: dismissedAt, notes: dismissReason }
    : row;
  if (input.asScheduledCredit) {
    const kind =
      input.event.eventKind?.trim() ||
      (attendanceType === "hearing_trial" ? "trial" : attendanceType);
    return { ...withMeta, hearingType: kind };
  }
  return withMeta;
}

function fromSettlement(input: {
  record: CaseRecord;
  settleDay: string;
  workflowStatus: PerformanceDeliverable["workflowStatus"];
}): PerformanceDeliverable {
  const iso = `${input.settleDay}T18:00:00.000Z`;
  return syntheticBase({
    id: `settlement-case:${input.record.shared.id}:${input.settleDay}`,
    caseId: input.record.shared.id,
    caseNumber: input.record.shared.caseNumber,
    clientName: input.record.shared.clientName,
    deliverableType: "settlement",
    attorneyUserId: input.record.shared.attorneyId,
    assigneeUserId: input.record.shared.paralegalId,
    workflowStatus: input.workflowStatus,
    plannedDate: input.settleDay,
    completedAt: input.workflowStatus === "done" ? iso : null,
    createdAt: iso,
    identifiedAt: iso,
    docketEventId: null,
    documentLabel: null,
    notes: "Settlement date from Case Tracker",
    identityKey: `settlement:${input.record.shared.id}:${input.settleDay}`,
    identityLabel: `Settlement (${input.settleDay})`,
  });
}

function fromDisbursementDate(input: { record: CaseRecord; disburseDay: string }): PerformanceDeliverable {
  const iso = `${input.disburseDay}T18:00:00.000Z`;
  return syntheticBase({
    id: `disbursement-case:${input.record.shared.id}:${input.disburseDay}`,
    caseId: input.record.shared.id,
    caseNumber: input.record.shared.caseNumber,
    clientName: input.record.shared.clientName,
    deliverableType: "disbursement",
    attorneyUserId: input.record.shared.attorneyId,
    assigneeUserId: input.record.shared.paralegalId,
    workflowStatus: "done",
    plannedDate: input.disburseDay,
    completedAt: iso,
    createdAt: iso,
    identifiedAt: iso,
    docketEventId: null,
    documentLabel: null,
    notes: "Disbursement date from Case Tracker",
    identityKey: `disbursement:${input.record.shared.id}:${input.disburseDay}`,
    identityLabel: `Disbursement (${input.disburseDay})`,
  });
}

/** Results tab Plan → attorney Output board (This Week = committed, Next Week = in progress). */
function fromDisbursementPlan(input: {
  record: CaseRecord;
  plannedDate: string;
  workflowStatus: "committed" | "backlog";
}): PerformanceDeliverable {
  // createdAt must be in the New window for the planned week (prior Monday noon → this Monday
  // noon). Using the planned Monday itself made next-week views show Late add, since that stamp
  // is exactly the meeting noon of the week being viewed.
  const createdDay = shiftWeekStart(input.plannedDate, -1);
  const createdIso = `${createdDay}T18:00:00.000Z`;
  const planLabel = input.workflowStatus === "committed" ? "This Week" : "Next Week";
  return syntheticBase({
    id: `disbursement-plan:${input.record.shared.id}`,
    caseId: input.record.shared.id,
    caseNumber: input.record.shared.caseNumber,
    clientName: input.record.shared.clientName,
    deliverableType: "disbursement",
    attorneyUserId: input.record.shared.attorneyId,
    assigneeUserId: input.record.shared.paralegalId,
    workflowStatus: input.workflowStatus,
    plannedDate: input.plannedDate,
    completedAt: null,
    createdAt: createdIso,
    identifiedAt: createdIso,
    docketEventId: null,
    documentLabel: null,
    notes: `Results plan: ${planLabel}`,
    identityKey: `disbursement-plan:${input.record.shared.id}`,
    identityLabel: `Disbursement (${planLabel})`,
  });
}

function hasOpenDisbursementForCase(
  deliverables: PerformanceDeliverable[],
  personId: string,
  caseId: string,
) {
  return deliverables.some(
    (d) =>
      d.attorneyUserId === personId &&
      d.caseId === caseId &&
      d.deliverableType === "disbursement" &&
      (d.workflowStatus === "committed" || d.workflowStatus === "backlog"),
  );
}

function dedupeById(rows: PerformanceDeliverable[]) {
  const seen = new Set<string>();
  const out: PerformanceDeliverable[] = [];
  for (const row of rows) {
    if (seen.has(row.id)) continue;
    if (row.docketEventId && seen.has(`docket:${row.docketEventId}`)) continue;
    seen.add(row.id);
    if (row.docketEventId) seen.add(`docket:${row.docketEventId}`);
    out.push(row);
  }
  return out;
}

/**
 * Attorney Output board lists:
 * - Finished last week: verified completed lit events + settlements/disbursements dated last week
 * - Committed this week: DF lit events dated this week + settlements/disbursements dated/committed this week
 *   + Results Plan = This Week (undisbursed)
 * - In progress: DF lit events dated next week and the week after (+1 / +2)
 *   + Results Plan = Next Week (undisbursed)
 */
export function buildAttorneyBoardBuckets(input: {
  weekStart: string;
  lastWeekStart: string;
  personId: string;
  deliverables: PerformanceDeliverable[];
  commitments: PerformanceCommitment[];
  records: CaseRecord[];
  eventsByCaseId: Record<string, DocketFlowScheduledEvent[]>;
  /** When set and after weekStart, open "any week" commitments are not pulled into that past week. */
  currentWeekStart?: string | null;
  /** Durable UI dismissals for DocketFlow synthetic rows. */
  dismissedDocketEventIds?: Set<string> | null;
  /** Earliest dismiss timestamp (ISO) per DocketFlow event — drives Monday-noon committed scoring. */
  dismissedAtByDocketId?: Map<string, string> | null;
  /** Attendance already credited to any attorney, including a covering attorney. */
  creditedAttendanceDocketIds?: Set<string> | null;
  /** Cases still assigned to an attorney who has left the firm. */
  coveringRecords?: CaseRecord[];
  departedAttorneyIds?: Set<string>;
  departedInitials?: Set<string>;
  currentAttorneyIdsByInitials?: Map<string, string>;
  currentAttorneyIds?: Set<string>;
}): AttorneyBoardBuckets {
  const weekPlus1 = shiftWeekStart(input.weekStart, 1);
  const weekPlus2 = shiftWeekStart(input.weekStart, 2);
  const historic = viewingHistoricWeek(input.weekStart, input.currentWeekStart);
  const committedIds = committedDeliverableIdsForWeek(input.commitments, input.weekStart);
  const finished: PerformanceDeliverable[] = [];
  const committed: PerformanceDeliverable[] = [];
  const backlog: PerformanceDeliverable[] = [];

  // Only attendance completions suppress DF calendar rows. A done Schedule Lit Event
  // (paralegal create credit) must not hide attorney attendance confirm for the same DF id.
  const doneAttendanceDocketIds = new Set(
    input.deliverables
      .filter(
        (d) =>
          d.workflowStatus === "done" &&
          d.docketEventId &&
          LIT_COMPLETED_TYPES.includes(d.deliverableType),
      )
      .map((d) => d.docketEventId as string),
  );
  for (const id of input.creditedAttendanceDocketIds ?? []) doneAttendanceDocketIds.add(id);
  const releasedHoldIds = releasedHoldDocketEventIds(
    input.deliverables,
    Object.values(input.eventsByCaseId).flat(),
  );
  const dismissedDocketIds = withoutReleasedHoldDismissals(
    [
      ...input.deliverables
        .filter((d) => d.workflowStatus === "cancelled" && d.docketEventId)
        .map((d) => d.docketEventId as string),
      ...(input.dismissedDocketEventIds ?? []),
    ],
    releasedHoldIds,
  );
  const dismissedAtByDocketId = input.dismissedAtByDocketId ?? new Map<string, string>();

  // Verified completed lit events + closing metrics (confirmation / Case Tracker sync).
  for (const d of input.deliverables) {
    if (d.attorneyUserId !== input.personId) continue;
    if (d.workflowStatus !== "done") continue;
    const completedDay = asYmdPrefix(d.completedAt);
    if (!completedDay || !isDateInWeek(completedDay, input.lastWeekStart)) continue;
    if (
      LIT_COMPLETED_TYPES.includes(d.deliverableType) ||
      d.deliverableType === "settlement" ||
      d.deliverableType === "disbursement"
    ) {
      finished.push(d);
    }
  }

  // This-week confirmed attendance lit should show on Committed (same as settle/disburse).
  for (const d of input.deliverables) {
    if (d.attorneyUserId !== input.personId) continue;
    if (!LIT_COMPLETED_TYPES.includes(d.deliverableType)) continue;
    if (d.workflowStatus !== "done") continue;
    const completedDay = asYmdPrefix(d.completedAt);
    // Done rows belong on the week of completedAt only — not every week they were committed.
    if (completedDay && isDateInWeek(completedDay, input.weekStart)) committed.push(d);
  }

  const finishedSettlementKeys = new Set(
    finished
      .filter((d) => d.deliverableType === "settlement")
      .map((d) => `${d.caseId}:${asYmdPrefix(d.completedAt) || asYmdPrefix(d.plannedDate) || ""}`),
  );

  const assigned = input.records.filter((r) => r.shared.attorneyId === input.personId);

  for (const record of assigned) {
    const settleDay = settlementDateFor(record);
    if (settleDay && isDateInWeek(settleDay, input.lastWeekStart)) {
      const key = `${record.shared.id}:${settleDay}`;
      if (!finishedSettlementKeys.has(key)) {
        finished.push(
          fromSettlement({ record, settleDay, workflowStatus: "done" }),
        );
        finishedSettlementKeys.add(key);
      }
    }

    if (settleDay && isDateInWeek(settleDay, input.weekStart)) {
      const alreadyDone = input.deliverables.some((d) => {
        if (d.attorneyUserId !== input.personId) return false;
        if (d.deliverableType !== "settlement") return false;
        if (d.caseId !== record.shared.id) return false;
        if (d.workflowStatus !== "done") return false;
        const completedDay = asYmdPrefix(d.completedAt);
        return Boolean(completedDay && isDateInWeek(completedDay, input.weekStart));
      });
      if (!alreadyDone) {
        committed.push(
          fromSettlement({
            record,
            settleDay,
            workflowStatus: "done",
          }),
        );
      }
    }

    const disburseDays = [
      ...new Set(
        (record.tracker?.disbursements ?? [])
          .map((party) => asYmdPrefix(party.disburseDate))
          .filter((day): day is string => Boolean(day)),
      ),
    ];
    if (disburseDays.length === 0) {
      const caseDay = asYmdPrefix(record.tracker?.result?.disburseDate);
      if (caseDay) disburseDays.push(caseDay);
    }
    for (const disburseDay of disburseDays) {
      const alreadyDone = input.deliverables.some((d) => {
        if (d.attorneyUserId !== input.personId) return false;
        if (d.deliverableType !== "disbursement") return false;
        if (d.caseId !== record.shared.id) return false;
        if (d.workflowStatus !== "done") return false;
        const completedDay = asYmdPrefix(d.completedAt);
        return completedDay === disburseDay;
      });
      if (alreadyDone) continue;
      if (isDateInWeek(disburseDay, input.lastWeekStart)) {
        finished.push(fromDisbursementDate({ record, disburseDay }));
      } else if (isDateInWeek(disburseDay, input.weekStart)) {
        committed.push(fromDisbursementDate({ record, disburseDay }));
      }
    }

    appendAttendanceEvents(record);

    // Results Plan is live case state — only place on the current-week board.
    if (!historic) {
      const result = record.tracker?.result;
      if (result && result.disbursedStatus !== "Yes") {
        const plan = coerceDisbursementPlan(result.disbursementPlan);
        if (
          (plan === "This Week" || plan === "Next Week") &&
          !hasOpenDisbursementForCase(input.deliverables, input.personId, record.shared.id)
        ) {
          if (plan === "This Week") {
            committed.push(
              fromDisbursementPlan({
                record,
                plannedDate: input.weekStart,
                workflowStatus: "committed",
              }),
            );
          } else {
            backlog.push(
              fromDisbursementPlan({
                record,
                plannedDate: weekPlus1,
                workflowStatus: "backlog",
              }),
            );
          }
        }
      }
    }
  }

  for (const record of input.coveringRecords ?? []) {
    if (record.shared.attorneyId === input.personId) continue;
    appendAttendanceEvents(record);
  }

  function creditAttorneyFor(record: CaseRecord, event: DocketFlowScheduledEvent) {
    if (
      !input.departedAttorneyIds ||
      !input.departedInitials ||
      !input.currentAttorneyIdsByInitials ||
      !input.currentAttorneyIds
    ) {
      return record.shared.attorneyId;
    }
    return coveringAttorneyForLitEvent({
      assignedAttorneyId: record.shared.attorneyId,
      departedAttorneyIds: input.departedAttorneyIds,
      departedInitials: input.departedInitials,
      currentAttorneyIdsByInitials: input.currentAttorneyIdsByInitials,
      currentAttorneyIds: input.currentAttorneyIds,
      event,
    });
  }

  function appendAttendanceEvents(record: CaseRecord) {
    // Attendance events only — ignore DF deadlines/notices/motions around a trial.
    const attendanceEvents = (input.eventsByCaseId[record.shared.id] ?? []).filter(
      (e) =>
        isLitigationAttendanceEvent(e) && e.included && e.calendarOrigin !== "google_ics_mirror",
    );
    // One board item per event (multi-day trials / alternate HOLD dates collapse to one).
    const seenGroupBuckets = new Set<number>();
    const eventGroups = groupLitEventsPerEvent(attendanceEvents);
    for (const [groupIndex, group] of eventGroups.entries()) {
      const creditAttorneyId = creditAttorneyFor(record, group[0]!);
      if (creditAttorneyId !== input.personId) continue;
      // Already verified/completed — skip the whole event.
      if (group.some((e) => doneAttendanceDocketIds.has(e.id))) {
        continue;
      }
      // Dismissed / not completed: keep a pinned stub on this week’s committed list.
      const dismissedEvent = group.find((e) => dismissedDocketIds.has(e.id));
      if (dismissedEvent) {
        if (seenGroupBuckets.has(groupIndex)) continue;
        const day = eventDay(dismissedEvent);
        if (day && isDateInWeek(day, input.weekStart)) {
          const alreadyPinned = input.deliverables.some(
            (d) =>
              d.docketEventId === dismissedEvent.id &&
              isNotCompletedBoardDismiss(d) &&
              d.attorneyUserId === input.personId,
          );
          if (!alreadyPinned) {
            committed.push(
              fromDocketEvent({
                event: dismissedEvent,
                record,
                workflowStatus: "cancelled",
                completedAt: null,
                attorneyUserId: creditAttorneyId,
                notCompletedDismiss: {
                  dismissedAt: dismissedAtByDocketId.get(dismissedEvent.id) ?? null,
                  reason: NOT_COMPLETED_DISMISS_REASON,
                },
              }),
            );
          }
          seenGroupBuckets.add(groupIndex);
        }
        continue;
      }
      for (const event of group) {
        if (seenGroupBuckets.has(groupIndex)) break;
        const day = eventDay(event);
        if (!day) continue;

        const isHold = titleLooksLikeHold(event.title);
        const upcomingWindow =
          !historic &&
          (isDateInWeek(day, input.weekStart) ||
            isDateInWeek(day, weekPlus1) ||
            isDateInWeek(day, weekPlus2));
        // HOLD calendar placeholders are upcoming work only — never ask to confirm them.
        if (isHold) {
          if (upcomingWindow) {
            backlog.push(
              fromDocketEvent({
                event,
                record,
                workflowStatus: "backlog",
                completedAt: null,
                attorneyUserId: creditAttorneyId,
              }),
            );
            seenGroupBuckets.add(groupIndex);
          }
          continue;
        }

        if (isDateInWeek(day, input.weekStart)) {
          committed.push(
            fromDocketEvent({
              event,
              record,
              workflowStatus: "committed",
              completedAt: null,
              attorneyUserId: creditAttorneyId,
            }),
          );
          seenGroupBuckets.add(groupIndex);
        } else if (!historic && (isDateInWeek(day, weekPlus1) || isDateInWeek(day, weekPlus2))) {
          backlog.push(
            fromDocketEvent({
              event,
              record,
              workflowStatus: "backlog",
              completedAt: null,
              attorneyUserId: creditAttorneyId,
            }),
          );
          seenGroupBuckets.add(groupIndex);
        }
      }
    }
  }

  // Settlement / disbursement: current week = open commitments (any week) + completions that week.
  // Prior weeks = that week's commitment list + completions dated that week.
  for (const d of input.deliverables) {
    if (d.attorneyUserId !== input.personId) continue;
    if (d.deliverableType !== "settlement" && d.deliverableType !== "disbursement") continue;
    if (d.workflowStatus === "done") {
      const completedDay = asYmdPrefix(d.completedAt);
      if (completedDay && isDateInWeek(completedDay, input.weekStart)) committed.push(d);
      continue;
    }
    if (d.workflowStatus === "committed") {
      if (!historic || committedIds.has(d.id)) committed.push(d);
    }
    if (!historic && d.workflowStatus === "backlog") backlog.push(d);
  }

  // Shared deliverables (demands, lawsuits, schedule lit, discovery, ASO, other, …) on attorney board too.
  for (const d of input.deliverables) {
    if (d.attorneyUserId !== input.personId) continue;
    if (isAttorneyOnlyBoardType(d.deliverableType)) continue;
    if (d.workflowStatus === "done") {
      const completedDay = asYmdPrefix(d.completedAt);
      if (completedDay && isDateInWeek(completedDay, input.lastWeekStart)) finished.push(d);
      // Count / show on Committed when completion falls in the viewed week (signal/complete date).
      if (completedDay && isDateInWeek(completedDay, input.weekStart)) committed.push(d);
      continue;
    }
    if (d.workflowStatus === "committed") {
      if (!historic || committedIds.has(d.id)) committed.push(d);
    }
    if (!historic && d.workflowStatus === "backlog") backlog.push(d);
  }

  // Marked not completed — stay visible on the event week (pinned) so dismissals aren't invisible.
  for (const d of input.deliverables) {
    if (d.attorneyUserId !== input.personId) continue;
    if (!isNotCompletedBoardDismiss(d)) continue;
    const day = boardDayForDismissed(d, input.eventsByCaseId);
    if (!(day && isDateInWeek(day, input.weekStart))) continue;
    const dismissedAt =
      (d.docketEventId && dismissedAtByDocketId.get(d.docketEventId)) || d.updatedAt;
    committed.push(dismissedAt && dismissedAt !== d.updatedAt ? { ...d, updatedAt: dismissedAt } : d);
  }

  const sortFinished = (a: PerformanceDeliverable, b: PerformanceDeliverable) =>
    (b.completedAt ?? "").localeCompare(a.completedAt ?? "");
  const sortByExpectedCompletion = (a: PerformanceDeliverable, b: PerformanceDeliverable) => {
    const aDate = a.requestedCompletionDate ?? a.plannedDate ?? a.createdAt ?? "";
    const bDate = b.requestedCompletionDate ?? b.plannedDate ?? b.createdAt ?? "";
    if (aDate !== bDate) {
      if (!aDate) return 1;
      if (!bDate) return -1;
      return aDate.localeCompare(bDate);
    }
    return (a.caseNumber || "").localeCompare(b.caseNumber || "", undefined, { numeric: true });
  };
  const sortCommitted = (a: PerformanceDeliverable, b: PerformanceDeliverable) => {
    const rank = (d: PerformanceDeliverable) =>
      d.workflowStatus === "done" ? 0 : isNotCompletedBoardDismiss(d) ? 2 : 1;
    const aRank = rank(a);
    const bRank = rank(b);
    if (aRank !== bRank) return aRank - bRank;
    return sortByExpectedCompletion(a, b);
  };

  const promoted = promoteExpectedInWeekToCommitted(committed, backlog, input.weekStart, historic);
  return {
    finished: dedupeById(finished).sort(sortFinished),
    committed: dedupeById(promoted.committed).sort(sortCommitted),
    backlog: dedupeById(promoted.backlog).sort(sortByExpectedCompletion),
  };
}

export function isSyntheticBoardDeliverable(id: string | null | undefined) {
  return (
    typeof id === "string" &&
    (id.startsWith("docket:") ||
      id.startsWith("settlement-case:") ||
      id.startsWith("disbursement-plan:"))
  );
}

export function attorneyBoardDateWindow(weekStart: string, lastWeekStart: string) {
  return {
    dateFrom: lastWeekStart,
    dateTo: weekEndFromStart(shiftWeekStart(weekStart, 2)),
  };
}

/**
 * Paralegal board:
 * - Finished last week: completed deliverables + DF attendance events *created* last week
 *   (event date may be any future date). No deadlines/reminders.
 * - Committed / In progress: deliverables only — never DF calendar synthetics.
 */
export function buildParalegalBoardBuckets(input: {
  weekStart: string;
  lastWeekStart: string;
  personId: string;
  deliverables: PerformanceDeliverable[];
  commitments: PerformanceCommitment[];
  records: CaseRecord[];
  eventsByCaseId: Record<string, DocketFlowScheduledEvent[]>;
  /** When set and after weekStart, open "any week" commitments are not pulled into that past week. */
  currentWeekStart?: string | null;
  /** Durable UI dismissals for DocketFlow synthetic rows. */
  dismissedDocketEventIds?: Set<string> | null;
}): AttorneyBoardBuckets {
  const releasedHoldIds = releasedHoldDocketEventIds(
    input.deliverables,
    Object.values(input.eventsByCaseId).flat(),
  );
  const dismissedDocketIds = withoutReleasedHoldDismissals(
    [
      ...input.deliverables
        .filter((d) => d.workflowStatus === "cancelled" && d.docketEventId)
        .map((d) => d.docketEventId as string),
      ...(input.dismissedDocketEventIds ?? []),
    ],
    releasedHoldIds,
  );
  const doneDocketIds = new Set(
    input.deliverables
      .filter((d) => d.workflowStatus === "done" && d.docketEventId)
      .map((d) => d.docketEventId as string),
  );

  const mine = input.deliverables.filter(
    (d) => d.assigneeUserId === input.personId && isVisibleOnParalegalBoard(d),
  );
  const historic = viewingHistoricWeek(input.weekStart, input.currentWeekStart);
  const committedIds = committedDeliverableIdsForWeek(input.commitments, input.weekStart);

  const finished: PerformanceDeliverable[] = mine.filter((d) => {
    if (d.workflowStatus !== "done") return false;
    const completedDay = asYmdPrefix(d.completedAt);
    return Boolean(completedDay && isDateInWeek(completedDay, input.lastWeekStart));
  });

  // Current week: open commitments from any week + completions dated this week.
  // Prior week: that week's commitment list + completions dated that week.
  const committed: PerformanceDeliverable[] = mine.filter((d) => {
    if (isNotCompletedBoardDismiss(d)) {
      const day = boardDayForDismissed(d, input.eventsByCaseId);
      return Boolean(day && isDateInWeek(day, input.weekStart));
    }
    if (d.workflowStatus === "done") {
      // Past-week boards must not re-list Done items that finished in another week
      // just because they were once committed here (e.g. Jessica POP filed 12/7).
      const completedDay = asYmdPrefix(d.completedAt);
      return Boolean(completedDay && isDateInWeek(completedDay, input.weekStart));
    }
    if (d.workflowStatus === "committed") {
      return historic ? committedIds.has(d.id) : true;
    }
    // Open backlog that was committed to this historic week still belongs on the plan.
    return historic && committedIds.has(d.id);
  });

  const backlog: PerformanceDeliverable[] = historic
    ? []
    : mine.filter((d) => d.workflowStatus === "backlog");

  const assigned = input.records.filter((r) => r.shared.paralegalId === input.personId);
  for (const record of assigned) {
    const scheduledEvents = (input.eventsByCaseId[record.shared.id] ?? []).filter(
      (e) =>
        isLitigationAttendanceEvent(e) && e.included && e.calendarOrigin !== "google_ics_mirror",
    );
    // One scheduling credit per event (multi-day trial = one).
    for (const group of groupLitEventsPerEvent(scheduledEvents)) {
      if (group.some((e) => doneDocketIds.has(e.id) || dismissedDocketIds.has(e.id))) continue;
      const event = group.find((e) => {
        const day = asYmdPrefix(e.createdAt);
        return Boolean(day) && isDateInWeek(day!, input.lastWeekStart);
      });
      if (!event) continue;
      const createdDay = asYmdPrefix(event.createdAt)!;

      const completedAt = asDateText(event.createdAt) || `${createdDay}T18:00:00.000Z`;
      finished.push(
        fromDocketEvent({
          event,
          record,
          workflowStatus: "done",
          completedAt,
          asScheduledCredit: true,
        }),
      );
    }
  }

  const sortFinished = (a: PerformanceDeliverable, b: PerformanceDeliverable) =>
    (b.completedAt ?? b.createdAt ?? "").localeCompare(a.completedAt ?? a.createdAt ?? "");
  const sortByExpectedCompletion = (a: PerformanceDeliverable, b: PerformanceDeliverable) => {
    const aDate = a.requestedCompletionDate ?? a.plannedDate ?? a.createdAt ?? "";
    const bDate = b.requestedCompletionDate ?? b.plannedDate ?? b.createdAt ?? "";
    if (aDate !== bDate) {
      if (!aDate) return 1;
      if (!bDate) return -1;
      return aDate.localeCompare(bDate);
    }
    return (a.caseNumber || "").localeCompare(b.caseNumber || "", undefined, { numeric: true });
  };
  const sortCommitted = (a: PerformanceDeliverable, b: PerformanceDeliverable) => {
    const rank = (d: PerformanceDeliverable) =>
      d.workflowStatus === "done" ? 0 : isNotCompletedBoardDismiss(d) ? 2 : 1;
    const aRank = rank(a);
    const bRank = rank(b);
    if (aRank !== bRank) return aRank - bRank;
    return sortByExpectedCompletion(a, b);
  };

  const promoted = promoteExpectedInWeekToCommitted(committed, backlog, input.weekStart, historic);
  return {
    finished: dedupeById(finished).sort(sortFinished),
    committed: dedupeById(promoted.committed).sort(sortCommitted),
    backlog: dedupeById(promoted.backlog).sort(sortByExpectedCompletion),
  };
}

/** Fetch window for paralegal Finished DF pull: created last week; event date unrestricted. */
export function paralegalFinishedDocketCreatedWindow(lastWeekStart: string, weekStart: string) {
  return {
    createdFrom: lastWeekStart,
    createdToExclusive: weekStart,
  };
}
