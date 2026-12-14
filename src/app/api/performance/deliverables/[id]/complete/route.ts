import { NextResponse } from "next/server";
import { unauthorizedResponse, requireApiSession } from "@/lib/auth/api";
import { findContactForSession } from "@/lib/auth/access";
import { canViewPerformance } from "@/lib/performance/access";
import {
  hasDoneDeliverableForCase,
  isSingleCreditDeliverableType,
} from "@/lib/performance/credit-from-suggestion";
import { cancelDeliverable, completeDeliverable, getDeliverableById } from "@/lib/performance/deliverables";
import { getUsers } from "@/lib/supabase/services";
import { errorMessage } from "@/lib/utils";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const sessionUser = await requireApiSession();
    if (!sessionUser) return unauthorizedResponse();
    if (!canViewPerformance(sessionUser.role)) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    const { id } = await params;
    const body = (await request.json().catch(() => ({}))) as {
      commitmentId?: string | null;
      completionSource?: "manual" | "confirmed_event" | "system";
      completedAt?: string | null;
    };
    const users = await getUsers();
    const contact = findContactForSession(users, sessionUser);
    const existing = await getDeliverableById(id);
    if (!existing) {
      return NextResponse.json({ error: "Deliverable not found." }, { status: 404 });
    }

    // Demand / Lawsuit: one credit per case. Completing a twin after Slack/manual
    // already counted must not inflate the week (Salazar #1794 double Done).
    if (
      isSingleCreditDeliverableType(existing.deliverableType) &&
      existing.caseId &&
      existing.workflowStatus !== "done" &&
      (await hasDoneDeliverableForCase(
        existing.deliverableType,
        existing.caseId,
        existing.caseNumber,
        existing.identityKey,
      ))
    ) {
      const cancelled = await cancelDeliverable({
        deliverableId: id,
        reason: `Duplicate ${existing.deliverableType} — case already has a Done credit`,
        actorUserId: contact?.id ?? sessionUser.id,
      });
      return NextResponse.json({
        deliverable: cancelled,
        duplicateSkipped: true,
      });
    }

    const deliverable = await completeDeliverable({
      deliverableId: id,
      commitmentId: body.commitmentId,
      completionSource: body.completionSource ?? "manual",
      completedAt: body.completedAt ?? null,
      actorUserId: contact?.id ?? sessionUser.id,
    });
    return NextResponse.json({ deliverable });
  } catch (error) {
    return NextResponse.json({ error: errorMessage(error) }, { status: 400 });
  }
}
