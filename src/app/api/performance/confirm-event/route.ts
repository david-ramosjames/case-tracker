import { NextResponse } from "next/server";
import { unauthorizedResponse, requireApiSession } from "@/lib/auth/api";
import { findContactForSession } from "@/lib/auth/access";
import { hasContactRole } from "@/lib/contacts/roles";
import { canViewPerformance } from "@/lib/performance/access";
import { isLitAttendanceType, litEventCreditAttorneyId } from "@/lib/performance/lit-event-credit";
import {
  completeDeliverable,
  createDeliverable,
  findDoneLitAttendanceForDocketEvent,
  listAllOpenDeliverables,
  setDeliverableAttorneyUserId,
  stampDeliverableCreatedAt,
} from "@/lib/performance/deliverables";
import { asDateText } from "@/lib/performance/weeks";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createPerformanceClient } from "@/lib/performance/db";
import { getCaseById, getUsers } from "@/lib/supabase/services";
import { errorMessage } from "@/lib/utils";

/**
 * Attorney confirms a Docket calendar lit event outcome.
 * Schedule alone never counts as complete — only confirmation does.
 * Does not mutate case stage / lit milestone fields.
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
      docketEventId: string;
      eventTitle?: string | null;
      deliverableType?: "deposition" | "mediation" | "hearing" | "hearing_trial";
      litPersonName?: string | null;
      hearingType?: string | null;
      outcome: "completed" | "canceled" | "rescheduled";
      attorneyUserId?: string | null;
      assigneeUserId?: string | null;
      /** When the event actually happened (defaults to now). */
      completedAt?: string | null;
    };

    if (!body.caseId || !body.docketEventId || !body.outcome) {
      return NextResponse.json({ error: "caseId, docketEventId, and outcome are required." }, { status: 400 });
    }

    const users = await getUsers();
    const contact = findContactForSession(users, sessionUser);
    const type = body.deliverableType ?? "hearing";

    const alreadyDone = await findDoneLitAttendanceForDocketEvent(body.docketEventId);
    if (alreadyDone && body.outcome === "completed") {
      return NextResponse.json({ deliverable: alreadyDone, outcome: body.outcome });
    }

    const record = await getCaseById(body.caseId);
    const admin = createSupabaseAdminClient();
    let event: { title: string; extraInternalContactIds: string[] } | null = body.eventTitle
      ? { title: body.eventTitle, extraInternalContactIds: [] }
      : null;
    let eventCreatedAt: string | null = null;
    if (admin) {
      const { data } = await admin
        .from("case_events")
        .select("title, extra_internal_contact_ids, created_at")
        .eq("id", body.docketEventId)
        .maybeSingle();
      if (data) {
        event = {
          title: String(data.title ?? body.eventTitle ?? ""),
          extraInternalContactIds: Array.isArray(data.extra_internal_contact_ids)
            ? data.extra_internal_contact_ids.map(String)
            : [],
        };
        eventCreatedAt = asDateText(data.created_at) || null;
      }
    }
    const creditAttorneyId =
      litEventCreditAttorneyId({
        assignedAttorneyId: record?.shared.attorneyId ?? body.attorneyUserId,
        users,
        event,
      }) ?? body.attorneyUserId ?? contact?.id ?? null;
    if (creditAttorneyId) {
      const credited = users.find((user) => user.id === creditAttorneyId);
      if (!credited || !hasContactRole(credited, "attorney")) {
        return NextResponse.json({ error: "Litigation credit must go to an attorney." }, { status: 400 });
      }
    }

    const open = await listAllOpenDeliverables();
    let deliverable = open.find(
      (d) => d.docketEventId === body.docketEventId || d.identityKey === `docket:${body.docketEventId}`,
    );

    let createdFromDocket = false;
    if (!deliverable) {
      createdFromDocket = true;
      deliverable = await createDeliverable(
        {
          caseId: body.caseId,
          caseNumber: body.caseNumber,
          clientNameSnapshot: body.clientName,
          deliverableType: type,
          docketEventId: body.docketEventId,
          documentLabel: body.eventTitle ?? undefined,
          litPersonName: body.litPersonName,
          hearingType: body.hearingType,
          attorneyUserId: creditAttorneyId,
          assigneeUserId: body.assigneeUserId,
          identifiedBy: contact?.id,
        },
        contact?.id,
      );
    }

    if (
      deliverable &&
      isLitAttendanceType(deliverable.deliverableType) &&
      creditAttorneyId &&
      deliverable.attorneyUserId !== creditAttorneyId
    ) {
      deliverable = await setDeliverableAttorneyUserId(deliverable.id, creditAttorneyId);
    }

    if (createdFromDocket && deliverable && eventCreatedAt) {
      await stampDeliverableCreatedAt(deliverable.id, eventCreatedAt);
    }

    if (body.outcome === "completed") {
      deliverable = await completeDeliverable({
        deliverableId: deliverable.id,
        completionSource: "confirmed_event",
        actorUserId: contact?.id,
        completedAt: body.completedAt,
      });
    } else if (body.outcome === "canceled") {
      const client = await createPerformanceClient();
      await client
        .from("performance_deliverables")
        .update({
          workflow_status: "cancelled",
          cancel_reason: "Attorney confirmed canceled",
          updated_at: new Date().toISOString(),
        })
        .eq("id", deliverable.id);
    } else {
      const client = await createPerformanceClient();
      await client.from("performance_deliverable_events").insert({
        deliverable_id: deliverable.id,
        actor_user_id: contact?.id ?? null,
        event_type: "rescheduled_confirmed",
        payload: { docketEventId: body.docketEventId },
      });
    }

    return NextResponse.json({ deliverable, outcome: body.outcome });
  } catch (error) {
    return NextResponse.json({ error: errorMessage(error) }, { status: 400 });
  }
}
