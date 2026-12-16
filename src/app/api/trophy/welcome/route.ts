import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth/session";
import { trophyDb } from "@/lib/trophy/repository";
import { newInvitations, seasonVisit, TOUR_KEY } from "@/lib/trophy/showcase";

export const dynamic = "force-dynamic";

const headers = { "Cache-Control": "private, no-store" };

// The room tour is offered once per account. Seasonal entrances reset
// independently. Older clients can still request just their seasonal visit.
export async function POST(request: Request) {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ error: "Sign in to continue." }, { status: 401, headers });
    const body = await request.json().catch(() => null);
    if (request.headers.get("content-type")?.split(";")[0].trim() !== "application/json" || body?.action !== "enter") {
      return NextResponse.json({ error: "Invalid visit." }, { status: 400, headers });
    }
    const visit = seasonVisit(new Date());
    const keys = body.tour === true ? [visit.key, TOUR_KEY] : [visit.key];
    const { data, error } = await trophyDb().from("trophy_reveal_claims")
      .upsert(keys.map(win_key => ({ user_id: user.id, collection: "personal", win_key })), {
        onConflict: "user_id,collection,win_key", ignoreDuplicates: true,
      }).select("win_key");
    if (error) throw error;
    return NextResponse.json(newInvitations(visit, data.map(row => row.win_key)), { headers });
  } catch {
    return NextResponse.json({ error: "Unable to check this visit." }, { status: 503, headers });
  }
}
