import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth/session";
import { trophyDb } from "@/lib/trophy/repository";
import { seasonVisit } from "@/lib/trophy/showcase";

export const dynamic = "force-dynamic";

const headers = { "Cache-Control": "private, no-store" };

// One invitation per signed-in account and actual Austin season. Replays and
// season previews never hit this endpoint. Only the first open tab gets a row.
export async function POST(request: Request) {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ error: "Sign in to continue." }, { status: 401, headers });
    if (request.headers.get("content-type")?.split(";")[0].trim() !== "application/json" ||
      (await request.json().catch(() => null))?.action !== "enter") {
      return NextResponse.json({ error: "Invalid visit." }, { status: 400, headers });
    }
    const { season, key } = seasonVisit(new Date());
    const { data, error } = await trophyDb().from("trophy_reveal_claims")
      .upsert({ user_id: user.id, collection: "personal", win_key: key }, {
        onConflict: "user_id,collection,win_key", ignoreDuplicates: true,
      }).select("win_key");
    if (error) throw error;
    return NextResponse.json({ entrance: data.length ? season : null }, { headers });
  } catch {
    return NextResponse.json({ error: "Unable to check this visit." }, { status: 503, headers });
  }
}
