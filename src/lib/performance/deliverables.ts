import { buildIdentityKey, identityFromCreateInput } from "@/lib/performance/identity";
import { findDuplicateEntry } from "@/lib/performance/duplicate-entry";
import { createPerformanceClient } from "@/lib/performance/db";
import {
  type CreateDeliverableInput,
  type PerformanceCommitment,
  type PerformanceDeliverable,
  type PerformanceDeliverableEvent,
} from "@/lib/performance/types";
import { LIT_ATTENDANCE_TYPES } from "@/lib/performance/lit-event-credit";
import { resolveCompletionIso, weekStartMondayCt } from "@/lib/performance/weeks";

type UnknownRow = Record<string, unknown>;

function asString(value: unknown) {
  return typeof value === "string" ? value : value == null ? null : String(value);
}

function asNumber(value: unknown) {
  return typeof value === "number" ? value : value == null ? 0 : Number(value) || 0;
}

export function rowToDeliverable(row: UnknownRow): PerformanceDeliverable {
  return {
    id: String(row.id),
    caseId: asString(row.case_id),
    caseNumber: String(row.case_number ?? ""),
    clientNameSnapshot: asString(row.client_name_snapshot),
    deliverableType: row.deliverable_type as PerformanceDeliverable["deliverableType"],
    identityKey: String(row.identity_key),
    identityLabel: asString(row.identity_label),
    attorneyUserId: asString(row.attorney_user_id),
    assigneeUserId: asString(row.assignee_user_id),
    identifiedAt: String(row.identified_at),
    identifiedBy: asString(row.identified_by),
    workflowStatus: row.workflow_status as PerformanceDeliverable["workflowStatus"],
    requestedCompletionDate: asString(row.requested_completion_date),
    plannedDate: asString(row.planned_date),
    completedAt: asString(row.completed_at),
    completionSource: (asString(row.completion_source) as PerformanceDeliverable["completionSource"]) ?? null,
    rescheduleCount: asNumber(row.reschedule_count),
    litPersonName: asString(row.lit_person_name),
    hearingType: asString(row.hearing_type),
    documentLabel: asString(row.document_label),
    roundNumber: row.round_number == null ? null : asNumber(row.round_number),
    recipientLabel: asString(row.recipient_label),
    docketEventId: asString(row.docket_event_id),
    notes: asString(row.notes),
    cancelReason: asString(row.cancel_reason),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

export function rowToCommitment(row: UnknownRow): PerformanceCommitment {
  return {
    id: String(row.id),
    deliverableId: String(row.deliverable_id),
    weekStart: String(row.week_start),
    committedBy: asString(row.committed_by),
    committedAt: String(row.committed_at),
    plannedDate: asString(row.planned_date),
    outcome: row.outcome as PerformanceCommitment["outcome"],
    movedToWeekStart: asString(row.moved_to_week_start),
    mondaySnapshotId: asString(row.monday_snapshot_id),
    cancelReason: asString(row.cancel_reason),
  };
}

async function appendEvent(input: {
  deliverableId: string;
  commitmentId?: string | null;
  actorUserId?: string | null;
  eventType: string;
  payload?: Record<string, unknown>;
}) {
  const client = await createPerformanceClient();
  await client.from("performance_deliverable_events").insert({
    deliverable_id: input.deliverableId,
    commitment_id: input.commitmentId ?? null,
    actor_user_id: input.actorUserId ?? null,
    event_type: input.eventType,
    payload: input.payload ?? {},
  });
}

/** Open backlog/committed row with the same case + type + identity (cross-person dupes). */
export async function findOpenDuplicateDeliverable(input: {
  caseId: string | null | undefined;
  deliverableType: string;
  identityKey: string;
  excludeId?: string | null;
}): Promise<PerformanceDeliverable | null> {
  if (!input.caseId) return null;
  const client = await createPerformanceClient();
  let query = client
    .from("performance_deliverables")
    .select("*")
    .eq("case_id", input.caseId)
    .eq("deliverable_type", input.deliverableType)
    .eq("identity_key", input.identityKey)
    .in("workflow_status", ["backlog", "committed"]);
  if (input.excludeId) query = query.neq("id", input.excludeId);
  const { data, error } = await query.maybeSingle();
  if (error) throw error;
  return data ? rowToDeliverable(data as UnknownRow) : null;
}

export class SimilarDeliverableError extends Error {
  existing: PerformanceDeliverable;
  proposed: Record<string, unknown>;

  constructor(existing: PerformanceDeliverable, proposed: Record<string, unknown>) {
    super("A matching entry already exists except for the notes. Confirm this is not a duplicate.");
    this.name = "SimilarDeliverableError";
    this.existing = existing;
    this.proposed = proposed;
  }
}

async function listComparableDeliverables(caseId: string | null | undefined, caseNumber: string, excludeId?: string | null) {
  const client = await createPerformanceClient();
  let query = client
    .from("performance_deliverables")
    .select("*")
    .in("workflow_status", ["backlog", "committed", "done"]);
  if (caseId) query = query.eq("case_id", caseId);
  else query = query.eq("case_number", caseNumber);
  if (excludeId) query = query.neq("id", excludeId);
  const { data, error } = await query;
  if (error) throw error;
  return (data ?? []).map((row) => rowToDeliverable(row as UnknownRow));
}

async function assertEntryIsNotDuplicate(input: {
  proposed: Parameters<typeof findDuplicateEntry>[0];
  excludeId?: string | null;
  allowSimilarNotesDuplicate?: boolean;
  proposedView: Record<string, unknown>;
}) {
  const rows = await listComparableDeliverables(
    input.proposed.caseId,
    input.proposed.caseNumber ?? "",
    input.excludeId,
  );
  const found = findDuplicateEntry(input.proposed, rows);
  if (!found) return;
  if (found.kind === "exact") throw new DuplicateDeliverableError(found.match);
  if (!input.allowSimilarNotesDuplicate) {
    throw new SimilarDeliverableError(found.match, input.proposedView);
  }
}

export class DuplicateDeliverableError extends Error {
  existing: PerformanceDeliverable;

  constructor(existing: PerformanceDeliverable, detail?: string) {
    const status =
      existing.workflowStatus === "committed"
        ? "committed for this week"
        : existing.workflowStatus === "backlog"
          ? "in progress"
          : existing.workflowStatus;
    super(
      detail ??
        `Same item already exists on case ${existing.caseNumber} as ${status}. Do not create a duplicate.`,
    );
    this.name = "DuplicateDeliverableError";
    this.existing = existing;
  }
}

export function formatDuplicateDeliverableMessage(
  existing: PerformanceDeliverable,
  nameById: Record<string, string>,
) {
  const status =
    existing.workflowStatus === "committed"
      ? "committed for this week"
      : existing.workflowStatus === "backlog"
        ? "in progress"
        : existing.workflowStatus;
  const identified =
    existing.identifiedBy && nameById[existing.identifiedBy]
      ? nameById[existing.identifiedBy]
      : null;
  const assignee =
    existing.assigneeUserId && nameById[existing.assigneeUserId]
      ? nameById[existing.assigneeUserId]
      : null;
  const attorney =
    existing.attorneyUserId && nameById[existing.attorneyUserId]
      ? nameById[existing.attorneyUserId]
      : null;
  const who = identified
    ? `Identified by ${identified}`
    : [assignee && `paralegal ${assignee}`, attorney && `attorney ${attorney}`]
        .filter(Boolean)
        .join(" / ") || "someone else";
  return `Same item already exists on case ${existing.caseNumber} as ${status} (${who}). Do not create a duplicate.`;
}

/** Use the DocketFlow created time so a later attendance confirm keeps the calendar origin. */
export async function stampDeliverableCreatedAt(deliverableId: string, createdAt: string) {
  const client = await createPerformanceClient();
  const { error } = await client
    .from("performance_deliverables")
    .update({ created_at: createdAt, identified_at: createdAt })
    .eq("id", deliverableId);
  if (error) throw error;
}

/** Create deliverable in backlog — does not create a weekly commitment. Never mutates case status. */
export async function createDeliverable(
  input: CreateDeliverableInput,
  actorUserId?: string | null,
): Promise<PerformanceDeliverable> {
  const createdIdentity = identityFromCreateInput(input);
  let identityKey = createdIdentity.identityKey;
  const identityLabel = createdIdentity.identityLabel;
  await assertEntryIsNotDuplicate({
    proposed: {
      caseId: input.caseId,
      caseNumber: input.caseNumber,
      deliverableType: input.deliverableType,
      hearingType: input.hearingType,
      documentLabel: input.documentLabel,
      roundNumber: input.roundNumber,
      recipientLabel: input.recipientLabel,
      litPersonName: input.litPersonName,
      requestedCompletionDate: input.requestedCompletionDate,
      attorneyUserId: input.attorneyUserId,
      assigneeUserId: input.assigneeUserId,
      docketEventId: input.docketEventId,
      notes: input.notes,
    },
    allowSimilarNotesDuplicate: input.allowSimilarNotesDuplicate,
    proposedView: {
      caseNumber: input.caseNumber,
      clientNameSnapshot: input.clientNameSnapshot ?? null,
      deliverableType: input.deliverableType,
      hearingType: input.hearingType ?? null,
      documentLabel: input.documentLabel ?? null,
      requestedCompletionDate: input.requestedCompletionDate ?? null,
      notes: input.notes ?? null,
    },
  });
  const existing = await findOpenDuplicateDeliverable({
    caseId: input.caseId,
    deliverableType: input.deliverableType,
    identityKey,
  });
  if (existing) {
    if (input.allowSimilarNotesDuplicate) {
      identityKey = `${identityKey}:distinct:${crypto.randomUUID().slice(0, 8)}`;
    } else if ((existing.notes ?? "").trim() !== (input.notes ?? "").trim()) {
      throw new SimilarDeliverableError(existing, {
        caseNumber: input.caseNumber,
        clientNameSnapshot: input.clientNameSnapshot ?? null,
        deliverableType: input.deliverableType,
        hearingType: input.hearingType ?? null,
        documentLabel: input.documentLabel ?? null,
        requestedCompletionDate: input.requestedCompletionDate ?? null,
        notes: input.notes ?? null,
      });
    } else {
      throw new DuplicateDeliverableError(existing);
    }
  }

  const client = await createPerformanceClient();
  const { data, error } = await client
    .from("performance_deliverables")
    .insert({
      case_id: input.caseId ?? null,
      case_number: input.caseNumber,
      client_name_snapshot: input.clientNameSnapshot ?? null,
      deliverable_type: input.deliverableType,
      identity_key: identityKey,
      identity_label: identityLabel,
      attorney_user_id: input.attorneyUserId ?? null,
      assignee_user_id: input.assigneeUserId ?? null,
      identified_by: input.identifiedBy ?? actorUserId ?? null,
      workflow_status: "backlog",
      requested_completion_date: input.requestedCompletionDate ?? null,
      // Original planned due — set once at create (falls back to first expected date).
      planned_date: input.plannedDate ?? input.requestedCompletionDate ?? null,
      lit_person_name: input.litPersonName ?? null,
      hearing_type: input.hearingType ?? null,
      document_label: input.documentLabel ?? null,
      round_number: input.roundNumber ?? null,
      recipient_label: input.recipientLabel ?? null,
      docket_event_id: input.docketEventId ?? null,
      notes: input.notes ?? null,
    })
    .select("*")
    .single();

  if (error) {
    if (error.code === "23505") {
      const raced = await findOpenDuplicateDeliverable({
        caseId: input.caseId,
        deliverableType: input.deliverableType,
        identityKey,
      });
      if (raced) throw new DuplicateDeliverableError(raced);
      throw new Error("An open deliverable with this identity already exists on the case.");
    }
    throw error;
  }

  const deliverable = rowToDeliverable(data as UnknownRow);
  await appendEvent({
    deliverableId: deliverable.id,
    actorUserId,
    eventType: "created",
    payload: { workflowStatus: "backlog", identityKey },
  });
  return deliverable;
}

export async function commitDeliverableToWeek(input: {
  deliverableId: string;
  weekStart?: string;
  plannedDate?: string | null;
  actorUserId?: string | null;
}): Promise<{ deliverable: PerformanceDeliverable; commitment: PerformanceCommitment }> {
  const client = await createPerformanceClient();
  const weekStart = input.weekStart ?? weekStartMondayCt();

  const { data: existing, error: loadError } = await client
    .from("performance_deliverables")
    .select("*")
    .eq("id", input.deliverableId)
    .maybeSingle();
  if (loadError) throw loadError;
  if (!existing) throw new Error("Deliverable not found.");
  const current = rowToDeliverable(existing as UnknownRow);
  if (current.workflowStatus === "done" || current.workflowStatus === "cancelled") {
    throw new Error("Cannot commit a closed deliverable.");
  }

  const commitmentPlanned =
    input.plannedDate ?? current.requestedCompletionDate ?? current.plannedDate;
  // Deliverable.plannedDate is the original due — never overwrite once set.
  const originalPlanned =
    current.plannedDate ?? input.plannedDate ?? current.requestedCompletionDate ?? null;

  const { data: commitmentRow, error: commitError } = await client
    .from("performance_commitments")
    .insert({
      deliverable_id: input.deliverableId,
      week_start: weekStart,
      committed_by: input.actorUserId ?? null,
      planned_date: commitmentPlanned,
      outcome: "promised",
    })
    .select("*")
    .single();
  if (commitError) throw commitError;

  const { data: updated, error: updateError } = await client
    .from("performance_deliverables")
    .update({
      workflow_status: "committed",
      planned_date: originalPlanned,
      updated_at: new Date().toISOString(),
    })
    .eq("id", input.deliverableId)
    .select("*")
    .single();
  if (updateError) throw updateError;

  const commitment = rowToCommitment(commitmentRow as UnknownRow);
  const deliverable = rowToDeliverable(updated as UnknownRow);
  await appendEvent({
    deliverableId: deliverable.id,
    commitmentId: commitment.id,
    actorUserId: input.actorUserId,
    eventType: "committed",
    payload: { weekStart },
  });
  return { deliverable, commitment };
}

export async function moveCommitmentToWeek(input: {
  deliverableId: string;
  fromCommitmentId: string;
  toWeekStart: string;
  plannedDate?: string | null;
  actorUserId?: string | null;
}): Promise<{ deliverable: PerformanceDeliverable; commitment: PerformanceCommitment }> {
  const client = await createPerformanceClient();

  const { data: deliv } = await client
    .from("performance_deliverables")
    .select("*")
    .eq("id", input.deliverableId)
    .maybeSingle();
  if (!deliv) throw new Error("Deliverable not found.");
  const current = rowToDeliverable(deliv as UnknownRow);

  await client
    .from("performance_commitments")
    .update({
      outcome: "moved",
      moved_to_week_start: input.toWeekStart,
    })
    .eq("id", input.fromCommitmentId);

  const movePlanned = input.plannedDate ?? current.requestedCompletionDate ?? current.plannedDate;
  const originalPlanned = current.plannedDate ?? movePlanned ?? null;

  const { data: commitmentRow, error: commitError } = await client
    .from("performance_commitments")
    .insert({
      deliverable_id: input.deliverableId,
      week_start: input.toWeekStart,
      committed_by: input.actorUserId ?? null,
      planned_date: movePlanned,
      outcome: "promised",
    })
    .select("*")
    .single();
  if (commitError) throw commitError;

  const deliverablePatch: Record<string, unknown> = {
    workflow_status: "committed",
    planned_date: originalPlanned,
    reschedule_count: current.rescheduleCount + 1,
    updated_at: new Date().toISOString(),
  };
  // Current expected can move with the week; original plannedDate stays fixed above.
  if (input.plannedDate) {
    deliverablePatch.requested_completion_date = input.plannedDate;
  }

  const { data: updated, error: updateError } = await client
    .from("performance_deliverables")
    .update(deliverablePatch)
    .eq("id", input.deliverableId)
    .select("*")
    .single();
  if (updateError) throw updateError;

  const commitment = rowToCommitment(commitmentRow as UnknownRow);
  const deliverable = rowToDeliverable(updated as UnknownRow);
  await appendEvent({
    deliverableId: deliverable.id,
    commitmentId: commitment.id,
    actorUserId: input.actorUserId,
    eventType: "moved",
    payload: { toWeekStart: input.toWeekStart, fromCommitmentId: input.fromCommitmentId },
  });
  return { deliverable, commitment };
}

export async function completeDeliverable(input: {
  deliverableId: string;
  commitmentId?: string | null;
  actorUserId?: string | null;
  completionSource?: "manual" | "confirmed_event" | "system";
  /** ISO timestamp; defaults to now. Use to attribute completions to a prior week. */
  completedAt?: string | null;
  /** Optional DocketFlow event to link when completing (e.g. Schedule Lit auto-match). */
  docketEventId?: string | null;
}): Promise<PerformanceDeliverable> {
  const client = await createPerformanceClient();
  // Before Monday noon CT, completions still count toward the week that just ended.
  const completedAt = resolveCompletionIso(input.completedAt, new Date());
  const updatedAt = new Date().toISOString();

  if (input.commitmentId) {
    await client
      .from("performance_commitments")
      .update({ outcome: "completed" })
      .eq("id", input.commitmentId);
  } else {
    // Auto-complete / import paths often omit commitmentId — close any open promise.
    await client
      .from("performance_commitments")
      .update({ outcome: "completed" })
      .eq("deliverable_id", input.deliverableId)
      .eq("outcome", "promised");
  }

  const { data, error } = await client
    .from("performance_deliverables")
    .update({
      workflow_status: "done",
      completed_at: completedAt,
      completion_source: input.completionSource ?? "manual",
      updated_at: updatedAt,
      ...(input.docketEventId ? { docket_event_id: input.docketEventId } : {}),
    })
    .eq("id", input.deliverableId)
    .select("*")
    .single();
  if (error) throw error;

  const deliverable = rowToDeliverable(data as UnknownRow);
  await appendEvent({
    deliverableId: deliverable.id,
    commitmentId: input.commitmentId,
    actorUserId: input.actorUserId,
    eventType: "completed",
    payload: {
      completionSource: input.completionSource ?? "manual",
      completedAt,
    },
  });
  return deliverable;
}

export async function cancelDeliverable(input: {
  deliverableId: string;
  reason?: string | null;
  actorUserId?: string | null;
}): Promise<PerformanceDeliverable> {
  const client = await createPerformanceClient();
  await client
    .from("performance_commitments")
    .update({ outcome: "cancelled", cancel_reason: input.reason ?? null })
    .eq("deliverable_id", input.deliverableId)
    .eq("outcome", "promised");

  const { data, error } = await client
    .from("performance_deliverables")
    .update({
      workflow_status: "cancelled",
      cancel_reason: input.reason ?? null,
      updated_at: new Date().toISOString(),
    })
    .eq("id", input.deliverableId)
    .select("*")
    .single();
  if (error) throw error;

  const deliverable = rowToDeliverable(data as UnknownRow);
  await appendEvent({
    deliverableId: deliverable.id,
    actorUserId: input.actorUserId,
    eventType: "cancelled",
    payload: { reason: input.reason ?? null },
  });
  return deliverable;
}

/** Update notes / expected completion on an open deliverable. */
export async function updateDeliverable(input: {
  deliverableId: string;
  notes?: string | null;
  requestedCompletionDate?: string | null;
  deliverableType?: PerformanceDeliverable["deliverableType"];
  hearingType?: string | null;
  documentLabel?: string | null;
  actorUserId?: string | null;
  allowSimilarNotesDuplicate?: boolean;
}): Promise<PerformanceDeliverable> {
  const client = await createPerformanceClient();
  const { data: existing, error: loadError } = await client
    .from("performance_deliverables")
    .select("*")
    .eq("id", input.deliverableId)
    .maybeSingle();
  if (loadError) throw loadError;
  if (!existing) throw new Error("Deliverable not found.");
  const current = rowToDeliverable(existing as UnknownRow);
  if (current.workflowStatus === "done" || current.workflowStatus === "cancelled") {
    throw new Error("Cannot edit a closed deliverable.");
  }

  const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
  const eventPayload: Record<string, unknown> = {};
  if (input.notes !== undefined) {
    const nextNotes = input.notes?.trim() ? input.notes.trim() : null;
    patch.notes = nextNotes;
    eventPayload.notes = nextNotes;
  }
  if (input.requestedCompletionDate !== undefined) {
    const nextDate = input.requestedCompletionDate?.trim() || null;
    if (nextDate && !/^\d{4}-\d{2}-\d{2}$/.test(nextDate)) {
      throw new Error("Expected completion must be YYYY-MM-DD.");
    }
    patch.requested_completion_date = nextDate;
    // Keep original planned_date fixed so Days / first-due stay stable while Expected moves.
    if (!current.plannedDate && nextDate) {
      patch.planned_date = nextDate;
    }
    eventPayload.requestedCompletionDate = nextDate;
    eventPayload.originalPlannedDate = current.plannedDate ?? nextDate;
    if (nextDate !== current.requestedCompletionDate) {
      patch.reschedule_count = current.rescheduleCount + 1;
      eventPayload.rescheduleCount = current.rescheduleCount + 1;
    }
  }

  const nextType = input.deliverableType ?? current.deliverableType;
  const nextHearing =
    input.hearingType !== undefined ? input.hearingType?.trim() || null : current.hearingType;
  const nextDocument =
    input.documentLabel !== undefined
      ? input.documentLabel?.trim() || null
      : current.documentLabel;
  const nextNotesForIdentity =
    input.notes !== undefined ? (input.notes?.trim() ? input.notes.trim() : null) : current.notes;
  const classificationChanged =
    input.deliverableType !== undefined ||
    input.hearingType !== undefined ||
    input.documentLabel !== undefined;

  const nextDate =
    input.requestedCompletionDate !== undefined
      ? input.requestedCompletionDate?.trim() || null
      : current.requestedCompletionDate;
  await assertEntryIsNotDuplicate({
    proposed: {
      caseId: current.caseId,
      caseNumber: current.caseNumber,
      deliverableType: nextType,
      hearingType: nextHearing,
      documentLabel: nextDocument,
      roundNumber: current.roundNumber,
      recipientLabel: current.recipientLabel,
      litPersonName: current.litPersonName,
      requestedCompletionDate: nextDate,
      attorneyUserId: current.attorneyUserId,
      assigneeUserId: current.assigneeUserId,
      docketEventId: current.docketEventId,
      notes: nextNotesForIdentity,
    },
    excludeId: current.id,
    allowSimilarNotesDuplicate: input.allowSimilarNotesDuplicate,
    proposedView: {
      caseNumber: current.caseNumber,
      clientNameSnapshot: current.clientNameSnapshot,
      deliverableType: nextType,
      hearingType: nextHearing,
      documentLabel: nextDocument,
      requestedCompletionDate: nextDate,
      notes: nextNotesForIdentity,
    },
  });

  if (classificationChanged) {
    const nextIdentity = buildIdentityKey({
      deliverableType: nextType,
      hearingType: nextHearing,
      documentLabel: nextDocument,
      litPersonName: current.litPersonName,
      roundNumber: current.roundNumber,
      recipientLabel: current.recipientLabel,
      docketEventId: current.docketEventId,
      notes: nextNotesForIdentity,
    });
    let identityKey = nextIdentity.identityKey;
    const identityLabel = nextIdentity.identityLabel;
    const duplicate = await findOpenDuplicateDeliverable({
      caseId: current.caseId,
      deliverableType: nextType,
      identityKey,
      excludeId: current.id,
    });
    if (duplicate) {
      if (input.allowSimilarNotesDuplicate) {
        identityKey = `${identityKey}:distinct:${crypto.randomUUID().slice(0, 8)}`;
      } else if ((duplicate.notes ?? "").trim() !== (nextNotesForIdentity ?? "").trim()) {
        throw new SimilarDeliverableError(duplicate, {
          caseNumber: current.caseNumber,
          clientNameSnapshot: current.clientNameSnapshot,
          deliverableType: nextType,
          hearingType: nextHearing,
          documentLabel: nextDocument,
          requestedCompletionDate: nextDate,
          notes: nextNotesForIdentity,
        });
      } else {
        throw new DuplicateDeliverableError(duplicate);
      }
    }

    if (input.deliverableType !== undefined && input.deliverableType !== current.deliverableType) {
      patch.deliverable_type = input.deliverableType;
      eventPayload.deliverableType = input.deliverableType;
    }
    if (input.hearingType !== undefined) {
      patch.hearing_type = nextHearing;
      eventPayload.hearingType = nextHearing;
    }
    if (input.documentLabel !== undefined) {
      patch.document_label = nextDocument;
      eventPayload.documentLabel = nextDocument;
    }
    patch.identity_key = identityKey;
    patch.identity_label = identityLabel;
    eventPayload.identityKey = identityKey;
  }

  if (Object.keys(eventPayload).length === 0) {
    return current;
  }

  const { data, error } = await client
    .from("performance_deliverables")
    .update(patch)
    .eq("id", input.deliverableId)
    .select("*")
    .single();
  if (error) {
    if (error.code === "23505") {
      throw new Error("An open deliverable with this identity already exists on the case.");
    }
    throw error;
  }

  const deliverable = rowToDeliverable(data as UnknownRow);
  await appendEvent({
    deliverableId: deliverable.id,
    actorUserId: input.actorUserId,
    eventType: "updated",
    payload: eventPayload,
  });
  return deliverable;
}

/** Move a this-week commitment back to the open backlog (In progress). */
export async function uncommitDeliverableToBacklog(input: {
  deliverableId: string;
  commitmentId?: string | null;
  actorUserId?: string | null;
}): Promise<PerformanceDeliverable> {
  const client = await createPerformanceClient();

  const { data: existing, error: loadError } = await client
    .from("performance_deliverables")
    .select("*")
    .eq("id", input.deliverableId)
    .maybeSingle();
  if (loadError) throw loadError;
  if (!existing) throw new Error("Deliverable not found.");
  const current = rowToDeliverable(existing as UnknownRow);
  if (current.workflowStatus === "done" || current.workflowStatus === "cancelled") {
    throw new Error("Cannot move a closed deliverable back to in progress.");
  }

  if (input.commitmentId) {
    await client
      .from("performance_commitments")
      .update({ outcome: "moved", moved_to_week_start: null })
      .eq("id", input.commitmentId)
      .eq("outcome", "promised");
  } else {
    await client
      .from("performance_commitments")
      .update({ outcome: "moved", moved_to_week_start: null })
      .eq("deliverable_id", input.deliverableId)
      .eq("outcome", "promised");
  }

  const { data, error } = await client
    .from("performance_deliverables")
    .update({
      workflow_status: "backlog",
      updated_at: new Date().toISOString(),
    })
    .eq("id", input.deliverableId)
    .select("*")
    .single();
  if (error) throw error;

  const deliverable = rowToDeliverable(data as UnknownRow);
  await appendEvent({
    deliverableId: deliverable.id,
    commitmentId: input.commitmentId,
    actorUserId: input.actorUserId,
    eventType: "uncommitted",
    payload: { to: "backlog" },
  });
  return deliverable;
}

export async function listDeliverablesForAssignee(assigneeUserId: string) {
  const client = await createPerformanceClient();
  const { data, error } = await client
    .from("performance_deliverables")
    .select("*")
    .eq("assignee_user_id", assigneeUserId)
    .order("identified_at", { ascending: false });
  if (error) throw error;
  return ((data ?? []) as UnknownRow[]).map(rowToDeliverable);
}

export async function listDeliverablesForAttorney(attorneyUserId: string) {
  const client = await createPerformanceClient();
  const { data, error } = await client
    .from("performance_deliverables")
    .select("*")
    .eq("attorney_user_id", attorneyUserId)
    .order("identified_at", { ascending: false });
  if (error) throw error;
  return ((data ?? []) as UnknownRow[]).map(rowToDeliverable);
}

/** Open + recently completed work for a person's My Work page. */
export async function listDeliverablesForPerson(input: {
  contactId: string;
  asAttorney: boolean;
  completedSince?: string;
}) {
  const client = await createPerformanceClient();
  const column = input.asAttorney ? "attorney_user_id" : "assignee_user_id";
  let query = client.from("performance_deliverables").select("*").eq(column, input.contactId);
  // Hide durable UI-dismiss markers (cancelled stubs with ui-dismiss: identity keys).
  query = query.not("identity_key", "like", "ui-dismiss:%");
  if (input.completedSince) {
    // Include cancelled "not completed" dismissals so they remain visible on the week board.
    query = query.or(
      [
        "workflow_status.in.(backlog,committed)",
        `and(workflow_status.eq.done,completed_at.gte.${input.completedSince}T00:00:00)`,
        `and(workflow_status.eq.cancelled,or(planned_date.gte.${input.completedSince},updated_at.gte.${input.completedSince}T00:00:00,created_at.gte.${input.completedSince}T00:00:00))`,
      ].join(","),
    );
  }
  const { data, error } = await query.order("identified_at", { ascending: false }).limit(2000);
  if (error) throw error;
  return ((data ?? []) as UnknownRow[]).map(rowToDeliverable);
}

export async function listAllOpenDeliverables() {
  const client = await createPerformanceClient();
  const { data, error } = await client
    .from("performance_deliverables")
    .select("*")
    .in("workflow_status", ["backlog", "committed"])
    .order("identified_at", { ascending: false });
  if (error) throw error;
  return ((data ?? []) as UnknownRow[]).map(rowToDeliverable);
}

/** Open backlog/committed rows for a case (optionally filtered by deliverable type). */
export async function listOpenDeliverablesForCase(input: {
  caseId: string;
  deliverableTypes?: PerformanceDeliverable["deliverableType"][];
}) {
  const client = await createPerformanceClient();
  let query = client
    .from("performance_deliverables")
    .select("*")
    .eq("case_id", input.caseId)
    .in("workflow_status", ["backlog", "committed"])
    .not("identity_key", "like", "ui-dismiss:%");
  if (input.deliverableTypes && input.deliverableTypes.length > 0) {
    query = query.in("deliverable_type", input.deliverableTypes);
  }
  const { data, error } = await query.order("identified_at", { ascending: false });
  if (error) throw error;
  return ((data ?? []) as UnknownRow[]).map(rowToDeliverable);
}

export async function listCommitmentsForWeek(weekStart: string) {
  const client = await createPerformanceClient();
  const { data, error } = await client
    .from("performance_commitments")
    .select("*")
    .eq("week_start", weekStart)
    .order("committed_at", { ascending: true });
  if (error) throw error;
  return ((data ?? []) as UnknownRow[]).map(rowToCommitment);
}

/** Commitments from this Monday forward (for board week browsing without a page reload). */
export async function listCommitmentsSince(fromWeekStart: string) {
  const client = await createPerformanceClient();
  const { data, error } = await client
    .from("performance_commitments")
    .select("*")
    .gte("week_start", fromWeekStart)
    .order("committed_at", { ascending: true })
    .limit(5000);
  if (error) throw error;
  return ((data ?? []) as UnknownRow[]).map(rowToCommitment);
}

export async function listEventsForDeliverable(deliverableId: string): Promise<PerformanceDeliverableEvent[]> {
  const client = await createPerformanceClient();
  const { data, error } = await client
    .from("performance_deliverable_events")
    .select("*")
    .eq("deliverable_id", deliverableId)
    .order("created_at", { ascending: true });
  if (error) throw error;
  return ((data ?? []) as UnknownRow[]).map((row) => ({
    id: String(row.id),
    deliverableId: String(row.deliverable_id),
    commitmentId: asString(row.commitment_id),
    actorUserId: asString(row.actor_user_id),
    eventType: String(row.event_type),
    payload: (row.payload as Record<string, unknown>) ?? {},
    createdAt: String(row.created_at),
  }));
}

export async function getDeliverableById(id: string) {
  const client = await createPerformanceClient();
  const { data, error } = await client.from("performance_deliverables").select("*").eq("id", id).maybeSingle();
  if (error) throw error;
  return data ? rowToDeliverable(data as UnknownRow) : null;
}

/** Done attendance credit already recorded for a DocketFlow event, whoever received it. */
export async function findDoneLitAttendanceForDocketEvent(docketEventId: string) {
  const client = await createPerformanceClient();
  const { data, error } = await client
    .from("performance_deliverables")
    .select("*")
    .eq("docket_event_id", docketEventId)
    .eq("workflow_status", "done")
    .in("deliverable_type", LIT_ATTENDANCE_TYPES)
    .order("completed_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  return data ? rowToDeliverable(data as UnknownRow) : null;
}

/** Docket events that already have attendance credit, so another attorney's board does not offer them again. */
export async function listDoneLitAttendanceDocketEventIds(docketEventIds: string[]) {
  const ids = [...new Set(docketEventIds.filter(Boolean))];
  const credited = new Set<string>();
  if (ids.length === 0) return credited;
  const client = await createPerformanceClient();
  const chunkSize = 100;
  for (let i = 0; i < ids.length; i += chunkSize) {
    const chunk = ids.slice(i, i + chunkSize);
    const { data, error } = await client
      .from("performance_deliverables")
      .select("docket_event_id")
      .eq("workflow_status", "done")
      .in("deliverable_type", LIT_ATTENDANCE_TYPES)
      .in("docket_event_id", chunk);
    if (error) throw error;
    for (const row of data ?? []) {
      const id = asString((row as UnknownRow).docket_event_id);
      if (id) credited.add(id);
    }
  }
  return credited;
}

/** Point an open attendance row at the attorney who will receive credit when it is completed. */
export async function setDeliverableAttorneyUserId(deliverableId: string, attorneyUserId: string | null) {
  const client = await createPerformanceClient();
  const { data, error } = await client
    .from("performance_deliverables")
    .update({
      attorney_user_id: attorneyUserId,
      updated_at: new Date().toISOString(),
    })
    .eq("id", deliverableId)
    .select("*")
    .single();
  if (error) throw error;
  return rowToDeliverable(data as UnknownRow);
}
