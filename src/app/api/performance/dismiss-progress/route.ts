import { NextResponse } from "next/server";
import { unauthorizedResponse, requireApiSession } from "@/lib/auth/api";
import { findContactForSession } from "@/lib/auth/access";
import { requestDocketFlowEventDelete } from "@/lib/docketflow/calendar-reconcile";
import { canViewPerformance } from "@/lib/performance/access";
import {
  cancelDeliverable,
  createDeliverable,
  DuplicateDeliverableError,
} from "@/lib/performance/deliverables";
import { recordProgressDismissal } from "@/lib/performance/progress-dismissals";
import { dismissStageSuggestionById } from "@/lib/supabase/stage-suggestions";
import { getUsers } from "@/lib/supabase/services";
import { type PerformanceDeliverableType } from "@/lib/performance/types";
import { errorMessage } from "@/lib/utils";

/**
 * Dismiss a weekly-goal / board signal from the UI (source rows kept).
 * Always records a durable performance_progress_dismissals row for the person.
 * Stage suggestions / docket stubs are still updated when present so other surfaces stay consistent.
 * Optional deleteDocketEvent removes the calendar row in DocketFlow for everyone.
 */
export async function POST(request: Request) {
  try {
    const sessionUser = await requireApiSession();
    if (!sessionUser) return unauthorizedResponse();
    if (!canViewPerformance(sessionUser.role)) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const body = (await request.json()) as {
      candidateId?: string;
      personId?: string;
      role?: "attorney" | "paralegal";
      caseId?: string;
      caseNumber?: string;
      clientName?: string | null;
      deliverableType?: PerformanceDeliverableType;
      deliverableId?: string | null;
      docketEventId?: string | null;
      stageSuggestionId?: string | null;
      eventTitle?: string | null;
      /** Event / expected day so not-completed rows stay on that week’s board. */
      plannedDate?: string | null;
      attorneyUserId?: string | null;
      assigneeUserId?: string | null;
      reason?: string | null;
      /** When true, only hide from progress UI — do not dismiss the Slack suggestion row. */
      earlySignal?: boolean;
      /**
       * When true, also delete the DocketFlow calendar event (Google + case_events)
       * so a cancelled item is removed for everyone — not only dismissed here.
       */
      deleteDocketEvent?: boolean;
    };

    if (!body.candidateId) {
      return NextResponse.json({ error: "candidateId is required." }, { status: 400 });
    }

    const users = await getUsers();
    const contact = findContactForSession(users, sessionUser);
    const actorUserId = contact?.id ?? sessionUser.id;
    const personId = body.personId?.trim() || contact?.id || sessionUser.id;
    const dismissReason = body.reason?.trim() || "Dismissed from weekly goal progress";
    const deleteDocketEvent = Boolean(body.deleteDocketEvent);

    if (deleteDocketEvent) {
      if (!body.caseId?.trim() || !body.docketEventId?.trim()) {
        return NextResponse.json(
          { error: "caseId and docketEventId are required to delete a DocketFlow event." },
          { status: 400 },
        );
      }
      const deleted = await requestDocketFlowEventDelete({
        caseId: body.caseId.trim(),
        eventId: body.docketEventId.trim(),
        actorUserId,
        actorEmail: sessionUser.email ?? contact?.email ?? null,
      });
      if (!deleted.ok) {
        return NextResponse.json(
          {
            error:
              deleted.error ||
              "Could not delete the DocketFlow event. Nothing was dismissed — try again or delete it in DocketFlow.",
          },
          { status: deleted.status && deleted.status >= 400 ? deleted.status : 502 },
        );
      }
    }

    await recordProgressDismissal({
      personId,
      candidateId: body.candidateId,
      role: body.role ?? null,
      caseId: body.caseId ?? null,
      caseNumber: body.caseNumber ?? null,
      clientName: body.clientName ?? null,
      deliverableType: body.deliverableType ?? null,
      docketEventId: body.docketEventId ?? null,
      stageSuggestionId: body.stageSuggestionId ?? null,
      reason: dismissReason,
      dismissedBy: actorUserId,
    });

    // Early signals: keep the Slack suggestion available elsewhere; progress UI uses the dismissal table.
    if (body.stageSuggestionId && !body.earlySignal) {
      await dismissStageSuggestionById(body.stageSuggestionId, sessionUser.name);
    }

    if (body.docketEventId && body.caseId && body.caseNumber && body.deliverableType) {
      try {
        const created = await createDeliverable(
          {
            caseId: body.caseId,
            caseNumber: body.caseNumber,
            clientNameSnapshot: body.clientName,
            deliverableType: body.deliverableType,
            docketEventId: body.docketEventId,
            documentLabel: body.eventTitle ?? undefined,
            plannedDate: body.plannedDate ?? undefined,
            attorneyUserId: body.attorneyUserId ?? contact?.id,
            assigneeUserId: body.assigneeUserId,
            identifiedBy: contact?.id,
            notes: dismissReason,
          },
          actorUserId,
        );
        await cancelDeliverable({
          deliverableId: created.id,
          reason: dismissReason,
          actorUserId,
        });
      } catch (error) {
        // Open planned item already owns this docket id — dismissal table is enough to hide the signal.
        if (!(error instanceof DuplicateDeliverableError)) throw error;
      }
    }

    return NextResponse.json({
      ok: true,
      candidateId: body.candidateId,
      personId,
      docketEventDeleted: deleteDocketEvent,
    });
  } catch (error) {
    return NextResponse.json({ error: errorMessage(error) }, { status: 400 });
  }
}
