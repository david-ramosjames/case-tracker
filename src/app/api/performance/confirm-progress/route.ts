import { NextResponse } from "next/server";
import { unauthorizedResponse, requireApiSession } from "@/lib/auth/api";
import { findContactForSession } from "@/lib/auth/access";
import { hasContactRole } from "@/lib/contacts/roles";
import { canViewPerformance } from "@/lib/performance/access";
import { classifyLitDeliverableType } from "@/lib/performance/auto-progress";
import { isLitAttendanceType, litEventCreditAttorneyId } from "@/lib/performance/lit-event-credit";
import {
  shouldUpdateCaseStageOnProgressConfirm,
  stagePatchForProgressConfirm,
  targetStageForProgressConfirm,
} from "@/lib/performance/confirm-stage";
import {
  performanceTypeFromStageSuggestion,
  discoverySignalAlreadyCredited,
  demandSignalAlreadyCredited,
  hasDoneDeliverableForCase,
  isSingleCreditDeliverableType,
} from "@/lib/performance/credit-from-suggestion";
import { demandPartyKey } from "@/lib/performance/demand-credit";
import {
  completeDeliverable,
  createDeliverable,
  findDoneLitAttendanceForDocketEvent,
  listAllOpenDeliverables,
  setDeliverableAttorneyUserId,
  stampDeliverableCreatedAt,
} from "@/lib/performance/deliverables";
import { currentSignals, workDay } from "@/lib/performance/live-work";
import { classifyStageSuggestionTiming } from "@/lib/stage-suggestion-timing";
import { asDateText } from "@/lib/performance/weeks";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getCaseById, getUsers, toDatabaseStage, updateTrackerEntry } from "@/lib/supabase/services";
import { type PerformanceDeliverableType } from "@/lib/performance/types";
import { type CaseStage } from "@/lib/types";
import { errorMessage } from "@/lib/utils";

/**
 * Confirm a suggested weekly-goal completion (lit event, demand, lawsuit, disengagement).
 * Demand / lawsuit / disengagement also advance Case Tracker stage when that is not a
 * backward move (and never when the case is already Settled).
 */
export async function POST(request: Request) {
  try {
    const sessionUser = await requireApiSession();
    if (!sessionUser) return unauthorizedResponse();
    if (!canViewPerformance(sessionUser.role)) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const body = (await request.json()) as {
      caseId: string;
      caseNumber: string;
      clientName?: string | null;
      deliverableType: PerformanceDeliverableType;
      deliverableId?: string | null;
      docketEventId?: string | null;
      stageSuggestionId?: string | null;
      eventTitle?: string | null;
      attorneyUserId?: string | null;
      assigneeUserId?: string | null;
      completedAt?: string | null;
      notes?: string | null;
    };

    if (!body.caseId || !body.caseNumber || !body.deliverableType) {
      return NextResponse.json(
        { error: "caseId, caseNumber, and deliverableType are required." },
        { status: 400 },
      );
    }

    // Re-read the signal before any writes. A stale tab may contain an edited,
    // dismissed or retracted message. Only staff can confirm a completed action.
    let demandSignalText = body.notes ?? body.eventTitle ?? null;
    if (body.stageSuggestionId) {
      const record = await getCaseById(body.caseId);
      const signal = currentSignals(record?.tracker.detectedStageSignals ?? []).find(s => s.id === body.stageSuggestionId);
      if (!signal || signal.dismissedAt ||
          (signal.confirmedAt && (signal.metadata?.pulse_event || signal.metadata?.recap_key) && signal.metadata.performance_deliverable) ||
          record?.shared.caseNumber !== body.caseNumber ||
          performanceTypeFromStageSuggestion(signal) !== body.deliverableType ||
          classifyStageSuggestionTiming(signal) !== "completed") {
        return NextResponse.json({ error: "This activity is no longer eligible. Refresh Weekly goal progress." }, { status: 409 });
      }
      if (body.docketEventId) return NextResponse.json({error: "Select one activity source."}, {status: 409});
      const day = workDay(signal);
      if (day) body.completedAt = day + "T18:00:00.000Z";
      demandSignalText = signal.excerpt || demandSignalText;
    }

    const users = await getUsers();
    const contact = findContactForSession(users, sessionUser);
    const litAttendance = isLitAttendanceType(body.deliverableType);

    if (litAttendance && body.docketEventId) {
      const alreadyDone = await findDoneLitAttendanceForDocketEvent(body.docketEventId);
      if (alreadyDone) {
        return NextResponse.json({ deliverable: alreadyDone, caseStageUpdated: null });
      }
    }

    let creditAttorneyId = body.attorneyUserId ?? contact?.id ?? null;
    if (litAttendance) {
      const record = await getCaseById(body.caseId);
      let event: { title: string; extraInternalContactIds: string[] } | null = body.eventTitle
        ? { title: body.eventTitle, extraInternalContactIds: [] }
        : null;
      if (body.docketEventId) {
        const admin = createSupabaseAdminClient();
        if (admin) {
          const { data } = await admin
            .from("case_events")
            .select("title, extra_internal_contact_ids")
            .eq("id", body.docketEventId)
            .maybeSingle();
          if (data) {
            event = {
              title: String(data.title ?? body.eventTitle ?? ""),
              extraInternalContactIds: Array.isArray(data.extra_internal_contact_ids)
                ? data.extra_internal_contact_ids.map(String)
                : [],
            };
          }
        }
      }
      creditAttorneyId =
        litEventCreditAttorneyId({
          assignedAttorneyId: record?.shared.attorneyId ?? body.attorneyUserId,
          users,
          event,
        }) ?? creditAttorneyId;
      if (creditAttorneyId) {
        const credited = users.find((user) => user.id === creditAttorneyId);
        if (!credited || !hasContactRole(credited, "attorney")) {
          return NextResponse.json({ error: "Litigation credit must go to an attorney." }, { status: 400 });
        }
      }
    }

    const open = await listAllOpenDeliverables();

    if (body.stageSuggestionId && body.deliverableId && !open.some(d =>
      d.id === body.deliverableId && d.deliverableType === body.deliverableType &&
      (d.caseId ? d.caseId === body.caseId : d.caseNumber === body.caseNumber))) {
      return NextResponse.json({ error: "The planned activity changed. Refresh and try again." }, { status: 409 });
    }

    // Demand / Lawsuit: confirmation validates the filing — it must not mint a second credit
    // when an older confirm already counted the same case (Aivet last-week inflation).
    const alreadyCredited =
      body.deliverableType === "demand_sent"
        ? await demandSignalAlreadyCredited(body.caseId, body.caseNumber, demandSignalText)
        : isSingleCreditDeliverableType(body.deliverableType) &&
          (await hasDoneDeliverableForCase(body.deliverableType, body.caseId, body.caseNumber));

    let deliverable =
      (body.deliverableId ? open.find((d) => d.id === body.deliverableId) : null) ??
      (body.docketEventId
        ? open.find(
            (d) =>
              d.docketEventId === body.docketEventId ||
              d.identityKey === `docket:${body.docketEventId}`,
          )
        : null);

    const discoveryAlreadyCounted =
      body.deliverableType === "discovery_responses" &&
      !deliverable &&
      (await discoverySignalAlreadyCredited({
        caseId: body.caseId,
        caseNumber: body.caseNumber,
        stageSuggestionId: body.stageSuggestionId,
        signalDay: body.completedAt?.slice(0, 10) ?? null,
      }));

    if (!alreadyCredited && !discoveryAlreadyCounted) {
      let createdFromDocket = false;
      if (!deliverable) {
        const type =
          body.deliverableType === "hearing" ||
          body.deliverableType === "deposition" ||
          body.deliverableType === "mediation" ||
          body.deliverableType === "hearing_trial"
            ? classifyLitDeliverableType(body.eventTitle) || body.deliverableType
            : body.deliverableType;

        deliverable = await createDeliverable(
          {
            caseId: body.caseId,
            caseNumber: body.caseNumber,
            clientNameSnapshot: body.clientName,
            deliverableType: type,
            docketEventId: body.docketEventId ?? undefined,
            documentLabel: body.eventTitle ?? undefined,
            attorneyUserId: creditAttorneyId,
            assigneeUserId: body.assigneeUserId,
            identifiedBy: contact?.id,
            notes: (body.deliverableType === "demand_sent" ? demandSignalText : body.notes) ?? undefined,
            allowSimilarNotesDuplicate:
              body.deliverableType === "demand_sent" && demandPartyKey(demandSignalText) != null,
          },
          contact?.id,
        );
        createdFromDocket = Boolean(body.docketEventId);
      }

      if (
        litAttendance &&
        deliverable &&
        isLitAttendanceType(deliverable.deliverableType) &&
        creditAttorneyId &&
        deliverable.attorneyUserId !== creditAttorneyId
      ) {
        deliverable = await setDeliverableAttorneyUserId(deliverable.id, creditAttorneyId);
      }

      if (createdFromDocket && body.docketEventId && deliverable) {
        const admin = createSupabaseAdminClient();
        if (admin) {
          const { data: eventRow } = await admin
            .from("case_events")
            .select("created_at")
            .eq("id", body.docketEventId)
            .maybeSingle();
          const createdAt = asDateText(eventRow?.created_at);
          if (createdAt) {
            await stampDeliverableCreatedAt(deliverable.id, createdAt);
            deliverable = { ...deliverable, createdAt, identifiedAt: createdAt };
          }
        }
      }

      deliverable = await completeDeliverable({
        deliverableId: deliverable.id,
        completionSource: "confirmed_event",
        actorUserId: contact?.id,
        // Prefer the trigger/signal day from the client (Pulse detectedAt / event day).
        // Confirmation validates — it does not set the reporting week.
        completedAt: body.completedAt,
      });
    }

    let caseStageUpdated: CaseStage | null = null;
    const targetStage = targetStageForProgressConfirm(body.deliverableType);
    if (targetStage) {
      const record = await getCaseById(body.caseId);
      if (record && shouldUpdateCaseStageOnProgressConfirm(record.tracker.caseStage, targetStage)) {
        const actorName = contact?.name || sessionUser.email || "Performance confirm";
        const patch = stagePatchForProgressConfirm(record, targetStage);
        await updateTrackerEntry(body.caseId, patch, {
          actor: { userName: actorName },
          markReviewed: true,
          changeInput: patch,
        });
        caseStageUpdated = targetStage;
      }
    }

    if (body.stageSuggestionId) {
      const admin = createSupabaseAdminClient();
      if (admin) {
        const update: Record<string, unknown> = {
          confirmed_at: new Date().toISOString(),
        };
        if (caseStageUpdated) {
          update.suggested_stage = toDatabaseStage(caseStageUpdated);
        }
        await admin
          .from("case_tracker_stage_suggestions")
          .update(update)
          .eq("id", body.stageSuggestionId);
      }
    }

    return NextResponse.json({ deliverable, caseStageUpdated });
  } catch (error) {
    return NextResponse.json({ error: errorMessage(error) }, { status: 400 });
  }
}
