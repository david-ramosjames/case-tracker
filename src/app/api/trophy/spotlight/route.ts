import { recognitionLocked, refreshRecognition } from "@/lib/trophy/publish";
import { NextResponse } from "next/server";
import { trophyViewer } from "@/lib/trophy/terms-access";
import { canManageTrophyAwards } from "@/lib/trophy/access";
import { canReceiveSpotlight, FIRST_REPORTING_WEEK } from "@/lib/trophy/catalog";
import { removeSubmission, upsertSpotlight } from "@/lib/trophy/repository";
import { weekStartMondayCt } from "@/lib/performance/weeks";
import { disbursementAssistantId, trophyPeopleFromUsers, trophyStaff, uniqueContact } from "@/lib/trophy/staff";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const sessionUser = await trophyViewer();
  if (sessionUser instanceof NextResponse) return sessionUser;
  if (!canManageTrophyAwards(sessionUser.role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const body = (await request.json()) as {
    weekStart?: string;
    contactId?: string | null;
    note?: string | null;
    clear?: boolean;
  };
  const weekStart = String(body.weekStart ?? "").slice(0, 10);
  if (weekStart < FIRST_REPORTING_WEEK) return NextResponse.json({ error: "Choose a week in 2026 or later." }, { status: 400 });
  if (!/^\d{4}-\d{2}-\d{2}$/.test(weekStart) || weekStart >= weekStartMondayCt() ||
      new Date(weekStart + "T12:00:00Z").getUTCDay() !== 1) {
    return NextResponse.json({ error: "weekStart required" }, { status: 400 });
  }
  if (await recognitionLocked(weekStart)) {
    return NextResponse.json({ error: "Awards are being published. Please retry after publication." }, { status: 409 });
  }
  const staff = await trophyStaff();
  const actor = uniqueContact(staff, "email", sessionUser.email);
  if (body.clear === true) {
    await removeSubmission({ weekStart }, actor);
    await refreshRecognition(sessionUser.id, "Spotlight cleared");
    return NextResponse.json({ ok: true, cleared: true });
  }
  const people = trophyPeopleFromUsers(staff);
  const recipient = people.find(p => p.id === body.contactId);
  if (!recipient || !canReceiveSpotlight(recipient.roles, recipient.id === disbursementAssistantId(staff, people, weekStart))) {
    return NextResponse.json({ error: "Select an eligible employee." }, { status: 400 });
  }
  await upsertSpotlight({
    weekStart,
    contactId: recipient.id,
    note: body.note ?? null,
    assignedBy: actor ?? null,
  });
  await refreshRecognition(sessionUser.id, "Spotlight assigned");
  return NextResponse.json({ ok: true });
}
