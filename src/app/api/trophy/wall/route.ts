import { NextResponse } from "next/server";
import { trophyViewer } from "@/lib/trophy/terms-access";
import { loadTrophyWall } from "@/lib/trophy/load-wall";

export const dynamic = "force-dynamic";

const headers = { "Cache-Control": "private, no-store" };

export async function GET(request: Request) {
  try {
    const sessionUser = await trophyViewer();
    if (sessionUser instanceof NextResponse) return sessionUser;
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
