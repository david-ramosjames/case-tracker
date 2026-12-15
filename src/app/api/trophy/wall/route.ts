import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth/session";
import { loadTrophyWall } from "@/lib/trophy/load-wall";

export const dynamic = "force-dynamic";

const headers = { "Cache-Control": "private, no-store" };

export async function GET(request: Request) {
  try {
    const sessionUser = await getSessionUser();
    if (!sessionUser) return NextResponse.json({ error: "Sign in to continue." }, { status: 401, headers });
    const url = new URL(request.url);
    const personId = url.searchParams.get("person");
    const wall = await loadTrophyWall({
      sessionUser,
      personId,
    });
    return NextResponse.json(wall, { headers });
  } catch {
    return NextResponse.json({ error: "The Trophy Room is waiting for a refresh." }, { status: 500, headers });
  }
}
