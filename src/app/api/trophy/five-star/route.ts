import { recognitionLocked, refreshRecognition } from "@/lib/trophy/publish";
import { NextResponse } from "next/server";
import { trophyViewer } from "@/lib/trophy/terms-access";
import { cleanCaseNumber } from "@/lib/csv/parse";
import { getCases } from "@/lib/supabase/services";
import { canManageTrophyAwards } from "@/lib/trophy/access";
import { FIRST_REPORTING_WEEK } from "@/lib/trophy/catalog";
import { saveFiveStarReview, removeSubmission } from "@/lib/trophy/repository";
import { afterSettlement, reviewRecipients } from "@/lib/trophy/reviews";
import { disbursementAssistantId, trophyPeopleFromUsers, trophyStaff, uniqueContact } from "@/lib/trophy/staff";
import { chicagoTodayYmd, weekStartMondayCt } from "@/lib/performance/weeks";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const sessionUser = await trophyViewer();
  if (sessionUser instanceof NextResponse) return sessionUser;
  if (!canManageTrophyAwards(sessionUser.role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const body = await request.json();
  const caseNumber = cleanCaseNumber(String(body.caseNumber ?? ""));
  const reviewedOn = String(body.reviewedOn ?? "");
  const date = new Date(reviewedOn + "T12:00:00Z");
  if (!caseNumber || !/^\d{4}-\d{2}-\d{2}$/.test(reviewedOn) || isNaN(date.getTime()) ||
    date.toISOString().slice(0, 10) !== reviewedOn || reviewedOn > chicagoTodayYmd()) {
    return NextResponse.json({ error: "Enter a case and a valid review date through today." }, { status: 400 });
  }
  const weekStart = weekStartMondayCt(date);
  if (weekStart < FIRST_REPORTING_WEEK) {
    return NextResponse.json({ error: "The first reporting week starts January 5, 2026." }, { status: 400 });
  }
  const [cases, staff] = await Promise.all([getCases({ includeSignFlow: false }), trophyStaff()]);
  const record = cases.find((row) => cleanCaseNumber(row.shared.caseNumber) === caseNumber);
  if (!record) return NextResponse.json({ error: "Case not found." }, { status: 404 });
  const people = trophyPeopleFromUsers(staff);
  const eligible = new Set(people.map((p) => p.id));
  const closingId = disbursementAssistantId(staff, people, weekStart);
  const qualifies = afterSettlement(record.tracker, reviewedOn);
  if (body.preview === true) {
    const { attorneyId, paralegalId, legalAssistantId } = record.shared;
    const ids = [attorneyId, paralegalId, legalAssistantId].filter((id): id is string => !!id && eligible.has(id));
    return NextResponse.json({ weekStart, ids: reviewRecipients(ids, closingId, qualifies), closingId });
  }
  if (body.confirmed !== true || !Array.isArray(body.contactIds) ||
      body.contactIds.some((id: unknown) => typeof id !== "string" || !eligible.has(id))) {
    return NextResponse.json({ error: "Confirm the staff credited on the review date." }, { status: 400 });
  }
  const contactIds = reviewRecipients(body.contactIds, closingId, qualifies);
  if (!contactIds.length) {
    return NextResponse.json({ error: "Select at least one eligible staff member for this review." }, { status: 400 });
  }
  const url = String(body.url ?? "").trim();
  if (url && !/^https?:\/\/\S+$/i.test(url)) {
    return NextResponse.json({ error: "Enter a valid review URL." }, { status: 400 });
  }
  if (await recognitionLocked(weekStart, body.id)) {
    return NextResponse.json({ error: "Awards are being published. Please retry after publication." }, { status: 409 });
  }
  const saved = await saveFiveStarReview({
    id: body.id ? String(body.id) : undefined,
    weekStart, reviewedOn, caseId: record.shared.id, caseNumber,
    clientNameSnapshot: record.shared.clientName, contactIds,
    platform: String(body.platform ?? "").trim() || "Google", url, note: String(body.note ?? "").trim() || null,
    assignedBy: uniqueContact(staff, "email", sessionUser.email) ?? null,
  });
  if (saved) await refreshRecognition(sessionUser.id, body.id ? "Review corrected" : "Review logged");
  return saved ? NextResponse.json({ ok: true, weekStart }) :
    NextResponse.json({ error: "A review already exists for this case and week. Edit that review to correct it." }, { status: 409 });
}

export async function DELETE(request: Request) {
  const sessionUser = await trophyViewer();
  if (sessionUser instanceof NextResponse) return sessionUser;
  if (!canManageTrophyAwards(sessionUser.role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const body = (await request.json()) as { id?: string };
  if (!body.id) return NextResponse.json({ error: "id required" }, { status: 400 });
  if (await recognitionLocked(undefined, body.id)) {
    return NextResponse.json({ error: "Awards are being published. Please retry after publication." }, { status: 409 });
  }
  await removeSubmission({ reviewId: String(body.id) }, uniqueContact(await trophyStaff(), "email", sessionUser.email));
  await refreshRecognition(sessionUser.id, "Review removed");
  return NextResponse.json({ ok: true });
}
