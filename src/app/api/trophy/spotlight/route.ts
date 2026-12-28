import { recognitionLocked, refreshRecognition } from "@/lib/trophy/publish";
import { NextResponse } from "next/server";
import { requireSessionUser } from "@/lib/auth/session";
import { canManageTrophyAwards } from "@/lib/trophy/access";
import { FIRST_REPORTING_WEEK } from "@/lib/trophy/catalog";
import { clearSpotlight, upsertSpotlight } from "@/lib/trophy/repository";
import { findContactForSession } from "@/lib/auth/access";
import { weekStartMondayCt } from "@/lib/performance/weeks";
import { disbursementAssistantId, trophyPeopleFromUsers, trophyStaff } from "@/lib/trophy/staff";
import { getUsers } from "@/lib/supabase/services";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const sessionUser = await requireSessionUser();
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
  if (body.clear === true) {
    await clearSpotlight(weekStart);
    await refreshRecognition(sessionUser.id, "Spotlight cleared");
    return NextResponse.json({ ok: true, cleared: true });
  }
  const users = await getUsers();
  const staff = await trophyStaff();
  const people = trophyPeopleFromUsers(staff);
  if (body.contactId === disbursementAssistantId(staff, people, weekStart) || !people.some((p) => p.id === body.contactId)) {
    return NextResponse.json({ error: "Select an eligible employee." }, { status: 400 });
  }
  const actor = findContactForSession(users, sessionUser);
  await upsertSpotlight({
    weekStart,
    contactId: String(body.contactId),
    note: body.note ?? null,
    assignedBy: actor?.id ?? null,
  });
  await refreshRecognition(sessionUser.id, "Spotlight assigned");
  return NextResponse.json({ ok: true });
}
