import { NextResponse } from "next/server";
import { unauthorizedResponse, requireApiSession } from "@/lib/auth/api";
import { findContactForSession } from "@/lib/auth/access";
import { canViewPerformance } from "@/lib/performance/access";
import { updateDeliverable } from "@/lib/performance/deliverables";
import { getUsers } from "@/lib/supabase/services";
import { errorMessage } from "@/lib/utils";

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const sessionUser = await requireApiSession();
    if (!sessionUser) return unauthorizedResponse();
    if (!canViewPerformance(sessionUser.role)) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    const { id } = await params;
    const body = (await request.json().catch(() => ({}))) as {
      notes?: string | null;
      requestedCompletionDate?: string | null;
      deliverableType?: string;
      hearingType?: string | null;
      documentLabel?: string | null;
    };
    const hasNotes = Object.prototype.hasOwnProperty.call(body, "notes");
    const hasDate = Object.prototype.hasOwnProperty.call(body, "requestedCompletionDate");
    const hasType = Object.prototype.hasOwnProperty.call(body, "deliverableType");
    const hasHearing = Object.prototype.hasOwnProperty.call(body, "hearingType");
    const hasDocument = Object.prototype.hasOwnProperty.call(body, "documentLabel");
    if (!hasNotes && !hasDate && !hasType && !hasHearing && !hasDocument) {
      return NextResponse.json({ error: "Nothing to update." }, { status: 400 });
    }
    const users = await getUsers();
    const contact = findContactForSession(users, sessionUser);
    const deliverable = await updateDeliverable({
      deliverableId: id,
      ...(hasNotes ? { notes: body.notes ?? null } : {}),
      ...(hasDate ? { requestedCompletionDate: body.requestedCompletionDate ?? null } : {}),
      ...(hasType
        ? { deliverableType: body.deliverableType as Parameters<typeof updateDeliverable>[0]["deliverableType"] }
        : {}),
      ...(hasHearing ? { hearingType: body.hearingType ?? null } : {}),
      ...(hasDocument ? { documentLabel: body.documentLabel ?? null } : {}),
      actorUserId: contact?.id ?? sessionUser.id,
    });
    return NextResponse.json({ deliverable });
  } catch (error) {
    return NextResponse.json({ error: errorMessage(error) }, { status: 400 });
  }
}
