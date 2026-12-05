import { NextResponse } from "next/server";
import { requireSessionUser } from "@/lib/auth/session";
import { canManageTrophyAwards } from "@/lib/trophy/access";
import { clearSpotlight, upsertSpotlight } from "@/lib/trophy/repository";
import { findContactForSession } from "@/lib/auth/access";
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
  if (!/^\d{4}-\d{2}-\d{2}$/.test(weekStart)) {
    return NextResponse.json({ error: "weekStart required" }, { status: 400 });
  }
  if (body.clear || !body.contactId) {
    await clearSpotlight(weekStart);
    return NextResponse.json({ ok: true, cleared: true });
  }
  const users = await getUsers();
  const actor = findContactForSession(users, sessionUser);
  await upsertSpotlight({
    weekStart,
    contactId: String(body.contactId),
    note: body.note ?? null,
    assignedBy: actor?.id ?? null,
  });
  return NextResponse.json({ ok: true });
}
