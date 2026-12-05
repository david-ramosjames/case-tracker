import { NextResponse } from "next/server";
import { findContactForSession } from "@/lib/auth/access";
import { requireSessionUser } from "@/lib/auth/session";
import { cleanCaseNumber } from "@/lib/csv/parse";
import { getCases, getUsers } from "@/lib/supabase/services";
import { canManageTrophyAwards } from "@/lib/trophy/access";
import { addFiveStarReview, deleteFiveStarReview } from "@/lib/trophy/repository";
import { weekStartMondayCt } from "@/lib/performance/weeks";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const sessionUser = await requireSessionUser();
  if (!canManageTrophyAwards(sessionUser.role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const body = (await request.json()) as {
    weekStart?: string;
    caseNumber?: string;
    reviewedOn?: string | null;
    note?: string | null;
  };
  const caseNumber = cleanCaseNumber(String(body.caseNumber ?? ""));
  if (!caseNumber) {
    return NextResponse.json({ error: "caseNumber required" }, { status: 400 });
  }
  const reviewedOn = body.reviewedOn?.slice(0, 10) || null;
  const weekStart =
    String(body.weekStart ?? "").slice(0, 10) ||
    (reviewedOn ? weekStartMondayCt(new Date(`${reviewedOn}T12:00:00`)) : weekStartMondayCt());
  const [cases, users] = await Promise.all([getCases({ includeSignFlow: false }), getUsers()]);
  const record = cases.find((row) => cleanCaseNumber(row.shared.caseNumber) === caseNumber);
  if (!record) {
    return NextResponse.json({ error: "Case not found" }, { status: 404 });
  }
  const actor = findContactForSession(users, sessionUser);
  await addFiveStarReview({
    weekStart,
    caseId: record.shared.id,
    caseNumber,
    clientNameSnapshot: record.shared.clientName,
    reviewedOn,
    note: body.note ?? null,
    assignedBy: actor?.id ?? null,
  });
  return NextResponse.json({
    ok: true,
    credited: {
      attorneyId: record.shared.attorneyId,
      paralegalId: record.shared.paralegalId,
      legalAssistantId: record.shared.legalAssistantId,
    },
  });
}

export async function DELETE(request: Request) {
  const sessionUser = await requireSessionUser();
  if (!canManageTrophyAwards(sessionUser.role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const body = (await request.json()) as { id?: string };
  if (!body.id) return NextResponse.json({ error: "id required" }, { status: 400 });
  await deleteFiveStarReview(String(body.id));
  return NextResponse.json({ ok: true });
}
